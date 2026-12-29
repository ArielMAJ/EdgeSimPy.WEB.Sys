import type { Page } from "@playwright/test";
import { newPerson, register } from "../api.js";
import { button, expect, logIn, test } from "../fixtures.js";

const code = (page: Page) => page.locator(".cm-content");

test.describe("on a phone", () => {
  test.use({
    viewport: { width: 390, height: 780 },
    hasTouch: true,
    isMobile: true,
  });

  test("every page inside of another has a way back", async ({
    page,
    person,
  }) => {
    expect(person.email).toBeTruthy();
    for (const [path, list] of [
      ["/scenarios/new", /\/scenarios$/],
      ["/algorithms/new", /\/algorithms$/],
      ["/runs/new", /:\d+\/$/],
      ["/about", /\/account$/],
      ["/algorithms/ignis", /\/algorithms$/],
    ] as const) {
      // Opened by its address, there is nothing before it
      await page.goto(path);
      await button(page, "Back").click();
      await expect(page).toHaveURL(list);
      await expect(button(page, "Back")).toHaveCount(0);
    }
    // And to where they were
    await page.goto("/scenarios");
    await page.getByRole("tab", { name: "Algorithms" }).click();
    await button(page, "New algorithm").first().click();
    await expect(page).toHaveURL(/new$/);
    await button(page, "Back").click();
    await expect(page).toHaveURL(/\/algorithms$/);
  });

  test("the editor is resized, and uses the whole screen", async ({
    page,
    person,
  }) => {
    expect(person.email).toBeTruthy();
    await page.goto("/algorithms/new");
    await expect(code(page)).toBeVisible();
    const editor = page.locator(".cm-editor");
    const height = async () => (await editor.boundingBox())!.height;
    const first = await height();
    expect(first).toBeGreaterThan(400);
    const grip = page.getByRole("slider", { name: "Editor height" });
    await grip.scrollIntoViewIfNeeded();
    await grip.focus();
    await page.keyboard.press("ArrowUp");
    await expect.poll(height).toBeLessThan(first - 40);
    const box = (await grip.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - 90, { steps: 6 });
    await page.mouse.up();
    await expect.poll(height).toBeLessThan(first - 130);
    const chosen = await height();
    await page.reload();
    await expect.poll(height).toBe(chosen);

    await button(page, "Full screen").click();
    await expect.poll(height).toBeGreaterThan(600);
    await button(page, "Exit full screen").click();
    await expect.poll(height).toBe(chosen);
  });

  test("the guide goes back up to its options", async ({ page, person }) => {
    expect(person.email).toBeTruthy();
    await page.goto("/guide");
    const up = button(page, "Back to top");
    const options = page.getByRole("radio", { name: "Results" });
    await expect(options).toBeVisible();
    await expect(up).toHaveCount(0);
    await page.getByText("Service", { exact: true }).last().scrollIntoViewIfNeeded();
    await page.mouse.move(195, 400);
    await page.mouse.wheel(0, 2000);
    await up.click();
    await expect(options).toBeInViewport();
    await expect(up).toHaveCount(0);
  });

  test("writing in a field doesn't bring the page closer", async ({ page }) => {
    await page.goto("/login");
    const size = await page
      .getByLabel("Email")
      .evaluate((field) => parseFloat(getComputedStyle(field).fontSize));
    // With less than this, phones do it
    expect(size).toBeGreaterThanOrEqual(16);
  });
});

test("the tip of the code opens at once, in its final size", async ({ page, person }) => {
  expect(person.email).toBeTruthy();
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto("/algorithms/new");
  await expect(code(page)).toBeVisible();
  await page.evaluate(() => {
    const seen = new Set<string>();
    (window as any).sizes = seen;
    const look = () => {
      const tip = document.querySelector(".cm-explanation")?.getBoundingClientRect();
      // Out of the screen, it is only being measured
      if (tip && tip.y > 0) seen.add([tip.x, tip.y, tip.width, tip.height].map(Math.round).join());
      requestAnimationFrame(look);
    };
    look();
  });
  for (const word of ["Service", "being_provisioned"]) {
    await page.mouse.move(200, 40);
    await expect(page.locator(".cm-explanation")).toHaveCount(0);
    await page.evaluate(() => (window as any).sizes.clear());
    await page.locator(".cm-line span", { hasText: new RegExp(`^${word}$`) }).first().hover();
    await expect(page.locator(".cm-explanation")).toBeVisible();
    await page.waitForTimeout(500);
    const sizes: string[] = await page.evaluate(() => [...(window as any).sizes]);
    expect(sizes).toHaveLength(1);
    const [x, , width] = sizes[0].split(",").map(Number);
    expect(width).toBe(340);
    expect(x).toBeGreaterThanOrEqual(8);
    expect(x + width).toBeLessThanOrEqual(382);
  }
});

test("formatting says what it did, and the code ends near its last line", async ({
  page,
  person,
}) => {
  expect(person.email).toBeTruthy();
  await page.goto("/algorithms/new");
  await button(page, "Format").click();
  await expect(button(page, "Code already formatted")).toBeVisible();
  await expect(button(page, "Format")).toBeVisible();
  await code(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.insertText("\nx   =  1\n".repeat(60));
  await button(page, "Format").click();
  await expect(button(page, "Code formatted")).toBeVisible();
  await expect(code(page)).toContainText("x = 1");
  const left = await page.locator(".cm-scroller").evaluate((scroller) => {
    scroller.scrollTop = scroller.scrollHeight;
    const lines = scroller.querySelectorAll(".cm-line");
    return new Promise<number>((resolve) =>
      setTimeout(() => {
        const last = [...scroller.querySelectorAll(".cm-line")].at(-1) ?? lines[0];
        resolve(
          scroller.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom
        );
      }, 400)
    );
  });
  expect(left).toBeLessThan(45);
});

test("a new algorithm shows what it starts from, and keeps a draft", async ({
  page,
  person,
}) => {
  await page.goto("/algorithms/new");
  await expect(code(page)).toContainText("def algorithm(parameters):");
  await code(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.insertText("\n# Mine\n");
  await page.getByRole("radio", { name: "Thea", exact: true }).click();
  await expect(code(page)).not.toContainText("# Mine");
  await button(page, "Restore").click();
  await expect(code(page)).toContainText("# Mine");

  await page.waitForTimeout(800);
  await page.reload();
  await expect(code(page)).toContainText("# Mine");
  await expect(page.getByText(/^Your unsaved changes were restored/)).toBeVisible();
  await button(page, "Save version").click();
  await expect(page).not.toHaveURL(/new$/);
  await expect(page.getByText(/v1 +Saved/)).toBeVisible();
  await page.goto("/algorithms/new");
  await expect(code(page)).not.toContainText("# Mine");
});

test("the link of something is copied, and only opens for who can see it", async ({
  page,
  person,
  browser,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/algorithms/new");
  await page.getByLabel("Name", { exact: true }).fill("Closest");
  await button(page, "Save version").click();
  await expect(page).not.toHaveURL(/new$/);
  await button(page, "Share").click();
  await button(page, "Copy link").click();
  await expect(button(page, "Link copied")).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(page.url());

  const other = await (await browser.newContext()).newPage();
  const stranger = newPerson("Bia Lima");
  await register(stranger);
  await logIn(other, stranger);
  // The same answer for what is of someone else and for what doesn't exist
  const missing = link.replace(/[^/]+$/, "9f1b1f6e-0f0a-4f0e-8f39-0d4c2f1a7b11");
  for (const address of [link, missing]) {
    await other.goto(address);
    await expect(other.getByText("Content unavailable")).toBeVisible();
    await expect(other.getByText(person.name)).toHaveCount(0);
  }
  await other.context().close();
});
