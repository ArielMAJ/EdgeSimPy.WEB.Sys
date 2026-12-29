import { ADMINS, ask, sessionIn } from "../api.js";
import { button, expect, logIn, test } from "../fixtures.js";

test("an admin finds a person and gives credits", async ({
  page,
  person,
  browser,
}) => {
  await expect(page.getByRole("tab", { name: "Admin" })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page.getByText("Access restricted to administrators.")).toBeVisible();

  const context = await browser.newContext();
  const admin = await context.newPage();
  await logIn(admin, ADMINS.page);
  await admin.getByRole("tab", { name: "Admin" }).click();
  await admin.getByLabel("Search").fill(person.email);
  // Other tests create people at the same time
  await expect(admin.getByRole("button", { name: /^Open / })).toHaveCount(1);
  await button(admin, `Open ${person.name}`).click();
  await button(admin, "Grant 10 credits").click();
  await expect(admin.getByText("Granted by an administrator")).toBeVisible();
  await context.close();

  await page.goto("/account");
  await expect(
    page.getByRole("link", { name: /^20 credits available/ }).first()
  ).toBeVisible();
});

test("an admin changes and hides an algorithm that comes with the app", async ({
  page,
  person,
  browser,
}) => {
  const context = await browser.newContext();
  const admin = await context.newPage();
  await logIn(admin, ADMINS.page);
  await admin.goto("/algorithms/faticanti");
  await expect(
    admin.getByText(/^This algorithm is included with the platform/)
  ).toBeVisible();
  await expect(button(admin, "Delete algorithm")).toHaveCount(0);

  const described = async (text: string) => {
    await button(admin, "Name and description").click();
    await admin.getByRole("textbox", { name: "Description" }).fill(text);
    await button(admin, "Save").last().click();
    await expect(
      admin.getByRole("textbox", { name: "Description" })
    ).toHaveCount(0);
  };
  const show = async (who: "Restricted" | "All users") => {
    await button(admin, "Share").click();
    await admin.getByRole("radio", { name: who }).click();
  };
  const original =
    "Places the first service of every application, then the second, by trust and distance.";
  await described("In rounds, as an admin says.");

  // The others read it, and have its link
  await page.goto("/algorithms/faticanti");
  await expect(page.getByText("In rounds, as an admin says.")).toBeVisible();
  await expect(button(page, "Copy link")).toBeVisible();
  await expect(button(page, "Name and description")).toHaveCount(0);

  await show("Restricted");
  await expect(
    admin.getByText(/^Only administrators and the people listed below/)
  ).toBeVisible();
  await button(admin, "Save").last().click();
  await expect(admin.getByText("Hidden: visible to administrators only")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Content unavailable")).toBeVisible();
  await page.goto("/algorithms");
  await expect(page.getByText("Argos", { exact: true })).toBeVisible();
  await expect(page.getByText("Faticanti", { exact: true })).toHaveCount(0);

  await show("All users");
  await button(admin, "Publish").click();
  await expect(admin.getByText("Published")).toBeVisible();
  await button(admin, "OK").click();
  await described(original);
  await context.close();
  await page.goto("/algorithms/faticanti");
  await expect(page.getByText(original).first()).toBeVisible();
});

test("an account has limits of its own until they are restored", async ({
  page,
  person,
  browser,
}) => {
  const context = await browser.newContext();
  const admin = await context.newPage();
  await logIn(admin, ADMINS.page);
  await admin.goto("/admin");
  await admin.getByLabel("Search").fill(person.email);
  await expect(admin.getByRole("button", { name: /^Open / })).toHaveCount(1);
  await button(admin, `Open ${person.name}`).click();
  const sheet = admin.getByRole("dialog");
  const amount = sheet.getByRole("textbox", { name: "Saved algorithms" });
  const save = sheet.getByRole("button", { name: "Save limits", exact: true });
  const restore = sheet.getByRole("button", {
    name: "Restore the default of saved algorithms",
  });
  const everyone = Number(await amount.inputValue());
  await expect(restore).toBeDisabled();

  const limitIs = async (limit: number) => {
    await page.goto("/account");
    await expect(page.getByText(`0 of ${limit}`).first()).toBeVisible();
  };
  await limitIs(everyone);

  await amount.fill("37");
  await amount.blur();
  await expect(
    sheet.getByText(`Individual limit. Default: ${everyone}`)
  ).toBeVisible();
  await save.click();
  await expect(save).toBeDisabled();
  await expect(admin.getByText("saved algorithms 37")).toBeVisible();
  await limitIs(37);

  await restore.click();
  await expect(amount).toHaveValue(String(everyone));
  await save.click();
  await expect(save).toBeDisabled();
  // Nothing of this account is left in the list
  await expect(admin.getByText(person.email)).toHaveCount(2);
  await limitIs(everyone);
  await context.close();
});

test("not even an admin saves a version of what comes with the app", async ({
  page,
}) => {
  await logIn(page, ADMINS.page);
  await page.goto("/algorithms/ignis");
  await expect(button(page, "Save as a copy")).toBeVisible();
  await expect(button(page, "Save version")).toHaveCount(0);
  const save = ask(
    `mutation ($input: VersionInput!) {
      saveAlgorithmVersion(id: "ignis", input: $input) { latestVersion }
    }`,
    { input: { code: "x = 1", basedOnVersion: 1 } },
    await sessionIn(page)
  );
  await expect(save).rejects.toThrow("Make a copy to change its code");
});
