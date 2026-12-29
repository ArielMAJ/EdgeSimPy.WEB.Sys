import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures.js";

const LIGHT = "rgb(237, 242, 246)";
const DARK = "rgb(13, 25, 36)";

/** The colour that is seen in the middle of the page, below texts and pictures. */
const background = (page: Page) =>
  page.evaluate(() => {
    const seen = document
      .elementsFromPoint(innerWidth * 0.75, innerHeight - 5)
      .map((element) => getComputedStyle(element).backgroundColor)
      .find((color) => color !== "rgba(0, 0, 0, 0)");
    return seen ?? "nothing";
  });

/** Presses at one side, moves a part of the width and lets go. */
async function drag(page: Page, target: Locator, from: number, to: number) {
  // Waits until it stops: what is around may still be opening or closing
  await target.hover();
  const box = (await target.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * from, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to, y, { steps: 12 });
  // Still for a moment, so that it isn't a flick
  await page.waitForTimeout(150);
  await page.mouse.move(box.x + box.width * to, y + 1);
  await page.mouse.up();
  // The click that ends a drag is ignored, and so is a key in the same instant
  await page.waitForTimeout(50);
}

for (const [colorScheme, color] of [
  ["light", LIGHT],
  ["dark", DARK],
] as const) {
  test.describe(`in a ${colorScheme} device`, () => {
    test.use({ colorScheme });

    test("the background is right before the app loads", async ({ page }) => {
      await page.route("**/_expo/**", () => undefined);
      await page.goto("/login", { waitUntil: "commit" });
      await expect.poll(() => background(page)).toBe(color);
    });

    test("and while a page loads", async ({ person, page }) => {
      let wait = true;
      await page.route(/web\/(guide|account)-/, async (route) => {
        while (wait) await new Promise((later) => setTimeout(later, 50));
        await route.continue();
      });
      await page.goto("/guide");
      await expect(page.getByText("Scenarios").first()).toBeVisible();
      await expect.poll(() => background(page)).toBe(color);
      wait = false;
      await expect(page.getByText("Glossary")).toBeVisible();
      await expect(person.email).toBeTruthy();
    });
  });
}

test("the login switch changes wherever it is pressed, and can be dragged", async ({
  page,
}) => {
  await page.goto("/login");
  const form = page.getByRole("switch", { name: "Create account" });
  const box = (await form.boundingBox())!;
  const left = { position: { x: 20, y: box.height / 2 } };
  await form.click(left);
  await expect(form).toBeChecked();
  await expect(page.getByLabel("Full name")).toBeVisible();
  await form.click(left);
  await expect(form).not.toBeChecked();

  await drag(page, form, 0.25, 0.8);
  await expect(form).toBeChecked();
  // Not far enough
  await drag(page, form, 0.75, 0.6);
  await expect(form).toBeChecked();
  await drag(page, form, 0.75, 0.2);
  await expect(form).not.toBeChecked();

  await form.press(" ");
  await expect(form).toBeChecked();
});

test("light and dark can be dragged", async ({ page }) => {
  await page.goto("/login");
  const dark = page.getByRole("switch", { name: "Dark mode" });
  await drag(page, dark, 0.25, 0.8);
  await expect(dark).toBeChecked();
  await drag(page, dark, 0.75, 0.2);
  await expect(dark).not.toBeChecked();
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");

  await page.getByRole("button", { name: "Language and appearance" }).click();
  const choice = page.getByRole("radiogroup", { name: "Appearance" });
  await drag(page, choice, 0.16, 0.85);
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await page.getByRole("radio", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
});

test("the choice changes while it is dragged, before letting it go", async ({
  person,
  page,
}) => {
  expect(person.email).toBeTruthy();
  await page.goto("/guide");
  const choice = page.getByRole("radiogroup").last();
  const options = choice.getByRole("radio");
  await choice.scrollIntoViewIfNeeded();
  const box = (await choice.boundingBox())!;
  const part = box.width / (await options.count());
  const y = box.y + box.height / 2;
  const to = (options: number) =>
    page.mouse.move(box.x + part * (0.5 + options), y, { steps: 8 });

  await to(0);
  await page.mouse.down();
  await to(0.4);
  await page.waitForTimeout(300);
  await expect(options.nth(0)).toBeChecked();
  await to(0.7);
  await expect(options.nth(1)).toBeChecked();
  // The same drag goes on
  await to(2);
  await expect(options.nth(2)).toBeChecked();
  await to(0);
  await expect(options.nth(0)).toBeChecked();
  await page.mouse.up();
  await expect(options.nth(0)).toBeChecked();
});
