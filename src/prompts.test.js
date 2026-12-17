import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";
import { render } from "svelte/server";
import { preparing, downloadError } from "./download-prompt.js";
import UpdateNotice from "./UpdateNotice.svelte";

it("announces the download with a decorative nine-cell board", () => {
  expect(preparing).toContain('role="status"');
  expect(preparing).toContain("Getting puzzles ready");
  expect(preparing.match(/<i style/g)).toHaveLength(9);
  expect(preparing).toContain('aria-hidden="true"');
});
it("reserves an alert for the download error and offers both recovery actions", () => {
  expect(downloadError).toContain("Couldn’t download puzzles");
  expect(downloadError).toContain('<p role="alert"></p>');
  expect(downloadError).toContain("Retry</button>");
  expect(downloadError).toContain("Reload Sudoku</a>");
});
for (const inline of [true, false]) {
  const props = { inline, active: true, reduced: false, onupdate: vi.fn(), ondismiss: vi.fn() };
  it(`${inline ? "inline" : "fixed"} notice offers Update and Dismiss until activation`, () => {
    const ready = render(UpdateNotice, { props: { ...props, updating: false } }).body;
    expect(ready).toContain("New version ready");
    expect(ready).toContain('aria-label="Dismiss"');
    expect(ready).toContain("Update</button>");
    expect(ready).not.toContain("Your progress is saved");
    const busy = render(UpdateNotice, { props: { ...props, updating: true } }).body;
    expect(busy).toContain('aria-busy="true"');
    expect(busy).toContain("Updating…");
    expect(busy).not.toContain("<button");
    expect(busy).not.toContain("Your progress is saved");
  });
}

it("only shows the reload prompt if the app is still empty after six seconds", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const boot = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(([, script]) =>
    script.includes("_sudoku_update")
  )[1];
  const app = {
    hasChildNodes: vi.fn(() => true),
    innerHTML: "",
    querySelector: () => ({ addEventListener: vi.fn() }),
  };
  const schedule = vi.fn();
  runInNewContext(boot, {
    URL,
    location: { href: "https://example.org/sudoku/?_sudoku_update=new" },
    history: { replaceState: vi.fn() },
    document: { getElementById: () => app },
    setTimeout: schedule,
  });
  const [check, delay] = schedule.mock.calls[0];
  expect(delay).toBe(6000);
  check();
  expect(app.innerHTML).toBe("");
  app.hasChildNodes.mockReturnValue(false);
  check();
  expect(app.innerHTML).toContain("<h1>Couldn't load the update</h1>");
  expect(app.innerHTML).not.toContain("The new version didn't start.");
  expect(app.innerHTML).toContain("Reload Sudoku</a>");
});
