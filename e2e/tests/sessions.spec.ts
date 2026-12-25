import { newPerson, register, sessionIn, sessionOf } from "../api.js";
import { button, createCity, expect, logIn, test } from "../fixtures.js";

const ELSEWHERE = /^You logged in somewhere else/;
const RESTORED = /^These are your changes from before/;

test("a new login ends the one before, which says why and comes back to the same page", async ({
  page,
  person,
}) => {
  await page.goto("/scenarios");
  await expect(button(page, "New scenario")).toBeVisible();
  await sessionOf(person);
  await page.reload();
  await expect(page).toHaveURL(/login$/);
  await expect(page.getByText(ELSEWHERE)).toBeVisible();

  await page.getByLabel("Email").fill(person.email);
  await page.getByLabel("Password", { exact: true }).fill(person.password);
  await button(page, "Log in").click();
  await expect(page).toHaveURL(/scenarios$/);
});

test("why a login ended is still there after the page loads again", async ({
  page,
  person,
}) => {
  await page.goto("/scenarios");
  await expect(button(page, "New scenario")).toBeVisible();
  await sessionOf(person);
  // The page that is open notices it first: in this click, or in something that it was
  // already asking for, and then there is nothing to click anymore
  await page
    .getByRole("tab", { name: "Account" })
    .click({ timeout: 5_000 })
    .catch(() => null);
  await expect(page.getByText(ELSEWHERE)).toBeVisible();
  await page.reload();
  await expect(page.getByText(ELSEWHERE)).toBeVisible();
});

test("logging out ends the login for every copy of it", async ({
  page,
  person,
}) => {
  const copy = await sessionIn(page);
  await page.goto("/account");
  const answered = page.waitForResponse(
    (response) => response.request().postData()?.includes("logOut") ?? false
  );
  await button(page, "Log out").click();
  await expect(page).toHaveURL(/login$/);
  await expect(page.getByText(/^Your session expired/)).toHaveCount(0);
  await answered;

  await page.evaluate(
    (token) => localStorage.setItem("edgesimpy.session", token),
    copy
  );
  await page.goto("/account");
  await expect(page).toHaveURL(/login$/);
  await expect(page.getByText(/^Your session expired/)).toBeVisible();
  // The next login has nothing to do with it
  await logIn(page, person);
});

test("another tab of the same browser goes on with the new login", async ({
  page,
  person,
}) => {
  const other = await page.context().newPage();
  await other.goto("/scenarios");
  await expect(button(other, "New scenario")).toBeVisible();
  await page.goto("/account");
  await button(page, "Log out").click();
  await expect(page).toHaveURL(/login$/);
  await logIn(page, person);

  await other.getByRole("tab", { name: "Account" }).click();
  await expect(other.getByText(person.email, { exact: true }).first()).toBeVisible();
  await other.close();
});

test("a city that wasn't saved comes back after logging in again", async ({
  page,
  person,
}) => {
  await createCity(page);
  const name = page.getByLabel("Name", { exact: true });
  await name.fill("Salvador centre");
  await sessionOf(person);
  await button(page, "Save").click();
  await expect(page.getByText(ELSEWHERE)).toBeVisible();

  await page.getByLabel("Email").fill(person.email);
  await page.getByLabel("Password", { exact: true }).fill(person.password);
  await button(page, "Log in").click();
  await expect(page).toHaveURL(/scenarios\/new$/);
  await expect(page.getByText(RESTORED)).toBeVisible();
  await expect(name).toHaveValue("Salvador centre");
  await button(page, "Save").click();
  await expect(page).toHaveURL(/scenarios$/);

  // Changing a saved one, and closing the page
  await page.getByText("Salvador centre").click();
  await expect(page.getByText(RESTORED)).toHaveCount(0);
  await name.fill("Salvador port");
  await page.reload();
  await expect(name).toHaveValue("Salvador port");
  await button(page, "Discard them").click();
  await expect(name).toHaveValue("Salvador centre");
  await page.reload();
  await expect(name).toHaveValue("Salvador centre");
  await expect(page.getByText(RESTORED)).toHaveCount(0);

  // It is only of who was writing
  await name.fill("A secret plan");
  await page.goto("/account");
  await button(page, "Log out").click();
  const someone = newPerson("Bia Lima");
  await register(someone);
  await expect(page).toHaveURL(/login$/);
  await logIn(page, someone);
  await createCity(page);
  await expect(name).not.toHaveValue("A secret plan");
  await expect(page.getByText(RESTORED)).toHaveCount(0);
});

test("a simulation being prepared is there after logging out and in", async ({
  page,
  person,
}) => {
  await button(page, "Try the example city").click();
  await expect(button(page, "Start simulation")).toBeVisible();
  await expect(page.getByText(RESTORED)).toHaveCount(0);
  await page.getByLabel(/^Steps/).fill("25");
  const address = page.url();
  // On a computer it is next to every page
  await button(page, "Log out").click();
  await expect(page).toHaveURL(/login$/);
  // Even after closing and opening the page
  await page.reload();
  await logIn(page, person);
  await expect(page).toHaveURL(address);
  await expect(page.getByText(RESTORED)).toBeVisible();
  await expect(page.getByLabel(/^Steps/)).toHaveValue("25");
  await button(page, "Start simulation").click();
  await expect(button(page, "Play")).toBeVisible({ timeout: 60_000 });

  // Once it starts, there is nothing to bring back
  await page.goto(address);
  await expect(page.getByLabel(/^Steps/)).toHaveValue("60");
});

test("the most common passwords are refused", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("switch", { name: "Create account" }).click();
  await page.getByLabel("Name and surname").fill("Ana Souza");
  await page.getByLabel("Email").fill(newPerson().email);
  await page.getByLabel("Password", { exact: true }).fill("P@ssw0rd!");
  await button(page, "Create account").click();
  await expect(page.getByText(/^This password is too common/)).toBeVisible();
});
