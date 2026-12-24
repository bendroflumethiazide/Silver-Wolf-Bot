import { describe, expect, it } from "vitest";
import { bondNames, membersOf, trackedMatches } from "../currencywars/bonds";
import { characterStats, itemBoosts, parseStatLine } from "../currencywars/stats";
import { catalogOf, planKey } from "../currencywars/catalog";
import {
  cardNames, cleanWikitext, parseCharInfo, parseDifficulty, parseEnvironments, parseEquipment, parseOpponents, parseStrategies,
  wikiTableRows,
} from "../currencywars/parse";
import { effectCoverage, applyEffect, newRun, type RunState } from "../currencywars/run";
import { abilityCard } from "../currencywars/abilities";
import { bondVariants, CW_PACK_SCHEMA, downloadCwPack, withVariants, type CwPack } from "../currencywars/sim";
import { createRng } from "../warp/simulator";
import { ENV, EQUIP, OPP, PACK, STRAT } from "./fixtures/cw/packs";

const KAFKA = `{{Currency Wars Character Infobox
|name           = Kafka
|cost           = 5
|field          = On Field
|role1          = DPS
|role2          = Support
|bond1          = Stellaron Hunters
|bond2          = DoT
}}
{{Currency Wars Character Details
|hp1 = 60%
|hp2 = 108%
|hp3 = 500%
|on_field1 = 200
|on_field2 = 320
|on_field3 = 2000
|off_field1 = 0
|off_field2 = 0
|off_field3 = 0
}}`;

describe("Currency Wars table parsers", () => {
  it("reads wikitables with multi-line cells and attributes", () => {
    const rows = wikiTableRows(`{|\n! a !! b\n|-\n|rowspan=2| x || y\n|-\n| z\n* more\n|}`);
    expect(rows).toEqual([["x", "y"], ["z\n* more"]]);
  });

  it("parses equipment with recipes and without duplicated icon names", () => {
    const eq = parseEquipment(EQUIP);
    expect(eq.basic).toEqual([{ name: "Roller Skates", tags: ["SPD"], stats: "SPD Amplification: 5%" }, { name: "Folding Knife", tags: ["On-Field"], stats: "On-Field Strength: 10%" }]);
    expect(eq.advanced[0]).toMatchObject({ name: "Firestorm Surge", recipe: ["Folding Knife", "Roller Skates"], users: ["Kafka", "Welt"], tags: ["Consecutive Action", "DPS"] });
    expect(eq.advanced[0].stats[1]).toBe("On-Field Strength 25%/50%");
  });

  it("keeps a single card's commas and splits card lists", () => {
    expect(cardNames("{{Card|Savage God, Mad King|x=1}}")).toEqual(["Savage God, Mad King"]);
    expect(cardNames("{{Card List|A; B|delim=;}} {{Card List|C, D}}")).toEqual(["A", "B", "C", "D"]);
  });

  it("parses opponents and difficulty steps, tolerating the page's typos", () => {
    const opp = parseOpponents(OPP);
    expect(opp.map((o) => o.name)).toEqual(["Strifront Legion", "Everwinter Trade Union", "Ironwill Corps"]);
    expect(opp[0].bosses).toEqual(["Savage God, Mad King, Incarnation of Strife"]);
    const diff = parseDifficulty(OPP);
    expect(diff.map((d) => d.id)).toEqual(["A0-1", "A0-2"]);
    expect(diff[0]).toMatchObject({ rank: "A0 Black Iron", difficulty: 1, effects: ['The match starts with a "Precision Disassembly Wrench"'] });
    expect(diff[0].planes.map((p) => p.hp)).toEqual([4, 5, 5]);
    expect(diff[1].planes.map((p) => p.hp)).toEqual([8, 9, 11]);
  });

  it("parses environments, strategies by rarity and character pages", () => {
    expect(parseEnvironments(ENV)[1]).toEqual({ name: "Talent Recruitment", effect: "Start with 1 random 4-cost character(s)." });
    const st = parseStrategies(STRAT);
    expect(st.map((s) => [s.name, s.rarity, s.planes])).toEqual([["Interest Rate Increase", "Prismatic", [1]], ["Buy-Out", "Gold", [1, 2]], ["Small Help", "Silver", [1, 2, 3]]]);
    expect(parseCharInfo(KAFKA)).toMatchObject({ cost: 5, field: "on", roles: ["DPS", "Support"], bonds: ["Stellaron Hunters", "DoT"], onField: [200, 320, 2000], offField: [0, 0, 0], hp: [60, 108, 500] });
    expect(parseCharInfo("no infobox")).toBeNull();
  });

  it("drops the nobold flag on either side of coloured text", () => {
    expect(cleanWikitext("for every {{Color|highlight|nobold=1|10 Gold Coins}} and {{Color|highlight|15%|nobold=1}}")).toBe("for every 10 Gold Coins and 15%");
  });
});

describe("variant bonds", () => {
  const b = (name: string) => ({ name, category: "Faction", members: ["A"], summary: "", levels: [] });
  const list = [b("Phantasmoon Games: Wishpower"), b("Phantasmoon Games: Roll-Call"), b("Beast Garden"), b("Twin Dragons: Solo")];
  it("groups per-game variants and keeps one", () => {
    expect(bondVariants(list)).toEqual({ "Phantasmoon Games": ["Phantasmoon Games: Wishpower", "Phantasmoon Games: Roll-Call"] });
    expect(withVariants(list).map((x) => x.name)).toEqual(["Phantasmoon Games: Wishpower", "Beast Garden", "Twin Dragons: Solo"]);
    expect(withVariants(list, { "Phantasmoon Games": "Phantasmoon Games: Roll-Call" }).map((x) => x.name)).toEqual(["Phantasmoon Games: Roll-Call", "Beast Garden", "Twin Dragons: Solo"]);
  });
});

describe("character pages: stats, abilities, Eidolons, Light Cone, equipment", () => {
  const PAGE = `{{Currency Wars Character Infobox
|name           = Topaz & Numby
|cost           = 1
|field          = On/Off Field
|role1          = DPS
|role2          = Support
|bond1          = Astropolis Merchant Guild
|bond2          = Follow-Up ATK
|dmg            = 150%
|eidolon        = 10%
|ability1       = Debt Collection
|ability1_type1 = Ultimate
|ability1_type2 = Talent
|ability1_desc  = Ultimate enhances Numby.
|energy1        = 130
}}
==Character Details==
{{Currency Wars Character Details
|hp1 = 0%
|hp2 = 30%
|hp3 = 60%
|on_field1 = 100
|on_field2 = 160
|on_field3 = 220
|off_field1 = 100
|off_field2 = 160
|off_field3 = 220
|spd1 = 0%
|spd2 = 10%
|spd3 = 20%
|spd4 = 30%
|healing1 = 60
|healing2 = 60
|healing3 = 60
|shield1 = 60
|shield2 = 60
|shield3 = 60
}}
==Abilities==
===On Field===
{| class="wikitable"
! Ability !! Type !! Effect
|-
| {{Icon/Dark|A.png|50}}<br />Turn a Profit!
| Ultimate (Change)
| DMG multiplier increases by {{Color|highlight|150%/187%/270%||nobold=1}}. Hits {{Extra Effect|adjacent targets}} like {{Enemy|Big Boss}}.
|}
===Off Field===
{| class="wikitable"
! Ability !! Type !! Effect
|-
| {{Icon/Dark|B.png|50}}<br />Difficulty Paying?
| Skill (Change)
| Inflicts "Proof of Debt".
|}
==Off-Field Eidolon/Light Cone==
{{Currency Wars Character Eidolons
|eidolon1      = Future Market
|eidolon1_desc = Debtor state.
|eidolon2      = Bona Fide Acquisition
|eidolon2_desc = Numby's SPD increases by 20%.
}}
{{Currency Wars Character Light Cone
|name = Worrisome, Blissful
|desc = Increases Independent DMG Amplification by 12%/18%.
}}
==Recommended Equipment==
===On-Field===
{{Currency Wars Character Equipment
|equipment 1 = High-frequency Chainsaw
|equipment 2 = Firestorm Surge
}}
===Off-Field===
{{Currency Wars Character Equipment
|equipment 1 = Starfall Sniper
}}
==Gameplay Notes==
* Numby counts as a summon.
==Change History==`;
  it("reads every stat by star (with a 4th star only where listed) and the hidden multipliers", () => {
    const i = parseCharInfo(PAGE)!;
    expect(i.spd).toEqual([0, 10, 20, 30]);
    expect(i.healing).toEqual([60, 60, 60]);
    expect(i.shield).toEqual([60, 60, 60]);
    expect(i.onField).toEqual([100, 160, 220]);
    expect([i.baseDmgAmp, i.eidolonAmp]).toEqual([150, 10]);
    expect(i.summaries).toEqual([{ name: "Debt Collection", types: ["Ultimate", "Talent"], desc: "Ultimate enhances Numby.", energy: 130 }]);
  });
  it("reads abilities by group, Eidolons, Light Cone, recommended equipment and notes", () => {
    const i = parseCharInfo(PAGE)!;
    expect(i.abilities!.map((g) => [g.group, g.list.map((a) => [a.name, a.types])])).toEqual([["On Field", [["Turn a Profit!", ["Ultimate (Change)"]]]], ["Off Field", [["Difficulty Paying?", ["Skill (Change)"]]]]]);
    expect(i.abilities![0].list[0].effect).toBe("DMG multiplier increases by 150%/187%/270%. Hits adjacent targets like Big Boss.");
    expect(i.eidolons).toEqual([{ name: "Future Market", desc: "Debtor state." }, { name: "Bona Fide Acquisition", desc: "Numby's SPD increases by 20%." }]);
    expect(i.lightCone).toEqual({ name: "Worrisome, Blissful", desc: "Increases Independent DMG Amplification by 12%/18%." });
    expect(i.recommended).toEqual([{ group: "On-Field", items: ["High-frequency Chainsaw", "Firestorm Surge"] }, { group: "Off-Field", items: ["Starfall Sniper"] }]);
    expect(i.notes).toEqual(["Numby counts as a summon."]);
  });
});

describe("Bond Tracking and bond members", () => {
  it("matches characters by Bond, collapses variants, and counts worn Emblems", () => {
    expect(bondNames(PACK)).toEqual(["Stellaron Hunters", "Heal"]);
    expect(trackedMatches(PACK, "Kafka", ["Stellaron Hunters"])).toEqual(["Stellaron Hunters"]);
    expect(trackedMatches(PACK, "Robin", ["Stellaron Hunters"])).toEqual([]);
    expect(trackedMatches(PACK, "Robin", ["Stellaron Hunters"], ["Stellaron Hunters Emblem"])).toEqual(["Stellaron Hunters"]);
    expect(trackedMatches(PACK, "Kafka", [])).toEqual([]);
    expect(membersOf(PACK, "Heal")).toEqual(["Natasha", "Luocha", "Huohuo"]);
    const variants = { ...PACK, bonds: [{ name: "Moon: A", category: "Faction", members: ["Welt"], summary: "", levels: [] }, { name: "Moon: B", category: "Faction", members: ["Welt", "Pearl"], summary: "", levels: [] }] };
    expect(bondNames(variants)).toEqual(["Moon"]);
    expect(membersOf(variants, "Moon: A")).toEqual(["Welt", "Pearl"]);
  });
});

describe("character stats", () => {
  it("parses stat lines from items (advanced value, not privileged)", () => {
    expect(parseStatLine("SPD Amplification: 5%")).toEqual({ keys: ["spdAmp"], value: 5 });
    expect(parseStatLine("On-Field Strength 25%/50%")).toEqual({ keys: ["onField"], value: 25 });
    expect(parseStatLine("On-Field/Off-Field Strength 10%")).toEqual({ keys: ["onField", "offField"], value: 10 });
    expect(parseStatLine("Initial Energy: 15")).toEqual({ keys: ["initialEnergy"], value: 15 });
    expect(parseStatLine("Something odd")).toBeNull();
    expect(itemBoosts(PACK, ["Roller Skates", "Firestorm Surge"])).toEqual({ spdAmp: 15, onField: 25 });
  });
  it("matches the game's Stats Details layout and base values", () => {
    const rows = characterStats(PACK, "Welt", 1);
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(rows.map((r) => r.label).slice(0, 9)).toEqual(["On-Field Strength", "Off-Field Strength", "DMG Amplification", "DMG Mitigation", "Lucky Strike Rate", "Lucky Strike DMG", "SPD Amplification", "Healing Strength", "Shield Strength"]);
    expect([by.onField.total, by.offField.total, by.dmgAmp.total, by.mitigation.total, by.luckyRate.total, by.luckyDmg.total]).toEqual([100, 100, 0, 0, 5, 100]);
    expect(by.dmgAmp.parts.map((p) => p.label)).toEqual(["DMG Amplification", "Basic ATK DMG Amplification", "Skill DMG Amplification", "Ultimate DMG Amplification", "Follow-Up ATK DMG Amplification", "DoT Amplification", "Break DMG Amplification", "Elation DMG Amplification"]);
    const geared = Object.fromEntries(characterStats(PACK, "Welt", 2, ["Folding Knife", "Roller Skates"]).map((r) => [r.key, r]));
    expect(geared.onField.total).toBe(176); // 160 × 1.10
    expect(geared.spdAmp.total).toBe(5);
    expect(geared.hpAmp.total).toBe(30);
  });
});

// --------------------------------------------------------------------------------------------- ability labels (the game's character card)

const row = (name: string, type: string, effect: string) => `|-\n| {{Icon/Dark|Ability ${name}.png|50}}<br />${name}\n| ${type}\n| ${effect}`;
const table = (...rows: string[]) => `{| class="wikitable tdc1 thc1"\n! width="50px" | Ability !! Type !! Effect\n${rows.join("\n")}\n|}`;
const PEARL = `{{Currency Wars Character Infobox
|name           = Pearl
|cost           = 1
|field          = Off Field
|role1          = Heal
|role2          = Support
|bond1          = Phantasmoon Games
|ability1       = Blezzed Brushwork
|ability1_type1 = Basic ATK
|ability1_type2 = Ultimate
|ability1_type3 = Elation Skill
|ability1_type4 = Talent
|ability1_type5 = Innate Trace
|ability1_desc  = Can use "Certified Banger" to offset DMG. When taking action, uses Enhanced Basic ATK to attack enemies and heal on-field allies. When Energy is full, uses Ultimate to gain "Certified Banger" and advance the target's action.
|energy1        = 180
}}
==Abilities==
${table(row("Brushstroke", "Basic ATK (Change)", "Deals Ice DMG."), row("Appraise Soul's Ground", "Ultimate (Change)", "Gains 30 Certified Banger."), row("Dissolve Reason into Elation", "Elation Skill (Change)", "Elation DMG."), row("Grow Grace from Grit", "Talent (Change)", "Repellency."), row("Faces of Elation", "Innate Trace (Change)", "Party Trick."))}
==Recommended Equipment==`;
const SUNDAY = `{{Currency Wars Character Infobox
|name           = Sunday
|cost           = 2
|field          = On/Off Field
|role1          = Support
|ability1       = Bountiful Bestowal
|ability1_type1 = Skill
|ability1_type2 = Talent
|ability1_desc  = The SPD of "The Beatified" increases, and the ally squad's CRIT DMG increases.
|ability2       = Bountiful Bestowal
|ability2_type1 = Skill
|ability2_type2 = Ultimate
|ability2_type3 = Talent
|ability2_desc  = When taking action, makes one on-field unit immediately take action.
}}
==Abilities==
===On Field===
${table(row("Ode to Caress and Cicatrix", "Ultimate (Change)", "The Beatified."), row("Eternal Benediction", "Talent (New)", "Base Combo Rate of 15%/20%/30%/40%."))}
===Off Field===
${table(row("Benison of Paper and Rites", "Skill (Change)", "Immediate action."), row("Ode to Caress and Cicatrix", "Ultimate (Change)", "The Beatified."), row("The Sorrowing Body", "Talent (Change)", "CRIT Rate."))}
==Recommended Equipment==`;

describe("ability labels on character cards", () => {
  it("Pearl's card matches the game: Blessed Brushwork with five labels in the game's order", () => {
    const c = abilityCard(parseCharInfo(PEARL), "off")!;
    expect(c.name).toBe("Blessed Brushwork");
    expect(c.labels).toEqual(["Basic ATK", "Ultimate", "Elation Skill", "Talent", "Innate Trace"]);
    expect(c.desc).toMatch(/^Can use "Certified Banger" to offset DMG/);
    expect(c.energy).toBe(180);
    // All five infobox types survive parsing (the old parser kept three).
    expect(parseCharInfo(PEARL)!.summaries![0].types).toHaveLength(5);
  });

  it("labels follow the position: Sunday On-Field is Ultimate · Talent, Off-Field Skill · Ultimate · Talent", () => {
    const info = parseCharInfo(SUNDAY);
    expect(abilityCard(info, "on")).toMatchObject({ labels: ["Ultimate", "Talent"], desc: expect.stringMatching(/The Beatified/) });
    expect(abilityCard(info, "off")).toMatchObject({ labels: ["Skill", "Ultimate", "Talent"], desc: expect.stringMatching(/immediately take action/) });
    // No label a character doesn't have.
    expect(abilityCard(info, "on")!.labels).not.toContain("Elation Skill");
  });
});

describe("Data check: the downloaded pack read into a catalogue and cross-checked (catalog.ts)", () => {
  it("cuts off a template option the wiki glued to a name", () => {
    expect(cardNames("{{Card List|Welt,Clara,Yunlitype=Currency Wars Character|cw_season=X}}")).toEqual(["Welt", "Clara", "Yunli"]);
    expect(cardNames("{{Card List|Welt, Topaz & Numby|type=Currency Wars Character}}")).toEqual(["Welt", "Topaz & Numby"]);
  });

  it("records what the run parser recognises in every plan", () => {
    const c = catalogOf(PACK);
    const plans = [...PACK.environments!.map((e) => planKey(e.name)), ...PACK.strategies!.map((s) => planKey(s.name, s.rarity))];
    expect(plans.length).toBeGreaterThan(0);
    for (const k of plans) expect(c.plans.get(k), k).toBeDefined();
    expect(c.counts.full + c.counts.partly + c.counts.none).toBe(plans.length);
    for (const s of PACK.strategies!) expect(c.plans.get(planKey(s.name, s.rarity))).toEqual(effectCoverage(PACK, s.name, s.effect));
    // Every incomplete reading is listed with the reason.
    expect(c.notes.filter((n) => n.area === "Investments" && /The run parser .* Unread: .+/.test(n.text)).length).toBe(c.counts.partly + c.counts.none);
    expect(catalogOf(PACK)).toBe(c); // read once per pack
  });

  it("counts characters, pages, recipes, Bonds and rank steps", () => {
    const n = catalogOf(PACK).counts;
    expect(n.characters).toBe(PACK.characters.length);
    expect(n.withPage).toBe(Object.keys(PACK.info!).length);
    expect(n.bonds).toBe(2);
    expect(n.bondLevels).toBe(3);
    expect(n.ranks).toBe(PACK.difficulty!.length);
    expect(n.recipes).toBe(PACK.equipment!.advanced.length + 1); // every advanced recipe, plus the one Emblem that has one
    expect(catalogOf(PACK).notes.filter((x) => x.level === "problem")).toEqual([]);
  });

  it("flags data that would misbehave in a run", () => {
    const eq = PACK.equipment!;
    const broken: CwPack = {
      ...PACK,
      characters: [...PACK.characters, { name: "Nobody", cost: 3 }],
      bonds: [...PACK.bonds, { name: "Empty", category: "School", members: ["Ghost"], summary: "", levels: [] }],
      equipment: {
        ...eq,
        advanced: [...eq.advanced, { name: "Mystery Blade", tags: [], stats: [], effect: "", users: ["Stranger"], recipe: ["Folding Knife", "No Such Part"] }],
        emblems: [...eq.emblems!, { name: "Lost Emblem", bond: "Atlantis", stats: [], effect: "", users: [], recipe: null }],
      },
      difficulty: [],
    };
    const notes = catalogOf(broken).notes;
    const has = (level: string, re: RegExp) => notes.some((n) => n.level === level && re.test(n.text));
    expect(has("problem", /Mystery Blade has no usable recipe/)).toBe(true);
    expect(has("problem", /Mystery Blade has no stats and no effect/)).toBe(true);
    expect(has("problem", /Lost Emblem grants the Bond "Atlantis"/)).toBe(true);
    expect(has("problem", /Empty has no levels/)).toBe(true);
    expect(has("problem", /No rank table/)).toBe(true);
    // Defect 7: an older pack has no evidence that the wiki page was missing.
    expect(has("note", /Nobody .*Download history unknown.*ASSUMED fallback Strengths/)).toBe(true);
    expect(has("note", /Empty lists "Ghost"/)).toBe(true);
    expect(has("note", /recommended for "Stranger"/)).toBe(true);
  });

  it("knows the wiki's short names, and flags a grant of something that doesn't exist", () => {
    const withPlans = (effect: string): CwPack => ({ ...PACK, characters: [...PACK.characters, { name: "Firefly", cost: 4 }], environments: [], strategies: [{ name: "Test Plan", rarity: "Gold", effect, planes: [1] }] });
    const ok = catalogOf(withPlans('Obtains 1 "SAM."'));
    expect(ok.plans.get(planKey("Test Plan", "Gold"))!.applied.join(" ")).toMatch(/Firefly/);
    expect(ok.notes.filter((n) => n.area === "Investments")).toEqual([]);
    const bad = catalogOf(withPlans('Obtains 1 "Sword of Nowhere."'));
    expect(bad.notes.some((n) => n.area === "Investments" && /Test Plan/.test(n.text))).toBe(true);
  });

  it("pictures leave nothing behind in a text, and leftover markup is flagged", () => {
    expect(cleanWikitext('Start with "Counter" character.<br />[[File:Equipment Roller Skates.png|80px]]')).toBe('Start with "Counter" character.');
    const dirty: CwPack = { ...PACK, environments: [{ name: "Old Funds", effect: 'Start with "Heal" character and basic equipment.\n80px' }], strategies: [] };
    expect(catalogOf(dirty).notes.some((n) => n.level === "problem" && /Old Funds has leftover wiki markup/.test(n.text))).toBe(true);
  });

  it("Index Funds give one of the characters the wiki lists and the equipment it pictures", () => {
    const row = `==List of Investment Environments==
{| class="wikitable"
! Name !! Effect
|-
|{{Icon/Dark|X.png|50}}<br />Heal Index Funds
|Start with "Heal" character and basic equipment. Increased drop rate of "Heal" characters.<br />{{Card List|Luocha, Huohuo|type=Currency Wars Character|cw_season=Test}}[[File:Equipment Folding Knife.png|80px]]
|}`;
    const [env] = parseEnvironments(row);
    expect(env).toEqual({ name: "Heal Index Funds", effect: 'Start with "Heal" character and basic equipment. Increased drop rate of "Heal" characters.', cards: ["Luocha", "Huohuo"], items: ["Folding Knife"] });
    const base: RunState = { ...newRun(PACK, "funds", "A0-1"), bag: [], bench: Array(9).fill(null), on: Array(4).fill(null), off: Array(6).fill(null) };
    for (const seed of ["a", "b", "c", "d", "e", "f"]) {
      const [s] = applyEffect({ ...base, environment: env }, PACK, env.effect, createRng(seed), env.name);
      const got = [...s.on, ...s.off, ...s.bench].filter(Boolean).map((u) => u!.name);
      expect(got).toHaveLength(1);
      expect(["Luocha", "Huohuo"]).toContain(got[0]); // never Natasha, the third "Heal" member
      expect(s.bag).toEqual(["Folding Knife"]);
    }
    // Data without the list (an older download) still gives a member of the Bond and a random basic piece.
    const plain = { name: env.name, effect: env.effect };
    const [s] = applyEffect({ ...base, environment: plain }, PACK, plain.effect, createRng("a"), plain.name);
    expect(s.bag).toHaveLength(1);
    // A listed character or pictured item the data doesn't have is reported.
    const odd = catalogOf({ ...PACK, environments: [{ ...env, cards: ["Nobody"], items: ["Sword of Nowhere"] }], strategies: [] }).notes;
    expect(odd.some((n) => n.level === "problem" && /pictures "Sword of Nowhere"/.test(n.text))).toBe(true);
    expect(odd.some((n) => /lists "Nobody"/.test(n.text))).toBe(true);
  });

  it("downloads every character page: long answers in parts, and pages that point to another page", async () => {
    const box = (cost: number) => `{{Currency Wars Character Infobox\n|cost = ${cost}\n|field = On Field\n}}\n{{Currency Wars Character Details\n|on_field1 = 100\n|on_field2 = 160\n|on_field3 = 220\n}}`;
    const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200 });
    const single: Record<string, string> = {
      "Currency Wars": "New.png|link=Currency Wars: Test Season|<big>x</big><br />Version [[9.9]] – Present",
      "Currency Wars: Test Season/Characters": "===1-Cost===\n{{Card List|Aa, Bb, Cc (Dd)|type=Currency Wars Character}}",
      "Currency Wars: Test Season/Bonds": "==Faction Bonds==\n===G===\n{{Bond Information\n|name = G\n|members = Aa, Bb\n|effect = x\n|silver = 2\n|effect2 = 10% strength.\n}}",
      "Cc (Dd) (Test Season)": box(3),
    };
    let batches = 0;
    const fake = (async (url: string) => {
      const q = new URL(url).searchParams;
      if (q.get("action") === "parse") { const t = single[q.get("page")!]; return json(t === undefined ? { error: { info: "missing" } } : { parse: { wikitext: { "*": t } } }); }
      batches++;
      const rev = (text: string) => [{ slots: { main: { "*": text } } }];
      // First part: one page with content, one still to come; second part: the rest. "Cc (Dd)" only points elsewhere.
      if (!q.get("rvcontinue")) return json({ continue: { rvcontinue: "2", continue: "||" }, query: { pages: { 1: { title: "Aa (Test Season)", revisions: rev(box(1)) }, 2: { title: "Bb (Test Season)" }, 3: { title: "Cc (Dd) (Test Season)" } } } });
      return json({ query: { pages: { 2: { title: "Bb (Test Season)", revisions: rev(box(2)) }, 3: { title: "Cc (Dd) (Test Season)", revisions: rev("#REDIRECT [[Cc (Test Season)]]") } } } });
    }) as unknown as typeof fetch;
    const pack = await downloadCwPack(fake);
    expect(batches).toBe(2);
    expect(Object.keys(pack.info!).sort()).toEqual(["Aa", "Bb", "Cc (Dd)"]);
    expect(pack.info!["Cc (Dd)"].cost).toBe(3);
    expect(pack.schema).toBe(CW_PACK_SCHEMA);
  });

  it("reports rank values it smoothed", () => {
    const steps = PACK.difficulty!;
    if (steps.length < 3) return;
    const dipped = steps.map((d, i) => (i === 1 ? { ...d, planes: d.planes.map((p, j) => (j === 0 && p ? { ...p, hp: -50 } : p)) } : d));
    const c = catalogOf({ ...PACK, difficulty: dipped as typeof steps });
    expect(c.counts.corrected).toBeGreaterThan(0);
    expect(c.notes.some((n) => n.area === "Ranks" && /smoothed/.test(n.text))).toBe(true);
  });
});
