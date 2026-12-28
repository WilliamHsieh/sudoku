import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const INLINE_COORDINATE = /r\$\{[^}\n]+\}c\$\{/;
const ALLOWED = new Set(["src/game/board.js"]);

export function checkCoordinates(source) {
  return source
    .split("\n")
    .flatMap((line, index) =>
      INLINE_COORDINATE.test(line)
        ? [`${index + 1}: format cell coordinates with coordinate() from src/game/board.js`]
        : []
    );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = globSync(["src/**/*.{js,svelte,mjs}", "e2e/**/*.js", "scripts/**/*.{js,mjs}"], {
    exclude: ["**/node_modules/**", "**/dist/**", "**/.git/**", "**/test-results/**"],
  });
  for (const file of files) {
    if (ALLOWED.has(file)) continue;
    for (const problem of checkCoordinates(readFileSync(file, "utf8"))) {
      console.error(`${file}:${problem}`);
      process.exitCode = 1;
    }
  }
}
