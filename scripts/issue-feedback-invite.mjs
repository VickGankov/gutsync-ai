// Run manually in a private terminal, once per participant. Do not put output into CI logs.
// Keep feedback and separate permission to publish the approved quote outside the health diary.
import { randomBytes } from "node:crypto";
import mysql from "mysql2/promise";
import { mysqlOptionsFromUrl } from "../shared/dbConnection.mjs";
if (
  process.env.ENABLE_OFFERS !== "true" ||
  !process.stdout.isTTY ||
  !process.argv.includes("--feedback-received") ||
  !process.argv.includes("--permission-recorded")
) {
  throw new Error(
    "Enable offers first. In a private terminal confirm --feedback-received and --permission-recorded. Never condition access on positive feedback."
  );
}
const db = await mysql.createConnection(
  mysqlOptionsFromUrl(process.env.DATABASE_URL)
);
try {
  await db.beginTransaction();
  const [campaign] = await db.execute(
    "SELECT id FROM launch_campaign WHERE id=1 FOR UPDATE"
  );
  if (!campaign.length) throw new Error("Campaign missing");
  const [issued] = await db.execute(
    "SELECT id FROM invite_codes WHERE label LIKE 'feedback-v1-%' FOR UPDATE"
  );
  if (issued.length >= 10) throw new Error("All ten invitations issued");
  const code = "feedback-" + randomBytes(16).toString("hex");
  await db.execute(
    "INSERT INTO invite_codes (code, plan, cap, label) VALUES (?, 'founder', 1, ?)",
    [code, "feedback-v1-" + (issued.length + 1)]
  );
  await db.commit();
  console.log("Single-use invite. Share privately, never in a link.", code);
} catch (e) {
  await db.rollback();
  throw e;
} finally {
  await db.end();
}
