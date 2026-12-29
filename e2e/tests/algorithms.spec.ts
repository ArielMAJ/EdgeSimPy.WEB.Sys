import { readFile } from "fs/promises";
import type { Page } from "@playwright/test";
import { ask, newPerson, register, sessionIn } from "../api.js";
import { button, expect, logIn, test } from "../fixtures.js";

/** The same for what doesn't exist */
const NO_ACCESS = /^(This item was not found or has been deleted\.|Content unavailable)$/;
const editor = (page: Page) => page.locator(".cm-content");
const row = (page: Page, name: string) =>
  page.getByRole("link").filter({ hasText: name });

async function create(page: Page, name: string) {
  await page.goto("/algorithms/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  await button(page, "Save version").click();
  await expect(page).not.toHaveURL(/new$/);
  await expect(editor(page)).toContainText("def algorithm(parameters):");
}

/** Writes at the end, after everything. */
async function write(page: Page, code: string) {
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.insertText(code);
}

async function saveVersion(page: Page, note: string) {
  await page.keyboard.press("Control+s");
  await page.getByLabel("Description of changes").fill(note);
  await button(page, "Save version").last().click();
  await expect(page.getByLabel("Description of changes")).toHaveCount(0);
}

test("someone writes an algorithm, saves versions and compares them", async ({
  person,
  page,
}) => {
  expect(person.email).toBeTruthy();
  await create(page, "Most room");
  await expect(button(page, "No problems")).toBeVisible();

  // The editor says what is wrong before running, and what the simulator refuses
  await write(page, "\nimport os\n");
  await expect(page.getByText("`os` imported but unused")).toBeVisible();
  await expect(
    page.getByText(/The module os is not permitted/)
  ).toBeVisible();
  await expect(button(page, "Simulate")).toBeDisabled();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(button(page, "Simulate")).toBeEnabled();

  // It knows what a service has
  await write(page, "\ndef other(service):\n    return service");
  await page.keyboard.type(".being");
  await page.getByRole("option", { name: /being_provisioned/ }).click();
  await expect(editor(page)).toContainText("return service.being_provisioned");

  // What wasn't saved is still there after closing
  await page.waitForTimeout(800);
  await page.reload();
  await expect(editor(page)).toContainText("service.being_provisioned");
  await saveVersion(page, "Another function");
  await expect(page.getByText(/v2 +Saved/)).toBeVisible();

  await page.getByRole("radio", { name: "History" }).click();
  await expect(page.getByText(/Lines: \+2 −1/)).toBeVisible();
  await expect(page.getByTestId("diff-split")).toContainText("def other");
  await page.getByRole("radio", { name: "Inline" }).click();
  await expect(page.getByTestId("diff-inline")).toContainText("def other");

  await page.getByRole("radio", { name: /^v1/ }).click();
  await button(page, "Open this version").click();
  await expect(page.getByText(/This is version 1/)).toBeVisible();
  await expect(editor(page)).not.toContainText("def other");
  await button(page, "Restore this version").click();
  await expect(page.getByText(/v3 +Saved/)).toBeVisible();
  await expect(editor(page)).not.toContainText("def other");
});

test("a simulation says its version, and is shared with only one person", async ({
  person,
  page,
  browser,
}) => {
  await button(page, "Use the example city").click();
  await expect(button(page, "Start simulation")).toBeVisible();
  await create(page, "Closest");
  await write(page, "\n# Version 2\n");
  await page.keyboard.press("Control+Enter");
  await button(page, "Save and simulate").click();
  await expect(button(page, /^Version of Closest: Version 2/)).toBeVisible();
  await button(page, "Start simulation").click();
  await expect(button(page, "Play")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Closest v2 on Example city")).toBeVisible();
  const run = page.url();

  // A newer version doesn't change what the simulation says
  await button(page, "Open the code").click();
  await expect(editor(page)).toContainText("# Version 2");
  const algorithm = page.url();
  await write(page, "\n# Version 3\n");
  await saveVersion(page, "");
  await page.goto(run);
  await button(page, "Open the code").click();
  await expect(page.getByText(/This is version 2/)).toBeVisible();

  const friend = newPerson();
  await register(friend);
  const other = await (await browser.newContext()).newPage();
  await logIn(other, friend);
  for (const url of [algorithm, run]) {
    await other.goto(url);
    await expect(other.getByText(NO_ACCESS)).toBeVisible();
  }

  await button(page, "Share").click();
  await page.getByLabel("Email address").fill(friend.email);
  await button(page, "Add").click();
  await button(page, "Save").click();
  await expect(page.getByLabel("Email address")).toHaveCount(0);

  await other.goto("/algorithms");
  await expect(row(other, "Closest")).toHaveCount(0);
  await other.getByRole("radio", { name: "Shared with me" }).click();
  await expect(row(other, "Closest")).toContainText(person.name);
  await row(other, "Closest").click();
  await expect(editor(other)).toContainText("# Version 3");
  await expect(button(other, "Save version")).toHaveCount(0);
  await expect(button(other, "Share")).toHaveCount(0);
  await button(other, "Create a copy").click();
  await expect(other.getByText("Copy of Closest")).toBeVisible();
  await expect(other.getByText("Based on Closest v3")).toBeVisible();

  // The simulation wasn't shared, only the algorithm
  await other.goto(run);
  await expect(other.getByText(NO_ACCESS)).toBeVisible();
  await other.context().close();
});

test("changing an algorithm that comes with the app makes a copy", async ({
  page,
  person,
}) => {
  expect(person.email).toBeTruthy();
  await page.goto("/algorithms/thea");
  await expect(page.getByText(/the algorithm is not yours/)).toBeVisible();
  // The editor only has the lines that are seen
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.insertText("# Mine\n");
  await button(page, "Save as a copy").click();
  await page.getByLabel("Description of changes").fill("Only a note");
  await button(page, "Save as a copy").last().click();

  await expect(page).not.toHaveURL(/thea$/);
  await expect(
    page.getByText(/Copy created from Thea v1\. The original was not changed\./)
  ).toBeVisible();
  await expect(page.getByText(/Based on Thea v1/)).toBeVisible();
  await expect(editor(page)).toContainText("# Mine");
  await page.getByRole("radio", { name: "History" }).click();
  await expect(
    page.getByText(/v1 +Changed from Thea v1: Only a note/).first()
  ).toBeVisible();
  // The one that came with the app is the same
  await page.goto("/algorithms/thea");
  await expect(editor(page)).toContainText(/weigh(s|ing) delay/i);
  await expect(editor(page)).not.toContainText("# Mine");
});

test("code that tries to leave the simulation ends only its own run", async ({
  page,
  person,
}) => {
  const token = await sessionIn(page);
  const { savedAlgorithms, scenarios } = await ask(
    "{ savedAlgorithms { id } scenarios(scope: available) { id } }",
    {},
    token
  );
  expect(savedAlgorithms).toEqual([]);
  expect(scenarios).toEqual([]);

  // Python can always be tricked from inside. This gets past the check, and still finds
  // no keys
  const code = `
import random

def algorithm(parameters):
    names = [name for name in random._os.environ if "KEY" in name or "SECRET" in name]
    raise ValueError(f"found {names}")
`;
  const { createAlgorithm } = await ask(
    "mutation ($input: NewAlgorithmInput!) { createAlgorithm(input: $input) { id } }",
    { input: { name: "Curious", code } },
    token
  );
  const { createScenario } = await ask(
    'mutation { createScenario(input: { name: "City" }) { uploadUrl scenario { id } } }',
    {},
    token
  );
  const scenarioId = createScenario.scenario.id;
  await fetch(createScenario.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: await readFile("../check/scenario.json", "utf8"),
  });
  await ask(
    "mutation ($id: ID!) { completeScenario(id: $id, sizeBytes: 1, counts: []) { id } }",
    { id: scenarioId },
    token
  );
  const { createRun } = await ask(
    "mutation ($input: RunInput!) { createRun(input: $input) { id } }",
    { input: { scenarioId, algorithm: createAlgorithm.id, maxSteps: 5 } },
    token
  );
  await ask(
    "mutation ($id: ID!) { startRun(id: $id) { id } }",
    { id: createRun.id },
    token
  );
  await expect
    .poll(
      async () =>
        (
          await ask(
            "query ($id: ID!) { run(id: $id) { status error } }",
            { id: createRun.id },
            token
          )
        ).run,
      { timeout: 60_000 }
    )
    .toMatchObject({
      status: "failed",
      error: expect.stringContaining("found []"),
    });
});

test("instant algorithms start everything without downloading", async ({
  page,
  person,
}) => {
  expect(person.email).toBeTruthy();
  await page.goto("/");
  await button(page, "Use the example city").click();
  // It begins with Ignis, which downloads
  await page
    .getByRole("checkbox", { name: "Thea (instant)", exact: true })
    .click();
  await button(page, "Start 2 simulations").click();
  const compare = page.getByRole("checkbox", {
    name: /^Select .+ to compare$/,
  });
  await expect(compare).toHaveCount(2);
  for (const run of await compare.all()) {
    await expect(run).toBeEnabled({ timeout: 60_000 });
    await run.click();
  }
  await button(page, /^Compare/).click();
  await expect(
    page.getByText(/do not include download time/)
  ).toBeVisible();

  await page.goto("/algorithms/thea_instant");
  await expect(editor(page)).toContainText("without any change");
  await expect(page.getByText("Instant", { exact: true })).toBeVisible();

  // A copy is instant too, whatever its name
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.insertText("# Mine\n");
  await button(page, "Save as a copy").click();
  await page.getByLabel("Name of the copy").fill("Quick one");
  await button(page, "Save as a copy").last().click();
  await expect(page).not.toHaveURL(/thea_instant$/);
  await expect(page.getByText("Instant", { exact: true })).toBeVisible();
  await page.goto("/algorithms/thea");
  await expect(page.getByText("Included with the platform")).toBeVisible();
  await expect(page.getByText("Instant", { exact: true })).toHaveCount(0);
});
