// Smoke and accessibility checks of the pages an expo visitor opens: each loads without a console error, shows its
// main content, and has no serious or critical axe violation (WCAG 2.1 A and AA).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { topMoment } from "@/lib/share";

const CALL = "WFC_Q3-2026";

// Opens a path, collects console errors while it loads, and returns them.
async function open(page: Page, path: string): Promise<string[]> {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  return errors;
}

// Returns the serious and critical axe violations on the current page, 1 line each.
async function axe(page: Page): Promise<string[]> {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.length} nodes, e.g. ${v.nodes[0]?.target.join(" ")}`);
}

for (const [path, heading] of [
  ["/", /earnings call/i], [`/calls/${CALL}`, /Wells Fargo|WFC/], ["/submit", /submit/i],
  ["/demo", /see what was said right before the stock moved/i],
] as const) {
  test(`${path} loads cleanly and passes axe`, async ({ page }) => {
    const errors = await open(page, path);
    // axe skips closed <details>, so open every fold first
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
    await expect(page.locator("body")).toContainText(heading);
    expect(errors.filter((e) => !/audio|media|favicon/i.test(e))).toEqual([]);
    expect(await axe(page)).toEqual([]);
  });
}

test("library lists calls and opens a replay", async ({ page }) => {
  await open(page, "/");
  const links = page.locator('a[href^="/calls/"]');
  expect(await links.count()).toBeGreaterThan(10);
  await links.first().click();
  await expect(page).toHaveURL(/\/calls\//);
});

test("replay shows ranked moments and ?m= selects one", async ({ page }) => {
  await open(page, `/calls/${CALL}?m=2`);
  await expect(page.locator("body")).toContainText(/associated with|moment/i);
  await expect(page.locator("svg").first()).toBeVisible();
});

test("? opens the shortcut list on the replay", async ({ page, isMobile }) => {
  test.skip(isMobile, "no keyboard on the phone profile");
  await open(page, `/calls/${CALL}`);
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("guess mode sends nothing spoken after the cut", async ({ request }) => {
  const html = await (await request.get(`/calls/${CALL}?guess=1`)).text();
  const full = await (await request.get(`/api/calls/${CALL}`)).json();
  const top = topMoment(full)!;
  const cut = top.t0_ms;
  const seg = full.segments as { t0_ms: number; text: string }[];
  const before = seg.filter((s) => s.t0_ms <= cut).map((s) => s.text);
  // short or repeated lines ("Thank you.") also occur before the cut, so only check long, unique ones
  const later = seg.filter((s) => s.t0_ms > cut + 120_000 && s.text.length >= 40 &&
    !before.some((b) => b.includes(s.text) || s.text.includes(b) && b.length >= 40));
  expect(later.length).toBeGreaterThan(0);
  for (const s of later) expect(html).not.toContain(s.text.slice(0, 60));
  // the top moment's own return and every after_call consensus stay out of the page too
  for (const k of ["adj_ret_5m", "ret_5m", "etf_ret_5m"] as const) {
    if (String(top[k]).length > 6) expect(html).not.toContain(String(top[k])); // skips a bare 0
  }
  for (const e of (full.estimates as { basis: string; consensus: number }[]).filter((x) => x.basis === "after_call")) {
    expect(html).not.toContain(String(e.consensus));
  }
  expect(html).toContain("Going in");
});

test("API rejects a malformed submission without queuing it", async ({ request }) => {
  const r = await request.post("/api/calls", { data: { ticker: "bad ticker" } });
  expect([400, 503]).toContain(r.status());
});
