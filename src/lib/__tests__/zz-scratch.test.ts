import { it } from "vitest";
import { STAGE2_PACK } from "./fixtures/cw/roster-stage2";
import { moveSet } from "../currencywars/moves";
import { profileFor, profileSummary } from "../currencywars/profiles";
it("dump", () => {
  for (const [name, place] of [["Ashveil", "off"], ["Tribbie", "off"], ["Welt", "off"], ["Yunli", "on"], ["Yunli", "off"], ["Blade", "on"], ["Hysilens", "off"], ["Cipher", "off"]] as const) {
    const info = STAGE2_PACK.info![name];
    const m = moveSet(info, 1, place, info.cost, name);
    console.log(name, place, JSON.stringify(m.damage?.claims ?? null), "\n  ", JSON.stringify(profileSummary(profileFor(STAGE2_PACK, name, 1, place, info.cost))));
  }
});
