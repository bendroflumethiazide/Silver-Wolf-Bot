import { it } from "vitest";
import { readPack } from "../../../scripts/cw-coverage-input";
import { simulateFight } from "../currencywars/engine";
import { kitEffect } from "../currencywars/kits";
import { kitScale, profileFor } from "../currencywars/profiles";
import { createRng } from "../warp/simulator";
import { fa, fe } from "./fixtures/cw/packs";

it("probe", () => {
  const pack = readPack(process.env.CW_PACK!);
  const lines: string[] = [];
  for (const [name, place] of [["Evernight", "off"], ["Hyacine", "off"], ["Castorice", "off"], ["Robin • Summeretto", "off"], ["Topaz & Numby", "on"], ["Topaz & Numby", "off"], ["Jing Yuan", "on"], ["Jing Yuan", "off"], ["Lingsha", "on"], ["Lingsha", "off"], ["Clara", "on"], ["Clara", "off"], ["Himeko • Nova", "on"], ["Cyrene", "on"]] as const) {
    const c = pack.characters.find((x) => x.name === name)!;
    const ks = kitScale(pack, name, 1, place, c.cost);
    const p = profileFor(pack, name, 1, place, c.cost);
    const out = simulateFight({ allies: [fa("Front", 100, 0, { maxHp: 1e6 }), fa(name, 100, 0, { cost: c.cost, stars: 1, place, maxHp: 1e6, profile: p })], enemies: [0, 1, 2].map((k) => fe(`E${k}`, 1e9, { atk: 300, spd: 130, boss: true })), limit: 300, reviveCost: 15, boss: false, flat: true }, createRng("x"));
    lines.push(`${name} ${place}: kit ${ks.rel.toFixed(2)} raw ${ks.relRaw.toFixed(2)}${ks.floored ? " floored" : ""}; flat 300 AV at hit 100: owner ${Math.round(out.dealt[1])}, others ${out.dealt.slice(2).map(Math.round)}; named ${JSON.stringify(kitEffect(pack.info![name], name, 1, place, c.cost).summons.map((s) => s.name))}`);
  }
  console.log(lines.join("\n"));
});
