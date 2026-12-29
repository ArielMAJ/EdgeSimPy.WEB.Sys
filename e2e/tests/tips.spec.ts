import { newPerson, register } from "../api.js";
import { button, expect, logIn, simulateExample, test } from "../fixtures.js";

const TIP = /^Write your own algorithm and compare it/;

test("a closed tip is of the person, and not of the browser", async ({
  page,
  person,
  browser,
}) => {
  await page.goto("/algorithms");
  await expect(page.getByText(TIP)).toBeVisible();
  const saved = page.waitForResponse(
    (response) => response.request().postData()?.includes("closeTip") ?? false
  );
  await button(page, "Hide tip").click();
  await expect(page.getByText(TIP)).toHaveCount(0);
  await saved;

  // Someone else in the same browser still has to read it
  const other = newPerson("Bruno Lima");
  await register(other);
  await page.goto("/account");
  await button(page, "Log out").click();
  await logIn(page, other);
  await page.goto("/algorithms");
  await expect(page.getByText(TIP)).toBeVisible();

  // And the first one doesn't see it in another browser
  const context = await browser.newContext();
  const phone = await context.newPage();
  await logIn(phone, person);
  await phone.goto("/algorithms");
  await expect(phone.getByText("Examples", { exact: true })).toBeVisible();
  await expect(phone.getByText(TIP)).toHaveCount(0);

  await phone.goto("/guide");
  await button(phone, "Restore hidden tips").click();
  await expect(button(phone, "Restore hidden tips")).toHaveCount(0);
  await phone.goto("/algorithms");
  await expect(phone.getByText(TIP)).toBeVisible();
  await context.close();
});

test("each algorithm that comes with the app has its paper and a link", async ({
  page,
  person,
}) => {
  await page.goto("/algorithms");
  // Four that download, the same four without it, and Ignis Next
  await expect(button(page, "Copy link")).toHaveCount(9);
  await page.goto("/algorithms/thea");
  await expect(page.getByText("Included with the platform")).toBeVisible();
  // The code of others, which has its own license
  await expect(
    page.getByRole("link", { name: /^License: GPL-3.0/ })
  ).toBeVisible();
  await page.getByText("Paper: Thea").click();
  await expect(page.getByText(/^Paulo Souza, Carlos Kayser/)).toBeVisible();
  await expect(button(page, "Open the paper")).toBeVisible();

  // Ours has none
  await page.goto("/algorithms/ignis");
  await expect(page.getByText("Included with the platform")).toBeVisible();
  await expect(page.getByRole("link", { name: /^License/ })).toHaveCount(0);
});

test("algorithms and simulations are shared from their lists", async ({
  page,
  person,
}) => {
  await simulateExample(page);
  await page.goto("/");
  await button(page, "Share").click();
  await expect(page.getByText(/^Only you and the people listed below/)).toBeVisible();
  await page.getByRole("radio", { name: "All users" }).click();
  await button(page, "Save").click();
  await expect(page.getByText("Public", { exact: true }).last()).toBeVisible();

  await page.goto("/algorithms/new");
  await button(page, "Save version").click();
  await expect(page).toHaveURL(/algorithms\/[\da-f-]{36}$/);
  await page.goto("/algorithms");
  await button(page, "Share").click();
  await expect(page.getByText(/^Only you and the people listed below/)).toBeVisible();
});
