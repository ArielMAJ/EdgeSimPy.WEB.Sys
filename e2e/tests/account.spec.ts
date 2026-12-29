import { newPerson } from "../api.js";
import { button, expect, logIn, test } from "../fixtures.js";

test("someone creates an account, leaves and comes back", async ({ page }) => {
  const person = newPerson();
  await page.goto("/");
  await expect(page).toHaveURL(/login/);

  await page.getByRole("switch", { name: "Create account" }).click();
  await page.getByLabel("Full name").fill(person.name);
  await page.getByLabel("Email").fill(person.email);
  await page.getByLabel("Password", { exact: true }).fill("tooweak");
  const rule = (name: string | RegExp) => page.getByRole("checkbox", { name });
  await expect(rule("One letter")).toBeChecked();
  await expect(rule("At least 8 characters")).not.toBeChecked();
  await expect(rule("One number")).not.toBeChecked();
  await expect(button(page, "Create account")).toBeDisabled();
  await page.getByLabel("Password", { exact: true }).fill(person.password);
  await button(page, "Create account").click();
  await expect(page.getByText("Getting started")).toBeVisible();

  await page.goto("/account");
  await expect(page.getByText(person.email, { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Initial credits")).toBeVisible();
  await button(page, "Log out").click();
  await expect(page).toHaveURL(/login/);

  await logIn(page, person);
  await expect(page.getByText("Getting started")).toBeVisible();
});

test("a wrong password doesn't open an account", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("nobody@example.com");
  await page
    .getByLabel("Password", { exact: true })
    .fill("Not-the-password-1!");
  await button(page, "Log in").click();
  await expect(page.getByText("Invalid email or password.")).toBeVisible();
  await expect(page).toHaveURL(/login/);
});
