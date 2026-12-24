// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RosterAudit } from "../../components/currencywars/RosterAudit";
import { readPack } from "../../../scripts/cw-coverage-input";
import { coverageOf, sentenceStatus, whyOf } from "../currencywars/coverage";
import { GAPS, generateDocuments, PLANS, ROSTER } from "../currencywars/docgen";
import { profileFor, profileOf, typicalMoves, TYPICAL_KIT } from "../currencywars/profiles";
import { simulateFight, type Profile } from "../currencywars/engine";
import type { CwCharInfo } from "../currencywars/parse";
import type { CwPack } from "../currencywars/sim";
import { fa, fe } from "./fixtures/cw/packs";
import { ELATION_PACK, STAGE2_PACK as pack, STAGE2_SYNTHETIC, TWIN_DRAGONS } from "./fixtures/cw/roster-stage2";
import { WIKI } from "../wiki/fandom";

const record = coverageOf(pack);
const sample = (info?: CwCharInfo): CwPack => ({
  ...pack, characters: [{ name: "Sample", cost: 4 }], info: info && { Sample: info }, strategies: [],
});

describe("position and component coverage (defect 6)", () => {
  it("separates the three unplayed base stats from ability sentences and value provenance (defect 4)", () => {
    const p = { ...sample({ ...pack.info!.Jade, healing: [10, 20, 30], shield: [0, 10, 20, 0], baseDmgAmp: 25 }), source: WIKI.name, schema: 6 };
    const data = coverageOf(p, 4);
    expect(data.stats).toMatchObject([
      { key: "healing", value: 30, provenance: "ASSUMED", status: "not-played" },
      { key: "shield", value: 0, provenance: "VERIFIED", status: "not-played" },
      { key: "dmgAmp", value: 25, provenance: "VERIFIED", status: "not-played" },
    ]);
    expect(coverageOf(sample()).stats.every(s => s.provenance === "MISSING" && s.value === null)).toBe(true);
    expect(data.stats.every(s => s.reason.includes("formula") && s.owner === "Sample")).toBe(true);
    expect(data.sentences.map(s => s.id)).toEqual(coverageOf(sample(pack.info!.Jade), 4).sentences.map(s => s.id));
  });
  it("displays the same totals, position-specific reasons and source in the roster", () => {
    vi.stubGlobal("React", React);
    try {
      render(React.createElement(RosterAudit, { pack }));
      expect(screen.getByText(record.counts.played + " Played")).toBeTruthy();
      expect(screen.getByText(record.counts["not-played"] + " NOT PLAYED")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: /Trailblazer \(Elation\)/ }));
      // Corrected in stage 2's defect 5: until then every Elation sentence of this character read "No Elation
      // handler". Each position now shows its own reasons: what a typed handler plays and on which assumption, and
      // what stays NOT PLAYED (the Off-Field Ultimate's CRIT DMG).
      expect(screen.queryAllByText(/No Elation handler/)).toHaveLength(0);
      expect(screen.getAllByText(/This position has no Elation Skill participation or other source of Certified Banger/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/The designated ally gains the listed 20 Certified Banger each time the Ultimate is cast/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/A fight has no CRIT DMG, and nothing stands in for it/).length).toBeGreaterThan(0);
      expect(screen.getAllByTitle(/hsr.nanoka.cc/)[0].textContent).toBe("ASSUMED");
      fireEvent.change(screen.getByLabelText("Audit star rating"), { target: { value: "4" } });
      expect(screen.getByText(coverageOf(pack, 4).counts.played + " Played")).toBeTruthy();
    } finally {
      cleanup();
      vi.unstubAllGlobals();
    }
  });
  it("is deterministic under pack reordering and keeps plan recognition separate", () => {
    expect(coverageOf({ ...pack, characters: [...pack.characters].reverse(), strategies: [...pack.strategies!].reverse() })).toEqual(record);
    expect(record.investments.map(p => p.name)).toEqual(["Strength Through Setbacks", "Intern Development Plan"]);
    expect(record.sentences.length).toBe(Object.values(record.counts).reduce((a, b) => a + b));
    expect(new Set(record.sentences.flatMap(s => s.effects.map(e => e.id))).size).toBe(record.sentences.flatMap(s => s.effects).length);
  });

  it("keeps duplicate wording in separate rows and separates all cost and star variants", () => {
    const page = pack.info!.Jade;
    const row = page.abilities![0].list[0];
    const p = sample({ ...page, abilities: [7, 4, 5].map(cost => ({ group: cost + "-Cost", list: [row, { ...row, name: "Other" }, row] })) });
    const first = coverageOf(p), second = coverageOf(p, 2);
    expect(first.characters[0].views.map(v => v.cost)).toEqual([4, 5, 7]);
    expect(new Set([...first.sentences, ...second.sentences].map(s => s.id)).size).toBe(18);
    expect(first.sentences[0].id).not.toContain("Quantum");
    expect(first.sentences.every(s => s.effects.length === 2)).toBe(true);
  });

  it("counts mixed components once and distinguishes a pure description from an actionable condition", () => {
    expect(sentenceStatus([{ status: "played" }, { status: "not-played" }])).toBe("partial");
    expect(sentenceStatus([{ status: "description" }, { status: "played" }])).toBe("played");
    const list = [{ name: "Test", types: ["Skill"], effect: "Use during action. When a target falls, immediately take action." }];
    const r = coverageOf(sample({ ...pack.info!.Jade, abilities: [{ group: "Off Field", list }] }));
    expect(r.sentences[0].status).toBe("description");
    expect(r.sentences[1].status).not.toBe("description");
    expect(r.sentences[1].effects[0].condition).toBe("When a target falls");
    const mixed = record.sentences.find(s => s.owner === "Castorice" && s.text.includes("6 instance"))!;
    expect(mixed.effects).toHaveLength(2);
    expect(mixed.status).toBe("partial");
  });

  it("excludes the unavailable off-field table and lists missing data without fabricating a sentence", () => {
    const page = pack.info!.Robin;
    const p = sample({ ...page, field: "both", offField: [0, 0, 0], abilities: [...page.abilities!, { group: "Off Field", list: page.abilities![0].list }] });
    expect(coverageOf(p).characters[0].views.map(v => v.place)).toEqual(["on"]);
    const missing = coverageOf(sample());
    expect(missing.characters[0].missing).toMatch(/MISSING/);
    expect(missing.sentences).toEqual([]);
    expect(record.characters.find(c => c.owner === "Acheron")!.views[0].typical).toMatch(/normal kit without giving its damage amounts/);
  });

  // Corrected for defect 2. This test expected the live inventory to name Evernight as a position whose owner
  // carries a memosprite's hits while a helper is fielded for the same memosprite. That was the defect being
  // reported, not a property to keep: no position has both now. The frozen record of the readers before the change
  // still names it.
  it("finds no owner-carried memosprite hits beside a helper any more, and all-other wording where it was", () => {
    expect(record.inventory.memoAndHelper).toEqual([]);
    expect(record.characters.flatMap(c => c.views).filter(v => v.memoHits)).toEqual([]);
    expect(record.characters.find(c => c.owner === "Evernight")!.views.find(v => v.place === "off")!.summons).toEqual(["Evey"]);
    expect(JSON.parse(readFileSync("src/lib/__tests__/fixtures/cw/coverage-before.json", "utf8")).fixture.inventory.memoAndHelper).toContain("Evernight/off/1/1");
    expect(record.inventory.others.map(id => decodeURIComponent(id.split("/")[0]))).toEqual(["Evernight", "Feixiao", "Dan Heng • Imbibitor Lunae"]);
  });

  it("gives a damage clause with a handler of its own that reader's claim and reason, and says why a page is played with the typical kit (task 8)", () => {
    const one = (owner: string, place: "on" | "off", start: string) => { const found = record.sentences.filter(s => s.owner === owner && s.place === place && s.text.startsWith(start)); expect(found, owner + " " + place).toHaveLength(1); return found[0]; };
    const claim = (owner: string, place: "on" | "off", start: string) => { const s = one(owner, place, start); return [s.status, ...new Set(s.effects.map(e => e.claimId))]; };
    // Played in part, each with the reading it stands on.
    expect(claim("Yunli", "on", "When equipped with 1/2/3")).toEqual(["partial", "gear-threshold"]);
    expect(claim("Yunli", "off", "When other allies in the squad are equipped")).toEqual(["partial", "gear-threshold"]);
    expect(one("Yunli", "off", "When other allies").effects[0].reason).toMatch(/105% \/ 110% \/ 120% of their DMG while they wear 1 \/ 2 \/ 3 or more pieces of equipment.*ASSUMED: every instance of DMG of every other character, DoT included/);
    expect(claim("Hysilens", "off", "If the enemy target is in a DoT state")).toEqual(["partial", "dot-burst"]);
    expect(one("Hysilens", "off", "If the enemy target").effects[0].reason).toMatch(/as the DoT of the character who applied it and under the attack that applied it; its remaining turns are unchanged\. ASSUMED:/);
    // NOT PLAYED on the roster's one-sentence rows, each for the part its row does not give. (The whole pages give those
    // parts; they are read from a local snapshot only: cw-fight-sentences.test.ts, "on the wiki snapshot".)
    // Corrected with the third review of the damage clauses: the sentence's two clauses (the Energy, and the Follow-Up
    // ATK for Charge) each have their own claim, and the first thing the row lacks is a sentence on who the "Bait" is.
    const NO_BAIT = 'No sentence of the page that this position plays says which enemy is the "Bait", so no enemy ever has it: no attack reaches one.';
    expect([claim("Ashveil", "off", 'After "Bait" is attacked'), one("Ashveil", "off", 'After "Bait"').effects.map(e => e.reason)]).toEqual([["not-played", undefined], [NO_BAIT + " No Energy is gained.", NO_BAIT + " The Follow-Up ATK is never launched."]]);
    expect([claim("Welt", "off", "When using Skill, additionally deals"), one("Welt", "off", "When using Skill").effects[0].reason]).toEqual([["not-played", undefined], "The Skill it adds to is not the move this position is played with."]);
    expect([claim("Blade", "on", "Consumes HP equal to 20% of Max HP"), one("Blade", "on", "Consumes HP").effects[0].reason]).toEqual([["not-played", undefined], "It belongs to an Ultimate, and this position casts none with an Energy cost."]);
    // Her fixture row was claimed by the generic Follow-Up ATK until this task; the fight no longer launches one for it.
    expect(profileFor(pack, "Ashveil", 1, "off", 5).moves?.followUp).toBeUndefined();
    expect(profileFor(pack, "Ashveil", 1, "off", 5).abilities).toBeUndefined();
    // Acheron: the typical kit, and the record says why in the page's own terms (no character is asked for by name).
    const acheron = record.characters.find(c => c.owner === "Acheron")!.views;
    // Since the second review the text also says what the fight really plays for such a page: a kit of typical size,
    // one generic hit a turn, and no Ultimate for a card that lists no Energy cost (the offline roster's lists none). It claimed the turn move and
    // the Ultimate were medians of other pages, and this test pinned the first sentence only.
    const told = TYPICAL_KIT.changes + " " + TYPICAL_KIT.sized + " Each turn is one generic hit on the weakest enemy. No Ultimate is cast: the card lists no Energy cost, and nothing else on the page triggers one.";
    expect(acheron.map(v => v.typical)).toEqual(acheron.map(() => told));
    expect(TYPICAL_KIT.changes).toMatch(/modifies the normal kit without giving its damage amounts.*not Currency Wars data, so none is used/);
    expect(TYPICAL_KIT.sized).toMatch(/^ASSUMED size: .*No move and no amount of another page is used\.$/);
    expect(record.characters.flatMap(c => c.views).filter(v => v.typical?.startsWith(TYPICAL_KIT.changes)).map(v => v.owner)).toEqual(acheron.map(() => "Acheron"));
    // The offline roster, sentence by sentence, after this task.
    expect(record.counts).toEqual({ played: 3, partial: 25, "not-played": 20, description: 0 });
  });

  it("records the Counter as partial for what is still ASSUMED, not for a count or a target it no longer loses", () => {
    const dan = record.sentences.filter(s => s.owner === "Dan Heng • Imbibitor Lunae" && s.ability === "Chorus");
    expect(dan.map(s => s.status)).toEqual(["partial", "partial"]);
    for (const s of dan) {
      expect(s.effects.every(e => e.claimId === "counter")).toBe(true);
      expect(s.effects[0].reason).toMatch(/^The Counter answers attack 5 on its owner at the attacker, hit by hit\. ASSUMED: the listed amount is the total over the hits/);
      expect(s.effects[0].reason).not.toMatch(/loses the attack count/);
    }
    expect(dan[1].effects[0].target).toBe("all other targets");
  });

  it("gives the Counter claim to the Counter's own row: a Basic ATK's rider belongs to the Basic ATK (review of task 3)", () => {
    const name = "Twin Riders";
    const twin: CwPack = { ...pack, characters: [{ name, cost: 3 }], info: { [name]: STAGE2_SYNTHETIC[name] }, strategies: [] };
    // Both riders are compiled where they stand: the Basic ATK's with the turn move, the Counter's with the Counter.
    const p = profileFor(twin, name, 1, "on", 3);
    expect(p.moves!.turn!.map(h => [h.target, h.count, h.from])).toEqual([["one", 5, undefined], ["adjacent", 3, 3]]);
    expect(p.moves!.counter!.map(h => [h.target, h.count, h.from])).toEqual([["one", 4, undefined], ["others", 3, 2]]);
    expect(p.moves!.counterRule).toMatchObject({ every: 2, victim: "self" });
    const data = coverageOf(twin);
    const of = (ability: string) => data.sentences.filter(s => s.owner === name && s.ability === ability);
    const claims = (ability: string) => of(ability).map(s => s.effects.map(e => e.claimId));
    // The first version matched every "from the Nth hit" sentence of a character with a Counter, so the Basic ATK's
    // rider was reported as "answers attack 2 on its owner".
    expect(claims("Cascade")).toEqual([["compiled-damage"], ["compiled-damage"]]);
    for (const s of of("Cascade")) for (const e of s.effects) expect(e.reason).not.toMatch(/Counter/);
    expect(claims("Riposte")).toEqual([["counter"], ["counter"]]);
    for (const s of of("Riposte")) expect(s.effects[0].reason).toMatch(/^The Counter answers attack 2 on its owner at the attacker, hit by hit\./);
    expect(of("Riposte")[1].text).toMatch(/^Starting from the 2nd hit/);
    // A sentence that only mentions Counters is not the Counter either.
    expect(of("Poise")).toHaveLength(1);
    for (const e of of("Poise")[0].effects) { expect(e.claimId).not.toBe("counter"); expect(e.reason).not.toMatch(/answers attack/); }
    // The fallback sentence of a Counter is part of it when it is played (Yunli's wording).
    const fallback: CwCharInfo = { ...STAGE2_SYNTHETIC[name], abilities: STAGE2_SYNTHETIC[name].abilities!.map(g => ({ ...g, list: g.list.map(r => r.name === "Riposte" ? { ...r, effect: r.effect + " If there is no target to Counter, Counters a random enemy target." } : r) })) };
    const again = coverageOf({ ...twin, info: { [name]: fallback } });
    const riposte = again.sentences.filter(s => s.owner === name && s.ability === "Riposte");
    expect(riposte.map(s => s.effects.map(e => e.claimId))).toEqual([["counter"], ["counter"], ["counter"]]);
    expect(again.sentences.filter(s => s.ability === "Cascade").map(s => s.effects.map(e => e.claimId))).toEqual([["compiled-damage"], ["compiled-damage"]]);
  });

  it("says what an Off-Field Counter counts: the squad's attacks, not attacks on an owner no attack can reach", () => {
    // The same rows as an Off-Field kit. The fight counts attacks on any ally for it (ASSUMED); the first version of
    // the reason still said "on its owner", which is what the page says and not what is played.
    const name = "Rear Riders";
    const rear = coverageOf({ ...pack, characters: [{ name, cost: 3 }], info: { [name]: STAGE2_SYNTHETIC[name] }, strategies: [] });
    const riposte = rear.sentences.filter(s => s.owner === name && s.ability === "Riposte");
    expect(riposte.map(s => [s.place, s.effects.map(e => e.claimId)])).toEqual([["off", ["counter"]], ["off", ["counter"]]]);
    for (const s of riposte) {
      expect(s.effects[0].reason).toMatch(/^The Counter answers attack 2 on any ally \(ASSUMED: the page counts attacks on its owner, whom no attack reaches Off-Field\) at the attacker, hit by hit\./);
      expect(s.effects[0].reason).not.toMatch(/on its owner at the attacker/);
    }
    expect(profileFor({ ...pack, info: { [name]: STAGE2_SYNTHETIC[name] } }, name, 1, "off", 3).moves!.counterRule).toEqual({ every: 2, victim: "ally", victimFrom: "off-field", fallback: "none" });
  });

  it("lists the character a Bond summons beside the roster: counted once, shown in the app and in the generated table", () => {
    const DHIL = "Dan Heng • Imbibitor Lunae", PT = "Dan Heng • Permansor Terrae";
    // The offline roster's page of Imbibitor Lunae has no group in his name. He is listed all the same, with the
    // reason, and no sentence is made up for him: the totals and every identity of the roster stay as they were.
    const bare = record.characters.find(c => c.owner === PT)!;
    expect(bare).toMatchObject({ cost: 5, views: [{ place: "off", cost: 5, sentences: [], summons: [] }], missing: "MISSING · no ability group in his name on that page: he fights with the typical moves." });
    expect(bare.via).toMatch(/^Not in the roster: "Twin Dragons' Call" summons him Off-Field while Dan Heng • Imbibitor Lunae fights\./);
    expect(record.characters).toHaveLength(pack.characters.length + 1);
    expect(record.sentences.some(s => s.owner === PT)).toBe(false);
    // With the page's group in his name (invented rows in the page's sentence forms) his seven sentences are counted.
    const twins: CwPack = { ...pack, info: { ...pack.info, [DHIL]: TWIN_DRAGONS } };
    const data = coverageOf(twins);
    const mine = data.sentences.filter(s => s.owner === PT);
    expect(mine.map(s => [s.place, s.cost, s.ability, s.status])).toEqual([
      ["off", 5, "Omnibus", "description"], ["off", 5, "Omnibus", "partial"], ["off", 5, "Omnibus", "not-played"], ["off", 5, "Omnibus", "not-played"],
      // The second is Souldragon's dispel: NOT PLAYED. The kit reader makes a dispel a stat for the squad, and the kit
      // of a character a Bond summons is not in the squad's sum, so no fight is changed by it (cw-fight-summons.test.ts).
      ["off", 5, "Forms Unfold", "partial"], ["off", 5, "Forms Unfold", "not-played"], ["off", 5, "Forms Unfold", "partial"],
    ]);
    expect(data.counts).toEqual({ played: record.counts.played, partial: record.counts.partial + 3, "not-played": record.counts["not-played"] + 3, description: record.counts.description + 1 });
    expect(data.sentences.filter(s => s.owner !== PT).map(s => [s.id, s.status])).toEqual(record.sentences.map(s => [s.id, s.status]));
    expect(new Set(data.sentences.map(s => s.id)).size).toBe(data.sentences.length);
    expect(data.characters.find(c => c.owner === PT)!.views[0].summons).toEqual(["Souldragon"]);
    // Souldragon's hit is one effect and the Bondmate's Additional DMG another: partly played and NOT PLAYED.
    expect(mine[6].effects.map(e => [e.status, e.claimId, e.amount, e.target])).toEqual([
      ["partial", "summon-action", "100%/200%/400%", "all enemies"], ["not-played", undefined, "100.0%/200.0%/400.0%", "all enemies"]]);
    expect(mine.filter(s => s.status === "not-played").map(s => s.effects[0].reason)).toEqual([
      'The fight makes no ally the "Bondmate": nobody is designated, and the ATK the sentence gives them is not given.',
      'The fight makes no ally the "Bondmate", so no attack of theirs advances the summon\'s action. It acts at its stated SPD alone.',
      "Debuffs on allies are not kept, so nothing is dispelled. For one of the squad's own fighters the kit reader counts a dispel as a small ASSUMED mitigation for the squad; the kit of a character a Bond summons is not part of that sum (fight/squad.ts), so nothing stands in for it here.",
    ]);
    // The generated roster table has his row, with where he comes from.
    const manual = "A preserved stage note.\n";
    const table = generateDocuments(twins, data, { [GAPS]: manual, [PLANS]: manual, [ROSTER]: manual })[ROSTER];
    expect(table).toContain(`| ${PT} · Off · 5-cost | 0 | 3 | 3 | 1 | Not in the roster: "Twin Dragons' Call" summons him Off-Field while ${DHIL} fights.`);
    expect(table).toContain(`· ${data.characters.length} characters`);
    // The app's roster audit opens him and reads his kit as the fight does: Souldragon with its stated SPD.
    vi.stubGlobal("React", React);
    try {
      render(React.createElement(RosterAudit, { pack: twins }));
      fireEvent.click(screen.getByRole("button", { name: /Permansor Terrae/ }));
      expect(screen.getByText(/^Not in the roster: "Twin Dragons' Call" summons him Off-Field/)).toBeTruthy();
      expect(screen.getAllByText(/Souldragon \(summon · 220 SPD · arrives with its owner's first move\)/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/there is no ATK to size this Additional DMG from/).length).toBe(1);
    } finally {
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it("does not treat Elation wording or participation as a played effect", () => {
    for (const owner of ["Trailblazer (Elation)", "Evanescia"]) {
      const lines = record.sentences.filter(s => s.owner === owner && /Elation DMG/.test(s.text));
      expect(lines.length).toBeGreaterThan(0);
      // Corrected in stage 2's defect 5: this required every such sentence to be NOT PLAYED, which was right while the
      // engine had no handler for either character. A sentence is now more than NOT PLAYED only through a typed
      // claim of its own (cw-elation-characters.test.ts plays each one), never outright, and never by its wording.
      for (const s of lines) for (const e of s.effects) {
        expect(e.status).not.toBe("played");
        if (e.status === "partial") expect(e.claimId).toMatch(/^elation-/);
        expect(e.reason).not.toMatch(/played by the Elation engine/);
      }
    }
    // At a star the page lists no amount for, the same sentences are NOT PLAYED: no amount is made up.
    const four = coverageOf(pack, 4).sentences.filter(s => s.owner === "Trailblazer (Elation)" && /Elation DMG/.test(s.text));
    expect(four.length).toBeGreaterThan(0);
    expect(four.every(s => s.status === "not-played")).toBe(true);
    // A summary alone grants nothing. Naming the Skill establishes participation and starting
    // Certified Banger, even though the stated bonus to the absent Skill does nothing.
    const alone = (from: typeof record, part: RegExp) => from.sentences.find(s => s.owner === "Evanescia" && s.place === "on" && part.test(s.text))!;
    expect(alone(record, /add Elation DMG/).status).toBe("not-played");
    expect(alone(coverageOf(ELATION_PACK), /can gain 100% of Aha/).effects[0]).toMatchObject({
      status: "partial", claimId: "reader-input", reason: expect.stringContaining("Skill bonus is NOT PLAYED"),
    });
    expect(record.sentences.filter(s => s.owner === "Yao Guang").map(s => s.status)).toEqual(["partial", "partial"]);
    const fake = { ...pack.info!["Yao Guang"], abilities: [{ group: "Off Field", list: [{ name: "Missing", types: ["Talent"], effect: "Gains 999 Punchline." }] }] };
    expect(coverageOf({ ...pack, info: { ...pack.info, "Yao Guang": fake } }).sentences.find(s => s.owner === "Yao Guang")!.status).toBe("not-played");
  });

  it("keeps source, amount, target and timing independent of execution", () => {
    const s = record.sentences.find(s => s.owner === "Dan Heng • Imbibitor Lunae" && s.ability === "Leap")!;
    expect(s.effects[0]).toMatchObject({ status: "played", claimId: "turn-one-atk", amount: "250%/312%/2,500%", target: "one designated enemy", timing: "Basic ATK", provenance: "ASSUMED" });
    const verified = coverageOf({ ...sample({ ...pack.info!.Jade, abilities: [{ group: "Off Field", list: [
      { name: "Height", types: ["Talent"], effect: "For every 1 point of Height, grants 4% additional damage." },
    ] }] }), source: "Honkai: Star Rail Wiki (Fandom)" });
    expect(verified.sentences[0].effects[0]).toMatchObject({ provenance: "VERIFIED", status: "not-played" });
  });
});

// The same board for a page and for the page with a clause removed. Keep the roster's typical moves fixed.
function turns(profile: Profile, place: "on" | "off", draw = 0.5, energy = 0, guardSpeed = 0) {
  return simulateFight({
    allies: [fa("Tester", 100, 0, { profile, stars: 1, place, energy, maxHp: 1e5, brk: -1 }),
      fa("Guard", 100, guardSpeed, { maxHp: 1e5, brk: -1 })],
    enemies: Array.from({ length: 5 }, (_, i) => fe("Wall " + i, 1e9, { atk: 120, spd: 200 })),
    limit: 400, boss: false, reviveCost: 0, flat: true,
  }, () => draw).events;
}

it("reports a displayed summon stat as a reader input when removing it changes no combat event", () => {
  const hp = record.sentences.find(s => s.owner === "Hyacine" && s.text.includes("initially has Max HP"))!;
  expect(hp.effects[0]).toMatchObject({ status: "not-played", reads: "a summon" });
  expect(hp.effects[0].claimId).toBeUndefined();
  expect(whyOf(hp.effects[0])).toContain("Removing this clause changes how the fight is set up (a summon)");
  const info = pack.info!.Hyacine;
  const cut = { ...info, abilities: info.abilities!.map(g => ({ ...g, list: g.list.map(a => ({ ...a, effect: a.effect.replace(hp.text, "") })) })) };
  const original = profileFor(pack, "Hyacine", 1, "off", 4);
  const without = profileOf(cut, "Hyacine", 1, "off", 4, typicalMoves(pack));
  expect(original.summons).not.toEqual(without.summons);
  expect(turns(original, "off")).toEqual(turns(without, "off"));
});

it("activating an ability does not advance an ally, while an immediate ally action does", () => {
  const test = (effect: string) => {
    const p = sample({ ...pack.info!.Yunli, field: "off", abilities: [{ group: "Off Field", list: [{ name: "Relay", types: ["Ultimate"], effect }] }] });
    const events = turns(profileFor(p, "Sample", 1, "off", 4), "off", 0.5, 0, -0.2);
    return [events.find(e => e.effect === "a1:turn")!.t, coverageOf(p).sentences[0].effects[0].reason];
  };
  expect(test("Immediately activates Relay against the target.")).toEqual([125, expect.not.stringContaining("an ally acts sooner")]);
  expect(test("A designated ally immediately acts.")).toEqual([100.01, expect.stringContaining("an ally acts sooner")]);
});

describe.skipIf(!process.env.CW_PACK)("coverage and combat on the same wiki rows", () => {
  const wiki = process.env.CW_PACK ? readPack(process.env.CW_PACK) : pack;
  const rows = coverageOf(wiki).sentences;
  const page = (name: string, place: "on" | "off") => {
    const info = wiki.info![name];
    const mine = rows.filter(s => s.owner === name && s.place === place);
    const profile = (remove?: string, replacement = "") => profileOf(remove ? { ...info, abilities: info.abilities!.map(g => ({
      ...g, list: g.list.map(a => ({ ...a, effect: a.effect.replace(remove, replacement) })),
    })) } : info, name, 1, place, info.cost, typicalMoves(wiki));
    return { mine, profile, find: (part: string) => mine.find(s => s.text.includes(part))! };
  };

  it("March repeats both amounts three times and never rolls for more hits", () => {
    const { find, profile } = page("March 7th (The Hunt)", "off");
    const initial = find("3 time(s) initially"), extra = find("60% fixed chance");
    const hits = (p: Profile, draw: number) => turns(p, "off", draw).filter(e => e.effect === "a0:turn").map(e => [e.t, e.to, e.amount]);
    const expected = (n: number) => [1, 2, 3, 4, 5, 6].flatMap(i => [120, 200].flatMap(amount => Array(n).fill([62.5 * i, "e0", amount])));
    expect(hits(profile(initial.text), 0.5)).toEqual(expected(1));
    for (const draw of [0, 0.599, 0.6, 0.99]) expect(hits(profile(), draw)).toEqual(expected(3));
    expect(hits(profile(extra.text), 0)).toEqual(expected(3));
    expect(hits(profile("60% fixed chance", "100% fixed chance"), 0)).toEqual(expected(3));
    expect(hits(profile("up to 3 extra hits", "up to 1 extra hit"), 0)).toEqual(expected(3));
    expect(initial.status).toBe("partial");
    expect(initial.effects[0].reason).toContain("3 times");
    expect(extra.status).toBe("not-played");
    expect(extra.effects[0].reason).toMatch(/chance.*limit/);
  });

  it("Yunli On-Field draws attacks from the start, with an ordinary selection at 70%", () => {
    const { find, profile } = page("Yunli", "on");
    const taunt = find("Taunts all enemies");
    const casts = (p: Profile) => turns(p, "on", 0.5, 30).filter(e => e.kind === "ultimate" && e.from === "a0").map(e => e.t);
    // Stage 3 Energy: 80% of the On-Field card's 240 plus 30 opens at 222.
    // Five hits at 50 add 100 before the first check. Each later turn follows ten hits and a +60 action.
    // Without Taunt the guard takes every hit. Only the second turn starts with enough Energy (282).
    const on = profile(), without = profile(taunt.text);
    expect([on.ult?.cost, without.ult?.cost]).toEqual([240, 240]);
    expect(casts(on)).toEqual([100, 200, 300, 400]);
    expect(casts(without)).toEqual([200]);
    for (const draw of [0.6999, 0.7]) {
      const first = turns(profile(), "on", draw).filter(e => e.kind === "hit" && e.from?.startsWith("e") && e.t === 50);
      expect(first.map(e => [e.to, e.amount])).toEqual(Array(5).fill([draw < 0.7 ? "a0" : "a1", 120]));
    }
    expect(taunt.status).toBe("partial");
    expect(taunt.effects[0].reason).toMatch(/ASSUMED.*70%.*whole fight.*Ultimate/);
  });

  it("Yunli Off-Field deals Cull on cast and Counters attacks without a stack gate or Taunt", () => {
    const { mine, find, profile } = page("Yunli", "off");
    const p = profile();
    expect(p.taunt).toBeFalsy();
    expect(mine.flatMap(s => s.effects.map(whyOf)).join(" ")).not.toMatch(/Taunt|draws attacks/i);
    const events = turns(p, "off", 0.5, 60);
    const attacks = [50, 100, 150, 200, 250, 300, 350, 400].flatMap(t => [0, 1, 2, 3, 4].map(i => ({ t, i })));
    expect(events.filter(e => e.kind === "counter" && e.from === "a0").map(e => [e.t, e.to]))
      .toEqual(attacks.map(({ t, i }) => [t, "e" + i]));
    expect(events.filter(e => e.kind === "hit" && e.effect === "a0:counter").map(e => [e.t, e.to, e.amount]))
      .toEqual(attacks.flatMap(({ t, i }) => [i, i - 1, i + 1].filter(j => j >= 0 && j < 5).map(j => [t, "e" + j, j === i ? 240 : 120])));
    // After the first five Counters the three interior foes tie for lowest HP. The first is e1.
    // A draw of 0.5 among five living enemies puts all six random hits on e2.
    expect(events.filter(e => e.effect === "a0:ultimate" && e.t === 100).map(e => [e.to, e.amount]))
      .toEqual([["e1", 600], ["e0", 300], ["e2", 300], ...Array(6).fill(["e2", 240])]);
    expect(p.advance).toBeUndefined();
    const cull = find("Immediately activates");
    expect(cull.status).toBe("partial");
    expect(cull.effects.map(whyOf).join(" ")).toMatch(/Intuit: Cull.*Ultimate.*stacks.*NOT PLAYED/);
    expect(find("immediately launches a Counter").effects[0].reason).toContain("stacks");
    for (const s of [find("When entering combat"), find("Can hold up to")]) {
      expect(s.status).toBe("not-played");
      expect(turns(profile(s.text), "off", 0.5, 60)).toEqual(events);
    }
  });

  it("Sunday advances a slower ally but does not literally dispel a debuff", () => {
    const { find, profile } = page("Sunday", "off");
    const action = find("immediately take action");
    const at = (p: Profile) => turns(p, "off", 0.5, 0, -0.2).find(e => e.effect === "a1:turn")!.t;
    expect([at(profile()), at(profile(action.text))]).toEqual([100.01, 125]);
    expect(action.effects[0].reason).toContain("an ally acts sooner");
    expect(action.effects[1].reason).toMatch(/mitigation.*NOT PLAYED/);
  });
});

// Behavioral witnesses for the narrow turn-one-atk and turn-adjacent-atk
// claims. Expected percentages come from the text, independently of readHits.
for (const [label, input] of [["fixture", pack], ...(process.env.CW_PACK ? [["snapshot", readPack(process.env.CW_PACK)] as const] : [])] as const) {
  it("plays each " + label + " turn claim at its stated amount, time and recipients", () => {
    const checked = new Set<string>();
    for (const stars of [1, 2, 3, 4] as const) {
      const rows = coverageOf(input, stars).sentences;
      for (const s of rows) {
        const effects = s.effects.filter(e => e.status === "played" && ["turn-one-atk", "turn-adjacent-atk"].includes(e.claimId));
        if (!effects.length) continue;
        const profile = profileFor(input, s.owner, stars, s.place, s.cost);
        const first = 100 / (profile.spdMult ?? 1);
        const play = (limit: number) => simulateFight({
          allies: [fa(s.owner, 100, 0, { profile, stars, place: s.place })],
          enemies: [2, 1, 3, 4].map(n => fe("Wall", n * 1e7, { spd: 1 })),
          limit, boss: false, reviveCost: 0, flat: true,
        }, () => 0.5);
        const out = play(first + 0.001);
        const turn = out.effects.filter(e => e.path === "turn" && e.owner === "a0").map(e => e.id);
        const hits = out.events.filter(e => e.kind === "hit" && turn.includes(e.effect!));
        expect(play(first - 0.001).events.filter(e => turn.includes(e.effect!))).toHaveLength(0);
        // The claimed sentence is the opening hit group. Further sentences
        // (Guinaifen's random hits can equal the adjacent amount) have
        // separate coverage. Check the opening sequence and its total.
        const opening = hits.slice(0, effects.length === 2 ? 3 : 1);
        expect(opening.map(h => h.to), s.id).toEqual(effects.length === 2 ? ["e1", "e0", "e2"] : ["e1"]);
        expect(new Set(opening.map(h => h.attack)).size).toBe(1);
        for (const e of effects) {
          const pct = Number.parseFloat(e.amount!.replace(/,/g, "").split("/")[stars - 1]);
          const targets = e.claimId === "turn-one-atk" ? ["e1"] : ["e0", "e2"];
          for (const to of targets) {
            const hit = opening.find(h => h.to === to)!;
            expect(hit, s.id).toMatchObject({ from: "a0", to });
            expect(hit.t).toBeCloseTo(first, 7);
            expect(hit.amount).toBeCloseTo(pct, 7);
          }
          checked.add(e.claimId!);
        }
        expect(hits.some(e => e.to === "e3"), s.id).toBe(false);
      }
    }
    expect([...checked].sort()).toEqual(["turn-adjacent-atk", "turn-one-atk"]);
  }, 60_000);
}
