import type { Page } from "@playwright/test";
import {
  askSso,
  newPerson,
  register,
  sessionOf,
  toldOwner,
  type Account,
} from "../api.js";
import { button, expect, logIn, test } from "../fixtures.js";

/** What an admin chooses in the backoffice, seen by the people who use the app. */

const APP = "edgesimpy";
const OPEN = {
  who_registers: "everyone",
  who_enters: "everyone",
  emails: [] as string[],
  max_accounts: null as number | null,
  max_online: null as number | null,
};

async function change(rules: Partial<typeof OPEN>) {
  const projects = await (await askSso("GET", "/projects")).json();
  const found = projects.find(({ id }: { id: string }) => id === APP);
  const { name, url, methods, redirects, login_url } = found;
  const answer = await askSso("PUT", `/projects/${APP}`, {
    ...{ name, url, methods, redirects, login_url },
    access: { ...OPEN, ...rules },
    by: "arta:e2e",
  });
  expect(answer.status, await answer.text()).toBe(204);
}

/** The switches of the Alerts page of the backoffice */
async function alerts(on: { signups?: boolean; limits?: boolean }) {
  const answer = await askSso("PUT", "/alerts", { ...on, by: "arta:e2e" });
  expect(answer.status, await answer.text()).toBe(200);
}

const told = (text: string) =>
  expect.poll(async () => (await toldOwner(text)).length).toBeGreaterThan(0);

const fillNew = async (page: Page, person: Account) => {
  await page.goto("/login");
  await page.getByRole("switch", { name: "Create account" }).click();
  await page.getByLabel("Full name").fill(person.name);
  await page.getByLabel("Email").fill(person.email);
  await page.getByLabel("Password", { exact: true }).fill(person.password);
  await button(page, "Create account").click();
};

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  await change(OPEN);
  await alerts({ signups: true, limits: true });
});

test("only the invited create an account, and who has one goes on", async ({
  page,
}) => {
  const [old, invited, stranger] = [newPerson(), newPerson(), newPerson()];
  await register(old);
  await change({ who_registers: "list", emails: [invited.email] });
  await fillNew(page, stranger);
  await expect(
    page.getByText("This email is not authorized to register.").last()
  ).toBeVisible();
  await fillNew(page, invited);
  await expect(page).not.toHaveURL(/login/);
  await sessionOf(old);
});

test("the form isn't there while nobody can create an account", async ({
  page,
}) => {
  const old = newPerson();
  await change({});
  await register(old);
  await change({ who_registers: "nobody" });
  await expect(register(newPerson())).rejects.toThrow("new accounts");
  // The app asks again after a minute
  await expect(async () => {
    await page.goto("/login");
    await expect(
      page.getByText("New registrations are currently unavailable")
    ).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 90_000 });
  await expect(page.getByRole("switch", { name: "Create account" })).toHaveCount(0);
  await logIn(page, old);
  await expect(page).not.toHaveURL(/login/);
});

test("who leaves the list leaves the app", async ({ page }) => {
  const [stays, leaves] = [newPerson(), newPerson()];
  await change({});
  for (const person of [stays, leaves]) await register(person);
  await logIn(page, leaves);
  await expect(page).not.toHaveURL(/login/);
  await change({ who_enters: "list", emails: [stays.email] });
  await page.goto("/scenarios");
  await expect(page).toHaveURL(/login/);
  await expect(sessionOf(leaves)).rejects.toThrow("Only invited emails");
  await sessionOf(stays);
});

test("no more people than the limit, until someone leaves", async () => {
  const [one, two] = [newPerson(), newPerson()];
  await change({});
  for (const person of [one, two]) await register(person);
  // The ones of the other tests are still in, and leave with the list
  await change({
    who_enters: "list",
    emails: [one.email, two.email],
    max_online: 1,
  });
  await sessionOf(one);
  await expect(sessionOf(two)).rejects.toThrow("too many people");
  await sessionOf(one);
  await told("reached its limit of people logged in");
});

test("the owner hears when there is no place for more accounts", async () => {
  await change({ max_accounts: 1 });
  await expect(register(newPerson())).rejects.toThrow();
  await told("reached its limit of accounts");
  // Once a day for each limit
  await expect(register(newPerson())).rejects.toThrow();
  await change({});
  const next = newPerson();
  await register(next);
  await told(next.email);
  expect(await toldOwner("reached its limit of accounts")).toHaveLength(1);
});

test("the owner hears about each new account, until turning it off", async () => {
  await change({});
  const [heard, quiet, last] = [newPerson("Bia Lima"), newPerson(), newPerson()];
  await register(heard);
  await told(heard.email);
  const [mail] = await toldOwner(heard.email);
  expect(mail.From.Name).toBe("ARTA SSO");
  expect(mail.Subject).toBe("New account in EdgeSimPy.Web");
  expect(mail.Text).toContain("Bia Lima");

  await alerts({ signups: false });
  await register(quiet);
  await alerts({ signups: true });
  await register(last);
  await told(last.email);
  expect(await toldOwner(quiet.email)).toHaveLength(0);
});
