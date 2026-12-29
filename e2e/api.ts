import type { Page } from "@playwright/test";

/** What the tests need that isn't what they test, done without the browser. */
export const BFF_URL = process.env.BFF_URL ?? "http://localhost:5001";
const MAILBOX_URL = process.env.MAILBOX_URL ?? "http://localhost:8025";
/** Pages of the ARTA account */
export const SITE_URL = process.env.SITE_URL ?? "http://localhost:3008";
export const SSO_URL = process.env.SSO_URL ?? "http://localhost:3001";

export interface Account {
  name: string;
  email: string;
  password: string;
}

const admin = (what: string): Account => ({
  name: "Ada Admin",
  email: `e2e-admin-${what}@example.com`,
  password: "Only-for-tests-1!",
});

/**
 * Each account has one login, so what runs at the same time needs different ones. Their
 * numbers have to be in ADMIN_USER_IDS. They are 1 to 4 when the system is new.
 */
export const ADMINS = {
  /** In the browser */
  page: admin("page"),
  /** Only turns emails on and off */
  emails: admin("emails"),
  security: admin("security"),
  /** Only chooses who has assistants */
  features: admin("features"),
};

export async function ask(query: string, variables: object, token?: string) {
  const response = await fetch(`${BFF_URL}/graphql`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify({ query, variables }),
  });
  const { data, errors } = await response.json();
  if (errors) throw new Error(errors[0].message);
  return data;
}

export async function register({ name, email, password }: Account) {
  await ask(
    "mutation ($input: RegisterRequestInput!) { registerRequest(input: $input) { email } }",
    { input: { fullName: name, email, password } }
  );
}

/** Turns emails on for some people only, so the tests of other files don't notice. */
export async function sendEmailsTo(...people: string[]) {
  await ask(
    "mutation ($rules: FeatureInput!) { changeFeature(key: \"emails\", rules: $rules) { key } }",
    {
      rules: {
        isOn: people.length > 0,
        rollout: "users",
        percentage: 0,
        people,
        excludedPeople: [],
      },
    },
    await sessionOf(ADMINS.emails)
  );
}

async function textOf(email: string, subjects: string[]): Promise<string> {
  const read = async (path: string) =>
    (await fetch(`${MAILBOX_URL}/api/v1/${path}`)).json();
  const find = async (subject: string) =>
    (
      await read(
        `search?query=${encodeURIComponent(`to:"${email}" subject:"${subject}"`)}`
      )
    ).messages;
  for (let tries = 0; tries < 20; tries++) {
    const [message] = (await Promise.all(subjects.map(find))).flat();
    if (message) {
      const { Text: text } = await read(`message/${message.ID}`);
      return text;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No "${subjects.join('" or "')}" email arrived for ${email}`);
}

/**
 * The link of the last email to an address, from the fake mail server. With many
 * subjects, any of them, for when a new version of the emails is being tested.
 */
export const linkIn = async (email: string, ...subjects: string[]) =>
  (await textOf(email, subjects)).match(/https?:\/\/\S+/)![0];

/** The code of the last email to an address */
export const codeIn = async (email: string) =>
  (await textOf(email, ["code"])).match(/^\d{6}$/m)![0];

/** Who hears about new accounts and limits, as in docker-compose.yaml */
const OWNER = process.env.REPORTS_TO ?? "owner@example.com";

interface Mail {
  From: { Name: string };
  Subject: string;
  Text: string;
}

/** The emails to the owner of the platform that have a text, the newest first. */
export async function toldOwner(text: string): Promise<Mail[]> {
  const read = async (path: string) =>
    (await fetch(`${MAILBOX_URL}/api/v1/${path}`)).json();
  const query = encodeURIComponent(`to:"${OWNER}" "${text}"`);
  const { messages } = await read(`search?query=${query}`);
  return Promise.all(messages.map(({ ID }: { ID: string }) => read(`message/${ID}`)));
}

/** The name that the last email to an address came from. */
export async function senderOf(email: string): Promise<string> {
  const query = encodeURIComponent(`to:"${email}"`);
  const found = await fetch(`${MAILBOX_URL}/api/v1/search?query=${query}`);
  return (await found.json()).messages[0].From.Name;
}

export async function sessionOf({ email, password }: Account): Promise<string> {
  const { loginRequest } = await ask(
    "mutation ($input: LoginRequestInput!) { loginRequest(input: $input) { accessToken } }",
    { input: { email, password } }
  );
  return loginRequest.accessToken;
}

/** The login of a page. Another one, with `sessionOf`, would end it. */
export const sessionIn = (page: Page): Promise<string> =>
  page.evaluate(() => localStorage.getItem("edgesimpy.session")!);

export async function isAdmin(account: Account): Promise<boolean> {
  const { currentUser } = await ask(
    "{ currentUser { isAdmin } }",
    {},
    await sessionOf(account)
  );
  return currentUser.isAdmin;
}

/** Of the backoffice, which manages the apps in the SSO */
export const SSO_ADMIN_KEY =
  process.env.SSO_ADMIN_KEY ?? "local-only-backoffice-key-change-it-on-servers";

/** As the backoffice, or as an app with its key */
export const askSso = (
  method: string,
  path: string,
  body?: object,
  key = SSO_ADMIN_KEY
) =>
  fetch(`${SSO_URL}${path}`, {
    method,
    headers: { "API-KEY": key, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });

/** Someone whose emails the fake mail server refuses. */
export const unreachablePerson = (): Account => {
  const person = newPerson();
  return { ...person, email: person.email.replace("@", "@refused.") };
};

let created = 0;
export function newPerson(name = "Ana Souza"): Account {
  created += 1;
  return {
    name,
    email: `e2e-${Date.now()}-${process.pid}-${created}@example.com`,
    password: "Only-for-tests-1!",
  };
}
