import {
  Client,
  type OAuthClientProvider,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from "@modelcontextprotocol/client";
import type { Page } from "@playwright/test";
import {
  ADMINS,
  BFF_URL,
  ask,
  newPerson,
  register,
  sessionIn,
  sessionOf,
} from "../api.js";
import { button, expect, logIn, test } from "../fixtures.js";

/** In production it is the address of the app, which sends it to the BFF */
const MCP_URL = new URL(process.env.MCP_URL ?? `${BFF_URL}/mcp`);
/** As the ones of Claude Code: a page that the assistant opens in the same computer */
const CALLBACK = "http://localhost:41999/callback";

/** The feature is for chosen people while it isn't ready */
const people: string[] = [];
async function turnOnFor(...emails: string[]) {
  people.push(...emails);
  await ask(
    'mutation ($rules: FeatureInput!) { changeFeature(key: "mcp", rules: $rules) { key } }',
    {
      rules: {
        isOn: true,
        rollout: "users",
        percentage: 0,
        people,
        excludedPeople: [],
      },
    },
    await sessionOf(ADMINS.features)
  );
}

/** Does what Claude does, with the library that everybody uses. */
class Assistant implements OAuthClientProvider {
  redirectUrl = CALLBACK;
  clientMetadata = {
    client_name: "Claude for tests",
    redirect_uris: [CALLBACK],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
  saved: Record<string, any> = {};
  discoveryState = () => this.saved.discovery;
  saveDiscoveryState = (found: object) =>
    void (this.saved.discovery = found);
  asksAt?: URL;
  state = () => "the-state";
  clientInformation = () => this.saved.client;
  saveClientInformation = (client: object) => void (this.saved.client = client);
  tokens = () => this.saved.tokens;
  saveTokens = (tokens: object) => void (this.saved.tokens = tokens);
  invalidateCredentials = () => void delete this.saved.tokens;
  codeVerifier = () => this.saved.verifier;
  saveCodeVerifier = (verifier: string) =>
    void (this.saved.verifier = verifier);
  redirectToAuthorization = (address: URL) => void (this.asksAt = address);

  transport = () =>
    new StreamableHTTPClientTransport(MCP_URL, { authProvider: this });

  async open(): Promise<Client> {
    const client = new Client({ name: "tests", version: "1.0.0" });
    await client.connect(this.transport());
    return client;
  }

  /** Without a login, it learns where the person approves it */
  async begin(): Promise<string> {
    await expect(this.open()).rejects.toThrow(UnauthorizedError);
    return this.asksAt!.href;
  }

  /** The person approves in the browser, which goes back to the assistant. */
  async comeBack(page: Page, choose: () => Promise<void>) {
    let back: URL | undefined;
    await page.route(`${CALLBACK}*`, (route) => {
      back = new URL(route.request().url());
      return route.fulfill({ body: "You can close this page" });
    });
    await choose();
    await expect(page.getByText("You can close this page")).toBeVisible();
    return back!.searchParams;
  }

  async use(tool: string, args = {}): Promise<any> {
    const { text, isError } = await this.tryTo(tool, args);
    if (isError) throw new Error(`${tool}: ${text}`);
    return JSON.parse(text);
  }

  async tryTo(tool: string, args = {}) {
    const client = await this.open();
    const result: any = await client.callTool(
      { name: tool, arguments: args },
      { timeout: 90_000 }
    );
    await client.close();
    return { text: result.content[0].text as string, isError: result.isError };
  }

  toolNames = async () => {
    const client = await this.open();
    const { tools } = await client.listTools();
    await client.close();
    return tools.map(({ name }) => name);
  };
}

/** Approved for who is logged in in the page */
async function approved(page: Page, { canChange = true } = {}) {
  const assistant = new Assistant();
  await page.goto(await assistant.begin());
  if (!canChange) await page.getByRole("checkbox", { name: "Allow changes" }).click();
  const answer = await assistant.comeBack(page, () =>
    button(page, "Authorize").click()
  );
  await assistant.transport().finishAuth(answer);
  return assistant;
}

test("someone approves an assistant, which compares algorithms for them", async ({
  page,
}) => {
  const person = newPerson();
  await register(person);
  await turnOnFor(person.email);

  // Who isn't logged in does it first, and then sees the request
  const assistant = new Assistant();
  await page.goto(await assistant.begin());
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email").fill(person.email);
  await page.getByLabel("Password", { exact: true }).fill(person.password);
  await button(page, "Log in").click();
  await expect(page.getByText(/Claude for tests is requesting/)).toBeVisible();
  await expect(page).toHaveURL(/\/connect$/);
  await expect(page.getByText("localhost", { exact: false })).toBeVisible();
  const answer = await assistant.comeBack(page, () =>
    button(page, "Authorize").click()
  );
  expect(answer.get("state")).toBe("the-state");
  await assistant.transport().finishAuth(answer);

  const { included } = await assistant.use("list_algorithms");
  expect(included.length).toBeGreaterThan(1);
  const scenario = await assistant.use("create_scenario", {
    name: "City of the assistant",
    users: 6,
    servers: 4,
    seed: 7,
  });
  const mine = await assistant.use("create_algorithm", {
    name: "First with room",
    code: [
      "from edge_sim_py import EdgeServer, Service",
      "",
      "",
      "def algorithm(parameters):",
      "    for service in Service.all():",
      "        if service.server is None and not service.being_provisioned:",
      "            for server in EdgeServer.all():",
      "                if server.has_capacity_to_host(service):",
      "                    service.provision(target_server=server)",
      "                    break",
    ].join("\n"),
  });

  // More than can go at the same time: the others wait for their turn
  const { simulations } = await assistant.use("start_simulations", {
    scenario_ids: [scenario.id],
    algorithms: [{ id: mine.id }, { id: included[0].id }],
    seeds: [1, 2],
    steps: 20,
  });
  const ids = simulations.map(({ id }: { id: string }) => id);
  expect(ids).toHaveLength(4);
  await expect(async () => {
    const now = await assistant.use("wait_for_simulations", { ids });
    expect(now.finished).toBe(4);
  }).toPass({ timeout: 90_000 });

  const compared = await assistant.use("compare_simulations", { ids });
  expect(compared.not_compared ?? []).toEqual([]);
  const [group] = compared.groups;
  expect(group.results).toHaveLength(2);
  expect(group.results[0].simulations).toBe(2);
  const inside = await assistant.use("inspect_simulation", { id: ids[0] });
  expect(inside.steps.length).toBeGreaterThan(1);

  // The person sees the same in the app, and their login goes on
  await page.goto(new URL(compared.link).pathname + new URL(compared.link).search);
  await expect(page.getByText("First with room").first()).toBeVisible();
  await page.goto("/scenarios");
  await expect(page.getByText("City of the assistant")).toBeVisible();
  await page.goto(`/scenarios/${scenario.id}`);
  await expect(page.getByText("City of the assistant").first()).toBeVisible();

  // Nothing is deleted without asking
  const remove = { kind: "simulation", ids: [ids[0]] };
  expect((await assistant.use("delete", remove)).done).toBe(false);
  expect(
    (await assistant.use("delete", { ...remove, confirmed: true })).done
  ).toBe(true);

  await page.goto("/account");
  await button(page, "Revoke access for Claude for tests").click();
  await expect(page.getByText("Access revoked: Claude for tests")).toBeVisible();
  await expect(assistant.tryTo("get_account")).rejects.toThrow(
    UnauthorizedError
  );
});

test("an assistant that only views can't change anything", async ({
  person,
  page,
}) => {
  await turnOnFor(person.email);
  const assistant = await approved(page, { canChange: false });
  const names = await assistant.toolNames();
  expect(names).toContain("list_simulations");
  for (const name of ["create_scenario", "start_simulations", "delete"])
    expect(names).not.toContain(name);
  await expect(
    assistant.use("create_scenario", { name: "No" })
  ).rejects.toThrow();
  expect((await assistant.use("list_scenarios")).scenarios).toEqual([]);

  const refused = new Assistant();
  await page.goto(await refused.begin());
  const answer = await refused.comeBack(page, () =>
    button(page, "Decline").click()
  );
  expect(answer.get("error")).toBe("access_denied");
  expect(answer.has("code")).toBe(false);
});

test("only opens what it should", async ({ person, page }) => {
  await turnOnFor(person.email);
  const assistant = await approved(page);
  const { access_token: access, refresh_token: refresh } =
    assistant.saved.tokens;
  const call = (token?: string, path = "/mcp", headers = {}) =>
    fetch(new URL(path, MCP_URL), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(token && { Authorization: `Bearer ${token}` }),
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });

  // The login of the app doesn't open it, and the other way around
  for (const token of [undefined, await sessionIn(page), refresh, "x".repeat(5000)]) {
    const answer = await call(token);
    expect([400, 401, 431]).toContain(answer.status);
  }
  await expect(ask("{ currentUser { email } }", {}, access)).rejects.toThrow();

  // Someone else's things don't exist for it
  const other = newPerson();
  await register(other);
  await turnOnFor(other.email);
  const theirs = await page.context().browser()!.newPage();
  await logIn(theirs, other);
  const another = await approved(theirs);
  const { id } = await another.use("create_scenario", { name: "Private" });
  await theirs.close();
  for (const [tool, args] of [
    ["get_scenario", { id }],
    ["change_scenario", { id, name: "Mine now" }],
    ["change_scenario", { id, name: "Copy", save_as: "Copy" }],
    ["delete", { kind: "scenario", ids: [id], confirmed: true }],
    ["share", { kind: "scenario", id, visibility: "public", confirmed: true }],
    ["start_simulations", { scenario_ids: [id], algorithms: [{ id: "ignis" }] }],
  ] as [string, object][]) {
    const { text, isError } = await assistant.tryTo(tool, args);
    expect([tool, isError]).toEqual([tool, true]);
    expect(text).not.toMatch(/Private|http:|Traceback|undefined/);
  }

  // Renewing replaces both, and each one works once
  const form = (path: string, body: Record<string, string>) =>
    fetch(new URL(path, MCP_URL), {
      method: "POST",
      body: new URLSearchParams(body),
    });
  const renew = (token: string) =>
    form("/oauth/token", {
      grant_type: "refresh_token",
      refresh_token: token,
      client_id: assistant.saved.client.client_id,
    });
  const renewed = await (await renew(refresh)).json();
  expect(renewed.access_token).toBeTruthy();
  expect((await renew(refresh)).status).toBe(400);
  expect((await call(access)).status).toBe(401);
  expect((await call(renewed.access_token)).status).toBe(200);

  // Only addresses that go back to a program or a safe site
  for (const address of ["http://evil.example/", "javascript:alert(1)"]) {
    const answer = await fetch(new URL("/oauth/register", MCP_URL), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ redirect_uris: [address] }),
    });
    expect(answer.status).toBe(400);
  }
});

test("doesn't exist for who doesn't have it", async ({ person, page }) => {
  expect(person.email).toBeTruthy();
  await page.goto("/account");
  await expect(page.getByText("Connected accounts").or(page.getByText("Appearance")).first()).toBeVisible();
  await expect(page.getByText("Assistants")).toHaveCount(0);
  const token = await sessionIn(page);
  await expect(
    ask(
      'mutation { answerConnection(request: "x", agrees: true) }',
      {},
      token
    )
  ).rejects.toThrow("not available");
});
