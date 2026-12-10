import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "svelte/compiler";

const focusStates = new Set(["focus", "focus-visible", "focus-within"]);

function* focusSelectors(selectors) {
  for (const complex of selectors.children) {
    for (const relative of complex.children) {
      for (const selector of relative.selectors) {
        if (selector.type !== "PseudoClassSelector") continue;
        if (focusStates.has(selector.name.toLowerCase())) yield selector;
        if (selector.args) yield* focusSelectors(selector.args);
      }
    }
  }
}

function* focusStyles(nodes) {
  for (const node of nodes) {
    if (node.type === "Declaration" && /^outline(?:-|$)/i.test(node.property)) yield node;
    if (node.type === "Rule") yield* focusSelectors(node.prelude);
    if (node.block) yield* focusStyles(node.block.children);
  }
}

export function checkFocusStyles(source, { css = false } = {}) {
  const start = css ? "<style>" : "";
  const { css: styles } = parse(css ? `${start}${source}</style>` : source, { modern: true });
  return Array.from(focusStyles(styles?.children ?? []), (node) => {
    const line = source.slice(0, node.start - start.length).split("\n").length;
    const name = node.type === "Declaration" ? node.property : `:${node.name}`;
    return `${line}: ${name} belongs in src/app.css`;
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = globSync(["**/*.svelte", "src/**/*.css"], {
    exclude: ["**/node_modules/**", "**/dist/**", "**/.git/**", "**/test-results/**"],
  });
  for (const file of files) {
    if (file === "src/app.css") continue;
    for (const problem of checkFocusStyles(readFileSync(file, "utf8"), {
      css: file.endsWith(".css"),
    })) {
      console.error(`${file}:${problem}`);
      process.exitCode = 1;
    }
  }
}
