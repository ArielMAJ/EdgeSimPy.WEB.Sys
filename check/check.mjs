// Uses the running system the way the app does, and stops at the first thing that is wrong.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";

const BFF_URL = process.env.BFF_URL ?? "http://localhost:5001";
const MAILBOX_URL = process.env.MAILBOX_URL ?? "http://localhost:8025";
const RUNS = 4;
const TIMEOUT_MS = 180_000;
const FLOOD = 200;
const CREATE_SCENARIO =
  "mutation ($input: ScenarioInput!) { createScenario(input: $input) { scenario { id } uploadUrl } }";

async function ask(query, variables, token) {
  const response = await fetch(`${BFF_URL}/graphql`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify({ query, variables }),
  });
  return response.json();
}

async function get(query, variables, token) {
  const { data, errors } = await ask(query, variables, token);
  assert.ok(!errors, `${query}\n${JSON.stringify(errors)}`);
  return Object.values(data)[0];
}

async function createAccount(name) {
  const email = `${name.toLowerCase()}-${Date.now()}@example.com`;
  const password = `Check-${Math.random().toString(36).slice(2)}1!`;
  await get(
    "mutation ($input: RegisterRequestInput!) { registerRequest(input: $input) { email } }",
    { input: { fullName: `${name} Check`, email, password } }
  );
  const { accessToken } = await get(
    "mutation ($input: LoginRequestInput!) { loginRequest(input: $input) { accessToken } }",
    { input: { email, password } }
  );
  await confirmEmail(email, accessToken);
  return accessToken;
}

/** Opens the link of the email, when the SSO sends one. */
async function confirmEmail(email, token) {
  const { isEmailConfirmed } = await get(
    "{ currentUser { isEmailConfirmed } }",
    {},
    token
  );
  if (isEmailConfirmed) return;
  const read = async (path) =>
    (await fetch(`${MAILBOX_URL}/api/v1/${path}`)).json();
  const search = encodeURIComponent(`to:"${email}"`);
  const [message] = (await read(`search?query=${search}`)).messages;
  assert.ok(message, "No email arrived to confirm the account");
  const { Text: text } = await read(`message/${message.ID}`);
  await get(
    "mutation ($token: String!) { confirmEmail(token: $token) }",
    { token: text.match(/#token=([\w-]+)/)[1] },
    token
  );
}

const FILE = await readFile(
  new URL("./scenario.json", import.meta.url),
  "utf8"
);
const CONTENT = JSON.parse(FILE);

/** Registers a scenario, uploads its file and says it is there. */
async function saveScenario(token) {
  const created = await get(
    CREATE_SCENARIO,
    { input: { name: "Check", description: "Made by the system check" } },
    token
  );
  const upload = await fetch(created.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: FILE,
  });
  assert.ok(upload.ok, `Upload answered ${upload.status}`);
  const { id } = created.scenario;
  await get(
    "mutation ($id: ID!, $sizeBytes: Float!, $counts: [ItemCountInput!]!) { completeScenario(id: $id, sizeBytes: $sizeBytes, counts: $counts) { id } }",
    {
      id,
      sizeBytes: Buffer.byteLength(FILE),
      counts: Object.entries(CONTENT).map(([type, items]) => ({
        type,
        count: items.length,
      })),
    },
    token
  );
  return { id, uploadUrl: created.uploadUrl };
}

const step = (message) => console.log(`ok  ${message}`);

const [ana, bruno] = [await createAccount("Ana"), await createAccount("Bruno")];
step("accounts can be created and logged in to");

const anonymous = await ask("{ scenarios { id } }");
assert.ok(
  anonymous.errors,
  "Scenarios were shown to someone without an account"
);
step("nothing is shown without an account");

const { id: scenarioId } = await saveScenario(ana);
step("a scenario goes straight to the storage and is saved in the account");

const { downloadUrl } = await get(
  "query ($id: ID!) { scenario(id: $id) { downloadUrl } }",
  { id: scenarioId },
  ana
);
assert.deepEqual(await (await fetch(downloadUrl)).json(), CONTENT);
step("its link opens that file");

// Half as many as the runs, so that each one runs twice
const algorithms = (await get("{ algorithms { id } }", {}, ana)).slice(
  0,
  RUNS / 2
);
const usageOf = (token) =>
  get("{ usage { credits runsAtOnce { limit } } }", {}, token);
const before = await usageOf(ana);
const inputs = Array.from({ length: RUNS }, (_, index) => ({
  scenarioId,
  // Pairs of the same run, to see if runs disturb each other
  algorithm: algorithms[index % algorithms.length].id,
  maxSteps: 30,
  seed: 7,
}));
const runs = await Promise.all(
  inputs.map((input) =>
    get(
      "mutation ($input: RunInput!) { createRun(input: $input) { id } }",
      { input },
      ana
    )
  )
);
const waitFor = async (id) => {
  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    const run = await get(
      "query ($id: ID!) { run(id: $id) { status error traceUrl metricsUrl summary { placedServices requests lateRequests waitingRequests moves } } }",
      { id },
      ana
    );
    assert.notEqual(run.status, "failed", run.error);
    if (run.status === "succeeded") return run;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Run ${id} did not finish`);
};
// As many at once as an account can have
const atOnce = before.runsAtOnce.limit;
const finished = [];
for (let first = 0; first < runs.length; first += atOnce) {
  const group = runs.slice(first, first + atOnce);
  // The answer may only come when the run ends, so nobody waits for it
  for (const { id } of group) {
    ask("mutation ($id: ID!) { startRun(id: $id) { id } }", { id }, ana).catch(
      () => {}
    );
  }
  finished.push(...(await Promise.all(group.map(({ id }) => waitFor(id)))));
}
step(`simulations finish, ${atOnce} at the same time`);

assert.equal((await usageOf(ana)).credits, before.credits - RUNS);
const history = await get("{ creditHistory { amount reason } }", {}, ana);
assert.equal(history.filter(({ reason }) => reason === "run").length, RUNS);
const again = await ask(
  "mutation ($id: ID!) { startRun(id: $id) { id } }",
  { id: runs[0].id },
  ana
);
assert.ok(again.errors, "A run started twice");
assert.equal((await usageOf(ana)).credits, before.credits - RUNS);
step("each simulation uses one credit, and only once");

for (let index = algorithms.length; index < finished.length; index++) {
  assert.deepEqual(
    finished[index].summary,
    finished[index - algorithms.length].summary
  );
}
step("the same run gives the same result, whatever runs next to it");

for (const url of [finished[0].traceUrl, finished[0].metricsUrl]) {
  const answer = await fetch(url);
  assert.ok(answer.ok, `Result answered ${answer.status}`);
  const bytes = Buffer.from(await answer.arrayBuffer());
  // fetch already unpacks it when the storage says it is compressed
  JSON.parse(bytes[0] === 0x1f ? gunzipSync(bytes) : bytes);
}
step("the recording and the metrics can be downloaded");

assert.deepEqual(await get("{ scenarios { id } }", {}, bruno), []);
assert.deepEqual(await get("{ runs { id } }", {}, bruno), []);
for (const [query, id] of [
  ["query ($id: ID!) { scenario(id: $id) { downloadUrl } }", scenarioId],
  ["query ($id: ID!) { run(id: $id) { traceUrl } }", runs[0].id],
  ["mutation ($id: ID!) { deleteScenario(id: $id) }", scenarioId],
  ["mutation ($id: ID!) { deleteRun(id: $id) }", runs[0].id],
]) {
  const { data, errors } = await ask(query, { id }, bruno);
  assert.ok(errors || !Object.values(data ?? {})[0], `Bruno could: ${query}`);
}
const stolen = await ask(
  "mutation ($input: RunInput!) { createRun(input: $input) { id } }",
  { input: inputs[0] },
  bruno
);
assert.ok(stolen.errors, "Bruno could run a scenario of Ana");
const [own, others] = await Promise.all([
  get(
    "query ($id: ID!) { scenario(id: $id) { downloadUrl } }",
    { id: scenarioId },
    ana
  ),
  saveScenario(bruno),
]);
const forged = new URL(own.downloadUrl);
forged.pathname = new URL(others.uploadUrl).pathname;
const opened = await fetch(forged);
assert.equal(opened.status, 403, "A link opened the file of another account");

step("an account can't see, use or delete what belongs to another");

for (const { id } of runs) {
  await get("mutation ($id: ID!) { deleteRun(id: $id) }", { id }, ana);
}
await get(
  "mutation ($id: ID!) { deleteScenario(id: $id) }",
  { id: scenarioId },
  ana
);
assert.deepEqual(await get("{ runs { id } }", {}, ana), []);
assert.deepEqual(await get("{ scenarios { id } }", {}, ana), []);
step("runs and scenarios can be deleted");

const { scenarios: allowed } = await get(
  "{ usage { scenarios { used limit } } }",
  {},
  bruno
);
// Many at once, as someone trying to get past the limits would do
const flood = await Promise.all(
  Array.from({ length: FLOOD }, () =>
    ask(CREATE_SCENARIO, { input: { name: "Flood", description: "" } }, bruno)
  )
);
const saved = flood.filter(({ errors }) => !errors).length;
assert.ok(
  saved <= allowed.limit - allowed.used,
  `${saved} scenarios were saved`
);
const kept = await get("{ usage { scenarios { used } } }", {}, ana);
assert.equal(
  kept.scenarios.used,
  0,
  "The flood of one account reached another"
);
step(`of ${FLOOD} scenarios sent at once, only ${saved} were saved`);

const nosy = await ask(
  "{ limits { accounts } grants { email } people { email } }",
  {},
  ana
);
const generous = await ask(
  "mutation { giveCredits(personId: 1, amount: 100) }",
  {},
  ana
);
const greedy = await ask(
  "mutation ($grant: GrantInput!) { saveGrant(grant: $grant) { id } }",
  { grant: { email: "ana@example.com", maxScenarios: 1000 } },
  ana
);
assert.ok(
  nosy.errors && greedy.errors && generous.errors,
  "Someone who isn't admin used the page"
);
step("only admins find people, give credits and change limits");

const stranger = await fetch(`${BFF_URL}/graphql`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Origin: "https://example.com",
  },
  body: JSON.stringify({ query: "{ algorithms { id } }" }),
});
assert.equal(stranger.status, 403);
step("other sites can't use the system from a browser");
console.log("\nEverything works.");
