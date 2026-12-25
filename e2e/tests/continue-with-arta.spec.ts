import type { Page } from "@playwright/test";
import {
  SITE_URL,
  linkIn,
  newPerson,
  register,
  sessionOf,
  type Account,
} from "../api.js";
import { button, expect, logIn, test } from "../fixtures.js";

/** Logging in to the app with the ARTA account, and connecting it to the account there. */

/** Only the ARTA account, in its own pages */
async function signUp(page: Page, { name, email, password }: Account) {
  await page.getByLabel("Name and surname").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Create account").click();
}
async function haveArta(page: Page, person: Account) {
  await page.goto(`${SITE_URL}/signup`);
  await signUp(page, person);
  await page.goto(await linkIn(person.email, "Confirm"));
  await button(page, "Confirm email").click();
  await expect(page.getByText("Your email is confirmed")).toBeVisible();
}
const goOn = async (page: Page) => {
  await page.goto("/login");
  await button(page, "Continue with ARTA").click();
};
const isInside = async (page: Page, { email }: Account) => {
  await expect(page).not.toHaveURL(/login|3008/);
  await page.goto("/account");
  await expect(page.getByText(email, { exact: true })).toBeVisible();
};
const logOut = async (page: Page) => {
  await button(page, "Log out").first().click();
  await expect(page).toHaveURL(/\/login$/);
};

test("someone new creates the ARTA account on the way, and the next time is one click", async ({
  page,
}) => {
  const person = newPerson();
  // They come back to the page that they had opened
  await page.goto("/guide");
  await button(page, "Continue with ARTA").click();
  await page.getByRole("link", { name: "Create account" }).click();
  await signUp(page, person);
  await page.goto(await linkIn(person.email, "Confirm"));
  await button(page, "Confirm email").click();
  await page.getByRole("link", { name: "Continue to EdgeSimPy.Web" }).click();
  await button(page, "Continue").click();
  await expect(page).toHaveURL(/\/guide$/);
  await isInside(page, person);
  // It is the only way in, so it stays
  await expect(button(page, "Disconnect ARTA account")).toBeDisabled();

  await logOut(page);
  await goOn(page);
  await isInside(page, person);

  // From the list of apps too
  await logOut(page);
  await page.goto(SITE_URL);
  await page.getByRole("link", { name: "EdgeSimPy.Web" }).click();
  await isInside(page, person);
});

test("who came with ARTA adds a password, and then can disconnect it", async ({
  page,
}) => {
  const person = newPerson();
  await haveArta(page, person);
  await goOn(page);
  await button(page, "Continue").click();
  await isInside(page, person);
  await button(page, "Add password").click();
  await expect(page.getByText(/^We sent a link to/)).toBeVisible();

  await page.goto(await linkIn(person.email, "Choose a new password"));
  const here = { ...person, password: "Another-for-tests-2!" };
  await page.getByLabel("New password").fill(here.password);
  await button(page, "Change password").click();
  await expect(page.getByText(/^Your password was changed/)).toBeVisible();

  await logIn(page, here);
  await page.goto("/account");
  await expect(button(page, "Add password")).toHaveCount(0);
  await button(page, "Disconnect ARTA account").click();
  await expect(button(page, "Connect ARTA account")).toBeVisible();
});

test("who already has an account here connects both with its password", async ({
  page,
}) => {
  const person = newPerson();
  await register(person);
  const arta = { ...person, password: "Another-for-tests-2!" };
  await haveArta(page, arta);
  await goOn(page);
  await button(page, "Continue").click();
  await expect(page.getByText("You already have an account here")).toBeVisible();

  // The email alone, or the password of the other account, opens nothing
  const password = page.getByLabel("Password of your account here");
  await password.fill(arta.password);
  await button(page, "Connect the accounts").click();
  await expect(page.getByText("This password is wrong.")).toBeVisible();
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login$/);

  await goOn(page);
  await password.fill(person.password);
  await button(page, "Connect the accounts").click();
  await isInside(page, person);
  await logOut(page);
  await goOn(page);
  await isInside(page, person);

  // The password still works, and without ARTA it is the only one
  await sessionOf(person);
  await page.evaluate(() => localStorage.clear());
  await logIn(page, person);
  await page.goto("/account");
  await button(page, "Disconnect ARTA account").click();
  await expect(button(page, "Connect ARTA account")).toBeVisible();
  await logOut(page);
  await goOn(page);
  await expect(page.getByText("You already have an account here")).toBeVisible();
});

test("an ARTA account with another email is connected from the account page", async ({
  page,
}) => {
  const [here, arta] = [newPerson(), newPerson()];
  await register(here);
  await haveArta(page, arta);
  await logIn(page, here);
  await page.goto("/account");
  await button(page, "Connect ARTA account").click();
  await button(page, "Continue").click();
  await expect(page.getByText("Confirm that it is you")).toBeVisible();
  await page.getByLabel("Password of your account here").fill(here.password);
  await button(page, "Connect the accounts").click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(button(page, "Disconnect ARTA account")).toBeVisible();
  await logOut(page);
  await goOn(page);
  await isInside(page, here);
});

test("who gives up in the page of ARTA comes back without logging in", async ({
  page,
}) => {
  await haveArta(page, newPerson());
  await goOn(page);
  await button(page, "Cancel").click();
  await expect(page.getByText(/You didn't let ARTA/)).toBeVisible();
  await button(page, "Go back").click();
  await expect(page).toHaveURL(/\/login$/);
});
