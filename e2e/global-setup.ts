import { ADMINS, isAdmin, register } from "./api.js";

/** The admins are the first accounts, so they get the first numbers in a new system. */
export default async function setup() {
  for (const account of Object.values(ADMINS)) {
    const admin = await isAdmin(account).catch(async () => {
      await register(account);
      return isAdmin(account);
    });
    if (!admin) {
      throw new Error(
        "The accounts of the tests are not admins. Start a new system with " +
          "`make reset` and `ADMIN_USER_IDS=1,2,3 ADMIN_EMAILS=e2e-admin-emails@example.com SITE_ADMINS=e2e-admin-site@example.com LIMITS_MULTIPLIER=5 MAX_ACCOUNTS=300 make up`."
      );
    }
  }
}
