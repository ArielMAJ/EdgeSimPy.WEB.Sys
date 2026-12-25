import type { Page } from "@playwright/test";
import {
  SSO_ADMIN_KEY,
  SITE_URL,
  SSO_URL,
  linkIn,
  newPerson,
  register,
  senderOf,
  sessionOf,
  type Account,
} from "../api.js";
import { button, expect, test } from "../fixtures.js";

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

test("someone deletes the ARTA account, and the one of the app stays", async ({
  page,
}) => {
  const person = newPerson();
  await register(person);
  await signUp(page, person);
  await page.goto(`${SITE_URL}/privacy`);
  await expect(page.getByRole("link", { name: "privacy@example.com" })).toBeVisible();
  await page.getByRole("link", { name: "Delete account" }).click();
  await page.getByLabel("Your password").fill(person.password);
  await button(page, "Delete my account forever").click();
  await expect(page.getByText("Your account was deleted")).toBeVisible();
  await enter(page, person);
  await expect(page.getByText("The email or the password is wrong.")).toBeVisible();
  await sessionOf(person);
});

test("the backoffice creates an app, and its key works in the SSO until it is turned off", async () => {
  const send = (method: string, path: string, body?: object, key = SSO_ADMIN_KEY) =>
    fetch(`${SSO_URL}${path}`, {
      method,
      headers: { "API-KEY": key, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
  const by = "arta:e2e";
  const id = `e2e-${Date.now()}`;
  const url = "https://made.example.com";
  // Not even the key of an app does this
  expect((await send("GET", "/projects", undefined, "wrong")).status).toBe(403);
  const { key } = await (
    await send("POST", "/projects", { id, name: id, url, by })
  ).json();
  const ask = () => send("GET", "/auth/methods", undefined, key);
  expect(await (await ask()).json()).toEqual({ methods: ["password"] });
  expect((await send("GET", "/projects", undefined, key)).status).toBe(403);

  // Its accounts are only its own
  const person = newPerson();
  const made = await send(
    "POST",
    "/user/register",
    { ...person, send_email: false },
    key
  );
  expect(made.status).toBe(200);
  await expect(sessionOf(person)).rejects.toThrow("Invalid email or password.");

  const off = { is_active: false, by };
  expect((await send("PUT", `/projects/${id}/active`, off)).status).toBe(204);
  expect((await ask()).status).toBe(403);
});

test("the site has only its pages, and the SSO only answers to who has a key", async () => {
  for (const path of ["/auth/token", "/user/me", "/projects", "/admin", "/docs"]) {
    expect((await fetch(`${SITE_URL}${path}`)).status).toBe(404);
  }
  for (const key of ["", "wrong"]) {
    const answer = await fetch(`${SSO_URL}/auth/methods`, {
      headers: key ? { "API-KEY": key } : {},
    });
    expect(answer.status).toBe(403);
  }
});
