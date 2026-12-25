import {
  ADMINS,
  ask,
  linkIn,
  newPerson,
  register,
  sendEmailsTo,
  sessionIn,
  sessionOf,
} from "../api.js";
import { button, expect, logIn, test } from "../fixtures.js";

const NOTICE = /^Confirm your email to run simulations/;

const FORGOT = "Forgot your password?";

test("an admin turns emails on for one person", async ({ browser, page }) => {
  await sendEmailsTo();
  await page.goto("/login");
  await expect(button(page, "Log in")).toBeVisible();
  await expect(button(page, FORGOT)).toHaveCount(0);
  for (const path of ["forgot-password", "reset-password", "confirm-email"]) {
    await page.goto(`/${path}#token=none`);
    await expect(page).toHaveURL(/login$/);
  }

  const [chosen, other] = [newPerson(), newPerson("Bia Lima")];
  const context = await browser.newContext();
  const admin = await context.newPage();
  await logIn(admin, ADMINS.emails);
  await admin.getByRole("tab", { name: "Admin" }).click();
  await expect(admin.getByText("Off for everyone")).toBeVisible();
  await button(admin, "Change Emails").click();
  await admin.getByRole("checkbox", { name: "Turned on" }).click();
  await admin.getByRole("radio", { name: "Chosen people" }).click();
  await admin.getByLabel("Always have it").fill(chosen.email);
  await button(admin, "Add").click();
  await expect(button(admin, `Remove ${chosen.email}`)).toBeVisible();
  await button(admin, "Save").click();
  await expect(button(admin, "Save")).toHaveCount(0);
  await expect(admin.getByText("On for 1 chosen person")).toBeVisible();

  await register(other);
  await register(chosen);
  await linkIn(chosen.email, "Confirm");
  await logIn(page, chosen);
  await expect(page.getByText(NOTICE)).toBeVisible();
  const others = await browser.newPage();
  await others.goto("/login");
  await expect(button(others, FORGOT)).toBeVisible();
  await logIn(others, other);
  await expect(others.getByText("Start here")).toBeVisible();
  await expect(others.getByText(NOTICE)).toHaveCount(0);
  await others.close();

  // Off is off, also for who was chosen
  await button(admin, "Change Emails").click();
  await admin.getByRole("checkbox", { name: "Turned on" }).click();
  await button(admin, "Save").click();
  await expect(button(admin, "Save")).toHaveCount(0);
  await expect(admin.getByText("Off for everyone")).toBeVisible();
  await button(admin, "Change Emails").click();
  await expect(
    admin.getByText(/^On for 1 chosen person, by Ada/).first()
  ).toBeVisible();
  await context.close();
  await page.reload();
  await expect(page.getByText("Start here")).toBeVisible();
  await expect(page.getByText(NOTICE)).toHaveCount(0);
});

test("simulations only run after confirming the email", async ({
  page,
  context,
}) => {
  const person = newPerson();
  await sendEmailsTo(person.email);
  await register(person);
  await logIn(page, person);
  await expect(page.getByText(NOTICE)).toBeVisible();

  // Looking around works
  await button(page, "Try the example city").click();
  await expect(page.getByText("Confirm your email to start.")).toBeVisible();
  await expect(button(page, "Start simulation")).toBeDisabled();
  // And the server refuses it too, not only the page
  const token = await sessionIn(page);
  const { scenarios } = await ask("{ scenarios { id } }", {}, token);
  await expect(
    ask(
      "mutation ($input: RunInput!) { createRun(input: $input) { id } }",
      { input: { scenarioId: scenarios[0].id, algorithm: "ignis" } },
      token
    )
  ).rejects.toThrow("Confirm your email");

  const first = await linkIn(person.email, "Confirm");
  await button(page, "Send again").click();
  await expect(page.getByText(/^Sent. Look for it/)).toBeVisible();
  await expect.poll(() => linkIn(person.email, "Confirm")).not.toBe(first);

  // Another link cancels the previous one
  const other = await context.newPage();
  await other.goto(first);
  await expect(other.getByText(/already used or is too old/)).toBeVisible();
  await other.close();
  const link = await linkIn(person.email, "Confirm");
  const mail = await context.newPage();
  await mail.goto(link);
  await expect(mail.getByText(/Your email is confirmed/)).toBeVisible();
  // The secret of the link leaves the address
  expect(mail.url()).not.toContain("token");
  await mail.close();

  await page.reload();
  await expect(button(page, "Start simulation")).toBeEnabled();
  await expect(page.getByText(NOTICE)).toHaveCount(0);
  await button(page, "Start simulation").click();
  await expect(button(page, "Play")).toBeVisible({ timeout: 60_000 });
});

test("someone who forgot the password chooses a new one", async ({
  page,
  person,
  browser,
}) => {
  await sendEmailsTo(person.email);
  // Another device, without a session
  const context = await browser.newContext();
  const phone = await context.newPage();
  await phone.goto("/login");
  await button(phone, FORGOT).click();
  // The login page has an email box too, and stays for a moment
  await expect(button(phone, "Log in")).toHaveCount(0);
  await phone.getByRole("textbox", { name: "Email" }).fill(person.email);
  await button(phone, "Send link").click();
  await expect(phone.getByText("Look at your email")).toBeVisible();

  const link = await linkIn(person.email, "Choose a new password");
  await phone.goto(link);
  const password = "Another-for-tests-2!";
  await phone.getByLabel("New password").fill("weak");
  await expect(button(phone, "Change password")).toBeDisabled();
  await phone.getByLabel("New password").fill(password);
  await button(phone, "Change password").click();
  await expect(phone.getByText(/Your password was changed/)).toBeVisible();
  await logIn(phone, { ...person, password });
  await expect(phone.getByText("Start here")).toBeVisible();
  await linkIn(person.email, "was changed");

  // The old password and the link stopped working
  await expect(sessionOf(person)).rejects.toThrow("Invalid email or password.");
  const again = await context.newPage();
  await again.goto(link);
  await again.getByLabel("New password").fill(password);
  await button(again, "Change password").click();
  await expect(again.getByText(/already used or is too old/)).toBeVisible();
  await context.close();

  // The first device is logged out. The BFF remembers sessions for 30 seconds
  await expect(async () => {
    await page.reload();
    await expect(page).toHaveURL(/login/, { timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
});
