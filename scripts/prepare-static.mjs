import { cp, copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const publicDirectory = join(root, ".output", "public");
const outputDirectory = join(root, "dist");
const phpSource = join(root, "php");
const phpDestination = join(outputDirectory, "php");
const shellPath = ["_shell.html", "_shell", "_shell/index.html"]
  .map((filename) => join(publicDirectory, filename))
  .find(existsSync);

await rm(outputDirectory, { recursive: true, force: true });
await mkdir(outputDirectory, { recursive: true });
await cp(publicDirectory, outputDirectory, { recursive: true });

if (!existsSync(join(outputDirectory, "index.html"))) {
  if (!shellPath) {
    throw new Error("The static SPA shell was not generated in .output/public.");
  }
  await copyFile(shellPath, join(outputDirectory, "index.html"));
}

await mkdir(join(phpDestination, "storage", "media"), { recursive: true });

for (const filename of ["index.php", "config.php", "schema.sql", ".htaccess"]) {
  await copyFile(join(phpSource, filename), join(phpDestination, filename));
}

await writeFile(
  join(outputDirectory, ".htaccess"),
  [
    "RewriteEngine On",
    "RewriteCond %{HTTPS} !=on",
    "RewriteCond %{HTTP:X-Forwarded-Proto} !https [NC]",
    "RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [R=301,L,NE]",
    "RewriteCond %{HTTP_HOST} ^admin\\.saccommunity\\.com$ [NC]",
    "RewriteRule ^$ https://admin.saccommunity.com/admin/ [R=302,L]",
    "RewriteRule .* - [E=HTTP_AUTHORIZATION:%{HTTP:Authorization}]",
    "RewriteRule ^php-api/?(.*)$ php/index.php?__api_path=/$1 [QSA,END]",
    "RewriteCond %{REQUEST_FILENAME} !-f",
    "RewriteCond %{REQUEST_FILENAME} !-d",
    "RewriteRule ^ index.html [END]",
    "",
    '<FilesMatch "^\\.env">',
    "  Require all denied",
    "</FilesMatch>",
    "",
  ].join("\n"),
);
