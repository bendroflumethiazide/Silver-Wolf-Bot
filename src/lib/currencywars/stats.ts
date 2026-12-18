/**
 * A character's Currency Wars stats, laid out like the game's "Stats Details": base values by star from
 * their wiki page, plus boosts from the equipment they hold (item stat lines from the wiki).
 * Bond, Plot Armor and in-battle effects aren't added. Base Lucky Strike Rate (5%) and Lucky Strike DMG
 * (100%) are the values the game's Stats Details shows.
 */
import { RULE_ASSUMED } from "./rules";
import { WIKI } from "../wiki/fandom";
import type { CwPack } from "./sim";

export type StatKey =
  | "onField" | "offField" | "dmgAmp" | "basicAmp" | "skillAmp" | "ultAmp" | "fuaAmp" | "dotAmp" | "breakAmp" | "elationAmp"
  | "mitigation" | "luckyRate" | "luckyDmg" | "spdAmp" | "healing" | "shield" | "hpAmp" | "breakEff" | "initialEnergy";

/** Stat names as the wiki and the game write them → key(s). */
const NAMES: [RegExp, StatKey[]][] = [
  [/^On[- ]?Field\/Off[- ]?Field Strength$|^On\/Off[- ]?Field Strength$/i, ["onField", "offField"]],
  [/^On[- ]?Field Strength$/i, ["onField"]],
  [/^Off[- ]?Field Strength$/i, ["offField"]],
  [/^Basic ATK DMG Amplification$/i, ["basicAmp"]],
  [/^Skill DMG Amplification$/i, ["skillAmp"]],
  [/^Ultimate DMG Amplification$/i, ["ultAmp"]],
  [/^Follow-Up ATK DMG Amplification$/i, ["fuaAmp"]],
  [/^DoT (?:DMG )?Amplification$/i, ["dotAmp"]],
  [/^Break DMG Amplification$/i, ["breakAmp"]],
  [/^Elation DMG Amplification$/i, ["elationAmp"]],
  [/^DMG Amplification$/i, ["dmgAmp"]],
  [/^DMG Mitigation$/i, ["mitigation"]],
  [/^Lucky Strike Rate$/i, ["luckyRate"]],
  [/^Lucky Strike DMG$/i, ["luckyDmg"]],
  [/^SPD Amplification$/i, ["spdAmp"]],
  [/^Healing Strength$/i, ["healing"]],
  [/^Shield Strength$/i, ["shield"]],
  [/^HP Amplification$/i, ["hpAmp"]],
  [/^Break Efficiency$/i, ["breakEff"]],
  [/^Initial Energy$/i, ["initialEnergy"]],
];

/** "SPD Amplification: 5%" or "On-Field Strength 25%/50%" → keys and the (advanced, not privileged) value. */
export function parseStatLine(line: string): { keys: StatKey[]; value: number } | null {
  const m = /^(.+?):?\s+([\d.]+)%?(?:\/[\d.]+%?)?$/.exec(line.trim());
  if (!m) return null;
  const hit = NAMES.find(([re]) => re.test(m[1].trim()));
  return hit ? { keys: hit[1], value: Number(m[2]) } : null;
}

/** Stat lines of one item (basic, advanced or Emblem). */
export function itemStatLines(pack: CwPack, item: string): string[] {
  const eq = pack.equipment;
  const basic = eq?.basic.find((b) => b.name === item);
  if (basic) return basic.stats.split(" · ");
  return eq?.advanced.find((a) => a.name === item.replace(/: Privilege$/, ""))?.stats ?? eq?.emblems?.find((e) => e.name === item)?.stats ?? [];
}

export function itemBoosts(pack: CwPack, items: string[]): Partial<Record<StatKey, number>> {
  const out: Partial<Record<StatKey, number>> = {};
  for (const it of items) for (const line of itemStatLines(pack, it)) {
    const p = parseStatLine(line);
    if (p) for (const k of p.keys) out[k] = (out[k] ?? 0) + p.value;
  }
  return out;
}

export interface StatRow {
  key: StatKey;
  label: string;
  /** Only the base is unused. Equipment still contributes separately. */
  unusedBase?: UnusedBase;
  /** Final value shown in the header row. */
  total: number;
  percent: boolean;
  parts: { label: string; value: number; boost?: boolean; percent: boolean }[];
}

export const BASE_LUCKY_RATE = 5;
/**
 * The same base as the rate a fight rolls against (0.05). It enters combat in one place: the resolved fighter's rate
 * (fight/squad.ts), for every eligible character, and nowhere after that.
 */
export const BASE_LUCKY = BASE_LUCKY_RATE / 100;
export const BASE_LUCKY_DMG = 100;

/** A missing fourth value borrows only that field's third value (ASSUMED). Zero is data. */
export function starField(values: readonly number[] | undefined, stars: number) {
  const value = values?.[stars - 1];
  if (value !== undefined) return { value, source: "page" as const };
  if (stars === 4 && values?.[2] !== undefined) return { value: values[2], source: "ASSUMED third star" as const };
  return { value: 0, source: "MISSING" as const };
}

/** Only positional Strength uses the ASSUMED multiplier when a fourth value is absent. */
export function starStrength(values: readonly number[] | undefined, stars: number) {
  const field = starField(values, stars);
  return field.source === "ASSUMED third star"
    ? { value: field.value * RULE_ASSUMED.fourStar, source: "ASSUMED fourth Strength" as const }
    : field;
}

type UnusedKey = "healing" | "shield" | "dmgAmp";
interface UnusedBase {
  key: UnusedKey;
  label: string;
  value: number | null;
  provenance: "VERIFIED" | "ASSUMED" | "MISSING";
  source: string;
  status: "not-played";
  reason: string;
}

/** Shared by the sheet and the coverage record. Old packs stored both
 * absent fields and listed zeroes as 0, so their zeroes cannot prove a listing. */
export function unusedBases(pack: CwPack, name: string, stars: number): UnusedBase[] {
  const info = pack.info?.[name];
  const read = (key: UnusedKey, label: string): UnusedBase => {
    const field = key === "dmgAmp"
      ? starField(info?.baseDmgAmp === undefined ? undefined : [info.baseDmgAmp], 1)
      : starField(info?.[key], stars);
    const borrowed = field.source === "ASSUMED third star";
    const missing = field.source === "MISSING" || info?.missingStats?.includes(key + (borrowed ? 3 : stars));
    const uncertain = !info?.missingStats && field.value === 0 && (pack.schema ?? 0) < 6;
    return {
      key, label, value: missing ? null : field.value, status: "not-played",
      provenance: missing ? "MISSING" : borrowed || uncertain || pack.source !== WIKI.name ? "ASSUMED" : "VERIFIED",
      source: missing ? "No value available" : uncertain ? "Older pack. Zero or absent field unknown" :
        borrowed ? "Third-star value used at four stars" : pack.source,
      reason: "No confirmed 4.7 Currency Wars formula.",
    };
  };
  return [read("healing", "Base Healing Strength"), read("shield", "Base Shield Strength"), read("dmgAmp", "Base DMG Amplification")];
}

/** A page can give a fourth SPD or Off-Field value without a fourth On-Field Strength. */
export function maxStars(pack: CwPack, name: string) {
  const i = pack.info?.[name];
  return [i?.onField, i?.offField, i?.hp, i?.spd, i?.healing, i?.shield].some((a) => a?.[3] !== undefined) ? 4 : 3;
}

export function characterStats(pack: CwPack, name: string, stars: number, items: string[] = []): StatRow[] {
  const info = pack.info?.[name];
  const on = starStrength(info?.onField, stars), off = starStrength(info?.offField, stars);
  const spd = starField(info?.spd, stars), hp = starField(info?.hp, stars);
  const healing = starField(info?.healing, stars), shield = starField(info?.shield, stars);
  const baseLabel = (label: string, field: ReturnType<typeof starStrength> | ReturnType<typeof starField>) =>
    field.source.startsWith("ASSUMED") ? `${label} (${field.source})` : label;
  const b = itemBoosts(pack, items);
  const v = (k: StatKey) => b[k] ?? 0;
  const scaled = (key: StatKey, label: string, base: number, baseLabel: string, boostLabel: string): StatRow => ({
    key, label, total: Math.round(base * (1 + v(key) / 100)), percent: false,
    parts: [{ label: baseLabel, value: base, percent: false }, { label: boostLabel, value: v(key), boost: true, percent: true }],
  });
  const added = (key: StatKey, label: string, base: number | null, baseLabel: string, boostLabel: string): StatRow => ({
    key, label, total: (base ?? 0) + v(key), percent: true,
    parts: [...(base !== null ? [{ label: baseLabel, value: base, percent: true }] : []), { label: boostLabel, value: v(key), boost: true, percent: true }],
  });
  const rows: StatRow[] = [
    scaled("onField", "On-Field Strength", on.value, baseLabel("Base On-Field Strength", on), "On-Field Strength Boost"),
    scaled("offField", "Off-Field Strength", off.value, baseLabel("Base Off-Field Strength", off), "Increases Off-Field Strength"),
    {
      key: "dmgAmp", label: "DMG Amplification", total: v("dmgAmp"), percent: true,
      parts: ([["dmgAmp", "DMG Amplification"], ["basicAmp", "Basic ATK DMG Amplification"], ["skillAmp", "Skill DMG Amplification"], ["ultAmp", "Ultimate DMG Amplification"], ["fuaAmp", "Follow-Up ATK DMG Amplification"], ["dotAmp", "DoT Amplification"], ["breakAmp", "Break DMG Amplification"], ["elationAmp", "Elation DMG Amplification"]] as [StatKey, string][])
        .map(([k, label]) => ({ label, value: v(k), boost: true, percent: true })),
    },
    added("mitigation", "DMG Mitigation", null, "", "DMG Mitigation"),
    added("luckyRate", "Lucky Strike Rate", BASE_LUCKY_RATE, "Base Lucky Strike Rate", "Lucky Strike Rate Boost"),
    added("luckyDmg", "Lucky Strike DMG", BASE_LUCKY_DMG, "Base Lucky Strike DMG", "Lucky Strike DMG Boost"),
    added("spdAmp", "SPD Amplification", spd.value, baseLabel("Base SPD Amplification", spd), "SPD Amplification Boost"),
    scaled("healing", "Healing Strength", healing.value, baseLabel("Base Healing Strength", healing), "Increases Healing Strength"),
    scaled("shield", "Shield Strength", shield.value, baseLabel("Base Shield Strength", shield), "Increases Shield Strength"),
    added("hpAmp", "HP Amplification", hp.value, baseLabel("Base HP Amplification", hp), "HP Amplification Boost"),
  ];
  if (v("breakEff")) rows.push(added("breakEff", "Break Efficiency", null, "", "Break Efficiency"));
  if (v("initialEnergy")) rows.push({ key: "initialEnergy", label: "Initial Energy", total: v("initialEnergy"), percent: false, parts: [{ label: "Initial Energy", value: v("initialEnergy"), boost: true, percent: false }] });
  for (const base of unusedBases(pack, name, stars)) rows.find(row => row.key === base.key)!.unusedBase = base;
  return rows;
}

/** "150%/187%/270%" → the pieces, so the current star's value can be highlighted. */
export const STAR_VALUES = /(\d[\d,.]*%?(?:\/\d[\d,.]*%?){2,4})/g;
