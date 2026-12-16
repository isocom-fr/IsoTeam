// Dates affichées en heure de Paris, quel que soit le fuseau de la machine (serveur en UTC).
// Lancer : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { chatDate, dayLabel, listDate } from "../src/lib/utils";

const now = new Date("2026-12-16T08:30:00Z"); // 09:30 à Paris (hiver, UTC+1)

test("heure du jour en heure de Paris", () => {
  assert.equal(chatDate(new Date("2026-12-16T08:12:00Z"), now), "09:12");
  assert.equal(listDate(new Date("2026-12-16T08:12:00Z"), now), "09:12");
});

test("veille au soir : le jour change à minuit à Paris, pas en UTC", () => {
  // 23:30 UTC le 15 = 00:30 le 16 à Paris : c'est aujourd'hui
  assert.equal(chatDate(new Date("2026-12-15T23:30:00Z"), now), "00:30");
  // 21:27 UTC le 15 = 22:27 le 15 à Paris : hier
  assert.equal(chatDate(new Date("2026-12-15T21:27:00Z"), now), "hier 22:27");
  assert.equal(dayLabel(new Date("2026-12-15T21:27:00Z"), now), "Hier");
});

test("heure d'été (UTC+2)", () => {
  const summer = new Date("2026-07-01T10:00:00Z");
  assert.equal(chatDate(new Date("2026-07-01T06:05:00Z"), summer), "08:05");
});

test("autres jours et autres années", () => {
  assert.equal(listDate(new Date("2026-12-02T10:00:00Z"), now), "02/12");
  assert.equal(listDate(new Date("2025-05-13T10:00:00Z"), now), "13/05/2025");
});
