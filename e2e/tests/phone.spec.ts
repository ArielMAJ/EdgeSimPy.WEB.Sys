import { button, expect, simulateExample, test } from "../fixtures.js";

test.use({ viewport: { width: 393, height: 660 } });

test("who has nothing yet sees where to start in every list", async ({
  page,
  person,
}) => {
  const start = page.getByText("Getting started");
  for (const path of ["/", "/scenarios"]) {
    await page.goto(path);
    await expect(start).toBeVisible();
    for (const list of ["Shared with me", "Public", "Mine"]) {
      await page.getByRole("radio", { name: list }).click();
      await expect(page.getByRole("radio", { name: list })).toBeChecked();
      await expect(start).toBeVisible();
    }
  }
});

test("the map of a simulation comes before the rest", async ({
  page,
  person,
}) => {
  await simulateExample(page);
  const top = async (what: ReturnType<typeof button>) =>
    (await what.boundingBox())!.y;
  const map = await top(page.getByText("Legend"));
  const numbers = await top(page.getByText("Average delay"));
  const code = await top(button(page, "Open the code"));
  expect(map).toBeLessThan(330);
  expect(numbers).toBeGreaterThan(map);
  expect(code).toBeGreaterThan(numbers);

  // The name takes one line, by the buttons
  const title = page.getByRole("heading", { name: "Ignis v1 on Example city" });
  expect((await title.boundingBox())!.height).toBeLessThan(30);

  await page.goto("/");
  await expect(page.getByText(/^Ignis v1 on/)).toBeVisible();
  await expect(page.getByText("Getting started")).toBeHidden();
});
