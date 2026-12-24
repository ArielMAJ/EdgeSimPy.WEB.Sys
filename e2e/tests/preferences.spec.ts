import { button, expect, test } from "../fixtures.js";

const LANGUAGE = "Idioma e aparência";

test.describe("in a browser in Portuguese", () => {
  test.use({ locale: "pt-BR", colorScheme: "light" });

  test("the app speaks it, until another language is chosen", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(button(page, "Entrar")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
    await page.getByLabel("E-mail").fill("nobody@example.com");
    await page.getByLabel("Senha", { exact: true }).fill("Not-the-password-1!");
    await button(page, "Entrar").click();
    // It comes from the server, in English
    await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();

    await expect(page.getByTestId("flag-pt-BR")).toBeVisible();
    await button(page, LANGUAGE).click();
    await button(page, "Idioma: Automático").click();
    for (const flag of ["en", "pt-BR", "es"])
      await expect(page.getByTestId(`flag-${flag}`).last()).toBeVisible();
    await page.getByText("Español", { exact: true }).click();
    await expect(page.getByText("Idioma y apariencia")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("flag-es")).toBeVisible();
    await expect(button(page, "Crear cuenta")).toHaveCount(0);
    await expect(page.getByRole("switch", { name: "Crear cuenta" })).toBeVisible();
  });
});

test("dark mode stays when the page opens again", async ({ page }) => {
  await page.goto("/login");
  const html = page.locator("html");
  await expect(html).toHaveCSS("color-scheme", "light");
  const dark = page.getByRole("switch", { name: "Dark mode" });
  await expect(dark).not.toBeChecked();
  await dark.click();
  await expect(dark).toBeChecked();
  await expect(html).toHaveCSS("color-scheme", "dark");
  await page.reload();
  await expect(dark).toBeChecked();
  await expect(html).toHaveCSS("color-scheme", "dark");
});

test.describe("in a language that the app doesn't have", () => {
  test.use({ locale: "ja-JP", timezoneId: "Asia/Tokyo" });

  test("it is in English", async ({ page }) => {
    await page.goto("/login");
    await expect(button(page, "Log in")).toBeVisible();
  });
});
