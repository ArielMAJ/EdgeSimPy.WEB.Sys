/** What the tests need that isn't what they test, done without the browser. */
const BFF_URL = process.env.BFF_URL ?? "http://localhost:5001";

export interface Account {
  name: string;
  email: string;
  password: string;
}

/** Its number has to be in ADMIN_USER_IDS. It is 1 when the system is new. */
export const ADMIN: Account = {
  name: "Ada Admin",
  email: "e2e-admin@example.com",
  password: "Only-for-tests-1!",
};

async function ask(query: string, variables: object, token?: string) {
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

export async function isAdmin({ email, password }: Account): Promise<boolean> {
  const { loginRequest } = await ask(
    "mutation ($input: LoginRequestInput!) { loginRequest(input: $input) { accessToken } }",
    { input: { email, password } }
  );
  const { currentUser } = await ask(
    "{ currentUser { isAdmin } }",
    {},
    loginRequest.accessToken
  );
  return currentUser.isAdmin;
}

let created = 0;
export function newPerson(name = "Ana Souza"): Account {
  created += 1;
  return {
    name,
    email: `e2e-${Date.now()}-${process.pid}-${created}@example.com`,
    password: "Only-for-tests-1!",
  };
}
