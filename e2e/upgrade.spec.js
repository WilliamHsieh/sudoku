import { test as base, expect } from "@playwright/test";
import { upgradeServer } from "./upgrade-server.js";
import { cell, expectValue, DEMO_PUZZLE, solve, resumeFromHome } from "./helpers.js";
import { fixture, openList } from "./bank-fixture.js";

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern
  deployment: async ({}, use) => {
    const server = await upgradeServer();
    await use(server);
    await server.close();
  },
});
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
const notice = (page) => page.locator(".update-notice.active");
const build = (page) => page.locator('meta[name="sudoku-build"]');

async function open(page, deployment) {
  await page.addInitScript(() => {
    localStorage.setItem("sudoku-keypad-coach", "1");
    localStorage.setItem("sudoku-cue", "0");
  });
  await page.goto(`${deployment.url}?q=${DEMO_PUZZLE}`);
  await page.getByRole("button", { name: /^(?:Play|Start puzzle)$/, exact: true }).tap();
  await expect(cell(page, 0)).toBeVisible();
  await cell(page, 0).tap();
  await page.keyboard.press("4");
  await expectValue(page, 0, 4);
  await expect(build(page)).toHaveAttribute("content", "old");
}
async function check(page) {
  // Real lifecycle listeners; a short absence skips the automatic reveal.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
}
async function publish(page, deployment) {
  // Advance only wall time, leaving animation and timer scheduling real.
  await page.clock.setSystemTime(new Date(Date.now() + 60_000));
  deployment.publish();
  await check(page);
  await expect(notice(page)).toHaveCSS("opacity", "1");
}
test("a slow background version request never blocks a prepared board", async ({
  page,
  deployment,
}) => {
  await open(page, deployment);
  const release = deployment.holdManifest();
  deployment.publish();
  await page.clock.setSystemTime(new Date(Date.now() + 60_000));
  await check(page);
  await cell(page, 0).tap();
  await page.keyboard.press("2");
  await expectValue(page, 0, 2);
  await expect(notice(page)).toHaveCount(0);
  release();
  await expect(notice(page)).toBeVisible();
});

test("notice persists for 60 seconds; dismissal dedupes the same version", async ({
  page,
  deployment,
}) => {
  await open(page, deployment);
  await publish(page, deployment);
  await expect(page.locator(".update-live")).toHaveText("New version ready. Update available.");
  await page.clock.install();
  await page.clock.fastForward(60_000);
  await expect(notice(page)).toBeVisible();
  // The body of the notice is not a dismiss target.
  await notice(page).locator(".msg").tap();
  await expect(notice(page)).toBeVisible();
  await notice(page).getByRole("button", { name: "Dismiss", exact: true }).tap();
  await expect(notice(page)).toHaveCount(0);
  await page.clock.fastForward(30_000);
  await check(page);
  await page.clock.runFor(600);
  await expect(notice(page)).toHaveCount(0);
  await expect(build(page)).toHaveAttribute("content", "old");
});

test("failed Update restores the buttons after three seconds", async ({ page, deployment }) => {
  await open(page, deployment);
  await publish(page, deployment);
  await page.route("**/*", (route) =>
    route.request().isNavigationRequest() ? route.abort("aborted") : route.continue()
  );
  const navigationFailed = page.waitForEvent(
    "requestfailed",
    (request) => request.isNavigationRequest() && request.url().includes("_sudoku_update=")
  );
  await notice(page).getByRole("button", { name: "Update", exact: true }).tap();
  await expect(notice(page)).toHaveAttribute("aria-busy", "true");
  await expect(notice(page)).toHaveText("Updating…");
  // Let the browser finish aborting the navigation on its own clock. The unit
  // test in auto-update.test.js covers the exact 2999/3000 ms boundary.
  await navigationFailed;
  await expect(notice(page).getByRole("button", { name: "Update", exact: true })).toBeVisible();
  await expect(notice(page).getByRole("button", { name: "Dismiss", exact: true })).toBeVisible();
  await expect(build(page)).toHaveAttribute("content", "old");
});

test("new notice waits until automatic resume reveal finishes", async ({ page, deployment }) => {
  await open(page, deployment);
  await page.clock.setSystemTime(new Date(Date.now() + 60_000));
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.setSystemTime(new Date(Date.now() + 62_000));
  deployment.publish();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.locator(".play")).toHaveAttribute("data-resume-phase", "reveal");
  await expect(notice(page)).toHaveCount(0);
  await expect(page.locator(".play")).toHaveAttribute("data-resume-phase", "idle");
  await expect(notice(page)).toHaveCSS("opacity", "1");
});

for (const view of ["Play", "Home"]) {
  test(`${view}: approved geometry, hit areas, pressed paint, keyboard focus and reduced motion`, async ({
    page,
    deployment,
  }) => {
    await open(page, deployment);
    if (view === "Home") await page.getByRole("button", { name: "Back", exact: true }).tap();
    const geometry = async () =>
      page
        .locator(".board, .hint-line, .keypad")
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
    const before = await geometry();
    await publish(page, deployment);
    expect(await geometry()).toEqual(before);
    const n = notice(page);
    const rect = await n.boundingBox();
    if (view === "Home") {
      expect(rect.height).toBe(44);
      expect(rect.x + rect.width / 2).toBeCloseTo(195, 0);
    } else {
      await expect(n).toHaveCSS("animation-duration", "0.22s");
      await expect(n).toHaveCSS("animation-delay", "0.18s");
    }
    const hits = await n.locator("button").evaluateAll((buttons) =>
      buttons.map((btn) => {
        const r = btn.getBoundingClientRect(),
          c = getComputedStyle(btn),
          a = getComputedStyle(btn, "::after");
        return {
          left: r.left + parseFloat(c.borderLeftWidth) + parseFloat(a.left),
          right: r.right - parseFloat(c.borderRightWidth) - parseFloat(a.right),
          top: r.top + parseFloat(c.borderTopWidth) + parseFloat(a.top),
          bottom: r.bottom - parseFloat(c.borderBottomWidth) - parseFloat(a.bottom),
        };
      })
    );
    for (const hit of hits) {
      expect(hit.bottom - hit.top).toBeGreaterThanOrEqual(44);
      expect(hit.right - hit.left).toBeGreaterThanOrEqual(44);
    }
    expect(hits[0].right).toBeCloseTo(hits[1].left, 1);
    if (view === "Play") {
      const key = await page.locator(".keypad").boundingBox();
      expect(hits[0].top).toBeGreaterThanOrEqual(key.y + key.height - 0.1);
    }
    const update = n.getByRole("button", { name: "Update", exact: true });
    await expect(update).toHaveCSS("background-color", "rgb(42, 86, 198)");
    await expect(update).toHaveCSS("height", view === "Play" ? "22px" : "30px");
    const box = await update.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(update).toHaveCSS("background-color", "rgb(34, 73, 173)");
    await page.mouse.move(0, 0);
    await page.mouse.up();
    await page.keyboard.press("Tab");
    await update.focus();
    await expect(update).toHaveCSS("outline-width", "2px");
    const dismiss = n.getByRole("button", { name: "Dismiss", exact: true });
    await dismiss.focus();
    await expect(dismiss).toHaveCSS("outline-width", "2px");
    await page.keyboard.press("Enter");
    await expect(notice(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".update-notice")).toHaveCSS("transition-duration", "0s");
  });
}

test("responsive notice removal restores keyboard focus to More", async ({ page, deployment }) => {
  await open(page, deployment);
  await publish(page, deployment);
  await page.keyboard.press("Tab");
  await notice(page).getByRole("button", { name: "Update", exact: true }).focus();
  await expect(notice(page).getByRole("button", { name: "Update", exact: true })).toBeFocused();
  await page.setViewportSize({ width: 640, height: 844 });
  await expect(page.locator("[data-more]:visible")).toBeFocused();
});

test("verified cached modules survive missing network assets during Update", async ({
  page,
  deployment,
}) => {
  await open(page, deployment);
  await publish(page, deployment);
  deployment.fault("missing-asset");
  await page.context().setOffline(true);
  await notice(page).getByRole("button", { name: "Update", exact: true }).tap();
  await expect(build(page)).toHaveAttribute("content", "new");
  expect(page.url()).not.toContain("_sudoku_update");
  await resumeFromHome(page);
  await expect(cell(page, 0)).toBeVisible();
  await expectValue(page, 0, 4);
});

for (const fault of ["offline", "version-error", "timeout", "old-html"]) {
  test(`background check keeps the board usable on ${fault}`, async ({ page, deployment }) => {
    await open(page, deployment);
    deployment.publish();
    deployment.fault(fault);
    await page.clock.setSystemTime(new Date(Date.now() + 60_000));
    await check(page);
    await expect(notice(page)).toHaveCount(0);
    expect(deployment.requests.filter((r) => r.includes("_sudoku_update="))).toHaveLength(0);
  });
}

async function openListWithNotice(page, deployment) {
  const data = await fixture({ count: 6 });
  await page.addInitScript((storage) => {
    if (!sessionStorage.getItem("bank-seeded")) {
      for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
      sessionStorage.setItem("bank-seeded", "1");
    }
    localStorage.setItem("sudoku-keypad-coach", "1");
  }, data.storage);
  await page.goto(deployment.url);
  await expect(page.getByRole("button", { name: "Choose L1–L8" })).toBeVisible();
  await openList(page);
  await expect(page.getByRole("button", { name: /^Next:/ })).toBeVisible();
  await publish(page, deployment);
  await expect(notice(page)).toBeVisible();
  return page.getByRole("button", { name: /^Next:/ });
}

test("on a phone list, the update notice sits above Next and Next stays tappable", async ({
  page,
  deployment,
}) => {
  const width = page.viewportSize()?.width ?? 0;
  test.skip(width >= 600, "phone layout only");
  const next = await openListWithNotice(page, deployment);
  const noticeBox = await notice(page).boundingBox();
  const nextBox = await next.boundingBox();
  expect(noticeBox).toBeTruthy();
  expect(nextBox).toBeTruthy();
  expect(noticeBox.y + noticeBox.height).toBeLessThanOrEqual(nextBox.y);
  const before = await next.innerText();
  await next.tap();
  await expect(page.locator(".board > .cell")).toHaveCount(81);
  expect(before).toMatch(/^Next:/);
});

test("on a phone list, the update notice also clears the taller dock of an open info bar", async ({
  page,
  deployment,
}) => {
  const width = page.viewportSize()?.width ?? 0;
  test.skip(width >= 600, "phone layout only");
  await openListWithNotice(page, deployment);
  await page.locator(".t.done").first().tap();
  const dock = page.locator(".dock");
  await expect(dock.locator(".pv")).toBeVisible();
  await expect(async () => {
    const noticeBox = await notice(page).boundingBox();
    const dockBox = await dock.boundingBox();
    expect(noticeBox.y + noticeBox.height).toBeLessThanOrEqual(dockBox.y);
  }).toPass();
  await dock.getByRole("button", { name: "View solved board" }).tap();
  await expect(page.locator(".sv-view-panel")).toBeVisible();
});

test("on a wide list, the update notice stays beside Next at the bottom", async ({
  page,
  deployment,
}) => {
  const width = page.viewportSize()?.width ?? 0;
  test.skip(width < 600, "desktop layout only");
  const next = await openListWithNotice(page, deployment);
  const noticeBox = await notice(page).boundingBox();
  const nextBox = await next.boundingBox();
  expect(noticeBox).toBeTruthy();
  expect(nextBox).toBeTruthy();
  // Unchanged 1280 layout: the pill stays at the bottom and sits beside Next, so
  // the two boxes share vertical space rather than stacking.
  expect(noticeBox.y + noticeBox.height).toBeGreaterThan(nextBox.y);
  expect(noticeBox.x).not.toEqual(nextBox.x);
});

for (const view of ["Home", "Play", "Solved"]) {
  test(`${view}: update shows progress and an actionable activation error`, async ({
    page,
    deployment,
  }) => {
    if (view === "Home") {
      await page.goto(deployment.url);
      await expect(page.getByRole("heading", { name: "Sudoku", exact: true })).toBeVisible();
    } else {
      await open(page, deployment);
      if (view === "Solved") {
        const solution = solve(DEMO_PUZZLE);
        for (let index = 1; index < 81; index++) {
          if (DEMO_PUZZLE[index] !== "0") continue;
          await cell(page, index).click();
          await page.keyboard.press(solution[index]);
        }
        await expect(page.getByRole("heading", { name: /^Solved/ })).toBeVisible();
      }
    }
    await publish(page, deployment);
    const bar = notice(page);
    await expect(bar).toHaveClass(view === "Play" ? /inline/ : /pill/);
    await expect(bar.locator(".msg")).toHaveText("New version ready");
    await page.evaluate(() => {
      const send = ServiceWorker.prototype.postMessage;
      ServiceWorker.prototype.postMessage = function (message, ports) {
        if (message.type === "ACTIVATE") throw new Error("Could not update. Please retry.");
        return send.call(this, message, ports);
      };
    });
    await bar.getByRole("button", { name: "Update", exact: true }).tap();
    await expect(bar).toHaveText("Updating…");
    await expect(bar.locator(".spin")).toBeVisible();
    const error = page.locator(".update-error");
    await expect(error).toHaveRole("alert");
    await expect(error).toContainText("Could not update. Please retry.");
    const message = await error.locator("span").boundingBox();
    expect(message.height).toBeLessThan(20); // One line at 14px with 1.3 line height.
    expect(message.x + message.width).toBeLessThan((await error.locator("a").boundingBox()).x);
    await expect(error.getByRole("link", { name: "Reload Sudoku" })).toHaveAttribute(
      "href",
      page.url()
    );
    if (view !== "Play") {
      const alertBox = await error.boundingBox();
      expect((await bar.boundingBox()).y - alertBox.y - alertBox.height).toBeCloseTo(8, 0);
    }
  });
}

test("failed update boot offers a title and reload action without the secondary line", async ({
  page,
  deployment,
}) => {
  // Fail the entry module and stylesheet only. WebKit can retain failed
  // module preloads across reloads, even when the entry bundle changes.
  const entry = /\/assets\/index-[^/]+\.(js|css)$/;
  await page.route(entry, (route) => route.abort());
  await page.goto(`${deployment.url}?_sudoku_update=new`);
  await expect(page).toHaveURL(deployment.url);
  await expect(page.locator("#app")).toBeEmpty();
  await expect(
    page.getByRole("heading", { name: "Couldn't load the update", exact: true })
  ).toBeVisible();
  await expect(page.locator("#app")).not.toContainText("The new version didn't start.");
  const reload = page.getByRole("link", { name: "Reload Sudoku" });
  await expect(reload).toHaveCSS("height", "48px");
  await page.unroute(entry);
  deployment.publish();
  await reload.click();
  await expect(page.getByRole("heading", { name: "Sudoku", exact: true })).toBeVisible();
});
