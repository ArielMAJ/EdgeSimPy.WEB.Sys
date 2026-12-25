import { test as base, expect, type Page } from "@playwright/test";
import { newPerson, register, type Account } from "./api.js";

export async function logIn(page: Page, { email, password }: Account) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Log in").click();
  await expect(page).not.toHaveURL(/login/);
}

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });

/** From the first page. An earlier app asks if the city is good before opening it. */
export async function createCity(page: Page) {
  await button(page, "Create my own").click();
  const use = button(page, "Use this city");
  const save = button(page, "Save");
  await expect(use.or(save)).toBeVisible();
  if (await use.isVisible()) await use.click();
}

/** The example city, simulated with one algorithm. Ends in the recording. */
export async function simulateExample(page: Page) {
  await button(page, "Try the example city").click();
  await button(page, "Start simulation").click();
  await expect(button(page, "Play")).toBeVisible({ timeout: 60_000 });
}

export const test = base.extend<{ person: Account; noErrors: void }>({
  /** Someone new, already logged in. */
  person: async ({ page }, use) => {
    const person = newPerson();
    await register(person);
    await logIn(page, person);
    await use(person);
  },
  noErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await use();
      expect(errors, "errors in the page").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
