import { ADMIN, isAdmin, registerAndConfirm } from "./api.js";

/** The admin is the first account, so it gets the number 1 in a new system. */
export default async function setup() {
  const admin = await isAdmin(ADMIN).catch(async () => {
    await registerAndConfirm(ADMIN);
    return isAdmin(ADMIN);
  });
  if (!admin) {
    throw new Error(
      "The account of the tests is not an admin. Start a new system with " +
        "`make reset` and `ADMIN_USER_IDS=1 make up`."
    );
  }
}
