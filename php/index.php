<?php

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowedOrigins = [
    'http://localhost:8083',
    'https://saccommunity.com',
    'https://www.saccommunity.com',
    'https://web.saccommunity.com',
    'https://admin.saccommunity.com',
];
if (in_array($origin, $allowedOrigins, true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
}
header('Access-Control-Allow-Headers: Authorization, Content-Type');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
ini_set('display_errors', '0');
set_exception_handler(static function (Throwable $error): void {
    error_log('[sac-php-api] ' . $error);
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
    }
    echo json_encode(['error' => 'The request could not be completed.']);
});

require_once __DIR__ . '/config.php';
$mailAutoload = __DIR__ . '/vendor/autoload.php';
if (is_file($mailAutoload)) require_once $mailAutoload;

if ($origin !== '' && $origin === APP_URL && !in_array($origin, $allowedOrigins, true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
}

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

try {
    $pdo = new PDO(
        'mysql:host=' . DB_HOST . ';port=' . DB_PORT . ';dbname=' . DB_NAME . ';charset=utf8mb4',
        DB_USER,
        DB_PASS,
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
    );
} catch (Throwable $e) {
    error_log('[sac-php-api] database connection failed: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['error' => 'Database unavailable. Check your database credentials in .env.local and import php/schema.sql.']);
    exit;
}

function respond(mixed $data, int $status = 200): never {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(int $status, string $message): never {
    respond(['error' => $message], $status);
}

function uuid(): string {
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    $hex = bin2hex($bytes);
    return substr($hex, 0, 8) . '-' . substr($hex, 8, 4) . '-' . substr($hex, 12, 4) . '-' . substr($hex, 16, 4) . '-' . substr($hex, 20);
}

function body(): array {
    $raw = file_get_contents('php://input');
    if ($raw === '' || trim($raw) === '') return [];
    $data = json_decode($raw, true);
    if (!is_array($data)) fail(400, 'Send valid JSON.');
    return $data;
}

function bearerToken(): ?string {
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if ($header === '' && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        if (is_array($headers)) {
            foreach ($headers as $key => $value) {
                if (strcasecmp((string) $key, 'Authorization') === 0 && is_string($value)) {
                    $header = $value;
                    break;
                }
            }
        }
    }
    if ($header === '' && function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $key => $value) {
                if (strcasecmp((string) $key, 'Authorization') === 0 && is_string($value)) {
                    $header = $value;
                    break;
                }
            }
        }
    }
    if (!preg_match('/^Bearer\s+(.+)$/i', $header, $matches)) return null;
    return trim($matches[1]);
}

function currentUser(PDO $pdo): ?array {
    $token = bearerToken();
    if (!$token) return null;
    $statement = $pdo->prepare(
        'SELECT u.id, u.name, u.email, u.email_verified,
                COALESCE(ap.username, p.username) AS username
         FROM auth_tokens t JOIN users u ON u.id = t.user_id
         LEFT JOIN account_profiles ap ON ap.user_id = u.id
         LEFT JOIN profiles p ON p.user_id = u.id
         WHERE t.token_hash = ? AND t.expires_at > NOW()'
    );
    $statement->execute([hash('sha256', $token)]);
    $user = $statement->fetch();
    if (!$user) return null;
    $user['roles'] = userRolesForAccount($pdo, $user['id']);
    return $user;
}

function userRolesForAccount(PDO $pdo, string $userId): array {
    $eventOwner = $pdo->prepare(
        'SELECT EXISTS(SELECT 1 FROM event_listings WHERE owner_user_id = ?)
         OR EXISTS(SELECT 1 FROM sac_events WHERE owner_user_id = ?)'
    );
    $eventOwner->execute([$userId, $userId]);
    if ($eventOwner->fetchColumn()) {
        $pdo->prepare("INSERT IGNORE INTO user_roles (user_id, role) VALUES (?, 'organizer')")->execute([$userId]);
    }
    $roles = $pdo->prepare('SELECT role FROM user_roles WHERE user_id = ?');
    $roles->execute([$userId]);
    return array_column($roles->fetchAll(), 'role');
}

function requireUser(PDO $pdo): array {
    $user = currentUser($pdo);
    if (!$user) fail(401, 'Please sign in to continue.');
    return $user;
}

function requireRole(PDO $pdo, string $role): array {
    $user = requireUser($pdo);
    if (!in_array($role, $user['roles'], true)) fail(403, 'You do not have permission to do that.');
    return $user;
}

function profileFollowCounts(PDO $pdo, string $userId, array $handles = []): array {
    $aliases = $pdo->prepare(
        'SELECT username FROM account_profiles WHERE user_id = ?
         UNION SELECT username FROM profiles WHERE user_id = ?
         UNION SELECT username FROM community_profiles WHERE user_id = ?'
    );
    $aliases->execute([$userId, $userId, $userId]);
    $targets = array_values(array_unique(array_filter(
        array_map(
            static fn($handle): string => strtolower((string) $handle),
            array_merge([$userId], array_column($aliases->fetchAll(), 'username'), $handles),
        ),
        static fn(string $handle): bool => $handle !== '',
    )));
    $placeholders = implode(', ', array_fill(0, count($targets), '?'));
    $followers = $pdo->prepare(
        "SELECT COUNT(DISTINCT user_id) FROM sac_follows WHERE LOWER(target_handle) IN ($placeholders)"
    );
    $followers->execute($targets);
    $following = $pdo->prepare(
        "SELECT COUNT(DISTINCT COALESCE(ap.user_id, p.user_id, cp.user_id, u.id, CONCAT('handle:', LOWER(f.target_handle))))
         FROM sac_follows f
         LEFT JOIN users u ON LOWER(f.target_handle) = LOWER(u.id)
         LEFT JOIN account_profiles ap ON LOWER(f.target_handle) = LOWER(ap.username)
         LEFT JOIN profiles p ON LOWER(f.target_handle) = LOWER(p.username)
         LEFT JOIN community_profiles cp ON LOWER(f.target_handle) = LOWER(cp.username)
         WHERE f.user_id = ?"
    );
    $following->execute([$userId]);

    $connections = $pdo->prepare(
        "SELECT COUNT(DISTINCT target.id)
         FROM sac_follows outgoing
         JOIN users target ON (
             LOWER(outgoing.target_handle) = LOWER(target.id)
             OR EXISTS (
                 SELECT 1 FROM account_profiles ap
                 WHERE ap.user_id = target.id AND LOWER(ap.username) = LOWER(outgoing.target_handle)
             )
             OR EXISTS (
                 SELECT 1 FROM profiles p
                 WHERE p.user_id = target.id AND LOWER(p.username) = LOWER(outgoing.target_handle)
             )
             OR EXISTS (
                 SELECT 1 FROM community_profiles cp
                 WHERE cp.user_id = target.id AND LOWER(cp.username) = LOWER(outgoing.target_handle)
             )
         )
         WHERE outgoing.user_id = ?
           AND target.id <> ?
           AND EXISTS (
               SELECT 1 FROM sac_follows reciprocal
               WHERE reciprocal.user_id = target.id
                 AND LOWER(reciprocal.target_handle) IN ($placeholders)
           )"
    );
    $connections->execute(array_merge([$userId, $userId], $targets));

    $followersCount = (int) $followers->fetchColumn();
    $followingCount = (int) $following->fetchColumn();
    $connectionsCount = (int) $connections->fetchColumn();

    return [
        'followersCount' => $followersCount,
        'followingCount' => $followingCount,
        'connectionsCount' => $connectionsCount,
        'connectedCount' => $followersCount,
        'connectCount' => $followingCount,
    ];
}

function followTargetUserId(PDO $pdo, string $handle): ?string {
    $target = $pdo->prepare(
        'SELECT user_id FROM account_profiles WHERE LOWER(username) = ?
         UNION SELECT user_id FROM profiles WHERE LOWER(username) = ?
         UNION SELECT user_id FROM community_profiles WHERE LOWER(username) = ?
         UNION SELECT id AS user_id FROM users WHERE LOWER(id) = ?
         LIMIT 1'
    );
    $normalized = strtolower($handle);
    $target->execute([$normalized, $normalized, $normalized, $normalized]);
    $userId = $target->fetchColumn();
    return $userId ? (string) $userId : null;
}

function userIsBusinessAccount(array $roles): bool {
    return in_array('organizer', $roles, true) || in_array('verified_organizer', $roles, true);
}

function requireBusinessAccount(PDO $pdo): array {
    $user = requireUser($pdo);
    if (!userIsBusinessAccount($user['roles'])) fail(403, 'Event listing is available to business accounts only.');
    return $user;
}

function notificationsTableExists(PDO $pdo): bool {
    $table = $pdo->query(
        "SELECT EXISTS(
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = DATABASE() AND table_name = 'sac_notifications'
        )"
    );
    return (bool) $table->fetchColumn();
}

function requireNotificationsTable(PDO $pdo): void {
    if (!notificationsTableExists($pdo)) {
        fail(503, 'Notifications are not set up yet. Add the sac_notifications table to the PHP database.');
    }
}

function mediaUrl(string $id): string {
    $requestHost = strtolower((string) parse_url(
        'http://' . (string) ($_SERVER['HTTP_HOST'] ?? ''),
        PHP_URL_HOST,
    ));
    if (in_array($requestHost, ['localhost', '127.0.0.1', '::1'], true)) {
        return '/php-api/media/' . $id;
    }
    return API_BASE_URL . '/media/' . $id;
}

function mediaIdFromUrl(string $url): ?string {
    $path = parse_url($url, PHP_URL_PATH);
    if (!is_string($path) || !preg_match('#(?:^|/)media/([a-f0-9-]{36})$#i', $path, $matches)) return null;
    return strtolower($matches[1]);
}

function textLength(string $value): int {
    return function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
}

function textSlice(string $value, int $start, int $length): string {
    return function_exists('mb_substr') ? mb_substr($value, $start, $length, 'UTF-8') : substr($value, $start, $length);
}

function mediaSigningKey(): string {
    if (MEDIA_SIGNING_KEY !== '') return MEDIA_SIGNING_KEY;
    $storageDir = __DIR__ . '/storage';
    $keyFile = $storageDir . '/.media-signing-key';
    if (is_file($keyFile)) {
        $stored = trim((string) @file_get_contents($keyFile));
        if ($stored !== '') return $stored;
    }
    if ((is_dir($storageDir) || @mkdir($storageDir, 0755, true)) && is_writable($storageDir)) {
        $generated = bin2hex(random_bytes(32));
        if (@file_put_contents($keyFile, $generated, LOCK_EX) !== false) {
            @chmod($keyFile, 0600);
            return $generated;
        }
    }
    return hash_hmac('sha256', DB_HOST . '|' . DB_NAME . '|' . DB_USER . '|' . DB_PASS . '|' . __FILE__, 'sac-media-signing-key');
}

function signedMediaUrl(string $id): string {
    $key = mediaSigningKey();
    $expires = time() + 3600;
    $signature = hash_hmac('sha256', $id . '|' . $expires, $key);
    return mediaUrl($id) . '?expires=' . $expires . '&signature=' . $signature;
}

function decodeJson(mixed $value, array $fallback = []): array {
    if (is_array($value)) return $value;
    if (!is_string($value) || $value === '') return $fallback;
    $decoded = json_decode($value, true);
    return is_array($decoded) ? $decoded : $fallback;
}

function listingRow(PDO $pdo, array $row, bool $public = false): array {
    $snapshot = decodeJson($row['published_snapshot_json'] ?? null);
    $values = $public && isset($snapshot['values']) ? $snapshot['values'] : decodeJson($row['values_json'] ?? null);
    $paid = $public && array_key_exists('paid', $snapshot) ? (bool) $snapshot['paid'] : (bool) $row['paid'];
    $ids = decodeJson($row['image_media_ids_json'] ?? null);
    $images = [];
    if ($ids) {
        $in = implode(',', array_fill(0, count($ids), '?'));
        $stmt = $pdo->prepare("SELECT id FROM media_files WHERE id IN ($in) AND is_public = 1 ORDER BY FIELD(id, " . implode(',', array_fill(0, count($ids), '?')) . ')');
        $stmt->execute(array_merge($ids, $ids));
        $images = array_map(fn(array $media): string => mediaUrl($media['id']), $stmt->fetchAll());
    }
    $owner = $pdo->prepare(
        "SELECT p.username,
         EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = 'verified_organizer') AS verified_organizer
         FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?"
    );
    $owner->execute([$row['owner_user_id']]);
    $ownerProfile = $owner->fetch() ?: [];
    $result = [
        'id' => $row['id'],
        'values' => $values,
        'ownerUsername' => $ownerProfile['username'] ?? null,
        'paid' => $paid,
        'savedAt' => $row['updated_at'],
        'status' => $row['status'],
        'imageUrls' => $images,
        'reviewNote' => $row['review_note'] ?? '',
        'hasPublishedVersion' => !empty($row['published_snapshot_json']),
        'createdAt' => $row['created_at'],
        'popularity' => 0,
        'verifiedOrganizer' => (bool) ($ownerProfile['verified_organizer'] ?? false),
    ];
    if ($public) {
        $result['ownerUserId'] = $row['owner_user_id'];
        $slug = 'submitted-' . $row['id'];
        $saved = $pdo->prepare('SELECT COUNT(*) FROM sac_saved_events WHERE event_slug = ?');
        $saved->execute([$slug]);
        $result['popularity'] = (int) $saved->fetchColumn();
    }
    return $result;
}

function audit(PDO $pdo, array $actor, string $action, string $targetType, ?string $targetId, array $details): void {
    $pdo->prepare('INSERT INTO audit_log (id, actor_id, actor_email, action, target_type, target_id, details_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute([uuid(), $actor['id'], $actor['email'], $action, $targetType, $targetId, json_encode($details)]);
}

function saveImage(PDO $pdo, string $dataUrl, string $purpose, string $owner, bool $public, int $maxBytes = 400000): array {
    if (!preg_match('#^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$#', $dataUrl, $matches)) {
        fail(415, 'Choose a JPEG, PNG, or WebP image.');
    }
    $kind = $matches[1];
    $bytes = base64_decode($matches[2], true);
    if ($bytes === false || strlen($bytes) < 1 || strlen($bytes) > $maxBytes) fail(413, 'The image is empty or exceeds the size limit.');
    $valid = ($kind === 'jpeg' && str_starts_with($bytes, "\xFF\xD8\xFF"))
        || ($kind === 'png' && str_starts_with($bytes, "\x89PNG\r\n\x1A\n"))
        || ($kind === 'webp' && substr($bytes, 0, 4) === 'RIFF' && substr($bytes, 8, 4) === 'WEBP');
    if (!$valid) fail(415, 'The image could not be decoded.');
    $id = uuid();
    $extension = $kind === 'jpeg' ? 'jpg' : $kind;
    $filename = $id . '.' . $extension;
    $directory = __DIR__ . '/storage/media';
    if (!is_dir($directory) && !mkdir($directory, 0755, true) && !is_dir($directory)) {
        fail(500, 'Uploaded image could not be stored.');
    }
    if (file_put_contents($directory . '/' . $filename, $bytes, LOCK_EX) === false) fail(500, 'Uploaded image could not be stored.');
    $mime = 'image/' . $kind;
    try {
        $pdo->prepare('INSERT INTO media_files (id, owner_user_id, purpose, storage_name, original_name, mime_type, size_bytes, is_public) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$id, $owner, $purpose, $filename, $purpose . '.' . $extension, $mime, strlen($bytes), $public ? 1 : 0]);
    } catch (Throwable $e) {
        unlink($directory . '/' . $filename);
        throw $e;
    }
    return ['id' => $id, 'url' => mediaUrl($id)];
}

function validateListingValues(array $values, bool $complete, bool $paid): array {
    $limits = [
        'eventName' => 160, 'domain' => 40, 'eventCategory' => 100, 'eventDate' => 40, 'eventEndDate' => 40,
        'startTime' => 40, 'endTime' => 40, 'city' => 100, 'state' => 100, 'venue' => 200,
        'organizerName' => 160, 'contactEmail' => 255, 'contactPhone' => 20, 'description' => 4000,
        'ticketPrice' => 30, 'generalTicketPrice' => 30, 'vipTicketPrice' => 30,
        'registrationInfo' => 1000, 'registrationLink' => 500, 'locationLink' => 500, 'mode' => 20,
    ];
    $multi = [
        'audiences' => ['All ages', 'Students', 'Professionals', 'Families'],
        'sports' => ['Athletics', 'Football', 'Kabaddi', 'Cricket'],
        'artsMedia' => ['Theatre', 'Music', 'Visual', 'Dance'],
        'gamingPlatforms' => ['PC', 'Mobile', 'Console'],
        'accessibility' => ['Wheelchair access', 'Sign language'],
        'availability' => ['Tickets left', 'Waitlist'],
    ];
    $out = [];
    foreach ($values as $key => $value) {
        if (isset($multi[$key])) {
            if (!is_array($value) || count($value) > count($multi[$key])) fail(422, 'One or more event filters are invalid.');
            foreach ($value as $option) {
                if (!is_string($option) || !in_array($option, $multi[$key], true)) fail(422, 'One or more event filters are invalid.');
            }
            $out[$key] = array_values(array_unique($value));
        } elseif (isset($limits[$key]) && is_string($value)) {
            $value = trim($value);
            if (textLength($value) > $limits[$key]) fail(422, 'One or more event fields are too long.');
            $out[$key] = $value;
        }
    }
    if (isset($out['mode']) && !in_array($out['mode'], ['Offline', 'Online', 'Hybrid'], true)) fail(422, 'Choose a valid event format.');
    if (isset($out['domain']) && !in_array($out['domain'], ['Sports', 'Music', 'Culture', 'Gaming', 'Arts', 'Festivals', 'Tech'], true)) fail(422, 'Choose a valid event domain.');
    foreach (['eventDate' => 'Enter a valid event date.', 'eventEndDate' => 'Enter a valid event end date.'] as $field => $message) {
        if (isset($out[$field]) && $out[$field] !== '') {
            $date = DateTime::createFromFormat('!Y-m-d', $out[$field]);
            if (!$date || $date->format('Y-m-d') !== $out[$field]) fail(422, $message);
        }
    }
    if (!empty($out['eventDate']) && !empty($out['eventEndDate']) && $out['eventEndDate'] < $out['eventDate']) fail(422, 'The event end date must be on or after the start date.');
    foreach (['startTime', 'endTime'] as $field) if (isset($out[$field]) && $out[$field] !== '' && !preg_match('/^([01]\d|2[0-3]):([0-5]\d)$/', $out[$field])) fail(422, $field === 'startTime' ? 'Enter a valid start time.' : 'Enter a valid end time.');
    if ($complete) {
        foreach (['eventName', 'domain', 'eventDate', 'city', 'venue', 'organizerName', 'contactEmail', 'contactPhone', 'description'] as $field) {
            if (empty($out[$field])) fail(422, 'Complete all required event details before publishing.');
        }
        if ($out['eventDate'] < date('Y-m-d')) fail(422, 'Choose today or a future event date.');
    }
    foreach (['generalTicketPrice', 'vipTicketPrice', 'ticketPrice'] as $field) {
        if (!empty($out[$field]) && parsePrice($out[$field]) === null) fail(422, 'Enter a valid ticket price.');
    }
    if ($paid && $complete && ticketPrice($out, 'general') === null) fail(422, 'Enter a General ticket price before publishing a paid event.');
    if (!empty($out['contactEmail']) && !filter_var($out['contactEmail'], FILTER_VALIDATE_EMAIL)) fail(422, 'Enter a valid organizer email address.');
    if (!empty($out['contactPhone']) && !preg_match('/^[0-9+\s-]{7,20}$/', $out['contactPhone'])) fail(422, 'Enter a valid contact phone number.');
    foreach (['registrationLink', 'locationLink'] as $field) {
        if (!empty($out[$field])) {
            $scheme = strtolower((string) parse_url($out[$field], PHP_URL_SCHEME));
            if (!filter_var($out[$field], FILTER_VALIDATE_URL) || !in_array($scheme, ['http', 'https'], true)) {
                fail(422, 'Enter a valid ' . ($field === 'registrationLink' ? 'registration' : 'location') . ' link.');
            }
        }
    }
    return $out;
}

function parsePrice(string $value): ?float {
    $value = trim($value);
    if (!preg_match('/^(?:₹\s*)?[0-9][0-9,]*(?:\.[0-9]{1,2})?$/u', $value)) return null;
    $value = str_replace([',', '₹', ' '], '', $value);
    $price = (float) $value;
    return $price >= 1 && $price <= 99999999 ? $price : null;
}

function ticketPrice(array $values, string $type): ?float {
    $value = $values[$type === 'vip' ? 'vipTicketPrice' : 'generalTicketPrice'] ?? ($type === 'general' ? ($values['ticketPrice'] ?? '') : '');
    return is_string($value) && trim($value) !== '' ? parsePrice($value) : null;
}

function eventExists(PDO $pdo, string $slug): bool {
    if (str_starts_with($slug, 'submitted-')) {
        $id = substr($slug, 10);
        $stmt = $pdo->prepare("SELECT id FROM event_listings WHERE id = ? AND (status = 'published' OR published_snapshot_json IS NOT NULL)");
        $stmt->execute([$id]);
        return (bool) $stmt->fetch();
    }
    $stmt = $pdo->prepare("SELECT slug FROM sac_events WHERE slug = ? AND status = 'published'");
    $stmt->execute([$slug]);
    return (bool) $stmt->fetch();
}

function registerEventReference(PDO $pdo, string $slug): void {
    $pdo->prepare('INSERT IGNORE INTO sac_event_references (event_slug) VALUES (?)')->execute([$slug]);
}

function defaultUsername(PDO $pdo, string $email, string $id): string {
    $local = substr(preg_replace('/[^a-z0-9._-]/', '', strtolower(explode('@', $email)[0])) ?? '', 0, 28);
    $base = $local !== '' ? $local : 'member';
    $lookup = $pdo->prepare(
        'SELECT user_id FROM profiles WHERE LOWER(username) = ? AND user_id <> ?
         UNION ALL SELECT user_id FROM account_profiles WHERE LOWER(username) = ? AND user_id <> ?
         UNION ALL SELECT user_id FROM community_profiles WHERE LOWER(username) = ? AND user_id <> ?
         LIMIT 1'
    );
    $lookup->execute([$base, $id, $base, $id, $base, $id]);
    $ownerId = $lookup->fetchColumn();
    if ($ownerId === false) return $base;

    $compactId = strtolower(preg_replace('/[^a-f0-9]/i', '', $id) ?? '');
    for ($suffixLength = 6; $suffixLength <= strlen($compactId); $suffixLength += 2) {
        $candidate = substr($base, 0, 39 - $suffixLength) . '-' . substr($compactId, 0, $suffixLength);
        $lookup->execute([$candidate, $id, $candidate, $id, $candidate, $id]);
        $ownerId = $lookup->fetchColumn();
        if ($ownerId === false) return $candidate;
    }
    fail(409, 'A unique default username could not be generated. Choose one manually.');
}

function startApplicationSession(): void {
    $secure = isset($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off';
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => $secure,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    if (!session_start()) fail(500, 'A secure session could not be started.');
}

function sendAppMail(string $email, string $subject, string $message): bool {
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)
        || !filter_var(MAIL_FROM, FILTER_VALIDATE_EMAIL)
        || MAIL_HOST === ''
        || MAIL_PORT < 1
        || MAIL_PORT > 65535
        || !in_array(MAIL_ENCRYPTION, ['tls', 'ssl', 'none'], true)
        || (MAIL_USERNAME === '') !== (MAIL_PASSWORD === '')) {
        error_log('[sac-php-mail] SMTP configuration is incomplete or invalid.');
        return false;
    }
    if (!class_exists(\PHPMailer\PHPMailer\PHPMailer::class)) {
        error_log('[sac-php-mail] PHPMailer is missing. Run composer install in php/.');
        return false;
    }
    try {
        $mailer = new \PHPMailer\PHPMailer\PHPMailer(true);
        $mailer->isSMTP();
        $mailer->Host = MAIL_HOST;
        $mailer->Port = MAIL_PORT;
        $mailer->Timeout = 15;
        $mailer->SMTPAuth = MAIL_USERNAME !== '';
        $mailer->Username = MAIL_USERNAME;
        $mailer->Password = MAIL_PASSWORD;
        $mailer->SMTPSecure = match (MAIL_ENCRYPTION) {
            'tls' => \PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS,
            'ssl' => \PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_SMTPS,
            default => '',
        };
        $mailer->CharSet = 'UTF-8';
        $mailer->setFrom(MAIL_FROM, MAIL_FROM_NAME);
        $mailer->addAddress($email);
        $mailer->Subject = $subject;
        $mailer->Body = $message;
        return $mailer->send();
    } catch (\PHPMailer\PHPMailer\Exception $error) {
        error_log('[sac-php-mail] SMTP delivery failed: ' . $error->getMessage());
        return false;
    }
}

function googleJsonRequest(string $url, array $headers = [], ?array $form = null): array {
    $curl = curl_init($url);
    if ($curl === false) fail(503, 'Google sign-in is unavailable.');
    $options = [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 20,
        CURLOPT_HTTPHEADER => array_merge(['Accept: application/json'], $headers),
    ];
    if ($form !== null) {
        $options[CURLOPT_POST] = true;
        $options[CURLOPT_POSTFIELDS] = http_build_query($form);
        $options[CURLOPT_HTTPHEADER][] = 'Content-Type: application/x-www-form-urlencoded';
    }
    curl_setopt_array($curl, $options);
    $response = curl_exec($curl);
    $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    $error = curl_error($curl);
    curl_close($curl);
    if (!is_string($response) || $status < 200 || $status >= 300) {
        $errorData = is_string($response) ? json_decode($response, true) : null;
        $googleError = is_array($errorData) && is_string($errorData['error'] ?? null)
            ? preg_replace('/[^A-Za-z0-9_.-]/', '', substr($errorData['error'], 0, 80))
            : '';
        $googleDescription = is_array($errorData) && is_string($errorData['error_description'] ?? null)
            ? preg_replace('/[^A-Za-z0-9 .,;:_()\/-]/', '', substr($errorData['error_description'], 0, 160))
            : '';
        $transportError = preg_replace('/[\r\n\t]+/', ' ', substr($error, 0, 160));
        $endpoint = parse_url($url, PHP_URL_PATH) ?: 'unknown';
        error_log(
            '[sac-php-api] Google OAuth request failed at ' . $endpoint . ': HTTP ' . $status
            . ($googleError !== '' ? '; error=' . $googleError : '')
            . ($googleDescription !== '' ? '; description=' . $googleDescription : '')
            . ($transportError !== '' ? '; transport=' . $transportError : '')
        );
        $message = 'Google sign-in could not be completed. Please try again.';
        $appHost = parse_url(APP_URL, PHP_URL_HOST);
        if (in_array($appHost, ['localhost', '127.0.0.1', '::1', '[::1]'], true)) {
            $diagnostic = $googleError !== '' ? $googleError : ($status === 0 ? 'network_error' : 'upstream_error');
            $message .= ' (' . $diagnostic . ', HTTP ' . $status . ' at ' . $endpoint . ')';
        }
        fail(502, $message);
    }
    $data = json_decode($response, true);
    if (!is_array($data)) fail(502, 'Google sign-in returned an invalid response.');
    return $data;
}

function redirectToLoginWithOAuthError(string $error): never {
    header('Location: ' . APP_URL . '/login#oauth_error=' . rawurlencode($error), true, 302);
    exit;
}

function googleRegistrationSigningKey(): string {
    return hash_hmac('sha256', 'sac-google-registration-v1', GOOGLE_OAUTH_CLIENT_SECRET, true);
}

function googleRegistrationTicket(string $subject, string $email, string $name): string {
    $payload = json_encode([
        'version' => 1,
        'subject' => $subject,
        'email' => $email,
        'name' => $name,
        'expiresAt' => time() + 600,
        'nonce' => bin2hex(random_bytes(16)),
    ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if (!is_string($payload)) fail(500, 'Google registration could not be started.');
    $encoded = rtrim(strtr(base64_encode($payload), '+/', '-_'), '=');
    return $encoded . '.' . hash_hmac('sha256', $encoded, googleRegistrationSigningKey());
}

function verifyGoogleRegistrationTicket(string $ticket): ?array {
    if (GOOGLE_OAUTH_CLIENT_SECRET === '' || strlen($ticket) > 4096) return null;
    $parts = explode('.', $ticket);
    if (count($parts) !== 2
        || !preg_match('/^[A-Za-z0-9_-]+$/', $parts[0])
        || !preg_match('/^[a-f0-9]{64}$/', $parts[1])) {
        return null;
    }
    $expected = hash_hmac('sha256', $parts[0], googleRegistrationSigningKey());
    if (!hash_equals($expected, $parts[1])) return null;
    $encoded = strtr($parts[0], '-_', '+/');
    $encoded .= str_repeat('=', (4 - strlen($encoded) % 4) % 4);
    $json = base64_decode($encoded, true);
    $payload = is_string($json) ? json_decode($json, true) : null;
    if (!is_array($payload)
        || ($payload['version'] ?? null) !== 1
        || !is_string($payload['subject'] ?? null)
        || $payload['subject'] === ''
        || strlen($payload['subject']) > 255
        || !is_string($payload['email'] ?? null)
        || !filter_var($payload['email'], FILTER_VALIDATE_EMAIL)
        || !is_string($payload['name'] ?? null)
        || $payload['name'] === ''
        || textLength($payload['name']) > 160
        || !is_int($payload['expiresAt'] ?? null)
        || $payload['expiresAt'] <= time()
        || $payload['expiresAt'] > time() + 600
        || !is_string($payload['nonce'] ?? null)
        || !preg_match('/^[a-f0-9]{32}$/', $payload['nonce'])) {
        return null;
    }
    return $payload;
}

$method = $_SERVER['REQUEST_METHOD'];
$rewrittenApiPath = $_GET['__api_path'] ?? null;
if (isset($_GET['__api_path'])) unset($_GET['__api_path']);
$requestUri = is_string($rewrittenApiPath) && $rewrittenApiPath !== ''
    ? '/' . ltrim($rewrittenApiPath, '/')
    : (parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/');
$path = preg_replace('#^/(?:php-api|api/v1|php(?:/index\.php)?)(?=/|$)#', '', $requestUri);
$path = '/' . ltrim((string) $path, '/');
$path = preg_replace('#/+$#', '', $path) ?: '/';

if (($path === '/' || $path === '/health') && $method === 'GET') {
    $requiredTables = [
        'users', 'oauth_identities', 'user_roles', 'auth_tokens', 'password_reset_tokens',
        'profiles', 'account_profiles', 'community_profiles', 'sac_events', 'event_listings',
        'sac_event_references', 'sac_saved_events', 'sac_event_likes', 'sac_follows',
        'sac_bookings', 'media_files', 'support_requests', 'audit_log',
    ];
    $placeholders = implode(',', array_fill(0, count($requiredTables), '?'));
    $statement = $pdo->prepare(
        "SELECT COUNT(*) FROM information_schema.tables
         WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'
         AND table_name IN ($placeholders)"
    );
    $statement->execute($requiredTables);
    if ((int) $statement->fetchColumn() !== count($requiredTables)) {
        fail(503, 'Database schema is incomplete. Import php/schema.sql.');
    }
    respond(['ok' => true, 'backend' => 'php']);
}

if ($path === '/support/requests' && $method === 'POST') {
    $input = body();
    $name = is_string($input['name'] ?? null) ? trim($input['name']) : '';
    $phone = is_string($input['phone'] ?? null) ? trim($input['phone']) : '';
    $email = is_string($input['email'] ?? null) ? strtolower(trim($input['email'])) : '';
    $place = is_string($input['place'] ?? null) ? trim($input['place']) : '';
    $issueType = is_string($input['issueType'] ?? null) ? $input['issueType'] : '';
    $description = is_string($input['description'] ?? null) ? trim($input['description']) : '';
    if ($name === '' || textLength($name) > 120) fail(422, 'Enter your name using no more than 120 characters.');
    if (!preg_match('/^[0-9]{10}$/D', $phone)) fail(422, 'Enter a 10-digit phone number.');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 255) fail(422, 'Enter a valid email address.');
    if ($place === '' || textLength($place) > 160) fail(422, 'Enter your city or place using no more than 160 characters.');
    if (!in_array($issueType, ['profile', 'payment', 'listing', 'other'], true)) fail(422, 'Choose a valid support topic.');
    if (textLength($description) < 10 || textLength($description) > 4000) fail(422, 'Describe your issue in 10 to 4000 characters.');

    $id = uuid();
    $user = currentUser($pdo);
    try {
        $pdo->prepare(
            'INSERT INTO support_requests (id, user_id, name, phone, email, place, issue_type, description)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([$id, $user['id'] ?? null, $name, $phone, $email, $place, $issueType, $description]);
    } catch (PDOException $error) {
        if ($error->getCode() === '42S02') {
            fail(503, 'Support requests are not set up yet. Ask the site administrator to import php/schema.sql.');
        }
        if ($error->getCode() === '42S22') {
            fail(503, 'Account links for support requests are not set up yet. Import the updated php/schema.sql.');
        }
        throw $error;
    }
    respond(['ok' => true, 'id' => $id], 201);
}

if ($path === '/auth/google' && $method === 'GET') {
    if (GOOGLE_OAUTH_CLIENT_ID === '' || GOOGLE_OAUTH_CLIENT_SECRET === '') {
        redirectToLoginWithOAuthError('google_not_configured');
    }
    $accountType = (string) ($_GET['account_type'] ?? 'personal');
    if (!in_array($accountType, ['personal', 'business'], true)) {
        redirectToLoginWithOAuthError('google_account_type');
    }
    startApplicationSession();
    $state = bin2hex(random_bytes(32));
    $verifier = bin2hex(random_bytes(32));
    $_SESSION['google_oauth_state'] = $state;
    $_SESSION['google_oauth_verifier'] = $verifier;
    $_SESSION['google_oauth_account_type'] = $accountType;
    $challenge = rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '=');
    $query = http_build_query([
        'client_id' => GOOGLE_OAUTH_CLIENT_ID,
        'redirect_uri' => GOOGLE_OAUTH_REDIRECT_URI,
        'response_type' => 'code',
        'scope' => 'openid email profile',
        'state' => $state,
        'code_challenge' => $challenge,
        'code_challenge_method' => 'S256',
        'prompt' => 'select_account',
    ]);
    header('Location: https://accounts.google.com/o/oauth2/v2/auth?' . $query, true, 302);
    exit;
}

if ($path === '/auth/google/callback' && $method === 'GET') {
    if (isset($_GET['error'])) redirectToLoginWithOAuthError('google_cancelled');
    if (GOOGLE_OAUTH_CLIENT_ID === '' || GOOGLE_OAUTH_CLIENT_SECRET === '') {
        redirectToLoginWithOAuthError('google_not_configured');
    }
    startApplicationSession();
    $expectedState = $_SESSION['google_oauth_state'] ?? '';
    $verifier = $_SESSION['google_oauth_verifier'] ?? '';
    $requestedAccountType = $_SESSION['google_oauth_account_type'] ?? 'personal';
    unset($_SESSION['google_oauth_state'], $_SESSION['google_oauth_verifier'], $_SESSION['google_oauth_account_type']);
    session_write_close();
    $receivedState = (string) ($_GET['state'] ?? '');
    $code = (string) ($_GET['code'] ?? '');
    if (!is_string($expectedState) || $expectedState === '' || !hash_equals($expectedState, $receivedState)) {
        redirectToLoginWithOAuthError('google_state');
    }
    if (!is_string($verifier) || $verifier === '' || $code === '') {
        redirectToLoginWithOAuthError('google_callback');
    }
    $tokens = googleJsonRequest('https://oauth2.googleapis.com/token', [], [
        'code' => $code,
        'client_id' => GOOGLE_OAUTH_CLIENT_ID,
        'client_secret' => GOOGLE_OAUTH_CLIENT_SECRET,
        'redirect_uri' => GOOGLE_OAUTH_REDIRECT_URI,
        'grant_type' => 'authorization_code',
        'code_verifier' => $verifier,
    ]);
    $accessToken = $tokens['access_token'] ?? '';
    if (!is_string($accessToken) || $accessToken === '') redirectToLoginWithOAuthError('google_callback');
    $googleUser = googleJsonRequest('https://openidconnect.googleapis.com/v1/userinfo', [
        'Authorization: Bearer ' . $accessToken,
    ]);
    $subject = $googleUser['sub'] ?? '';
    $email = strtolower(trim((string) ($googleUser['email'] ?? '')));
    $name = trim((string) ($googleUser['name'] ?? ''));
    if (!is_string($subject) || $subject === '' || ($googleUser['email_verified'] ?? false) !== true || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        redirectToLoginWithOAuthError('google_account');
    }
    if ($name === '') $name = explode('@', $email)[0];
    $name = textSlice($name, 0, 160);

    $pdo->beginTransaction();
    $identity = $pdo->prepare('SELECT user_id FROM oauth_identities WHERE provider = ? AND provider_subject = ?');
    $identity->execute(['google', $subject]);
    $userId = $identity->fetchColumn();
    if (!$userId) {
        $byEmail = $pdo->prepare('SELECT id, email_verified FROM users WHERE email = ?');
        $byEmail->execute([$email]);
        $existing = $byEmail->fetch();
        if ($existing) {
            if (!(bool) $existing['email_verified']) {
                $pdo->rollBack();
                redirectToLoginWithOAuthError('google_account');
            }
            $userId = $existing['id'];
        } else {
            $pdo->rollBack();
            $registrationToken = googleRegistrationTicket($subject, $email, $name);
            $fragment = http_build_query([
                'google_register' => $registrationToken,
                'account_type' => $requestedAccountType,
            ], '', '&', PHP_QUERY_RFC3986);
            header('Location: ' . APP_URL . '/login#' . $fragment, true, 302);
            exit;
        }
        $pdo->prepare('INSERT INTO oauth_identities (provider, provider_subject, user_id) VALUES (?, ?, ?)')
            ->execute(['google', $subject, $userId]);
    }
    $userRoles = userRolesForAccount($pdo, (string) $userId);
    if (!in_array($requestedAccountType, ['personal', 'business'], true)) {
        $pdo->rollBack();
        redirectToLoginWithOAuthError('google_account_type');
    }
    $pdo->commit();
    $token = bin2hex(random_bytes(32));
    $pdo->prepare('INSERT INTO auth_tokens (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))')
        ->execute([hash('sha256', $token), $userId]);
    header('Location: ' . APP_URL . '/login#oauth_token=' . rawurlencode($token), true, 302);
    exit;
}

if (preg_match('#^/media/([a-f0-9-]{36})$#i', $path, $mediaMatch) && $method === 'GET') {
    $stmt = $pdo->prepare('SELECT * FROM media_files WHERE id = ?');
    $stmt->execute([strtolower($mediaMatch[1])]);
    $media = $stmt->fetch();
    if (!$media) fail(404, 'File not found.');
    $authorized = (bool) $media['is_public'];
    if (!$authorized) {
        $expires = filter_var($_GET['expires'] ?? null, FILTER_VALIDATE_INT);
        $signature = (string) ($_GET['signature'] ?? '');
        if ($expires && $expires >= time()) {
            $expected = hash_hmac('sha256', $media['id'] . '|' . $expires, mediaSigningKey());
            $authorized = hash_equals($expected, $signature);
        }
        if (!$authorized) {
            $viewer = currentUser($pdo);
            $authorized = $viewer && ($viewer['id'] === $media['owner_user_id'] || in_array('admin', $viewer['roles'], true));
        }
    }
    if (!$authorized) fail(403, 'You do not have permission to access this file.');
    $filename = __DIR__ . '/storage/media/' . basename($media['storage_name']);
    if (!is_file($filename)) fail(404, 'File not found.');
    header('Content-Type: ' . $media['mime_type']);
    header('Cache-Control: ' . ($media['is_public'] ? 'public, max-age=3600' : 'private, no-store'));
    readfile($filename);
    exit;
}

if ($path === '/auth/me' && $method === 'GET') {
    $user = currentUser($pdo);
    if (!$user) respond(['user' => null]);
    respond(['user' => [
        'id' => $user['id'],
        'name' => $user['name'],
        'email' => $user['email'],
        'username' => $user['username'],
        'roles' => $user['roles'],
    ]]);
}

if ($path === '/auth/username-availability' && $method === 'GET') {
    $username = strtolower(trim((string) ($_GET['username'] ?? '')));
    if (!preg_match('/^[a-z0-9._-]{3,30}$/', $username)) {
        fail(422, 'Choose a username with 3-30 letters, numbers, dots, underscores or hyphens.');
    }
    $existingUsername = $pdo->prepare(
        'SELECT username FROM profiles WHERE username = ?
         UNION ALL SELECT username FROM account_profiles WHERE username = ?
         UNION ALL SELECT username FROM community_profiles WHERE username = ?
         LIMIT 1'
    );
    $existingUsername->execute([$username, $username, $username]);
    respond(['available' => !$existingUsername->fetchColumn()]);
}

if ($path === '/auth/register' && $method === 'POST') {
    $body = body();
    $name = trim((string) ($body['name'] ?? ''));
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $username = strtolower(trim((string) ($body['username'] ?? '')));
    $password = (string) ($body['password'] ?? '');
    $accountType = (string) ($body['accountType'] ?? 'personal');
    if ($name === '' || $email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) fail(422, 'Enter a valid name and email.');
    if (!preg_match('/^[a-z0-9._-]{3,30}$/', $username)) fail(422, 'Choose a username with 3-30 letters, numbers, dots, underscores or hyphens.');
    if (strlen($password) < 10) fail(422, 'Password must be at least 10 characters long.');
    if (!in_array($accountType, ['personal', 'business'], true)) fail(422, 'Choose a valid account type.');
    $existing = $pdo->prepare('SELECT id FROM users WHERE email = ?');
    $existing->execute([$email]);
    if ($existing->fetch()) fail(409, 'An account with this email already exists.');
    $existingUsername = $pdo->prepare(
        'SELECT username FROM profiles WHERE username = ?
         UNION ALL SELECT username FROM account_profiles WHERE username = ?
         UNION ALL SELECT username FROM community_profiles WHERE username = ?
         LIMIT 1'
    );
    $existingUsername->execute([$username, $username, $username]);
    if ($existingUsername->fetchColumn()) fail(409, 'That username is already taken.');
    $id = uuid();
    $role = $accountType === 'business' ? 'organizer' : 'member';
    try {
        $pdo->beginTransaction();
        $insert = $pdo->prepare('INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)');
        $insert->execute([$id, $name, $email, password_hash($password, PASSWORD_DEFAULT)]);
        $pdo->prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)')->execute([$id, $role]);
        $profile = $pdo->prepare('INSERT INTO profiles (user_id, username, name, email, bio) VALUES (?, ?, ?, ?, \'\')');
        $profile->execute([$id, $username, $name, $email]);
        $pdo->commit();
    } catch (PDOException $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        if ($error->getCode() === '23000') fail(409, 'That email or username is already in use.');
        throw $error;
    }
    $token = bin2hex(random_bytes(32));
    $pdo->prepare('INSERT INTO auth_tokens (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))')
        ->execute([hash('sha256', $token), $id]);
    respond(['token' => $token, 'user' => [
        'id' => $id, 'name' => $name, 'email' => $email, 'username' => $username, 'roles' => [$role],
    ]]);
}

if ($path === '/auth/google/register' && $method === 'POST') {
    $body = body();
    $registration = verifyGoogleRegistrationTicket((string) ($body['registrationToken'] ?? ''));
    if (!$registration) fail(401, 'Google registration expired. Please continue with Google again.');
    $username = strtolower(trim((string) ($body['username'] ?? '')));
    $password = (string) ($body['password'] ?? '');
    $accountType = (string) ($body['accountType'] ?? 'personal');
    if (!preg_match('/^[a-z0-9._-]{3,30}$/', $username)) {
        fail(422, 'Choose a username with 3-30 letters, numbers, dots, underscores or hyphens.');
    }
    if (strlen($password) < 10) fail(422, 'Password must be at least 10 characters long.');
    if (!in_array($accountType, ['personal', 'business'], true)) fail(422, 'Choose a valid account type.');

    $email = strtolower($registration['email']);
    $name = $registration['name'];
    $existingEmail = $pdo->prepare('SELECT id FROM users WHERE email = ?');
    $existingEmail->execute([$email]);
    if ($existingEmail->fetch()) fail(409, 'An account with this email already exists. Continue with Google to sign in.');
    $existingUsername = $pdo->prepare(
        'SELECT username FROM profiles WHERE username = ?
         UNION ALL SELECT username FROM account_profiles WHERE username = ?
         UNION ALL SELECT username FROM community_profiles WHERE username = ?
         LIMIT 1'
    );
    $existingUsername->execute([$username, $username, $username]);
    if ($existingUsername->fetchColumn()) fail(409, 'That username is already taken.');

    $id = uuid();
    try {
        $pdo->beginTransaction();
        $pdo->prepare('INSERT INTO users (id, name, email, password_hash, email_verified) VALUES (?, ?, ?, ?, TRUE)')
            ->execute([$id, $name, $email, password_hash($password, PASSWORD_DEFAULT)]);
        $role = $accountType === 'business' ? 'organizer' : 'member';
        $pdo->prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)')->execute([$id, $role]);
        $pdo->prepare('INSERT INTO profiles (user_id, username, name, email, bio) VALUES (?, ?, ?, ?, \'\')')
            ->execute([$id, $username, $name, $email]);
        $pdo->prepare('INSERT INTO oauth_identities (provider, provider_subject, user_id) VALUES (?, ?, ?)')
            ->execute(['google', $registration['subject'], $id]);
        $pdo->commit();
    } catch (PDOException $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        if ($error->getCode() === '23000') fail(409, 'That email or username is already in use.');
        throw $error;
    }

    $token = bin2hex(random_bytes(32));
    $pdo->prepare('INSERT INTO auth_tokens (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))')
        ->execute([hash('sha256', $token), $id]);
    respond(['token' => $token, 'user' => [
        'id' => $id, 'name' => $name, 'email' => $email, 'username' => $username, 'roles' => [$role],
    ]]);
}

if ($path === '/auth/login' && $method === 'POST') {
    $body = body();
    $identifier = strtolower(trim((string) ($body['identifier'] ?? $body['email'] ?? '')));
    $password = (string) ($body['password'] ?? '');
    $statement = $pdo->prepare(
        'SELECT u.*, p.username FROM users u
         LEFT JOIN profiles p ON p.user_id = u.id
         WHERE u.email = ? OR p.username = ? LIMIT 1'
    );
    $statement->execute([$identifier, $identifier]);
    $user = $statement->fetch();
    if (!$user || !password_verify($password, $user['password_hash'])) fail(401, 'That email and password did not match an account.');
    $userRoles = userRolesForAccount($pdo, $user['id']);
    $token = bin2hex(random_bytes(32));
    $pdo->prepare('INSERT INTO auth_tokens (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))')
        ->execute([hash('sha256', $token), $user['id']]);
    respond(['token' => $token, 'user' => [
        'id' => $user['id'], 'name' => $user['name'], 'email' => $user['email'], 'username' => $user['username'], 'roles' => $userRoles,
    ]]);
}

if ($path === '/auth/admin-key' && $method === 'POST') {
    if (ADMIN_LOGIN_KEY === '') fail(503, 'Admin key sign-in is not configured.');
    $adminKey = body()['key'] ?? null;
    if (!is_string($adminKey) || strlen($adminKey) < 15 || !hash_equals(ADMIN_LOGIN_KEY, $adminKey)) {
        fail(401, 'The administrator key is invalid.');
    }

    $admins = $pdo->query(
        "SELECT u.id, u.name, u.email FROM users u
         JOIN user_roles r ON r.user_id = u.id
         WHERE r.role = 'admin' ORDER BY u.id LIMIT 2"
    )->fetchAll();
    if (count($admins) !== 1) {
        fail(503, 'Admin key sign-in requires exactly one account with the admin role.');
    }
    $user = $admins[0];
    $userRoles = userRolesForAccount($pdo, $user['id']);
    $token = bin2hex(random_bytes(32));
    $pdo->prepare('INSERT INTO auth_tokens (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))')
        ->execute([hash('sha256', $token), $user['id']]);
    respond(['token' => $token, 'user' => [
        'id' => $user['id'], 'name' => $user['name'], 'email' => $user['email'], 'roles' => $userRoles,
    ]]);
}

if ($path === '/auth/logout' && $method === 'POST') {
    $token = bearerToken();
    if ($token) $pdo->prepare('DELETE FROM auth_tokens WHERE token_hash = ?')->execute([hash('sha256', $token)]);
    respond(['ok' => true]);
}

if ($path === '/auth/password-reset/request' && $method === 'POST') {
    $email = strtolower(trim((string) (body()['email'] ?? '')));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail(422, 'Enter a valid email address.');
    $stmt = $pdo->prepare('SELECT id FROM users WHERE email = ?');
    $stmt->execute([$email]);
    $user = $stmt->fetch();
    if ($user) {
        $token = bin2hex(random_bytes(32));
        $pdo->prepare('DELETE FROM password_reset_tokens WHERE user_id = ?')->execute([$user['id']]);
        $pdo->prepare('INSERT INTO password_reset_tokens (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))')
            ->execute([hash('sha256', $token), $user['id']]);
        $link = APP_URL . '/reset-password?token=' . rawurlencode($token);
        if (!sendAppMail($email, 'Reset your SAC Community password', "Choose a new password using this link:\n\n" . $link)) {
            fail(503, 'Password reset email could not be sent. Check the SMTP configuration on the PHP server.');
        }
    }
    respond(['ok' => true, 'message' => 'If that email is registered, a password reset link has been sent.']);
}

if ($path === '/auth/password-reset/confirm' && $method === 'POST') {
    $input = body();
    $token = (string) ($input['token'] ?? '');
    $password = (string) ($input['password'] ?? '');
    if ($token === '') fail(400, 'Open the password reset link from your email again.');
    if (strlen($password) < 10) fail(422, 'Password must be at least 10 characters long.');
    $hash = hash('sha256', $token);
    $stmt = $pdo->prepare('SELECT user_id FROM password_reset_tokens WHERE token_hash = ? AND expires_at > NOW() AND used_at IS NULL');
    $stmt->execute([$hash]);
    $reset = $stmt->fetch();
    if (!$reset) fail(400, 'This password reset link has expired or was already used.');
    $pdo->beginTransaction();
    $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([password_hash($password, PASSWORD_DEFAULT), $reset['user_id']]);
    $pdo->prepare('DELETE FROM auth_tokens WHERE user_id = ?')->execute([$reset['user_id']]);
    $pdo->prepare('DELETE FROM password_reset_tokens WHERE user_id = ?')->execute([$reset['user_id']]);
    $pdo->commit();
    respond(['ok' => true]);
}

if ($path === '/auth/password/change' && $method === 'POST') {
    $user = requireUser($pdo);
    $input = body();
    $currentPassword = (string) ($input['currentPassword'] ?? '');
    $newPassword = (string) ($input['newPassword'] ?? '');
    if (strlen($newPassword) < 10) fail(422, 'Enter your current password and a new password of at least 10 characters.');
    $stmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = ?');
    $stmt->execute([$user['id']]);
    $stored = $stmt->fetchColumn();
    if (!$stored || !password_verify($currentPassword, $stored)) fail(401, 'Your current password is incorrect.');
    if ($currentPassword === $newPassword) fail(422, 'Choose a password you have not used before.');
    $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([password_hash($newPassword, PASSWORD_DEFAULT), $user['id']]);
    respond(['ok' => true]);
}

if ($path === '/auth/password-reset' && $method === 'POST') {
    $user = requireUser($pdo);
    $body = body();
    $password = (string) ($body['password'] ?? '');
    if (strlen($password) < 10) fail(422, 'Password must be at least 10 characters long.');
    $statement = $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?');
    $statement->execute([password_hash($password, PASSWORD_DEFAULT), $user['id']]);
    respond(['ok' => true]);
}

if ($path === '/sac/admin/events' && $method === 'GET') {
    requireRole($pdo, 'admin');
    $rows = $pdo->query("SELECT * FROM event_listings WHERE status IN ('pending_review','needs_changes','published','cancelled') ORDER BY updated_at DESC LIMIT 500")->fetchAll();
    $order = ['pending_review' => 0, 'needs_changes' => 1, 'published' => 2, 'cancelled' => 3];
    usort($rows, fn(array $a, array $b): int => ($order[$a['status']] ?? 9) <=> ($order[$b['status']] ?? 9));
    $items = [];
    foreach ($rows as $row) {
        $item = listingRow($pdo, $row);
        $owner = $pdo->prepare('SELECT name, email FROM users WHERE id = ?');
        $owner->execute([$row['owner_user_id']]);
        $profile = $owner->fetch() ?: ['name' => '', 'email' => ''];
        $item['ownerName'] = $profile['name'];
        $item['ownerEmail'] = $profile['email'];
        $items[] = $item;
    }
    respond(['items' => $items]);
}

if ($path === '/sac/admin/support-requests' && $method === 'GET') {
    requireRole($pdo, 'admin');
    $rows = $pdo->query(
        'SELECT s.id, COALESCE(ap.username, p.username) AS username,
                s.name, s.phone, s.email, s.place, s.issue_type,
                s.description, s.status, s.created_at
         FROM support_requests s
         LEFT JOIN account_profiles ap ON ap.user_id = s.user_id
         LEFT JOIN profiles p ON p.user_id = s.user_id
         ORDER BY s.created_at DESC LIMIT 500'
    )->fetchAll();
    respond(['items' => array_map(static fn(array $row): array => [
        'id' => $row['id'],
        'userId' => $row['username'],
        'name' => $row['name'],
        'phone' => $row['phone'],
        'email' => $row['email'],
        'place' => $row['place'],
        'issueType' => $row['issue_type'],
        'description' => $row['description'],
        'status' => $row['status'],
        'createdAt' => $row['created_at'],
    ], $rows)]);
}

if (preg_match('#^/sac/admin/support-requests/([a-f0-9-]{36})/status$#i', $path, $supportMatch) && $method === 'PATCH') {
    $actor = requireRole($pdo, 'admin');
    $status = body()['status'] ?? null;
    if (!is_string($status) || !in_array($status, ['new', 'in_progress', 'resolved'], true)) {
        fail(422, 'Choose a valid support request status.');
    }
    $id = strtolower($supportMatch[1]);
    $check = $pdo->prepare('SELECT id FROM support_requests WHERE id = ?');
    $check->execute([$id]);
    if (!$check->fetch()) fail(404, 'Support request not found.');
    $pdo->prepare('UPDATE support_requests SET status = ? WHERE id = ?')->execute([$status, $id]);
    audit($pdo, $actor, 'support.request.status_changed', 'support_request', $id, ['status' => $status]);
    respond(['ok' => true, 'status' => $status]);
}

if (preg_match('#^/sac/admin/events/([a-f0-9-]{36})/organizer-verification$#i', $path, $adminMatch) && $method === 'POST') {
    $actor = requireRole($pdo, 'admin');
    $body = body();
    if (!is_bool($body['verified'] ?? null)) fail(422, 'Choose whether the organizer should be verified.');
    $stmt = $pdo->prepare('SELECT owner_user_id, values_json FROM event_listings WHERE id = ?');
    $stmt->execute([strtolower($adminMatch[1])]);
    $listing = $stmt->fetch();
    if (!$listing) fail(404, 'Event listing not found.');
    if ($body['verified']) {
        $pdo->prepare("INSERT IGNORE INTO user_roles (user_id, role) VALUES (?, 'verified_organizer')")->execute([$listing['owner_user_id']]);
    } else {
        $pdo->prepare("DELETE FROM user_roles WHERE user_id = ? AND role = 'verified_organizer'")->execute([$listing['owner_user_id']]);
    }
    $values = decodeJson($listing['values_json']);
    audit($pdo, $actor, $body['verified'] ? 'sac.organizer.verified' : 'sac.organizer.verification_revoked', 'user', $listing['owner_user_id'], [
        'eventListingId' => strtolower($adminMatch[1]), 'eventName' => $values['eventName'] ?? 'Untitled event',
    ]);
    respond(['ok' => true, 'verifiedOrganizer' => $body['verified']]);
}

if (preg_match('#^/sac/admin/events/([a-f0-9-]{36})/status$#i', $path, $adminMatch) && $method === 'POST') {
    $actor = requireRole($pdo, 'admin');
    $body = body();
    $status = (string) ($body['status'] ?? '');
    if (!in_array($status, ['published', 'needs_changes', 'cancelled'], true)) fail(422, 'Choose a valid moderation status.');
    $note = trim((string) ($body['reviewNote'] ?? ''));
    if (strlen($note) > 1000 || ($status === 'needs_changes' && $note === '')) fail(422, 'Add a review note of no more than 1000 characters when requesting changes.');
    $stmt = $pdo->prepare('SELECT * FROM event_listings WHERE id = ?');
    $stmt->execute([strtolower($adminMatch[1])]);
    $listing = $stmt->fetch();
    if (!$listing) fail(404, 'Event listing not found.');
    if (in_array($listing['status'], ['draft', 'cancelled'], true)) fail(409, 'This event listing cannot be moderated.');
    if ($status === 'published' && !in_array($listing['status'], ['pending_review', 'needs_changes'], true)) fail(409, 'Only events awaiting review or changes can be published.');
    $snapshot = $status === 'published'
        ? json_encode(['values' => decodeJson($listing['values_json']), 'paid' => (bool) $listing['paid']])
        : null;
    $pdo->prepare('UPDATE event_listings SET status = ?, review_note = ?, published_snapshot_json = ? WHERE id = ?')
        ->execute([$status, $status === 'needs_changes' ? $note : '', $snapshot, strtolower($adminMatch[1])]);
    if ($status === 'published') registerEventReference($pdo, 'submitted-' . strtolower($adminMatch[1]));
    $values = decodeJson($listing['values_json']);
    audit($pdo, $actor, 'sac.event.' . $status, 'event_listing', strtolower($adminMatch[1]), [
        'eventName' => $values['eventName'] ?? 'Untitled event', 'from' => $listing['status'], 'to' => $status,
        'reviewNote' => $status === 'needs_changes' ? $note : '',
    ]);
    respond(['ok' => true, 'status' => $status]);
}

if ($path === '/sac/events/mine' && $method === 'GET') {
    $user = requireBusinessAccount($pdo);
    $stmt = $pdo->prepare('SELECT * FROM event_listings WHERE owner_user_id = ? ORDER BY updated_at DESC LIMIT 200');
    $stmt->execute([$user['id']]);
    respond(['items' => array_map(fn(array $row): array => listingRow($pdo, $row), $stmt->fetchAll())]);
}

if ($path === '/sac/events/analytics' && $method === 'GET') {
    $user = requireBusinessAccount($pdo);
    $stmt = $pdo->prepare('SELECT id, status, values_json FROM event_listings WHERE owner_user_id = ? ORDER BY updated_at DESC LIMIT 200');
    $stmt->execute([$user['id']]);
    $items = [];
    foreach ($stmt->fetchAll() as $row) {
        $slug = 'submitted-' . $row['id'];
        $stats = $pdo->prepare(
            "SELECT COUNT(*) AS registrations, COALESCE(SUM(quantity), 0) AS tickets,
             SUM(status = 'pending') AS pending, SUM(status = 'confirmed') AS confirmed,
             SUM(status = 'cancelled') AS cancelled FROM sac_bookings WHERE event_slug = ?"
        );
        $stats->execute([$slug]);
        $stat = $stats->fetch();
        $values = decodeJson($row['values_json']);
        $items[] = [
            'id' => $row['id'], 'eventName' => $values['eventName'] ?? 'Untitled event', 'status' => $row['status'],
            'registrations' => (int) $stat['registrations'], 'tickets' => (int) $stat['tickets'],
            'pending' => (int) $stat['pending'], 'confirmed' => (int) $stat['confirmed'], 'cancelled' => (int) $stat['cancelled'],
        ];
    }
    respond(['items' => $items]);
}

if ($path === '/sac/events' && $method === 'POST') {
    $user = requireBusinessAccount($pdo);
    $input = body();
    $id = isset($input['id']) && preg_match('/^[a-f0-9-]{36}$/i', (string) $input['id']) ? strtolower($input['id']) : uuid();
    $paid = ($input['paid'] ?? false) === true || ($input['paid'] ?? '') === 'paid';
    $requestedStatus = (string) ($input['status'] ?? 'draft');
    if (!in_array($requestedStatus, ['draft', 'pending_review', 'published'], true)) fail(422, 'Choose a valid event status.');
    $existingStmt = $pdo->prepare('SELECT * FROM event_listings WHERE id = ?');
    $existingStmt->execute([$id]);
    $existing = $existingStmt->fetch();
    if ($existing && $existing['owner_user_id'] !== $user['id']) fail(404, 'Event listing not found.');
    $values = validateListingValues(is_array($input['values'] ?? null) ? $input['values'] : [], $requestedStatus !== 'draft', $paid);
    $status = $requestedStatus;
    $publishedSnapshot = $existing ? $existing['published_snapshot_json'] : null;
    if ($existing && in_array($existing['status'], ['published', 'cancelled'], true)) {
        $status = $existing['status'];
    }
    if ($status === 'published' && $requestedStatus === 'published') {
        $publishedSnapshot = json_encode(['values' => $values, 'paid' => $paid]);
    }
    $imageIds = $existing ? decodeJson($existing['image_media_ids_json']) : [];
    if (isset($input['imageDataUrls'])) {
        if (!is_array($input['imageDataUrls']) || count($input['imageDataUrls']) > 6) fail(422, 'Choose no more than six event images.');
        $imageIds = [];
        foreach ($input['imageDataUrls'] as $image) {
            if (!is_string($image)) fail(415, 'Choose a JPEG, PNG, or WebP image.');
            if (str_starts_with($image, 'data:image/')) {
                $imageIds[] = saveImage($pdo, $image, 'event', $user['id'], true)['id'];
                continue;
            }
            $mediaId = mediaIdFromUrl($image);
            if ($mediaId === null) fail(422, 'An event image is invalid.');
            $media = $pdo->prepare("SELECT id FROM media_files WHERE id = ? AND owner_user_id = ? AND purpose = 'event' AND is_public = 1");
            $media->execute([$mediaId, $user['id']]);
            $found = $media->fetch();
            if (!$found) fail(422, 'An event image is no longer available. Upload it again.');
            $imageIds[] = $found['id'];
        }
    }
    $pdo->prepare(
        'INSERT INTO event_listings (id, owner_user_id, status, paid, values_json, image_media_ids_json, published_snapshot_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status), paid = VALUES(paid), values_json = VALUES(values_json),
         image_media_ids_json = VALUES(image_media_ids_json), published_snapshot_json = VALUES(published_snapshot_json),
         review_note = \'\', updated_at = CURRENT_TIMESTAMP'
    )->execute([$id, $user['id'], $status, $paid ? 1 : 0, json_encode($values), json_encode($imageIds), $publishedSnapshot]);
    if ($status === 'published') registerEventReference($pdo, 'submitted-' . $id);
    $result = $pdo->prepare('SELECT * FROM event_listings WHERE id = ?');
    $result->execute([$id]);
    respond(['item' => listingRow($pdo, $result->fetch())]);
}

if (preg_match('#^/sac/events/([a-f0-9-]{36})$#i', $path, $listingMatch) && $method === 'DELETE') {
    $user = requireBusinessAccount($pdo);
    $id = strtolower($listingMatch[1]);
    $stmt = $pdo->prepare('SELECT id FROM event_listings WHERE id = ? AND owner_user_id = ?');
    $stmt->execute([$id, $user['id']]);
    if (!$stmt->fetch()) fail(404, 'Event listing not found.');
    $slug = 'submitted-' . $id;
    $bookings = $pdo->prepare('SELECT COUNT(*) FROM sac_bookings WHERE event_slug = ?');
    $bookings->execute([$slug]);
    if ((int) $bookings->fetchColumn() > 0) fail(409, 'This event has booking history and cannot be deleted. Cancel it instead to preserve its records.');
    $pdo->beginTransaction();
    $pdo->prepare('DELETE FROM sac_saved_events WHERE event_slug = ?')->execute([$slug]);
    $pdo->prepare('DELETE FROM sac_event_likes WHERE event_slug = ?')->execute([$slug]);
    $pdo->prepare('DELETE FROM sac_event_references WHERE event_slug = ?')->execute([$slug]);
    $pdo->prepare('DELETE FROM event_listings WHERE id = ? AND owner_user_id = ?')->execute([$id, $user['id']]);
    $pdo->commit();
    respond(['ok' => true]);
}

if (preg_match('#^/sac/events/([a-f0-9-]{36})/status$#i', $path, $listingMatch) && $method === 'POST') {
    $user = requireBusinessAccount($pdo);
    if ((body()['status'] ?? '') !== 'cancelled') fail(422, 'This status change is not allowed.');
    $stmt = $pdo->prepare("UPDATE event_listings SET status = 'cancelled', published_snapshot_json = NULL WHERE id = ? AND owner_user_id = ?");
    $stmt->execute([strtolower($listingMatch[1]), $user['id']]);
    if (!$stmt->rowCount()) fail(404, 'Event listing not found.');
    respond(['ok' => true]);
}

if ($path === '/sac/events/duplicate' && $method === 'POST') {
    $user = requireBusinessAccount($pdo);
    $sourceId = (string) (body()['id'] ?? '');
    $stmt = $pdo->prepare('SELECT * FROM event_listings WHERE id = ? AND owner_user_id = ?');
    $stmt->execute([$sourceId, $user['id']]);
    $source = $stmt->fetch();
    if (!$source) fail(404, 'Event listing not found.');
    $id = uuid();
    $pdo->prepare('INSERT INTO event_listings (id, owner_user_id, status, paid, values_json, image_media_ids_json) VALUES (?, ?, \'draft\', ?, ?, ?)')
        ->execute([$id, $user['id'], $source['paid'], $source['values_json'], $source['image_media_ids_json']]);
    $stmt = $pdo->prepare('SELECT * FROM event_listings WHERE id = ?');
    $stmt->execute([$id]);
    respond(['item' => listingRow($pdo, $stmt->fetch())]);
}

if ($path === '/sac/events' && $method === 'GET') {
    $rows = $pdo->query("SELECT * FROM event_listings WHERE status = 'published' OR (published_snapshot_json IS NOT NULL AND status IN ('draft','pending_review','needs_changes')) ORDER BY updated_at DESC LIMIT 200")->fetchAll();
    $items = array_map(fn(array $row): array => listingRow($pdo, $row, true), $rows);
    $seedEvents = $pdo->query("SELECT slug, name, category, city, state, venue, price, payload_json, created_at FROM sac_events WHERE status = 'published' ORDER BY created_at DESC LIMIT 200")->fetchAll();
    foreach ($seedEvents as $event) {
        $payload = decodeJson($event['payload_json']);
        $price = (float) $event['price'];
        $items[] = [
            'id' => $event['slug'],
            'slug' => $event['slug'],
            'values' => array_merge($payload, [
                'eventName' => $event['name'],
                'domain' => $event['category'],
                'city' => $event['city'],
                'state' => $event['state'],
                'venue' => $event['venue'],
                'ticketPrice' => $price > 0 ? (string) $price : '',
                'generalTicketPrice' => $price > 0 ? (string) $price : '',
                'organizerName' => $payload['organizerName'] ?? 'SAC Community',
                'description' => $payload['description'] ?? '',
                'mode' => $payload['mode'] ?? 'Offline',
            ]),
            'paid' => $price > 0,
            'savedAt' => $event['created_at'],
            'status' => 'published',
        ];
    }
    respond(['items' => $items]);
}

if ($path === '/sac/search' && $method === 'GET') {
    $rawQuery = $_GET['q'] ?? '';
    if (!is_string($rawQuery)) fail(422, 'Enter a valid search query.');
    $query = trim($rawQuery);
    if (strlen($query) > 120) fail(422, 'Search queries must be 120 characters or fewer.');
    if (strlen($query) < 2) respond(['users' => [], 'events' => []]);

    $usersStatement = $pdo->prepare(
        "SELECT u.id, u.name, COALESCE(ap.username, p.username) AS username
         FROM users u
         LEFT JOIN account_profiles ap ON ap.user_id = u.id
         LEFT JOIN profiles p ON p.user_id = u.id
         WHERE (
             LOCATE(LOWER(?), LOWER(u.id)) > 0
             OR LOCATE(LOWER(?), LOWER(u.name)) > 0
             OR LOCATE(LOWER(?), LOWER(COALESCE(ap.username, p.username, ''))) > 0
         )
         AND (
             LOWER(u.id) = LOWER(?)
             OR EXISTS (
                 SELECT 1 FROM user_roles r
                 WHERE r.user_id = u.id AND r.role IN ('organizer', 'verified_organizer')
             )
             OR EXISTS (
                 SELECT 1 FROM event_listings el
                 WHERE el.owner_user_id = u.id AND el.status = 'published'
             )
             OR EXISTS (
                 SELECT 1 FROM sac_events se
                 WHERE se.owner_user_id = u.id AND se.status = 'published'
             )
         )
         ORDER BY CASE
             WHEN LOWER(u.id) = LOWER(?) THEN 0
             WHEN LOWER(COALESCE(ap.username, p.username, '')) = LOWER(?) THEN 1
             ELSE 2
         END, u.name
         LIMIT 6"
    );
    $usersStatement->execute([$query, $query, $query, $query, $query, $query]);
    $users = array_map(
        fn(array $row): array => [
            'id' => $row['id'],
            'name' => $row['name'],
            'username' => $row['username'],
        ],
        $usersStatement->fetchAll()
    );

    $listingStatement = $pdo->prepare(
        "SELECT CONCAT('submitted-', id) AS slug,
                JSON_UNQUOTE(JSON_EXTRACT(values_json, '$.eventName')) AS name,
                JSON_UNQUOTE(JSON_EXTRACT(values_json, '$.city')) AS city
         FROM event_listings
         WHERE status = 'published'
           AND LOCATE(LOWER(?), LOWER(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(values_json, '$.eventName')), ''))) > 0
         ORDER BY updated_at DESC
         LIMIT 6"
    );
    $listingStatement->execute([$query]);
    $listingEvents = $listingStatement->fetchAll();

    $seedStatement = $pdo->prepare(
        "SELECT slug, name, city
         FROM sac_events
         WHERE status = 'published' AND LOCATE(LOWER(?), LOWER(name)) > 0
         ORDER BY created_at DESC
         LIMIT 6"
    );
    $seedStatement->execute([$query]);
    $seedEvents = $seedStatement->fetchAll();
    $events = array_map(
        fn(array $row): array => [
            'slug' => $row['slug'],
            'name' => $row['name'],
            'city' => $row['city'] ?? '',
        ],
        array_merge($listingEvents, $seedEvents)
    );

    respond(['users' => $users, 'events' => $events]);
}

if (preg_match('#^/sac/users/([a-f0-9-]{36})/profile$#i', $path, $profileMatch) && $method === 'GET') {
    $userId = strtolower($profileMatch[1]);
    $statement = $pdo->prepare(
        "SELECT u.id, u.name, COALESCE(ap.username, p.username) AS username,
         COALESCE(ap.bio, '') AS bio, COALESCE(ap.location, '') AS location, ap.photo_media_id,
         EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = 'verified_organizer') AS verified_organizer
         FROM users u
         LEFT JOIN account_profiles ap ON ap.user_id = u.id
         LEFT JOIN profiles p ON p.user_id = u.id
         WHERE u.id = ?"
    );
    $statement->execute([$userId]);
    $profile = $statement->fetch();
    if (!$profile) fail(404, 'Organizer profile not found.');
    $followCounts = profileFollowCounts($pdo, $userId, [$profile['username']]);

    $eventsQuery = $pdo->prepare(
        "SELECT * FROM event_listings
         WHERE owner_user_id = ?
         AND status = 'published'
         ORDER BY updated_at DESC"
    );
    $eventsQuery->execute([$userId]);
    $items = array_map(fn(array $row): array => listingRow($pdo, $row, true), $eventsQuery->fetchAll());
    respond([
        'profile' => array_merge([
            'id' => $profile['id'],
            'name' => $profile['name'],
            'username' => $profile['username'],
            'bio' => $profile['bio'],
            'location' => $profile['location'],
            'photo' => $profile['photo_media_id'] ? signedMediaUrl($profile['photo_media_id']) : null,
            'verifiedOrganizer' => (bool) $profile['verified_organizer'],
        ], $followCounts),
        'items' => $items,
    ]);
}

if (preg_match('#^/sac/events/([a-z0-9-]+)/likes$#', $path, $m) && in_array($method, ['GET', 'PUT', 'DELETE'], true)) {
    $slug = $m[1];
    if (!eventExists($pdo, $slug)) fail(404, 'Event not found.');
    $count = $pdo->prepare('SELECT COUNT(*) AS count FROM sac_event_likes WHERE event_slug = ?');
    $count->execute([$slug]);
    $liked = false;
    $user = currentUser($pdo);
    if ($user) {
        $check = $pdo->prepare('SELECT 1 FROM sac_event_likes WHERE user_id = ? AND event_slug = ?');
        $check->execute([$user['id'], $slug]);
        $liked = (bool) $check->fetch();
        if ($method === 'PUT') {
            registerEventReference($pdo, $slug);
            $pdo->prepare('INSERT IGNORE INTO sac_event_likes (user_id, event_slug) VALUES (?, ?)')->execute([$user['id'], $slug]);
            $liked = true;
        } elseif ($method === 'DELETE') {
            $pdo->prepare('DELETE FROM sac_event_likes WHERE user_id = ? AND event_slug = ?')->execute([$user['id'], $slug]);
            $liked = false;
        }
    } elseif ($method !== 'GET') {
        fail(401, 'Please sign in to continue.');
    }
    $count->execute([$slug]);
    respond(['liked' => $liked, 'count' => (int) $count->fetch()['count']]);
}

if ($path === '/sac/saved' && $method === 'GET') {
    $user = requireUser($pdo);
    $statement = $pdo->prepare('SELECT event_slug FROM sac_saved_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 500');
    $statement->execute([$user['id']]);
    respond(['items' => array_column($statement->fetchAll(), 'event_slug')]);
}

if (preg_match('#^/sac/saved/([a-z0-9-]+)$#', $path, $m) && in_array($method, ['PUT', 'DELETE'], true)) {
    $user = requireUser($pdo);
    if ($method === 'PUT') {
        if (!eventExists($pdo, $m[1])) fail(404, 'Event not found.');
        registerEventReference($pdo, $m[1]);
        $pdo->prepare('INSERT IGNORE INTO sac_saved_events (user_id, event_slug) VALUES (?, ?)')->execute([$user['id'], $m[1]]);
    } else {
        $pdo->prepare('DELETE FROM sac_saved_events WHERE user_id = ? AND event_slug = ?')->execute([$user['id'], $m[1]]);
    }
    respond(['ok' => true]);
}

if ($path === '/sac/follows' && $method === 'GET') {
    $user = requireUser($pdo);
    $stmt = $pdo->prepare('SELECT target_handle FROM sac_follows WHERE user_id = ? ORDER BY created_at DESC LIMIT 500');
    $stmt->execute([$user['id']]);
    $followCounts = profileFollowCounts($pdo, $user['id'], [$user['username'] ?? null]);
    respond(array_merge(['items' => array_column($stmt->fetchAll(), 'target_handle')], $followCounts));
}

if ($path === '/sac/follows/people' && $method === 'GET') {
    $user = requireUser($pdo);
    $aliases = $pdo->prepare(
        'SELECT username FROM account_profiles WHERE user_id = ?
         UNION SELECT username FROM profiles WHERE user_id = ?
         UNION SELECT username FROM community_profiles WHERE user_id = ?'
    );
    $aliases->execute([$user['id'], $user['id'], $user['id']]);
    $handles = array_values(array_unique(array_filter(array_map(
        static fn($handle): string => strtolower((string) $handle),
        array_merge([$user['id']], array_column($aliases->fetchAll(), 'username')),
    ), static fn(string $handle): bool => $handle !== '')));
    $placeholders = implode(', ', array_fill(0, count($handles), '?'));

    $connected = $pdo->prepare(
        "SELECT follower.id, follower.name,
                COALESCE(ap.username, p.username, cp.username, SUBSTRING_INDEX(follower.email, CHAR(64), 1)) AS username,
                COALESCE(ap.photo_media_id, p.photo_media_id, cp.photo_media_id) AS photoMediaId,
                MAX(f.created_at) AS followedAt
         FROM sac_follows f
         JOIN users follower ON follower.id = f.user_id
         LEFT JOIN account_profiles ap ON ap.user_id = follower.id
         LEFT JOIN profiles p ON p.user_id = follower.id
         LEFT JOIN community_profiles cp ON cp.user_id = follower.id
         WHERE LOWER(f.target_handle) IN ($placeholders) AND follower.id <> ?
         GROUP BY follower.id, follower.name, follower.email, ap.username, p.username, cp.username,
                  ap.photo_media_id, p.photo_media_id, cp.photo_media_id
         ORDER BY followedAt DESC
         LIMIT 500"
    );
    $connected->execute(array_merge($handles, [$user['id']]));

    $connect = $pdo->prepare(
        "SELECT target.id, target.name,
                COALESCE(ap.username, p.username, cp.username, SUBSTRING_INDEX(target.email, CHAR(64), 1)) AS username,
                COALESCE(ap.photo_media_id, p.photo_media_id, cp.photo_media_id) AS photoMediaId,
                MAX(f.created_at) AS followedAt
         FROM sac_follows f
         JOIN users target ON (
             LOWER(f.target_handle) = LOWER(target.id)
             OR EXISTS (SELECT 1 FROM account_profiles ap2 WHERE ap2.user_id = target.id AND LOWER(ap2.username) = LOWER(f.target_handle))
             OR EXISTS (SELECT 1 FROM profiles p2 WHERE p2.user_id = target.id AND LOWER(p2.username) = LOWER(f.target_handle))
             OR EXISTS (SELECT 1 FROM community_profiles cp2 WHERE cp2.user_id = target.id AND LOWER(cp2.username) = LOWER(f.target_handle))
         )
         LEFT JOIN account_profiles ap ON ap.user_id = target.id
         LEFT JOIN profiles p ON p.user_id = target.id
         LEFT JOIN community_profiles cp ON cp.user_id = target.id
         WHERE f.user_id = ? AND target.id <> ?
         GROUP BY target.id, target.name, target.email, ap.username, p.username, cp.username,
                  ap.photo_media_id, p.photo_media_id, cp.photo_media_id
         ORDER BY followedAt DESC
         LIMIT 500"
    );
    $connect->execute([$user['id'], $user['id']]);

    $formatPerson = static fn(array $person): array => [
        'id' => (string) $person['id'],
        'name' => (string) $person['name'],
        'username' => (string) $person['username'],
        'photo' => $person['photoMediaId'] ? signedMediaUrl((string) $person['photoMediaId']) : null,
    ];
    respond([
        'connected' => array_map($formatPerson, $connected->fetchAll()),
        'connect' => array_map($formatPerson, $connect->fetchAll()),
    ]);
}

if ($path === '/sac/notifications' && $method === 'GET') {
    $user = requireUser($pdo);
    requireNotificationsTable($pdo);
    $statement = $pdo->prepare(
        'SELECT n.id, n.type, n.created_at AS createdAt, n.read_at AS readAt,
                actor.id AS actorId,
                actor.name AS actorName,
                COALESCE(ap.username, p.username, cp.username, SUBSTRING_INDEX(actor.email, CHAR(64), 1)) AS actorUsername
         FROM sac_notifications n
         JOIN users actor ON actor.id = n.actor_user_id
         LEFT JOIN account_profiles ap ON ap.user_id = actor.id
         LEFT JOIN profiles p ON p.user_id = actor.id
         LEFT JOIN community_profiles cp ON cp.user_id = actor.id
         WHERE n.recipient_user_id = ?
         ORDER BY n.created_at DESC
         LIMIT 50'
    );
    $statement->execute([$user['id']]);
    $items = $statement->fetchAll();
    $unread = $pdo->prepare('SELECT COUNT(*) FROM sac_notifications WHERE recipient_user_id = ? AND read_at IS NULL');
    $unread->execute([$user['id']]);
    respond(['items' => $items, 'unreadCount' => (int) $unread->fetchColumn()]);
}

if ($path === '/sac/notifications/read' && $method === 'PUT') {
    $user = requireUser($pdo);
    requireNotificationsTable($pdo);
    $pdo->prepare(
        'UPDATE sac_notifications SET read_at = CURRENT_TIMESTAMP
         WHERE recipient_user_id = ? AND read_at IS NULL'
    )->execute([$user['id']]);
    respond(['ok' => true]);
}

if (preg_match('#^/sac/follows/([a-zA-Z0-9._-]{1,120})$#', $path, $followMatch) && in_array($method, ['PUT', 'DELETE'], true)) {
    $user = requireUser($pdo);
    $handle = strtolower($followMatch[1]);
    if ($handle === 'you') fail(422, 'You cannot follow your own profile.');
    $notificationsAvailable = notificationsTableExists($pdo);
    if ($method === 'PUT') {
        $targetUserId = followTargetUserId($pdo, $handle);
        if ($targetUserId === $user['id']) fail(422, 'You cannot connect to your own profile.');
        $pdo->beginTransaction();
        try {
            $insert = $pdo->prepare('INSERT IGNORE INTO sac_follows (user_id, target_handle) VALUES (?, ?)');
            $insert->execute([$user['id'], $handle]);
            if ($insert->rowCount() > 0 && $targetUserId !== null && $notificationsAvailable) {
                $pdo->prepare(
                    "INSERT INTO sac_notifications (id, recipient_user_id, actor_user_id, type)
                     VALUES (?, ?, ?, 'connect')"
                )->execute([uuid(), $targetUserId, $user['id']]);
            }
            $pdo->commit();
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $error;
        }
    } else {
        $pdo->prepare('DELETE FROM sac_follows WHERE user_id = ? AND target_handle = ?')->execute([$user['id'], $handle]);
    }
    $targetUserId = followTargetUserId($pdo, $handle);
    if ($targetUserId !== null) {
        $targetCounts = profileFollowCounts($pdo, $targetUserId, [$handle]);
    } else {
        $followersCountQuery = $pdo->prepare('SELECT COUNT(DISTINCT user_id) FROM sac_follows WHERE LOWER(target_handle) = ?');
        $followersCountQuery->execute([$handle]);
        $unknownFollowersCount = (int) $followersCountQuery->fetchColumn();
        $targetCounts = [
            'followersCount' => $unknownFollowersCount,
            'followingCount' => 0,
            'connectionsCount' => 0,
            'connectedCount' => $unknownFollowersCount,
            'connectCount' => 0,
        ];
    }
    $currentUserCounts = profileFollowCounts($pdo, $user['id'], [$user['username'] ?? null]);
    respond(array_merge(
        ['ok' => true, 'notificationsAvailable' => $notificationsAvailable],
        $targetCounts,
        ['currentUserCounts' => $currentUserCounts],
    ));
}

if ($path === '/sac/profile' && $method === 'GET') {
    $user = requireUser($pdo);
    $stmt = $pdo->prepare('SELECT username, profile_json FROM community_profiles WHERE user_id = ?');
    $stmt->execute([$user['id']]);
    $row = $stmt->fetch();
    $profile = $row ? array_merge(decodeJson($row['profile_json']), ['username' => $row['username']]) : null;
    respond(['profile' => $profile]);
}

if ($path === '/sac/profiles' && $method === 'GET') {
    $rows = $pdo->query('SELECT username, profile_json FROM community_profiles ORDER BY username LIMIT 200')->fetchAll();
    respond(['items' => array_map(fn(array $row): array => array_merge(decodeJson($row['profile_json']), ['username' => $row['username']]), $rows)]);
}

if (preg_match('#^/sac/profile/([a-z0-9._-]{1,40})$#i', $path, $profileMatch) && $method === 'GET') {
    $stmt = $pdo->prepare('SELECT user_id, username, profile_json FROM community_profiles WHERE username = ?');
    $stmt->execute([strtolower($profileMatch[1])]);
    $row = $stmt->fetch();
    if (!$row) respond(['profile' => null]);
    $followCounts = profileFollowCounts($pdo, $row['user_id'], [$row['username']]);
    respond(['profile' => array_merge(decodeJson($row['profile_json']), ['username' => $row['username']], $followCounts)]);
}

if ($path === '/sac/profile' && $method === 'PUT') {
    $user = requireUser($pdo);
    $input = body();
    $name = trim((string) ($input['name'] ?? ''));
    $type = (string) ($input['type'] ?? '');
    $domain = trim((string) ($input['domain'] ?? ''));
    $types = ['Athlete', 'Artist / Performer', 'Gamer', 'Club / Team', 'College', 'Organizer', 'Other'];
    if ($name === '' || textLength($name) > 80 || $domain === '' || textLength($domain) > 40 || !in_array($type, $types, true)) fail(422, 'Name, profile type, and domain are required.');
    $existingStmt = $pdo->prepare('SELECT username, photo_media_id FROM community_profiles WHERE user_id = ?');
    $existingStmt->execute([$user['id']]);
    $existing = $existingStmt->fetch() ?: [];
    $accountStmt = $pdo->prepare('SELECT username FROM account_profiles WHERE user_id = ?');
    $accountStmt->execute([$user['id']]);
    $account = $accountStmt->fetch() ?: [];
    $username = strtolower(trim((string) ($input['username'] ?? $account['username'] ?? $existing['username'] ?? defaultUsername($pdo, $user['email'], $user['id']))));
    if (!preg_match('/^[a-z0-9._-]{1,40}$/', $username) || $username === 'you') fail(422, 'Choose a valid profile username.');
    $photoId = $existing['photo_media_id'] ?? null;
    $photo = $input['photo'] ?? null;
    if (is_string($photo) && str_starts_with($photo, 'data:image/')) {
        $photoId = saveImage($pdo, $photo, 'community-profile', $user['id'], true, 600000)['id'];
    } elseif (is_string($photo) && trim($photo) !== '') {
        $photoMediaId = mediaIdFromUrl($photo);
        if ($photoMediaId === null) fail(422, 'The profile photo is invalid.');
        $check = $pdo->prepare("SELECT id FROM media_files WHERE id = ? AND owner_user_id = ? AND purpose = 'community-profile' AND is_public = 1");
        $check->execute([$photoMediaId, $user['id']]);
        $row = $check->fetch();
        if (!$row) fail(422, 'The profile photo is no longer available. Upload it again.');
        $photoId = $row['id'];
    } else {
        $photoId = null;
    }
    $extra = [];
    if (is_array($input['extra'] ?? null)) {
        foreach (array_slice($input['extra'], 0, 20, true) as $key => $value) {
            if (is_string($value)) $extra[textSlice((string) $key, 0, 80)] = textSlice(trim($value), 0, 200);
        }
    }
    $achievements = [];
    if (is_array($input['achievements'] ?? null)) {
        foreach (array_slice($input['achievements'], 0, 30) as $achievement) {
            if (!is_array($achievement)) continue;
            $item = [
                'title' => textSlice(trim((string) ($achievement['title'] ?? '')), 0, 120),
                'event' => textSlice(trim((string) ($achievement['event'] ?? '')), 0, 120),
                'year' => textSlice(trim((string) ($achievement['year'] ?? '')), 0, 30),
                'detail' => textSlice(trim((string) ($achievement['detail'] ?? '')), 0, 200),
            ];
            if ($item['title'] !== '') $achievements[] = $item;
        }
    }
    $eventSlugs = [];
    if (is_array($input['eventSlugs'] ?? null)) {
        foreach ($input['eventSlugs'] as $slug) if (is_string($slug) && preg_match('/^[a-z0-9-]{1,120}$/', $slug)) $eventSlugs[] = $slug;
    }
    $profile = [
        'username' => $username, 'name' => $name, 'type' => $type, 'domain' => $domain,
        'city' => textSlice(trim((string) ($input['city'] ?? '')), 0, 60),
        'about' => textSlice(trim((string) ($input['about'] ?? '')), 0, 1000),
        'extra' => $extra, 'achievements' => $achievements, 'eventSlugs' => array_values(array_unique(array_slice($eventSlugs, 0, 50))),
    ];
    if ($photoId) $profile['photo'] = mediaUrl($photoId);
    try {
        $pdo->prepare(
            'INSERT INTO community_profiles (user_id, username, profile_json, photo_media_id) VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE username = VALUES(username), profile_json = VALUES(profile_json), photo_media_id = VALUES(photo_media_id)'
        )->execute([$user['id'], $username, json_encode($profile), $photoId]);
    } catch (PDOException $error) {
        if ($error->getCode() === '23000') fail(409, 'That community profile username is already taken.');
        throw $error;
    }
    respond(['profile' => $profile]);
}

if ($path === '/sac/account-profile' && in_array($method, ['GET', 'PUT'], true)) {
    $user = requireUser($pdo);
    $statement = $pdo->prepare('SELECT username, bio, location, photo_media_id FROM account_profiles WHERE user_id = ?');
    $statement->execute([$user['id']]);
    $profile = $statement->fetch();
    if (!$profile) {
        $username = trim((string) ($user['username'] ?? ''));
        $profile = [
            'username' => $username !== '' ? $username : defaultUsername($pdo, $user['email'], $user['id']),
            'bio' => '',
            'location' => '',
            'photo_media_id' => null,
        ];
    }
    if ($method === 'PUT') {
        $input = body();
        $name = trim((string) ($input['fullName'] ?? $user['name']));
        $username = strtolower(trim((string) ($input['username'] ?? '')));
        if ($name === '' || textLength($name) > 120 || !preg_match('/^[a-z0-9._-]{1,40}$/', $username) || $username === 'you') fail(422, 'Enter a display name and valid username.');
        $photoId = $profile['photo_media_id'];
        if (array_key_exists('photo', $input)) {
            if (is_string($input['photo']) && str_starts_with($input['photo'], 'data:image/')) {
                $photoId = saveImage($pdo, $input['photo'], 'account-profile', $user['id'], false, 600000)['id'];
            } elseif ($input['photo'] === null) {
                $photoId = null;
            } elseif (!is_string($input['photo'])) {
                fail(422, 'The selected profile photo is invalid.');
            }
        }
        $bio = textSlice(trim((string) ($input['bio'] ?? '')), 0, 500);
        $location = textSlice(trim((string) ($input['location'] ?? '')), 0, 100);
        try {
            $pdo->prepare(
                'INSERT INTO account_profiles (user_id, username, bio, location, photo_media_id) VALUES (?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE username = VALUES(username), bio = VALUES(bio), location = VALUES(location), photo_media_id = VALUES(photo_media_id)'
            )->execute([$user['id'], $username, $bio, $location, $photoId]);
        } catch (PDOException $error) {
            if ($error->getCode() === '23000') fail(409, 'That username is already in use.');
            throw $error;
        }
        $pdo->prepare('UPDATE users SET name = ? WHERE id = ?')->execute([$name, $user['id']]);
        $pdo->prepare('UPDATE profiles SET name = ?, username = ? WHERE user_id = ?')->execute([$name, $username, $user['id']]);
        $community = $pdo->prepare('SELECT username, profile_json FROM community_profiles WHERE user_id = ?');
        $community->execute([$user['id']]);
        $existing = $community->fetch();
        if ($existing) {
            $json = decodeJson($existing['profile_json']);
            $json['username'] = $username;
            try {
                $pdo->prepare('UPDATE community_profiles SET username = ?, profile_json = ? WHERE user_id = ?')->execute([$username, json_encode($json), $user['id']]);
            } catch (PDOException $error) {
                if ($error->getCode() !== '23000') throw $error;
            }
        }
        $profile = ['username' => $username, 'bio' => $bio, 'location' => $location, 'photo_media_id' => $photoId];
        $user['name'] = $name;
    }
    respond([
        'user' => ['id' => $user['id'], 'name' => $user['name'], 'email' => $user['email']],
        'profile' => [
            'username' => $profile['username'], 'fullName' => $user['name'], 'bio' => $profile['bio'],
            'location' => $profile['location'], 'photo' => $profile['photo_media_id'] ? signedMediaUrl($profile['photo_media_id']) : null,
        ],
    ]);
}

if ($path === '/sac/bookings' && $method === 'GET') {
    $user = requireUser($pdo);
    $statement = $pdo->prepare(
        'SELECT b.id, b.booking_code, b.event_slug, b.ticket_type, b.quantity, b.unit_price, b.total_price, b.status, b.created_at, e.name AS event_name
         FROM sac_bookings b LEFT JOIN sac_events e ON e.slug = b.event_slug
         WHERE b.user_id = ? ORDER BY b.created_at DESC LIMIT 200'
    );
    $statement->execute([$user['id']]);
    $items = $statement->fetchAll();
    foreach ($items as &$booking) {
        if (!$booking['event_name'] && str_starts_with($booking['event_slug'], 'submitted-')) {
            $listing = $pdo->prepare('SELECT values_json, published_snapshot_json FROM event_listings WHERE id = ?');
            $listing->execute([substr($booking['event_slug'], 10)]);
            $row = $listing->fetch();
            $snapshot = decodeJson($row['published_snapshot_json'] ?? null);
            $values = $snapshot['values'] ?? decodeJson($row['values_json'] ?? null);
            $booking['event_name'] = $values['eventName'] ?? 'Event unavailable';
        }
    }
    unset($booking);
    respond(['items' => $items]);
}

if ($path === '/sac/bookings' && $method === 'POST') {
    $user = requireUser($pdo);
    $input = body();
    $slug = (string) ($input['eventSlug'] ?? '');
    $ticketType = $input['ticketType'] ?? 'general';
    $quantity = $input['quantity'] ?? 1;
    if (!preg_match('/^[a-z0-9-]{1,120}$/', $slug) || !in_array($ticketType, ['general', 'vip'], true) || !is_numeric($quantity) || (int) $quantity != $quantity || (int) $quantity < 1 || (int) $quantity > 10) {
        fail(422, 'Choose a valid event and quantity.');
    }
    $quantity = (int) $quantity;
    $unitPrice = null;
    $event = $pdo->prepare("SELECT price FROM sac_events WHERE slug = ? AND status = 'published'");
    $event->execute([$slug]);
    $seedEvent = $event->fetch();
    if ($seedEvent) {
        if ($ticketType !== 'general') fail(422, 'VIP tickets are not available for this event.');
        $unitPrice = (float) $seedEvent['price'];
    } elseif (preg_match('/^submitted-([a-f0-9-]{36})$/', $slug, $listingMatch)) {
        $listingStmt = $pdo->prepare('SELECT status, values_json, paid, published_snapshot_json FROM event_listings WHERE id = ?');
        $listingStmt->execute([$listingMatch[1]]);
        $listing = $listingStmt->fetch();
        if (!$listing || !($listing['status'] === 'published' || ($listing['published_snapshot_json'] && in_array($listing['status'], ['draft', 'pending_review', 'needs_changes'], true)))) {
            fail(404, 'This event is not available for booking.');
        }
        $snapshot = decodeJson($listing['published_snapshot_json']);
        $values = $snapshot['values'] ?? decodeJson($listing['values_json']);
        $paid = array_key_exists('paid', $snapshot) ? (bool) $snapshot['paid'] : (bool) $listing['paid'];
        if (!$paid && $ticketType !== 'general') fail(422, 'VIP tickets are not available for this event.');
        $unitPrice = $paid ? ticketPrice($values, $ticketType) : 0.0;
        if ($unitPrice === null) fail(422, 'This ticket type is not available for this event.');
    } else {
        fail(404, 'This event is not available for booking.');
    }
    $total = round($unitPrice * $quantity, 2);
    if ($total > 99999999.99) fail(422, 'The total ticket amount exceeds the supported limit.');
    $id = uuid();
    $code = 'SAC-' . strtoupper(substr(str_replace('-', '', uuid()), 0, 8));
    registerEventReference($pdo, $slug);
    $insert = $pdo->prepare(
        'INSERT INTO sac_bookings (id, booking_code, user_id, event_slug, ticket_type, quantity, unit_price, total_price)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $insert->execute([$id, $code, $user['id'], $slug, $ticketType, $quantity, $unitPrice, $total]);
    respond(['booking' => [
        'id' => $id, 'code' => $code, 'eventSlug' => $slug, 'ticketType' => $ticketType,
        'quantity' => $quantity, 'unitPrice' => $unitPrice, 'totalPrice' => $total, 'status' => 'pending', 'createdAt' => date(DATE_ATOM),
    ]]);
}

if (preg_match('#^/sac/bookings/([a-f0-9-]+)/cancel$#i', $path, $m) && $method === 'POST') {
    $user = requireUser($pdo);
    $stmt = $pdo->prepare("UPDATE sac_bookings SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'pending'");
    $stmt
        ->execute([strtolower($m[1]), $user['id']]);
    if (!$stmt->rowCount()) fail(404, 'Booking not found or can no longer be cancelled.');
    respond(['ok' => true]);
}

fail(404, 'API route not found.');
