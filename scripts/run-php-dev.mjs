import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

const xamppPhp = String.raw`C:\xampp\php\php.exe`;
const php = process.env.SAC_PHP_BINARY?.trim()
  || (process.platform === "win32" && existsSync(xamppPhp) ? xamppPhp : "php");

console.log(`Starting PHP API with ${php}`);

const server = spawn(php, ["-S", "127.0.0.1:8084", "php/index.php"], {
  stdio: "inherit",
});

server.on("error", (error) => {
  console.error(`Could not start PHP using "${php}": ${error.message}`);
  process.exitCode = 1;
});

server.on("exit", (code, signal) => {
  process.exitCode = code ?? (signal === "SIGINT" ? 0 : 1);
});
