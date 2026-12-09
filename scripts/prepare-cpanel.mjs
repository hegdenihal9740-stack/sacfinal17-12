import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const root = process.cwd();
const publicDirectory = join(root, ".output", "public");
const phpSource = join(root, "php");
const phpDestination = join(publicDirectory, "php");

await mkdir(join(phpDestination, "storage", "media"), { recursive: true });

for (const filename of ["index.php", "config.php", "schema.sql", ".htaccess"]) {
  await copyFile(join(phpSource, filename), join(phpDestination, filename));
}

await copyFile(join(root, ".htaccess"), join(publicDirectory, ".htaccess"));
