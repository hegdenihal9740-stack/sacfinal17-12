<?php

declare(strict_types=1);

$allowedEnvKeys = [
    'SAC_DB_HOST',
    'SAC_DB_PORT',
    'SAC_DB_NAME',
    'SAC_DB_USER',
    'SAC_DB_PASS',
    'SAC_ADMIN_KEY',
    'SAC_MEDIA_SIGNING_KEY',
    'SAC_APP_URL',
    'SAC_API_URL',
    'SAC_MAIL_FROM',
    'SAC_MAIL_FROM_NAME',
    'SAC_MAIL_HOST',
    'SAC_MAIL_PORT',
    'SAC_MAIL_USERNAME',
    'SAC_MAIL_PASSWORD',
    'SAC_MAIL_ENCRYPTION',
    'SAC_GOOGLE_CLIENT_ID',
    'SAC_GOOGLE_CLIENT_SECRET',
    'SAC_GOOGLE_REDIRECT_URI',
];

$loadEnvFile = static function (string $path) use ($allowedEnvKeys): void {
    if (!is_file($path)) {
        return;
    }
    $lines = file($path, FILE_IGNORE_NEW_LINES);
    if ($lines === false) {
        throw new RuntimeException('Could not read ' . basename($path) . '.');
    }
    $allowedSet = array_flip($allowedEnvKeys);
    foreach ($lines as $index => $line) {
        if ($index === 0) {
            $line = preg_replace('/^\xEF\xBB\xBF/', '', $line) ?? $line;
        }
        $trimmed = trim($line);
        if ($trimmed === '' || str_starts_with($trimmed, '#') || str_starts_with($trimmed, ';')) {
            continue;
        }
        if (str_starts_with($trimmed, 'export ')) {
            $trimmed = ltrim(substr($trimmed, 7));
        }
        $eqPos = strpos($trimmed, '=');
        if ($eqPos === false) {
            continue;
        }
        $name = trim(substr($trimmed, 0, $eqPos));
        if (!isset($allowedSet[$name])) {
            continue;
        }
        $rawValue = trim(substr($trimmed, $eqPos + 1));
        if (strlen($rawValue) >= 2 && (
            ($rawValue[0] === '"' && $rawValue[-1] === '"')
            || ($rawValue[0] === "'" && $rawValue[-1] === "'")
        )) {
            $quote = $rawValue[0];
            $value = substr($rawValue, 1, -1);
            if ($quote === '"') {
                $value = str_replace(['\\"', '\\\\', '\\n', '\\r'], ['"', '\\', "\n", "\r"], $value);
            }
        } else {
            $value = preg_replace('/\s+#.*$/', '', $rawValue) ?? $rawValue;
            $value = trim($value);
        }
        if (getenv($name) === false) {
            putenv($name . '=' . $value);
            $_ENV[$name] = $value;
        }
    }
};

foreach ([
    dirname(__DIR__) . '/.env.local',
    __DIR__ . '/.env.local',
    dirname(__DIR__) . '/.env',
    __DIR__ . '/.env',
] as $envPath) {
    $loadEnvFile($envPath);
}

$detectAppUrl = static function (): string {
    $forwardedHost = trim(explode(',', (string) ($_SERVER['HTTP_X_FORWARDED_HOST'] ?? ''))[0]);
    $host = $forwardedHost !== '' ? $forwardedHost : trim((string) ($_SERVER['HTTP_HOST'] ?? ''));
    if ($host === '' || !preg_match('/^[a-zA-Z0-9.-]+(?::\d{1,5})?$/', $host)) {
        return 'http://localhost:8083';
    }
    if (PHP_SAPI === 'cli-server' && in_array($host, ['127.0.0.1:8084', 'localhost:8084'], true)) {
        return 'http://localhost:8083';
    }
    $https = (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off')
        || strtolower(trim(explode(',', (string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''))[0])) === 'https'
        || (string) ($_SERVER['SERVER_PORT'] ?? '') === '443';
    return ($https ? 'https' : 'http') . '://' . $host;
};

$envAppUrl = getenv('SAC_APP_URL');
$appUrl = rtrim($envAppUrl !== false && trim($envAppUrl) !== '' ? trim($envAppUrl) : $detectAppUrl(), '/');

$envApiUrl = getenv('SAC_API_URL');
if ($envApiUrl !== false && trim($envApiUrl) !== '') {
    $apiBaseUrl = rtrim(trim($envApiUrl), '/');
} else {
    $reqPath = parse_url((string) ($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_PATH) ?: '';
    $viaPhpApi = isset($_GET['__api_path'])
        || preg_match('#^/php-api(?=/|$)#', $reqPath) === 1
        || PHP_SAPI === 'cli-server';
    $apiBaseUrl = $viaPhpApi ? $appUrl . '/php-api' : 'https://api.saccommunity.com';
}

define('DB_HOST', getenv('SAC_DB_HOST') ?: '127.0.0.1');
define('DB_PORT', getenv('SAC_DB_PORT') ?: '3306');
define('DB_NAME', getenv('SAC_DB_NAME') ?: 'sac');
define('DB_USER', getenv('SAC_DB_USER') ?: 'root');
define('DB_PASS', getenv('SAC_DB_PASS') ?: '');
define('ADMIN_LOGIN_KEY', getenv('SAC_ADMIN_KEY') ?: '');
define('MEDIA_SIGNING_KEY', getenv('SAC_MEDIA_SIGNING_KEY') ?: '');
define('APP_URL', $appUrl);
define('API_BASE_URL', $apiBaseUrl);
define('MAIL_FROM', getenv('SAC_MAIL_FROM') ?: '');
define('MAIL_FROM_NAME', getenv('SAC_MAIL_FROM_NAME') ?: 'SAC COMMUNITY');
define('MAIL_HOST', getenv('SAC_MAIL_HOST') ?: '');
define('MAIL_PORT', (int) (getenv('SAC_MAIL_PORT') ?: '587'));
define('MAIL_USERNAME', getenv('SAC_MAIL_USERNAME') ?: '');
define('MAIL_PASSWORD', getenv('SAC_MAIL_PASSWORD') ?: '');
define('MAIL_ENCRYPTION', strtolower(getenv('SAC_MAIL_ENCRYPTION') ?: 'tls'));
define('GOOGLE_OAUTH_CLIENT_ID', getenv('SAC_GOOGLE_CLIENT_ID') ?: '');
define('GOOGLE_OAUTH_CLIENT_SECRET', getenv('SAC_GOOGLE_CLIENT_SECRET') ?: '');
define('GOOGLE_OAUTH_REDIRECT_URI', getenv('SAC_GOOGLE_REDIRECT_URI') ?: API_BASE_URL . '/auth/google/callback');

