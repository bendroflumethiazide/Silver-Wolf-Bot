// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CharacterSheet } from "../../components/currencywars/CharacterSheet";
import { DataCheckPanel } from "../../components/currencywars/DataCheck";
import { Investments } from "../../components/currencywars/Investments";
import CurrencyWarsPage from "../../app/currency-wars/page";
import { latestUpdateComment } from "../companion/comments";
import { kvSet } from "../db";
import { catalogOf } from "../currencywars/catalog";
import { buildFight, teamPower } from "../currencywars/run";
import { CW_PACK_KEY, CW_PACK_SCHEMA, CW_PLAYABLE_SCHEMA, downloadCwPack, type CwPack } from "../currencywars/sim";
import { at47, P47 } from "./fixtures/cw/packs";

beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const json = (data: unknown) => new Response(JSON.stringify(data));
const card = (field = "137") => `{{Currency Wars Character Infobox
|cost = 1
|field = On Field
|dmg = 35
}}
{{Currency Wars Character Details
|on_field1 = ${field}
|on_field2 = 190
|on_field3 = 220
|healing1 = 0
|shield1 = 42
}}`;
const page = (name: string, text: string) => ({ title: name + " (Test Season)", revisions: [{ slots: { main: { "*": text } } }] });
const query = (...pages: unknown[]) => json({ query: { pages: { ...pages } } });
const parsed = (title: string, text: string) => json({ parse: { title, wikitext: { "*": text } } });

/** Reuse the local wiki fixture grammar. No requests leave the test. */
function download(names: string[], response: (params: URLSearchParams) => Response) {
  const common: Record<string, string> = {
    "Currency Wars": "New.png|link=Currency Wars: Test Season|<big>x</big><br />Version [[9.9]] – Present",
    "Currency Wars: Test Season/Characters": "===1-Cost===\n{{Card List|" + names.join(", ") + "|type=Currency Wars Character}}",
    "Currency Wars: Test Season/Bonds": "==Faction Bonds==\n===G===\n{{Bond Information\n|name = G\n|members = Aa, Bb\n|effect = x\n|silver = 2\n|effect2 = 10% strength.\n}}",
  };
  const fake: typeof fetch = async url => {
    const q = new URL(String(url)).searchParams;
    const title = q.get("page");
    if (title && title.startsWith("Currency Wars")) return parsed(title, common[title] ?? "");
    return response(q);
  };
  return downloadCwPack(fake);
}

function assembled(pack: CwPack, name: string, place: "on" | "off" = "on") {
  const s = at47([], { plane: 0, node: 3, environment: null, strategies: [] });
  s[place][0] = { name, cost: pack.characters.find(c => c.name === name)!.cost, stars: 1, items: [], uid: 1 };
  const squad = teamPower(s, pack);
  const { input } = buildFight(s, pack, squad, "Combat", () => 0.5);
  return { member: squad.per[0], fighter: input.allies[0] };
}

function displays(pack: CwPack, name: string, match: RegExp) {
  const note = catalogOf(pack).notes.find(n => n.text.startsWith(name + " — ") && match.test(n.text));
  expect(note, name + " " + match).toBeDefined();
  const report = render(<DataCheckPanel pack={pack} onClose={() => {}} />);
  expect(screen.getByText(note!.text)).toBeTruthy();
  report.unmount();
  const sheet = render(<CharacterSheet pack={pack} name={name} />);
  expect(screen.getByText(note!.text)).toBeTruthy();
  sheet.unmount();
  return note!.level;
}

describe("investment parser wording", () => {
  // Same name at two rarities, with different amounts of text recognised.
  const skipped = "When the lantern glows, gain 3 Gold Coin(s)";
  const pack: CwPack = {
    ...P47,
    environments: [{ name: "Lantern Stand", effect: "Gain 8 Gold Coin(s)." }],
    strategies: [
      { name: "Night Market", rarity: "Silver", planes: [1], effect: `Gain 7 Gold Coin(s). ${skipped}.` },
      { name: "Night Market", rarity: "Gold", planes: [2], effect: skipped + "." },
    ],
  };

  it("describes the run parser in the announcement without claiming a tested result", () => {
    const { line, facts } = latestUpdateComment();
    expect([line, ...facts].join(" ")).not.toMatch(/(?:fully|partly) simulated|every move uses the real numbers/i);
    expect(facts.join(" ")).toMatch(/run parser.*fight/i);
  });

  it("lists the unread clauses for both partial and unread plans in Data check", () => {
    expect(catalogOf(pack).counts).toMatchObject({ full: 1, partly: 1, none: 1 });
    render(<DataCheckPanel pack={pack} onClose={() => {}} />);
    const notes = screen.getByRole("heading", { name: "Investments" }).closest("section")!;
    expect(notes.textContent).not.toMatch(/(?:fully|partly|not) simulated/i);
    expect(screen.getByText("3 plans · 1 read in full by the run parser · 1 partly read · 1 not read")).toBeTruthy();
    expect(screen.getByText(`The run parser read part of Night Market (Silver). Unread: ${skipped}.`)).toBeTruthy();
    expect(screen.getByText(`The run parser could not read Night Market (Gold). Unread: ${skipped}.`)).toBeTruthy();
  });

  it("keeps each card's status, tooltip and details with the right rarity", () => {
    render(<Investments pack={pack} />);
    const card = (label: string) => within(screen.getByText(label, { selector: "li *" }).closest("li")!);
    for (const [label, status, amount] of [
      ["Lantern Stand", "Read in full by the run parser", "+8 gold"],
      ["Silver", "Partly read", "+7 gold"],
      ["Gold", "Not read", null],
    ] as const) {
      const row = card(label);
      const badge = row.getByText(status);
      expect(badge.title).toMatch(/run parser.*approximations.*does not show that every effect fires as written/i);
      expect(badge.title).not.toMatch(/simulated/i);
      if (amount) {
        expect(badge.title).toContain(amount);
        expect(row.getByText(`Read as: ${amount}`)).toBeTruthy();
      } else expect(row.queryByText(/^Read as:/)).toBeNull();
      if (label !== "Lantern Stand") {
        expect(badge.title).toContain(`Unread: ${skipped}`);
        expect(row.getByText(`Unread: ${skipped}`)).toBeTruthy();
      } else expect(badge.title).not.toContain("Unread:");
    }
    expect(screen.getByText("Run parser: 1 read in full · 0 partly read · 0 not read.")).toBeTruthy();
    expect(screen.getByText("Run parser: 0 read in full · 1 partly read · 1 not read.")).toBeTruthy();
  });
});

describe("character page diagnostics, defect 7", () => {
  it("keeps successful batches on both sides of an API failure", async () => {
    const names = Array.from({ length: 51 }, (_, i) => "Unit" + i);
    let batches = 0;
    const pack = await download(names, q => {
      batches++;
      if (batches === 2) return json({ error: { code: "maxlag", info: "Busy wiki" } });
      return query(...q.get("titles")!.split("|").map(title => page(title.split(" ")[0], card())));
    });
    expect(batches).toBe(3);
    expect(Object.keys(pack.info!)).toEqual([...names.slice(0, 25), names[50]]);
    expect(pack.pages!.Unit25).toMatchObject({ status: "failed", error: "Busy wiki" });
    expect(displays(pack, "Unit25", /Download failed.*Busy wiki.*Update.*ASSUMED.*same-cost median.*137/)).toBe("problem");
    const { member, fighter } = assembled(pack, "Unit25");
    expect(member).toMatchObject({ ownStrength: 137, sources: { strength: "ASSUMED cost median" } });
    expect(fighter.idle).toBe(false);
  });

  it("preserves earlier pages when a continuation fails in transit", async () => {
    const pack = await download(["Aa", "Bb"], q => {
      if (q.get("rvcontinue")) throw Error("offline");
      return json({ continue: { rvcontinue: "2" }, query: { pages: { 1: page("Aa", card()) } } });
    });
    expect(pack.info!.Aa.onField[0]).toBe(137);
    expect(pack.pages!.Bb).toMatchObject({ status: "failed", error: "offline" });
    expect(catalogOf(pack).counts.withPage).toBe(1);
  });

  it("labels a total character download failure and built-in Strengths", async () => {
    const pack = await download(["Aa", "Bb"], () => new Response("", { status: 503 }));
    expect(pack.schema).toBe(CW_PACK_SCHEMA);
    expect(pack.info).toEqual({});
    expect(displays(pack, "Aa", /Download failed.*503.*ASSUMED.*built-in table.*100\/160\/220/)).toBe("problem");
    expect(assembled(pack, "Aa").member).toMatchObject({ ownStrength: 100, sources: { strength: "ASSUMED built-in" } });
  });

  it("separates confirmed missing pages, unreadable content, redirects and individual API errors", async () => {
    const pack = await download(["Aa", "Bb", "Cc", "Dd", "Ee", "Ff"], q => {
      if (q.get("action") === "query") return query(
        { title: "Aa (Test Season)", missing: "" }, page("Bb", "unrecognized page"),
        page("Cc", "#REDIRECT [[Alias (Test Season)]]"), page("Dd", card()),
      );
      if (q.get("page") === "Cc (Test Season)") return parsed("Alias (Test Season)", card("151"));
      if (q.get("page") === "Ee (Test Season)") return json({ error: { code: "missingtitle" } });
      return json({ error: { code: "denied", info: "Access denied" } });
    });
    expect(pack.pages).toMatchObject({
      Aa: { status: "missing" }, Bb: { status: "unreadable" },
      Cc: { status: "read", redirect: "Alias (Test Season)" }, Dd: { status: "read" },
      Ee: { status: "missing" }, Ff: { status: "failed", error: "Access denied" },
    });
    expect(displays(pack, "Aa", /confirmed a missing page.*ASSUMED.*median.*151/)).toBe("note");
    expect(displays(pack, "Bb", /could not be read.*ASSUMED/)).toBe("problem");
    expect(displays(pack, "Cc", /Redirect to Alias.*loaded/)).toBe("note");
    expect(assembled(pack, "Cc").member.ownStrength).toBe(151);
    expect(assembled(pack, "Bb").member.ownStrength).toBe(151);
  });

  it("distinguishes a blank Strength from a listed zero while combat uses zero for both", async () => {
    const pack = await download(["Aa", "Bb", "Cc"], () => query(page("Aa", card("")), page("Bb", card("0")), page("Cc", card())));
    expect(catalogOf(pack).counts.withPage).toBe(3);
    expect(displays(pack, "Aa", /Strength is MISSING at 1★.*uses 0/)).toBe("problem");
    expect(displays(pack, "Bb", /Strength is listed zero at 1★.*uses 0/)).toBe("note");
    for (const name of ["Aa", "Bb"]) {
      const { member, fighter } = assembled(pack, name);
      expect(member.ownStrength).toBe(0);
      expect(fighter).toMatchObject({ idle: true, hit: 0 });
      expect(catalogOf(pack).notes.filter(n => n.text.includes(name) && n.text.includes("fallback"))).toEqual([]);
    }
  });

  it("keeps schema 5 playable offline with unknown history, including ambiguous zeroes", () => {
    const pack = { ...P47, schema: 5, characters: [...P47.characters, { name: "Absent", cost: 1 }],
      info: { ...P47.info, Welt: { ...P47.info!.Welt, onField: [0, 160, 220] } } };
    expect(CW_PLAYABLE_SCHEMA).toBeLessThanOrEqual(pack.schema);
    expect(CW_PACK_SCHEMA).toBeGreaterThan(pack.schema);
    displays(pack, "Absent", /Download history unknown.*ASSUMED/);
    displays(pack, "Welt", /zero or missing at 1★/);
  });

  it("opens the run tab for an existing schema 5 pack without downloading", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await kvSet(CW_PACK_KEY, { ...P47, schema: 5 });
    try {
      render(<CurrencyWarsPage />);
      expect(await screen.findByRole("button", { name: "Start run" })).toBeTruthy();
      expect(screen.getByText(/Character download history is unknown/)).toBeTruthy();
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      cleanup();
      await kvSet(CW_PACK_KEY, null);
    }
  });

  it("uses Imbibitor Lunae’s page for Permansor Terrae without a generic fallback", () => {
    const name = "Dan Heng • Permansor Terrae";
    const pack = { ...P47, characters: [...P47.characters, { name, cost: 5 }] };
    displays(pack, name, /Imbibitor Lunae.*On-Field table.*200\/320\/2000/);
    const { member, fighter } = assembled(pack, name, "off");
    expect(member.ownStrength).toBe(200);
    expect(fighter.idle).toBe(false);
  });
});

it("renders three separate unused bases, their sources, and the working support assumption (defect 4)", async () => {
  const pack = await download(["Aa"], () => query(page("Aa", card())));
  render(<CharacterSheet pack={pack} name="Aa" />);
  for (const label of ["Base Healing Strength 0", "Base Shield Strength 42", "Base DMG Amplification 35%"]) {
    expect(screen.getByText((_, el) => el?.tagName === "P" && !!el.textContent?.startsWith(label) && /VERIFIED.*NOT PLAYED/.test(el.textContent))).toBeTruthy();
  }
  expect(screen.getByText(/ASSUMED shares.*12% healing and 18% shielding.*Equipment support/)).toBeTruthy();
});
