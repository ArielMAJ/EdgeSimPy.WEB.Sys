import type { Page } from "@playwright/test";
import { button, expect, simulateExample, test } from "../fixtures.js";

const WRONG = "Invalid email or password.";

const toast = (page: Page, text: string | RegExp) =>
  page.getByRole("alert").filter({ hasText: text });

const logInWrong = async (page: Page) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("nobody@example.com");
  await page.getByLabel("Password", { exact: true }).fill("not-the-password");
  await button(page, "Log in").click();
  await expect(toast(page, WRONG)).toBeVisible();
};
/** From 0 to 1, how much of the line is still there */
const timeLeft = (page: Page) =>
  toast(page, WRONG).evaluate((alert) => {
    const width = (element: Element) => element.getBoundingClientRect().width;
    const line = alert.firstElementChild!.lastElementChild!;
    return width(line) / width(alert);
  });

test("an error goes away by itself, but waits while the mouse is over it", async ({
  page,
}) => {
  await logInWrong(page);
  await toast(page, WRONG).hover();
  const before = await timeLeft(page);
  expect(before).toBeLessThan(1);
  // Longer than all of its time
  await page.waitForTimeout(6_000);
  await expect(toast(page, WRONG)).toBeVisible();
  expect(await timeLeft(page)).toBeCloseTo(before, 1);
  await page.mouse.move(5, 500);
  await expect(toast(page, WRONG)).toHaveCount(0, { timeout: 7_000 });
});

test("an error can be dragged away, and comes back when it isn't enough", async ({
  page,
}) => {
  await logInWrong(page);
  const drag = async (by: number) => {
    const box = (await toast(page, WRONG).boundingBox())!;
    const [x, y] = [box.x + 120, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + by, y, { steps: 8 });
    await page.waitForTimeout(150);
    await page.mouse.move(x + by + Math.sign(by), y);
    await page.mouse.up();
    return box.x;
  };
  const place = await drag(-40);
  await expect
    .poll(async () => (await toast(page, WRONG).boundingBox())?.x)
    .toBeCloseTo(place, 0);
  await drag(-160);
  await expect(toast(page, WRONG)).toHaveCount(0, { timeout: 2_000 });
});

test("an error shows over the sheet where it happened", async ({
  page,
  person,
}) => {
  expect(person.email).toBeTruthy();
  await simulateExample(page);
  await button(page, "Share").first().click();
  const save = button(page, "Save").last();
  await expect(save).toBeVisible();
  await page.route("**/graphql*", (route) =>
    route.request().postData()?.includes("mutation")
      ? route.fulfill({
          json: { errors: [{ message: "Not now.", code: "X" }] },
        })
      : route.continue()
  );
  await save.click();
  const alert = toast(page, "Not now.");
  await expect(alert).toBeVisible();
  // Nothing covers it
  await alert.getByRole("button", { name: "Dismiss" }).click();
  await expect(alert).toHaveCount(0);
  await expect(save).toBeVisible();
});
