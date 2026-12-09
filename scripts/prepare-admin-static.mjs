import { cp, copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const publicDirectory = join(root, ".output", "public");
const outputDirectory = join(root, "dist-admin");
const adminHtml = join(publicDirectory, "admin", "index.html");
const assetsDirectory = join(publicDirectory, "assets");

await rm(outputDirectory, { recursive: true, force: true });
if (!existsSync(adminHtml)) {
  throw new Error("The static admin route was not generated in .output/public/admin.");
}
if (!existsSync(assetsDirectory)) {
  throw new Error("The static assets were not generated in .output/public/assets.");
}

await mkdir(join(outputDirectory, "admin"), { recursive: true });
await cp(assetsDirectory, join(outputDirectory, "assets"), { recursive: true });
await copyFile(adminHtml, join(outputDirectory, "admin", "index.html"));
await copyFile(join(publicDirectory, "favicon.svg"), join(outputDirectory, "favicon.svg"));
await writeFile(
  join(outputDirectory, "index.html"),
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/admin/"><title>SAC Administration</title></head><body><p><a href="/admin/">Open admin sign in</a></p><script>window.location.replace("/admin/")</script></body></html>\n',
);

await writeFile(
  join(outputDirectory, ".htaccess"),
  [
    "RewriteEngine On",
    "RewriteCond %{REQUEST_FILENAME} !-f",
    "RewriteCond %{REQUEST_FILENAME} !-d",
    "RewriteRule ^ admin/index.html [END]",
    "",
    "<FilesMatch \"^\\.env\">",
    "  Require all denied",
    "</FilesMatch>",
    "",
  ].join("\n"),
);
