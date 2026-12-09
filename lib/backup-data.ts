import type Dexie from "dexie";

// Only our own tables: a synced db also has Dexie Cloud's "$..." tables plus realms/members/roles, which are not ours to export or wipe.
const NAMES = ["categories", "fixed", "expenses", "income", "settings"];
const tables = (db: Dexie) => NAMES.map((n) => db.table(n));

export async function exportDump(db: Dexie) {
  return Object.fromEntries(await Promise.all(NAMES.map(async (n) => [n, await db.table(n).toArray()])));
}

// Replaces all data with the backup's contents.
export async function importDump(db: Dexie, text: string) {
  const dump = JSON.parse(text);
  // a table missing from the file (e.g. income in a pre-v3 backup) just ends up empty
  if (!Array.isArray(dump?.expenses) || !NAMES.every((n) => dump[n] === undefined || Array.isArray(dump[n]))) throw new Error("Not a valid backup file");
  if (dump.expenses.some((e: { id: unknown }) => typeof e.id !== "string")) throw new Error("Backup is from before sync (numeric ids)");
  await db.transaction("rw", tables(db), async () => {
    for (const t of tables(db)) {
      // per-row deletes, not clear(): Dexie Cloud syncs these, so the server copy of old rows can't flow back and mix in
      await t.bulkDelete(await t.toCollection().primaryKeys());
      await t.bulkPut(dump[t.name] ?? []);
    }
    // keep initData from re-seeding default categories on the next load if the backup has no "init" row
    await db.table("settings").put({ key: "init", value: "1" });
  });
}
