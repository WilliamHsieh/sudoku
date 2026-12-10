import { expect, test } from "vitest";
import { checkFocusStyles } from "./check-focus-styles.js";

test("rejects focus selectors and outline declarations in component styles", () => {
  const fixture = `<button>Open</button>
<style>
  button { outline-offset: 4px; }
  button:focus { color: blue; }
  @media (min-width: 600px) {
    :global(.card:focus-within) button:not(:focus-visible) { box-shadow: 0 0 0 2px blue; }
  }
</style>`;

  expect(checkFocusStyles(fixture)).toEqual([
    "3: outline-offset belongs in src/app.css",
    "4: :focus belongs in src/app.css",
    "6: :focus-within belongs in src/app.css",
    "6: :focus-visible belongs in src/app.css",
  ]);
});

test("allows focus variables and unrelated text", () => {
  const fixture = `<p>Use :focus with an outline</p>
<style>
  /* :focus { outline: none } */
  p { --focus-offset: 4px; --focus-color: white; }
</style>`;

  expect(checkFocusStyles(fixture)).toEqual([]);
});

test("also checks app stylesheets outside app.css", () => {
  expect(checkFocusStyles(".action {\n  outline: none;\n}", { css: true })).toEqual([
    "2: outline belongs in src/app.css",
  ]);
});
