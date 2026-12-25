import { writeFileSync } from "node:fs";
import { BEFORE, newPerson, register, sessionOf } from "../api.js";
import { button, createCity, expect, logIn, test } from "../fixtures.js";

test("someone uses the app before it is registered in the SSO", async ({ page }) => {
  const person = newPerson();
  await register(person);
  await logIn(page, person);
  await createCity(page);
  await page.getByLabel("Name", { exact: true }).fill("From before");
  await button(page, "Save").click();
  await expect(page).toHaveURL(/scenarios$/);
  await expect(page.getByText("From before")).toBeVisible();
  const token = await sessionOf(person);
  writeFileSync(BEFORE, JSON.stringify({ person, token }));
});
