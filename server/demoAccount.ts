import { createHash } from "node:crypto";
import type { User } from "../drizzle/schema";

// The two synthetic diaries only. Bind each address to its original database ID
// so deleting and re-registering an address cannot transfer demo status.
// Keep the account identifiers out of the public repo and client bundle.
const demoAccounts = new Set([
  "521af444560a3a99e31cb515bef9862957614300451fc15f5038f028df71ed91",
  "6d38454f8b83f9a90d2689f76611af5ac7fb2bb5a44392df2115513b0343906f",
]);

export function isDemoAccount(user: Pick<User, "id" | "email" | "role" | "loginMethod">): boolean {
  if (user.role !== "user" || user.loginMethod !== "email" || !user.email?.endsWith("@example.com")) return false;
  const fingerprint = createHash("sha256").update(`${user.id}:${user.email}`).digest("hex");
  return demoAccounts.has(fingerprint);
}
