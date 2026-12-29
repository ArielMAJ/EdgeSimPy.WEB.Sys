import { button, expect, test } from "../fixtures.js";

test("someone new compares two algorithms and watches one", async ({
  page,
  person,
}) => {
  await button(page, "Use the example city").click();
  await expect(page.getByText("Cost: 1. Balance: 10 credits.")).toBeVisible();
  await page.getByRole("checkbox", { name: "Thea", exact: true }).click();
  await button(page, "Start 2 simulations").click();

  // Each simulation costs one credit
  await expect(
    page.getByRole("link", { name: /^8 credits available/ })
  ).toBeVisible();
  const compare = page.getByRole("checkbox", { name: /^Select .+ to compare$/ });
  await expect(compare).toHaveCount(2);
  for (const run of await compare.all()) {
    await expect(run).toBeEnabled({ timeout: 60_000 });
  }

  await page.getByText(/^Ignis v1 on/).click();
  await expect(button(page, "Play")).toBeVisible();
  await expect(page.getByText(/0 of 60/)).toBeVisible();
  for (let i = 0; i < 5; i++) await button(page, "Next step").click();
  await expect(page.getByText(/5 of 60/)).toBeVisible();
  await button(page, "Previous step").click();
  await expect(page.getByText(/4 of 60/)).toBeVisible();
});
