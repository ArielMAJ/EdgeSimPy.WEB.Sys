import { existsSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import {
  BEFORE,
  SITE_URL,
  SSO_URL,
  ask,
  linkIn,
  newPerson,
  register,
  senderOf,
  sessionOf,
  type Account,
} from "../api.js";
import { button, expect, logIn, test } from "../fixtures.js";

/** The pages of the ARTA account, and how the accounts of the app live beside it. */

async function signUp(page: Page, { name, email, password }: Account) {
  await page.goto(`${SITE_URL}/signup`);
  await page.getByLabel("Name and surname").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Create account").click();
  await expect(page.getByRole("heading", { name: "Your apps" })).toBeVisible();
}

async function enter(page: Page, { email, password }: Account) {
  await page.goto(`${SITE_URL}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Log in").click();
}

test("someone creates an ARTA account, confirms it and changes the password", async ({
  page,
  browser,
}) => {
  const person = newPerson();
  await signUp(page, person);
  await expect(page.getByText(/isn't confirmed yet/)).toBeVisible();

  const confirm = await linkIn(person.email, "Confirm");
  expect(confirm.startsWith(`${SITE_URL}/confirm-email#token=`)).toBe(true);
  expect(await senderOf(person.email)).toBe("ARTA");
  await page.goto(confirm);
  await button(page, "Confirm email").click();
  await expect(page.getByText("Your email is confirmed")).toBeVisible();
  expect(page.url()).not.toContain("token");
  await page.goto(SITE_URL);
  await expect(page.getByText(/isn't confirmed yet/)).toHaveCount(0);

  const context = await browser.newContext();
  const phone = await context.newPage();
  await phone.goto(`${SITE_URL}/forgot-password`);
  await phone.getByLabel("Email").fill(person.email);
  await button(phone, "Send link").click();
  await expect(phone.getByText("Look at your email")).toBeVisible();
  await phone.goto(await linkIn(person.email, "Choose a new password"));
  const password = "Another-for-tests-2!";
  await phone.getByLabel("New password").fill(password);
  await button(phone, "Change password").click();
  await expect(phone.getByText(/Your password was changed/)).toBeVisible();
  await enter(phone, { ...person, password });
  await expect(phone.getByRole("heading", { name: "Your apps" })).toBeVisible();
  await context.close();
  // The first device is logged out
  await page.reload();
  await expect(page).toHaveURL(/\/login$/);
});

test("an account of the app doesn't open the ARTA account, nor the other way around", async ({
  page,
}) => {
  const [ofApp, ofArta] = [newPerson(), newPerson()];
  await register(ofApp);
  await enter(page, ofApp);
  await expect(page.getByText("The email or the password is wrong.")).toBeVisible();

  await signUp(page, ofArta);
  await expect(sessionOf(ofArta)).rejects.toThrow("Invalid email or password.");

  // The same email can have both, each one with its password
  const both = { ...ofApp, password: "Another-for-tests-2!" };
  await button(page, "Log out").click();
  await signUp(page, both);
  await sessionOf(ofApp);
  await expect(sessionOf(both)).rejects.toThrow("Invalid email or password.");
});

test("the site has only its pages, and the SSO only answers to who has a key", async () => {
  for (const path of ["/auth/token", "/user/me", "/user/register", "/docs"]) {
    expect((await fetch(`${SITE_URL}${path}`)).status).toBe(404);
  }
  for (const key of ["", "wrong"]) {
    const answer = await fetch(`${SSO_URL}/auth/methods`, {
      headers: key ? { "API-KEY": key } : {},
    });
    expect(answer.status).toBe(403);
  }
});

test("who had an account before the app was registered logs in again and finds everything", async ({
  page,
}) => {
  test.skip(!existsSync(BEFORE), "Only after `make e2e-before`");
  const { person, token, city } = JSON.parse(readFileSync(BEFORE, "utf8"));
  // Everybody logs in again, once
  await expect(async () => {
    await expect(ask("{ currentUser { email } }", {}, token)).rejects.toThrow();
  }).toPass({ timeout: 60_000 }); // The BFF remembers sessions for 30 seconds
  // What people make belongs to the number of the account, which has to be the same
  await logIn(page, person);
  await page.goto(city);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("From before");
  await enter(page, person);
  await expect(page.getByText("The email or the password is wrong.")).toBeVisible();
});
