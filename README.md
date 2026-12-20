# Project Migration Studio

/skill:migrate-external-project Source: code archive. Migrate the attached project into Lovable.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/1c05d429-ff9a-4ce4-8d11-ce9b88540654).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

### Requirements

- Node.js and npm
- XAMPP with MySQL enabled
- PHP 8.1+ with PDO MySQL enabled

### Run locally on Windows

1. Start **MySQL** in the XAMPP Control Panel.
2. Open `http://localhost/phpmyadmin`, create and select a database named `sac` with the `utf8mb4` character set and `utf8mb4_unicode_ci` collation, then import `php/schema.sql`.
3. If your MySQL root account has a password, set `SAC_DB_PASS` in the environment. Also set a private signing key before starting the PHP server, for example `$env:SAC_MEDIA_SIGNING_KEY = '<long-random-value>'`.
4. Add `SAC_ADMIN_KEY` to the root `.env.local` using a private, randomly generated value of at least 15 characters. The safe placeholder is in `.env.example`; replace it before use. Keep the key private: it is checked by the PHP API and must never be included in frontend code.
5. Install Node dependencies with `npm install`.
6. In one terminal run `npm run dev:php`; in another run `npm run dev`. On Windows, the PHP launcher prefers `C:\xampp\php\php.exe` when available so it uses XAMPP's configured CA bundle for HTTPS requests. Set `SAC_PHP_BINARY` to override the PHP executable.
7. Open the Vite URL printed in the terminal.

The PHP API listens on `127.0.0.1:8084` and Vite proxies `/php-api` requests to it. The `/admin` page accepts the server-side `SAC_ADMIN_KEY` (at least 15 characters); the server issues an admin session only when exactly one database account has the `admin` role. To grant an account administrator access after it has registered, use phpMyAdmin to add its user ID to `user_roles` with role `admin`. Configure PHP `mail()` in XAMPP before using password-reset email. Accounts choose a unique username at signup and can sign in with either that username or their email; usernames appear as `@handles` on user-submitted public events.

### Google sign-in

Create a Google OAuth 2.0 Web application client and add this authorized redirect URI:

`http://localhost:8083/php-api/auth/google/callback`

Put the credentials in the root `.env.local` file. This file is ignored by Git and PHP reads it when the server starts:

```dotenv
SAC_GOOGLE_CLIENT_ID="your-client-id"
SAC_GOOGLE_CLIENT_SECRET="your-client-secret"
SAC_GOOGLE_REDIRECT_URI="http://localhost:8083/php-api/auth/google/callback"
```

The callback URI must exactly match the URI registered in Google Cloud. Restart `npm run dev:php` after changing `.env.local`. Never commit real credentials. The `oauth_identities` table is created by importing `php/schema.sql`; re-import the schema for an existing database after updating this table.

Returning Google users sign in directly. New Google users are sent to the registration form with their verified name and email prefilled; they choose a unique username and password before the account is created.

### Deploy the admin subdomain

The admin subdomain is a static frontend that reuses the PHP API at `https://api.saccommunity.com`; it does not need its own database or a copy of the PHP backend.

1. In cPanel, create `admin.saccommunity.com` with its own document root and enable SSL.
2. Confirm the existing API is live at `https://api.saccommunity.com/health`.
3. Build the admin package from the project root:

   ```powershell
   npm run build:admin
   ```

   `.env.admin` sets the API URL used by this build. If the production API is hosted elsewhere, update `VITE_PHP_API_URL` there before building. This is a public endpoint, not a secret.
4. Upload the **contents** of `dist-admin/` to the subdomain document root. Do not upload `.env.local`, database credentials, or the PHP backend with this frontend-only package.
5. Keep `SAC_ADMIN_KEY` on the existing PHP API server in its private `.env.local`. It must be at least 15 characters, and exactly one account must have the `admin` role in `user_roles`. The key is entered on the admin sign-in page and is never embedded in the frontend.
6. Visit `https://admin.saccommunity.com/`; its rewrite sends the root URL to `/admin/`. If the page loads but cannot sign in, verify the API health URL, the server-side admin key, and the admin role.

The PHP API allows requests from `https://web.saccommunity.com` and `https://admin.saccommunity.com`. If the frontend origin changes, add it to the API's CORS allowlist. DNS, SSL, and cPanel file upload must be configured by the domain/hosting owner; this repository cannot publish the subdomains by itself.

### Deploy on cPanel

The local Vite proxy does not exist in production. Build a cPanel package with:

```powershell
npm run build:cpanel
```

This project has a Node-rendered frontend, so do not replace the live frontend with `.output/public` (it contains assets and the PHP overlay, not a standalone `index.html`). Copy `.output/public/php` into the cPanel document root used by the app (usually `public_html/php`). Preserve the existing `.htaccess`/Passenger configuration and its HTTP-to-HTTPS redirect; the PHP API allows production browser requests from HTTPS origins. Add this rewrite near its top, before its Node/frontend fallback:

```apache
RewriteEngine On
RewriteRule ^php-api/?(.*)$ php/index.php?__api_path=/$1 [QSA,END]
```

Also add the `.env.local` deny rule from the packaged root `.htaccess`:

```apache
<FilesMatch "^\.env">
  Require all denied
</FilesMatch>
```

Create the production MySQL database in cPanel, select that database in phpMyAdmin, and import `php/schema.sql` into it. The schema intentionally does not create or switch databases, so it works with cPanel accounts that cannot run `CREATE DATABASE`. Create a separate `public_html/.env.local` on the server with the cPanel database host/name/user/password and these production URLs:

```dotenv
SAC_DB_HOST="localhost"
SAC_DB_PORT="3306"
SAC_DB_NAME="cpanel_account_database"
SAC_DB_USER="cpanel_database_user"
SAC_DB_PASS="database-password"
SAC_ADMIN_KEY="your-private-random-key-of-at-least-15-characters"
SAC_MEDIA_SIGNING_KEY="generate-a-long-random-value"
SAC_APP_URL="https://web.saccommunity.com"
SAC_API_URL="https://api.saccommunity.com"
SAC_GOOGLE_CLIENT_ID="your-client-id"
SAC_GOOGLE_CLIENT_SECRET="your-new-client-secret"
SAC_GOOGLE_REDIRECT_URI="https://api.saccommunity.com/auth/google/callback"
```

Use the database credentials created in cPanel, not the local XAMPP root credentials. Put `.env.local` one directory above `config.php` (for example in the API document root), and set `php/storage` writable by the PHP account for uploaded media. For this deployment, upload the static frontend from `dist/` to the `web.saccommunity.com` document root, and upload the contents of `dist/php/` to the `api.saccommunity.com` document root. Set `SAC_APP_URL="https://web.saccommunity.com"` and `SAC_API_URL="https://api.saccommunity.com"` in the API server's private `.env.local`; the former is used for OAuth returns and password-reset links. Register `https://api.saccommunity.com/auth/google/callback` in Google Cloud, and set `VITE_PHP_API_URL=https://api.saccommunity.com` at build time. Confirm `https://api.saccommunity.com/health` returns `{"ok":true,"backend":"php"}` and `https://api.saccommunity.com/sac/events` returns JSON after the database and schema are configured. Do not upload local secrets or reuse any credential that has been exposed.

### Build a static frontend for PHP hosting

For hosting that serves static files and PHP but does not run the Node frontend server, build the static package with:

```powershell
$env:VITE_PHP_API_URL = "https://api.saccommunity.com"
npm run build:static
```

The deployable output is `dist/`. It contains prerendered HTML for static routes, a SPA fallback for dynamic routes, frontend assets, Apache rewrite rules, and the PHP API files. Upload the contents of `dist/` to the document root, configure the database through a server-side `.env.local` (never include it in the package), create/select the production database in cPanel, and import `php/schema.sql` into it. The updated schema includes the `support_requests` table; import it before deploying the updated API because the health check now requires that table. The admin support inbox is available to accounts with the `admin` role. Public event cards link the organizer's account ID to a profile page containing that organizer's published events; deploy the updated PHP endpoint together with the frontend for this to work. PHP and MySQL are still required for login, events, and other API-backed features. Apache rewrite support is required for dynamic deep links.

The old Supabase/PostgreSQL migration files are retained as historical artifacts only; the local application uses PHP and MySQL.
