"use client";

import { Download, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { isoDate } from "@/lib/budget";
import { db } from "@/lib/db";

// db.tables also holds Dexie Cloud's internal "$..." tables, which are not ours to export or wipe.
const tables = () => db.tables.filter((t) => !t.name.startsWith("$"));

async function exportData() {
  const dump = Object.fromEntries(await Promise.all(tables().map(async (t) => [t.name, await t.toArray()])));
  const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `vielgeld-${isoDate(new Date())}.json` });
  a.click();
  URL.revokeObjectURL(a.href);
}

// Replaces all data with the backup's contents.
async function importData(file: File) {
  const dump = JSON.parse(await file.text());
  // a table missing from the file (e.g. income in a pre-v3 backup) just ends up empty
  if (!Array.isArray(dump?.expenses) || !tables().every((t) => dump?.[t.name] === undefined || Array.isArray(dump[t.name]))) throw new Error("Not a valid backup file");
  if (dump.expenses.some((e: { id: unknown }) => typeof e.id !== "string")) throw new Error("Backup is from before sync (numeric ids)");
  await db.transaction("rw", tables(), async () => {
    for (const t of tables()) {
      // per-row deletes, not clear(): Dexie Cloud syncs these, so the server copy of old rows can't flow back and mix in
      await t.bulkDelete(await t.toCollection().primaryKeys());
      await t.bulkPut(dump[t.name] ?? []);
    }
    // keep initData from re-seeding default categories on the next load if the backup has no "init" row
    await db.settings.put({ key: "init", value: "1" });
  });
}

export function Backup() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<File | null>(null);
  const [open, setOpen] = useState(false);

  const restore = async () => {
    try {
      await importData(pending!);
      toast.success("Backup restored");
    } catch (err) {
      toast.error(`Import failed: ${err instanceof Error ? err.message : err}`);
    }
    setOpen(false);
    setPending(null);
  };

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={exportData}>
        <Download />
        Export
      </Button>
      <Button variant="outline" onClick={() => fileRef.current?.click()}>
        <Upload />
        Import
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json"
        hidden
        onChange={(e) => {
          setPending(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
      {pending && (
        <AlertDialog open={open} onOpenChange={setOpen}>
          <AlertDialogTrigger render={<Button variant="destructive" className="max-w-full min-w-0" />}>
            <span className="truncate">Restore {pending.name}</span>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Replace all data?</AlertDialogTitle>
              <AlertDialogDescription>Everything on this device will be replaced with {pending.name}.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={restore}>
                Replace
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
