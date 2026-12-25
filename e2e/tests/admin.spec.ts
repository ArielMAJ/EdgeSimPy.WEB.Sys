import { ADMINS } from "../api.js";
import { button, expect, logIn, test } from "../fixtures.js";

test("an admin finds a person and gives credits", async ({
  page,
  person,
  browser,
}) => {
  await expect(page.getByRole("tab", { name: "Admin" })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page.getByText("Only admins can see this page.")).toBeVisible();

  const context = await browser.newContext();
  const admin = await context.newPage();
  await logIn(admin, ADMINS.page);
  await admin.getByRole("tab", { name: "Admin" }).click();
  await admin.getByLabel("Search").fill(person.email);
  // Other tests create people at the same time
  await expect(admin.getByRole("button", { name: /^Open / })).toHaveCount(1);
  await button(admin, `Open ${person.name}`).click();
  await button(admin, "Give 10 credits").click();
  await expect(admin.getByText("Given by an admin")).toBeVisible();
  await context.close();

  await page.goto("/account");
  await expect(
    page.getByRole("link", { name: /^20 credits left/ }).first()
  ).toBeVisible();
});
