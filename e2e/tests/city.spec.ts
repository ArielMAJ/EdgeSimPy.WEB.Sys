import { type Page, type Browser } from "@playwright/test";
import { newPerson, register } from "../api.js";
import { button, expect, logIn, test } from "../fixtures.js";

const tab = (page: Page, name: string | RegExp) =>
  page.getByRole("radio", { name });

async function onPhone(browser: Browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const person = newPerson();
  await register(person);
  await logIn(page, person);
  return page;
}

/** What is really in a city, from the file that anyone can download. */
async function download(page: Page) {
  const waiting = page.waitForEvent("download");
  await button(page, "Download").click();
  const file = await waiting;
  const chunks: Buffer[] = [];
  for await (const chunk of await file.createReadStream()) {
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}
type Item = { attributes: { coordinates: number[]; cpu_demand: number } };
const where = (items: Item[]) =>
  items.map(({ attributes }) => String(attributes.coordinates)).join();

test("a city is drawn at random, all of it or only a part, and undone", async ({
  page,
  person,
}) => {
  await page.goto("/scenarios/new");
  const first = await download(page);
  await button(page, "Where users are").click();
  const users = await download(page);
  expect(where(users.User)).not.toBe(where(first.User));
  expect(where(users.EdgeServer)).toBe(where(first.EdgeServer));

  // It says that this one would be lost, and it can come back
  await expect(page.getByText(/^This makes a whole new city/)).toBeVisible();
  await button(page, "Draw everything again").click();
  const all = await download(page);
  expect(where(all.EdgeServer)).not.toBe(where(first.EdgeServer));
  await button(page, "Undo").click();
  await button(page, "Undo").click();
  expect(await download(page)).toEqual(first);
  await expect(button(page, "Undo")).toBeDisabled();
});

test("the size of a city changes in the map, keeps what it has, and it runs", async ({
  page,
  person,
}) => {
  await page.goto("/scenarios/new");
  await tab(page, "Map").click();
  const first = await download(page);
  await button(page, "More: Places across").click();
  const wider = await download(page);
  expect(wider.BaseStation).toHaveLength(first.BaseStation.length + 4);
  expect(wider.User).toEqual(first.User);
  expect(wider.EdgeServer).toEqual(first.EdgeServer);

  // What was at the edges moves, and nothing is lost
  await page.getByLabel("Places across", { exact: true }).fill("2");
  await page.getByLabel("Places down", { exact: true }).fill("3");
  await page.getByLabel("Name", { exact: true }).click();
  await expect(page.getByText(/^What was in the places you removed/)).toBeVisible();
  const smaller = await download(page);
  expect(smaller.BaseStation).toHaveLength(2 * 3 + 1);
  expect(smaller.User).toHaveLength(first.User.length);
  expect(smaller.EdgeServer).toHaveLength(first.EdgeServer.length);

  // Growing it again brings it back, and going back is one step
  await page.getByLabel("Places across", { exact: true }).fill("4");
  await page.getByLabel("Places down", { exact: true }).fill("4");
  await page.getByLabel("Name", { exact: true }).click();
  expect(await download(page)).toEqual(first);
  await button(page, "Less: Places across").click();
  await button(page, "Less: Places down").click();
  await button(page, "Undo").click();
  expect(await download(page)).toEqual(first);

  // The random page says that it leaves this city alone
  await button(page, "Less: Places across").click();
  await tab(page, "Random").click();
  await expect(page.getByText(/^Choosing here doesn't change your city/)).toBeVisible();
  await expect(button(page, "Draw a new city like this")).toBeVisible();

  await page.getByLabel("Name", { exact: true }).fill("Small city");
  await button(page, "Save").click();
  await expect(page).toHaveURL(/scenarios$/);
  await button(page, "Simulate").first().click();
  await button(page, "Start simulation").click();
  await expect(button(page, "Play")).toBeVisible({ timeout: 60_000 });
});

test("a saved city opens in the same page, and any part is changed by hand", async ({
  page,
  person,
}) => {
  await page.goto("/scenarios/new");
  await page.getByLabel("Name", { exact: true }).fill("Salvador centre");
  await button(page, "Save").click();
  await expect(page).toHaveURL(/scenarios$/);
  await page.getByText("Salvador centre").click();
  for (const name of ["Map", "Random", "All", "Issues"]) {
    await expect(tab(page, name)).toBeVisible();
  }
  await tab(page, "All").click();
  await page.getByRole("button", { name: /^Users 1\b/ }).first().click();
  await tab(page, "Walks around").click();
  await button(page, "Save changes").click();
  await expect(page.getByText(/^Not saved yet\. A draft stays/)).toBeVisible();
  await button(page, "Save").click();
  await expect(page).toHaveURL(/scenarios$/);
});

test("on a phone the whole city is in sight, and comes closer", async ({
  browser,
}) => {
  const page = await onPhone(browser);
  await page.goto("/scenarios/new");
  await tab(page, "Map").click();
  const map = page.locator('svg[aria-label^="Map with"]');
  await expect(map).toBeVisible();
  const box = async () => (await map.boundingBox())!;
  // It may begin near the bottom of the screen
  await map.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const all = await box();
  expect(all.x).toBeGreaterThanOrEqual(0);
  expect(all.x + all.width).toBeLessThanOrEqual(390);

  await button(page, "Closer").click();
  await expect.poll(async () => (await box()).width).toBeGreaterThan(all.width * 1.4);
  const near = await box();
  const session = await page.context().newCDPSession(page);
  const [x, y] = [180, Math.min(700, Math.max(120, all.y + 150))];
  const touch = (type: string, dx = 0) =>
    session.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints: type === "touchEnd" ? [] : [{ x: x + dx, y }],
    });
  await touch("touchStart");
  for (const dx of [-10, -25, -40, -60]) await touch("touchMove", dx);
  await touch("touchEnd");
  expect((await box()).x).toBeLessThan(near.x - 20);
  await button(page, "See all of it").click();
  await expect.poll(async () => Math.round((await box()).width)).toBe(
    Math.round(all.width)
  );
  await page.context().close();
});
