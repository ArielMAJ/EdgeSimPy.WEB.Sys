import {
  ADMINS,
  BFF_URL,
  ask,
  codeIn,
  linkIn,
  newPerson,
  register,
  sendEmailsTo,
  sessionIn,
  sessionOf,
  unreachablePerson,
} from "../api.js";
import {
  button,
  createCity,
  expect,
  haveArta,
  logIn,
  test,
} from "../fixtures.js";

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
  await expect(admin.getByText("Disabled for everyone")).toBeVisible();
  await button(admin, "Edit Emails").click();
  await admin.getByRole("checkbox", { name: "Enabled" }).click();
  await admin.getByRole("radio", { name: "Selected users" }).click();
  await admin.getByLabel("Always enabled for").fill(chosen.email);
  await button(admin, "Add").click();
  await expect(button(admin, `Remove ${chosen.email}`)).toBeVisible();
  await button(admin, "Save").click();
  await expect(button(admin, "Save")).toHaveCount(0);
  await expect(admin.getByText("Enabled for 1 selected user")).toBeVisible();

  await register(other);
  await register(chosen);
  await linkIn(chosen.email, "Confirm");
  await logIn(page, chosen);
  await expect(page.getByText(NOTICE)).toBeVisible();
  const others = await browser.newPage();
  await others.goto("/login");
  await expect(button(others, FORGOT)).toBeVisible();
  await logIn(others, other);
  await expect(others.getByText("Getting started")).toBeVisible();
  await expect(others.getByText(NOTICE)).toHaveCount(0);
  await others.close();

  // Off is off, also for who was chosen
  await button(admin, "Edit Emails").click();
  await admin.getByRole("checkbox", { name: "Enabled" }).click();
  await button(admin, "Save").click();
  await expect(button(admin, "Save")).toHaveCount(0);
  await expect(admin.getByText("Disabled for everyone")).toBeVisible();
  await button(admin, "Edit Emails").click();
  await expect(
    admin.getByText(/^Enabled for 1 selected user, by Ada/).first()
  ).toBeVisible();
  await context.close();
  await page.reload();
  await expect(page.getByText("Getting started")).toBeVisible();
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
  await button(page, "Use the example city").click();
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
  await button(page, "Resend").click();
  await expect(page.getByText(/^Email sent to/)).toBeVisible();
  await expect.poll(() => linkIn(person.email, "Confirm")).not.toBe(first);

  // Another link cancels the previous one
  const other = await context.newPage();
  await other.goto(first);
  await expect(other.getByText(/has expired or was already used/)).toBeVisible();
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

const NOT_SENT = /Our email service is temporarily unavailable\./;

test("another link can only be asked for after a minute", async ({ page }) => {
  const person = newPerson();
  await sendEmailsTo(person.email);
  await page.clock.install();
  await register(person);
  await logIn(page, person);
  const resend = button(page, "Resend");
  await resend.click();
  await expect(page.getByText(/^Email sent to/)).toBeVisible();
  await expect(resend).toBeDisabled();
  await expect(resend).toContainText(/(1:00|0:5\d)/);
  await page.clock.fastForward(61_000);
  await expect(resend).toBeEnabled();
});

test("a link that can't be sent is said, and not that it was", async ({ page }) => {
  const person = unreachablePerson();
  await sendEmailsTo(person.email);
  await register(person);
  await logIn(page, person);
  await expect(page.getByText(NOTICE)).toBeVisible();
  await button(page, "Resend").click();
  await expect(page.getByRole("alert").filter({ hasText: NOT_SENT })).toBeVisible();
  await expect(page.getByText(/^Email sent to/)).toHaveCount(0);
  // To try again
  await expect(button(page, "Resend")).toBeEnabled();
});

test("asking for a new password while the emails are down", async ({ page }) => {
  await sendEmailsTo(newPerson().email);
  // Stopping the service would break the other tests
  await page.route("**/graphql", (route) =>
    route.request().postData()?.includes("requestPasswordReset")
      ? route.fulfill({
          headers: { "Access-Control-Allow-Origin": "*" },
          json: {
            data: null,
            errors: [
              {
                message:
                  "There is a problem with our notifications. Try again later.",
                extensions: { code: "EMAILS_UNAVAILABLE" },
              },
            ],
          },
        })
      : route.fallback()
  );
  await page.goto("/login");
  await button(page, FORGOT).click();
  await expect(button(page, "Log in")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Email" }).fill("ana@example.com");
  await button(page, "Send link").click();
  await expect(page.getByRole("alert").filter({ hasText: NOT_SENT })).toBeVisible();
  await expect(page.getByText("Check your email")).toHaveCount(0);
  await expect(button(page, "Send link")).toBeEnabled();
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
  await expect(phone.getByText("Check your email")).toBeVisible();

  const link = await linkIn(person.email, "Set a new password");
  await phone.goto(link);
  const password = "Another-for-tests-2!";
  await phone.getByLabel("New password").fill("weak");
  await expect(button(phone, "Change password")).toBeDisabled();
  await phone.getByLabel("New password").fill(password);
  await button(phone, "Change password").click();
  await expect(phone.getByText(/Your password was changed/)).toBeVisible();
  await logIn(phone, { ...person, password });
  await expect(phone.getByText("Getting started")).toBeVisible();
  await linkIn(person.email, "was changed");

  // The old password and the link stopped working
  await expect(sessionOf(person)).rejects.toThrow("Invalid email or password.");
  const again = await context.newPage();
  await again.goto(link);
  await again.getByLabel("New password").fill(password);
  await button(again, "Change password").click();
  await expect(again.getByText(/has expired or was already used/)).toBeVisible();
  await context.close();

  // The first device is logged out. The BFF remembers sessions for 30 seconds
  await expect(async () => {
    await page.reload();
    await expect(page).toHaveURL(/login/, { timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
});

test("who something is shared with gets its link by email", async ({
  page,
  person,
  browser,
}) => {
  const friend = newPerson("Bia Lima");
  // Someone new, who gets the email to confirm the account too
  await sendEmailsTo(friend.email);
  await register(friend);
  await createCity(page);
  await page.getByLabel("Name", { exact: true }).fill("Salvador");
  await button(page, "Save").click();
  await button(page, "Share").click();
  await page.getByLabel("Email address").fill(friend.email);
  await button(page, "Save").last().click();
  await expect(page.getByLabel("Email address")).toHaveCount(0);

  // The link asks for a login first, and then opens what was shared
  const link = await linkIn(friend.email, "with you");
  expect(link).toMatch(/\/scenarios\/[\w-]+$/);
  const context = await browser.newContext();
  const other = await context.newPage();
  await other.goto(link);
  await other.getByLabel("Email").fill(friend.email);
  await other.getByLabel("Password", { exact: true }).fill(friend.password);
  await button(other, "Log in").click();
  await expect(other).toHaveURL(link);
  // Until the email is confirmed, it could be of anyone
  await expect(other.getByText(/confirm your email using/)).toBeVisible();
  const mail = await context.newPage();
  await mail.goto(await linkIn(friend.email, "Confirm"));
  await expect(mail.getByText(/Your email is confirmed/)).toBeVisible();
  await mail.close();
  await expect(async () => {
    await other.goto(link);
    await expect(other.getByText(/belongs to Ana Souza/)).toBeVisible({
      timeout: 4_000,
    });
  }).toPass({ timeout: 60_000 });

  // Someone else with the same link only knows that it can't be opened
  const stranger = newPerson("Caio Reis");
  await register(stranger);
  const third = await (await browser.newContext()).newPage();
  await logIn(third, stranger);
  await third.goto(link);
  await expect(third.getByText("Content unavailable")).toBeVisible();
  await expect(third.getByText("Salvador")).toHaveCount(0);
  await third.context().close();
  await context.close();
});

test("everyone sees an algorithm, and its paper, after an admin approves it", async ({
  page,
  person,
  browser,
}) => {
  const TITLE = "A Paper About Room";
  await sendEmailsTo(ADMINS.emails.email);
  await page.goto("/algorithms/new");
  await page
    .getByLabel("Name", { exact: true })
    .fill(`Room of ${person.email}`);
  await button(page, "Save version").click();
  await expect(page).not.toHaveURL(/new$/);
  const address = page.url();

  const askToPublish = async () => {
    await button(page, "Share").click();
    await page.getByRole("radio", { name: "All users" }).click();
    await page.getByLabel("Title").fill(TITLE);
    await page.getByLabel("Authors").fill("Ana Souza");
    await page.getByLabel("Abstract").fill("It says where there is room.");
    await button(page, "Request publication").click();
    // The first and every other time, it ends with the link and a way out
    await expect(
      page.getByText("Under review", { exact: true })
    ).toBeVisible();
    await expect(button(page, "Copy link").last()).toBeVisible();
    await button(page, "OK").click();
    await expect(page.getByLabel("Abstract")).toHaveCount(0);
  };
  await askToPublish();
  const stranger = newPerson("Caio Reis");
  await register(stranger);
  const context = await browser.newContext();
  const other = await context.newPage();
  await logIn(other, stranger);
  // Until then it opens by its link, and isn't listed
  await other.goto(address);
  await expect(
    other.getByText(/Until approval, it is accessible only by link/)
  ).toBeVisible();
  const preview = async () =>
    (await fetch(`${BFF_URL}/preview${new URL(address).pathname}`)).text();
  expect(await preview()).toContain(`Paper: ${TITLE}, by Ana Souza`);
  await other.goto("/algorithms");
  await other.getByRole("radio", { name: "Public" }).click();
  await other.getByLabel("Search").fill(person.email);
  await expect(
    other.getByText("No results", { exact: false }).first()
  ).toBeVisible();

  const link = await linkIn(
    ADMINS.emails.email,
    "waiting for your approval",
    "Approval requested"
  );
  const admin = await (await browser.newContext()).newPage();
  await logIn(admin, ADMINS.emails);
  await admin.goto(link);
  await expect(admin.getByText(TITLE).first()).toBeVisible();
  await button(admin, "Reject").first().click();
  await admin.getByLabel("Reason").fill("Say what it is for.");
  await button(admin, "Reject").last().click();
  await expect(admin.getByText(TITLE)).toHaveCount(0);
  // Refused, the link closes, and its preview says nothing about it
  await other.goto(address);
  await expect(other.getByText("Content unavailable")).toBeVisible();
  expect(await preview()).not.toContain(person.email);

  await page.reload();
  await button(page, "Share").click();
  await page.getByRole("radio", { name: "All users" }).click();
  await expect(page.getByText(/Say what it is for\./)).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveValue(TITLE);
  await button(page, "Close").last().click();
  await askToPublish();
  await admin.reload();
  await button(admin, "Approve").first().click();
  await expect(admin.getByText(TITLE)).toHaveCount(0);
  await admin.context().close();

  await other.reload();
  await other.getByText(TITLE).click();
  await expect(other.getByText("It says where there is room.")).toBeVisible();
  await context.close();
});

test("who came with ARTA adds a password, and then can disconnect it", async ({
  page,
}) => {
  const person = newPerson();
  await haveArta(page, person);
  await sendEmailsTo(person.email);
  await page.goto("/login");
  await button(page, "Continue with ARTA").click();
  await button(page, "Continue").click();
  await expect(page).not.toHaveURL(/login|3008/);
  await page.goto("/account");
  await button(page, "Add password").click();
  await expect(page.getByText(/^We sent a link to/)).toBeVisible();

  await page.goto(await linkIn(person.email, "Set a new password"));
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

test("who can't use the password connects both with a code sent by email", async ({
  page,
}) => {
  const person = newPerson();
  // Nobody confirmed this one, so it can be of someone who only knew the email
  await register(person);
  await sendEmailsTo(person.email);
  await haveArta(page, { ...person, password: "Another-for-tests-2!" });
  await page.goto("/login");
  await button(page, "Continue with ARTA").click();
  await button(page, "Continue").click();
  await button(page, "Email me a code").click();
  const code = await codeIn(person.email);
  const field = page.getByLabel("Code", { exact: true });
  await field.fill(code === "000000" ? "000001" : "000000");
  // The form of the password is still closing, with a button of the same name
  await expect(button(page, "Connect accounts")).toHaveCount(1);
  await button(page, "Connect accounts").click();
  await expect(page.getByText("Incorrect code.")).toBeVisible();
  await field.fill(code);
  await button(page, "Connect accounts").click();
  await expect(page).not.toHaveURL(/login|3008/);
  // The owner is told, and the password from before doesn't open it anymore
  await linkIn(person.email, "New login method");
  await expect(sessionOf(person)).rejects.toThrow("Invalid email or password");
  await page.goto("/account");
  await expect(page.getByText("No password set")).toBeVisible();
});
