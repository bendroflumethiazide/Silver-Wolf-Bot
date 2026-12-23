/**
 * The data check: everything in a downloaded wiki pack is read once into a catalogue and checked, so a change on the
 * wiki (a renamed item, a new wording, a slip in a table) shows up when you press Update, not in the middle of a run.
 *
 * Every Investment Environment and Strategy is run through the same parser a run uses and recorded with what it does
 * and what it can't; characters, equipment, recipes, Bonds, rank steps and opponents are cross-checked against each other.
 * "problem" means something would misbehave in a run; "note" is a known limit of the wiki data.
 */
import { enemyBoost } from "./enemies";
import { combineResult } from "./items";
import { ELATION_KITS, elationPlayedSentences } from "./elation";
import { moveSet, usesNumbers } from "./moves";
import { fieldOf } from "./parse";
import { costMedian, infoOf, STRENGTH_FALLBACK } from "./fight/squad";
import { effectCoverage, NAME_ALIAS, type EffectCoverage } from "./run";
import type { CwPack } from "./sim";
import { specialItem } from "./specialItems";

export interface DataNote { level: "problem" | "note"; area: "Characters" | "Equipment" | "Investments" | "Bonds" | "Ranks" | "Opponents"; text: string }
export interface Catalog {
  counts: {
    characters: number; withPage: number; withNumbers: number; positions: number;
    /** Damage sentences on character pages that no move plays (each with its reason in the roster audit). */
    unread: number;
    basic: number; advanced: number; emblems: number; recipes: number;
    environments: number; strategies: number; full: number; partly: number; none: number;
    bonds: number; bondLevels: number; ranks: number; corrected: number; opponents: number;
  };
  /** What each Investment does in a run, by `name|rarity` ("env" for Environments). */
  plans: Map<string, EffectCoverage>;
  notes: DataNote[];
}
export const planKey = (name: string, rarity?: string | null) => `${name}|${rarity ?? "env"}`;

/** Names the wiki uses in grant sentences that aren't characters or items. */
const TERMS = /^(Unknown|Chimera Energy|Trailblaze Power|Emblem Codex|Surprise Box|Peppy|Proof of Debt|Wishpower)/i;
/** Characters the wiki's roster leaves out on purpose (they join through another character). */
const VIA = new Set(["Dan Heng • Permansor Terrae"]);

/** Explain the Strength read by fight/squad.ts before equipment and other bonuses.
 * Missing fields on a usable page never use the missing-character fallback. */
export function characterNotes(pack: CwPack, name: string, cost: number): DataNote[] {
  const page = pack.pages?.[name];
  const own = pack.info?.[name];
  const info = infoOf(pack, name);
  const notes: DataNote[] = [];
  const add = (text: string, level: DataNote["level"] = "note") =>
    notes.push({ area: "Characters", level, text: name + " — " + text });
  const redirect = page?.redirect ? `Redirect to ${page.redirect}. ` : "";
  if (!own) {
    const problem = page?.status === "failed" || page?.status === "unreadable";
    const why = page?.status === "failed" ? `Download failed. ${page.error ?? ""} Press Update to retry.` :
      page?.status === "missing" ? "The wiki confirmed a missing page." :
      page?.status === "unreadable" ? "The page downloaded but could not be read. Press Update to retry." :
      "No character data. Download history unknown.";
    if (info) {
      add(redirect + why + ` Off-Field Strength comes from Dan Heng • Imbibitor Lunae’s On-Field table (${info.offField.join("/")}).`, problem ? "problem" : "note");
    } else {
      const values = costMedian(pack, cost);
      // costMedian returns the actual fallback array when no pages qualify.
      // A calculated median can have identical numbers without being built in.
      const source = values === (STRENGTH_FALLBACK[cost] ?? STRENGTH_FALLBACK[1]) ? "built-in table" : "same-cost median from this pack";
      add(redirect + why + ` Using ASSUMED fallback Strengths from the ${source} (${values.join("/")} at 1–3★ in either position).`, problem ? "problem" : "note");
    }
    return notes;
  }
  if (redirect) add(redirect + "Character data loaded.");
  for (const [side, key, label, values] of [
    ["on", "on_field", "On-Field", own.onField], ["off", "off_field", "Off-Field", own.offField],
  ] as const) {
    if (own.field !== "both" && own.field !== side) continue;
    const missing: string[] = [], zero: string[] = [], unknown: string[] = [];
    for (let star = 1; star <= 3; star++) {
      const n = values[star - 1];
      const slot = star + "★";
      if (n === undefined || own.missingStats?.includes(key + star)) missing.push(slot);
      else if (n === 0) (own.missingStats || (pack.schema ?? 0) >= 6 ? zero : unknown).push(slot);
    }
    const details = [
      missing.length && `MISSING at ${missing.join(", ")}`,
      zero.length && `listed zero at ${zero.join(", ")}`,
      unknown.length && `zero or missing at ${unknown.join(", ")} (older pack)`,
    ].filter(Boolean);
    if (details.length) add(`${label} Strength is ${details.join(" and ")}. Combat uses 0 there. The character cannot fight in those slots.`,
      missing.length && fieldOf(own) !== (side === "on" ? "off" : "on") ? "problem" : "note");
  }
  return notes;
}

/** Ends a sentence, unless it was already cut short with "…". */
const stop = (t: string) => (t.endsWith("…") ? t : `${t}.`);

const CACHE = new WeakMap<CwPack, Catalog>();
export function catalogOf(pack: CwPack): Catalog {
  const hit = CACHE.get(pack);
  if (hit) return hit;
  const notes: DataNote[] = [];
  const say = (level: DataNote["level"], area: DataNote["area"], text: string) => notes.push({ level, area, text });
  const eq = pack.equipment;
  const names = new Set(pack.characters.map((c) => c.name));
  const bondNames = new Set(pack.bonds.flatMap((b) => [b.name, b.name.replace(/: .*$/, "")]));
  const items = new Set([...(eq?.basic ?? []), ...(eq?.advanced ?? []), ...(eq?.emblems ?? []), ...(eq?.gems ?? [])].map((x) => x.name));
  const known = (n: string) => names.has(n) || names.has(NAME_ALIAS[n] ?? "") || pack.characters.some((c) => c.name.startsWith(`${n} `)) || items.has(n) || !!specialItem(n) || bondNames.has(n) || TERMS.test(n) || /Crystal Ore|Weapon Box/i.test(n);

  // Leftover wiki markup in a text means the page changed shape and the reader missed something.
  const MARKUP = /\[\[|\]\]|\{\{|\}\}|\b\d+px\b|\b(?:type|cw_season|nobold)=/;
  const markup = (area: DataNote["area"], what: string, text: string | undefined) => { const m = text && MARKUP.exec(text); if (m) say("problem", area, `${what} has leftover wiki markup ("${text!.slice(Math.max(0, m.index - 20), m.index + 14).replace(/\n/g, " ")}"): press Update; if it stays, the page changed shape.`); };

  // ---- characters
  let withPage = 0, withNumbers = 0, positions = 0;
  const elation: string[] = [], skipped: string[] = [], plain: string[] = [], tableOnly: string[] = [];
  const unread = new Set<string>(), unreadOn = new Set<string>();
  for (const c of pack.characters) {
    const info = pack.info?.[c.name];
    notes.push(...characterNotes(pack, c.name, c.cost));
    if (!info) continue;
    withPage++;
    const f = fieldOf(info);
    const places = (f === "both" ? ["on", "off"] : [f]) as ("on" | "off")[];
    positions += places.length;
    const sets = places.map((p) => moveSet(info, 1, p, c.cost, c.name));
    // A damage sentence the move reader skips is "not played" unless the Elation engine demonstrably plays it: a
    // clause the table's rule claims, or a typed ability of the page (elation.ts). Not a name, and not an Elation word.
    const byElation = places.map((p) => elationPlayedSentences(info, c.name, 1, p, c.cost));
    const left = sets.map((m, k) => m.unread.filter((u) => !byElation[k].has(u.text)));
    for (const list of left) for (const u of list) { unread.add(`${c.name}|${u.text}`); unreadOn.add(c.name); }
    // A character of the Elation table whose page has no sentence the table's rule claims: the engine still plays the
    // table's kit for them, so "the typical kit" alone would leave that out. Said apart, and tied to no sentence.
    if (ELATION_KITS[c.name] && !byElation.some((x) => x.size)) tableOnly.push(c.name);
    if (sets.some(usesNumbers)) withNumbers++;
    else if (byElation.some((x) => x.size)) elation.push(c.name);
    else if (left.some((list) => list.length)) skipped.push(c.name);
    else plain.push(c.name);
    if (!info.onField.some((x) => x > 0) && !info.offField.some((x) => x > 0)) say("problem", "Characters", `${c.name} has no positive Strength in this pack and cannot fight.`);
    for (const b of info.bonds ?? []) if (!bondNames.has(b)) say("note", "Characters", `${c.name}'s page lists the Bond "${b}", which the Bonds page doesn't have.`);
  }
  if (!pack.pages) say("note", "Characters", "Download history unknown for this older pack. Press Update to check page availability.");
  // Why a character fights with the typical kit: nothing on the page to use, Elation sentences the Elation engine has a handler for, or wording the reader skips.
  if (pack.info && plain.length) say("note", "Characters", `${plain.length} character${plain.length === 1 ? " has" : "s have"} no damage numbers on their page (healers, buffers, or a kit the page doesn't repeat) and ${plain.length === 1 ? "fights" : "fight"} with the typical kit: ${plain.join(", ")}.`);
  if (pack.info && elation.length) say("note", "Characters", `${elation.join(", ")}: no ATK-based numbers. The Elation engine plays the Elation sentences it has a handler for; the roster audit says which, and marks every other one NOT PLAYED.`);
  if (pack.info && skipped.length) say("note", "Characters", `${skipped.join(", ")}: the page has damage sentences, but none in a form the reader plays, so ${skipped.length === 1 ? "they fight" : "these fight"} with the typical kit.`);
  if (pack.info && tableOnly.length) say("note", "Characters", `${tableOnly.join(", ")}: the Elation engine plays its own kit for ${tableOnly.length === 1 ? "this character" : "these characters"} (the table in the simulator, not the page), and no sentence of ${tableOnly.length === 1 ? "the" : "their"} page is tied to what it plays; the roster audit marks the page's Elation sentences NOT PLAYED.`);
  if (pack.info && unread.size) say("note", "Characters", `${unread.size} damage sentence${unread.size === 1 ? "" : "s"} on ${unreadOn.size} character page${unreadOn.size === 1 ? "" : "s"} ${unread.size === 1 ? "isn't" : "aren't"} played (${unread.size === 1 ? "it needs" : "they need"} the "Summon" Bond, Height, Super Break, the enemy's HP, or wording the reader doesn't know). The roster audit lists each one.`);

  // ---- equipment and recipes
  let recipes = 0;
  for (const a of eq?.advanced ?? []) {
    if (!a.recipe || a.recipe.some((p) => !eq?.basic.some((b) => b.name === p))) say("problem", "Equipment", `${a.name} has no usable recipe (${a.recipe?.join(" + ") ?? "none"}).`);
    else { recipes++; if (combineResult(pack, a.recipe[0], a.recipe[1]) !== a.name) say("problem", "Equipment", `${a.recipe.join(" + ")} doesn't make ${a.name}.`); }
    markup("Equipment", a.name, a.effect);
    if (!a.stats.length && !a.effect) say("problem", "Equipment", `${a.name} has no stats and no effect.`);
    for (const u of a.users) { if (MARKUP.test(u)) markup("Equipment", `${a.name}'s recommended list`, u); else if (!names.has(u) && !VIA.has(u)) say("note", "Equipment", `${a.name} is recommended for "${u}", who isn't in the character list.`); }
  }
  for (const e of eq?.emblems ?? []) {
    if (!bondNames.has(e.bond)) say("problem", "Equipment", `${e.name} grants the Bond "${e.bond}", which doesn't exist.`);
    if (e.recipe) recipes++;
  }

  // ---- Investment Environments and Strategies: what each does in a run
  const plans = new Map<string, EffectCoverage>();
  let full = 0, partly = 0, none = 0;
  const list = [...(pack.environments ?? []).map((e) => ({ ...e, rarity: null as string | null })), ...(pack.strategies ?? [])];
  for (const p of list) {
    markup("Investments", p.name, p.effect);
    const env = p as { cards?: string[]; items?: string[] };
    for (const c of env.cards ?? []) if (!names.has(c)) say("note", "Investments", `${p.name} lists "${c}", who isn't in the character list.`);
    for (const it of env.items ?? []) if (!items.has(it)) say("problem", "Investments", `${p.name} pictures "${it}", which isn't in the equipment data.`);
    let cov: EffectCoverage;
    try { cov = effectCoverage(pack, p.name, p.effect); }
    catch (err) { say("problem", "Investments", `${p.name} can't be read (${(err as Error).message}).`); continue; }
    plans.set(planKey(p.name, p.rarity), cov);
    if (cov.status === "full") full++; else if (cov.status === "partial") { partly++; say("note", "Investments", `${p.name}${p.rarity ? ` (${p.rarity})` : ""} is read in part by the run parser. Not simulated: ${stop(cov.missing.join("; "))}`); }
    else { none++; say("note", "Investments", `${p.name}${p.rarity ? ` (${p.rarity})` : ""} is not simulated: ${stop(cov.missing.join("; "))}`); }
    // A grant that names something the data doesn't have would silently give nothing.
    for (const sen of p.effect.replace(/"([^"]*?)([,.])"/g, '"$1"$2').split(/(?<=[.!])\s+/)) {
      if (!/^(Obtains?|Gains?|Gets?|Receives?|Immediately)/i.test(sen) || /\b(after|when|each|every|upon|if|whenever)\b/i.test(sen)) continue;
      for (const m of sen.matchAll(/"([^"]+)"/g)) if (!known(m[1]) && cov.status === "full" && !cov.applied.join(" ").includes(m[1])) say("problem", "Investments", `${p.name} grants "${m[1]}", which isn't in the data: nothing would arrive.`);
    }
  }

  // ---- Bonds
  let bondLevels = 0;
  for (const b of pack.bonds) {
    bondLevels += b.levels.length;
    for (const m of b.members) if (!names.has(m) && !VIA.has(m)) say("note", "Bonds", `${b.name} lists "${m}", who isn't in the character list.`);
    if (b.category !== "Plot Armor" && !b.levels.length) say("problem", "Bonds", `${b.name} has no levels.`);
    for (const l of b.levels) if (!l.effect?.trim()) say("problem", "Bonds", `${b.name} (${l.count}) has no effect text.`);
    for (const l of b.levels) markup("Bonds", `${b.name} (${l.count})`, l.effect);
  }

  // ---- rank steps: values that dip below the step before are slips on the wiki; the simulator smooths them
  const steps = pack.difficulty ?? [];
  let corrected = 0;
  const fixed: string[] = [];
  for (const d of steps) for (const plane of [0, 1, 2]) {
    const raw = d.planes[plane];
    if (!raw) continue;
    const b = enemyBoost(steps, d.difficulty, plane);
    for (const k of ["atk", "hp", "spd"] as const) if (Math.abs(b[k] - raw[k]) > 0.5) { corrected++; fixed.push(`${d.id} plane ${plane + 1} ${k.toUpperCase()} ${raw[k]}% → ${Math.round(b[k])}%`); }
  }
  if (corrected) say("note", "Ranks", `${corrected} rank-table values look like slips on the wiki and are smoothed between their neighbours: ${fixed.slice(0, 6).join("; ")}${fixed.length > 6 ? `; and ${fixed.length - 6} more.` : "."}`);
  if (!steps.length) say("problem", "Ranks", "No rank table in this data: enemies use a simple fallback.");

  // ---- opponents
  const opp = pack.opponents ?? [];
  for (const o of opp) if (!o.bosses.length) say("note", "Opponents", `${o.name} has no boss listed.`);
  if (!opp.length) say("note", "Opponents", "No opponents in this data: enemies are unnamed.");

  const out: Catalog = {
    counts: { characters: pack.characters.length, withPage, withNumbers, positions, unread: unread.size, basic: eq?.basic.length ?? 0, advanced: eq?.advanced.length ?? 0, emblems: eq?.emblems?.length ?? 0, recipes,
      environments: pack.environments?.length ?? 0, strategies: pack.strategies?.length ?? 0, full, partly, none, bonds: pack.bonds.length, bondLevels, ranks: steps.length, corrected, opponents: opp.length },
    plans, notes,
  };
  CACHE.set(pack, out);
  return out;
}
