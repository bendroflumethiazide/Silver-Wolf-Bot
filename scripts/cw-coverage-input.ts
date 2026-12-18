/** Only the explicitly selected acquisition test can request a download. Normal audits are offline. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { downloadCwPack, type CwPack } from "../src/lib/currencywars/sim";

const snapshot = z.object({
  season: z.string().min(1), version: z.string().min(1), fetchedAt: z.string().datetime(),
  source: z.string(), license: z.string(), oddsFrom: z.string(), odds: z.array(z.unknown()),
  characters: z.array(z.object({ name: z.string(), cost: z.number() })).nonempty(),
  bonds: z.array(z.unknown()).nonempty(),
  info: z.record(z.string(), z.object({
    field: z.enum(["on", "off", "both"]), cost: z.number(),
    onField: z.array(z.number()), offField: z.array(z.number()), hp: z.array(z.number()),
    abilities: z.array(z.object({ group: z.string(), list: z.array(z.object({
      name: z.string(), effect: z.string(), types: z.array(z.string()),
    })) })).optional(),
  })),
});

function checked(value: unknown): CwPack {
  const parsed = snapshot.parse(value);
  if (!Object.keys(parsed.info).length) throw Error("No character pages in the download");
  if (new Set(parsed.characters.map(c => c.name)).size !== parsed.characters.length) throw Error("Duplicate character");
  return value as CwPack;
}

export const readPack = (path: string) => checked(JSON.parse(readFileSync(path, "utf8")));

export async function acquirePack() {
  if (process.env.CW_ACQUIRE !== "approved") throw Error("Explicit approval required for wiki access");
  const pack = checked(await downloadCwPack());
  const path = join(".cw-data", pack.fetchedAt.replace(/[:.]/g, "-") + ".json");
  mkdirSync(".cw-data", { recursive: true });
  writeFileSync(path, JSON.stringify(pack), { flag: "wx" });
  console.log(path, pack.version, pack.characters.length, "characters,", Object.keys(pack.info!).length, "pages");
}
