import { newPerson, registerAndConfirm } from "../api.js";
import { button, expect, logIn, simulateExample, test } from "../fixtures.js";

test("a city is created, changed and deleted", async ({ page, person }) => {
  await button(page, "Create my own").click();
  await button(page, "Use this city").click();
  await page.getByLabel("Name", { exact: true }).fill("Salvador centre");
  await button(page, "Save").click();
  await expect(page).toHaveURL(/scenarios$/);

  await page.getByText("Salvador centre").click();
  await page.getByLabel("Name", { exact: true }).fill("Salvador port");
  await button(page, "Save").click();
  await expect(page).toHaveURL(/scenarios$/);
  await expect(page.getByText("Salvador port")).toBeVisible();

  await button(page, "Delete Salvador port").click();
  await button(page, "Delete scenario").click();
  await expect(page.getByText("Salvador port")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Start here")).toBeVisible();
});

test("nobody sees the simulations of someone else", async ({
  page,
  person,
  browser,
}) => {
  await simulateExample(page);
  const address = page.url();

  const context = await browser.newContext();
  const stranger = await context.newPage();
  await stranger.goto(address);
  await expect(stranger).toHaveURL(/login/);

  const other = newPerson("Bruno Lima");
  await registerAndConfirm(other);
  await logIn(stranger, other);
  await stranger.goto(address);
  await expect(stranger.getByText(/It was not found/)).toBeVisible();
  await context.close();
});
