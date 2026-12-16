import { test } from "node:test";
import assert from "node:assert/strict";
import { whenLabel } from "../src/lib/when-label";

// Heure de Paris en hiver : UTC+1. now = mercredi 16/12/2026 10:00 à Paris.
const now = new Date("2026-12-16T09:00:00Z");
const at = (iso: string, min = 30) => [new Date(iso), new Date(new Date(iso).getTime() + min * 60_000)] as const;

test("whenLabel : en cours, minutes, même jour, demain, autre jour", () => {
  assert.equal(whenLabel(...at("2026-12-16T08:45:00Z"), now), "En cours");
  assert.equal(whenLabel(...at("2026-12-16T09:00:30Z"), now), "Maintenant");
  assert.equal(whenLabel(...at("2026-12-16T09:25:00Z"), now), "dans 25 min");
  assert.equal(whenLabel(...at("2026-12-16T13:00:00Z"), now), "à 14:00");
  assert.equal(whenLabel(...at("2026-12-17T08:30:00Z"), now), "demain 09:30");
  assert.equal(whenLabel(...at("2026-12-18T13:00:00Z"), now), "ven. 14:00");
});

test("whenLabel : minuit à Paris (et non en UTC) sépare aujourd'hui de demain", () => {
  // 23:30 à Paris le 16 = 22:30 UTC : toujours aujourd'hui.
  assert.equal(whenLabel(...at("2026-12-16T22:30:00Z"), now), "à 23:30");
  // 00:30 à Paris le 17 = 23:30 UTC le 16 : demain.
  assert.equal(whenLabel(...at("2026-12-16T23:30:00Z"), now), "demain 00:30");
});
