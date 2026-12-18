import { test } from "node:test";
import assert from "node:assert/strict";
import { absenceLabel, covers, daysBetween, isAway, isDayString, validateAbsence } from "../src/lib/absence-rules";

const today = "2026-12-17";

test("absences : validation des saisies", () => {
  assert.equal(validateAbsence({ kind: "conges", startDay: "2026-12-21", endDay: "2027-01-02" }, today), null);
  assert.match(validateAbsence({ kind: "vacances", startDay: "2026-12-21", endDay: "2026-12-22" }, today)!, /type/);
  assert.match(validateAbsence({ kind: "conges", startDay: "2026-02-30", endDay: "2026-03-02" }, today)!, /invalides/);
  assert.match(validateAbsence({ kind: "conges", startDay: "2026-12-22", endDay: "2026-12-21" }, today)!, /après/);
  assert.match(validateAbsence({ kind: "conges", startDay: "2026-12-01", endDay: "2026-12-10" }, today)!, /passée/);
  assert.match(validateAbsence({ kind: "conges", startDay: "2026-12-20", endDay: "2028-01-01" }, today)!, /un an/);
  // Une absence commencée hier et qui continue reste modifiable.
  assert.equal(validateAbsence({ kind: "formation", startDay: "2026-12-16", endDay: "2026-12-18" }, today), null);
});

test("absences : jours, chevauchement, libellés", () => {
  assert.equal(isDayString("2026-12-31"), true);
  assert.equal(isDayString("2026-13-01"), false);
  assert.equal(daysBetween("2026-12-31", "2027-01-02"), 2);
  assert.equal(covers({ startDay: "2026-12-16", endDay: "2026-12-18" }, today), true);
  assert.equal(covers({ startDay: "2026-12-18", endDay: "2026-12-20" }, today), false);
  assert.equal(isAway("teletravail"), false);
  assert.equal(isAway("conges"), true);
  assert.equal(absenceLabel({ kind: "conges", startDay: "2026-12-16", endDay: "2027-01-02" }, today), "Congés jusqu’au sam. 2 janv.");
  assert.equal(absenceLabel({ kind: "formation", startDay: "2026-12-17", endDay: "2026-12-17" }, today), "Formation aujourd’hui");
  assert.equal(absenceLabel({ kind: "teletravail", startDay: "2026-12-21", endDay: "2026-12-21" }, today), "Télétravail le lun. 21 déc.");
});

test("absences : saisie et suppression pour une autre personne réservées aux administrateurs", async () => {
  const { readFileSync } = await import("node:fs");
  const s = readFileSync(new URL("../src/lib/absence-actions.ts", import.meta.url), "utf8");
  assert.match(s, /if \(forId !== user\.id\) \{\s*if \(user\.role !== "ADMIN"\)/);
  assert.match(s, /a\.userId !== user\.id && user\.role !== "ADMIN"/);
  assert.match(s, /validateAbsence\(input, parisDay\(\)\)/);
});

test("absences : motif « Autre » et plage horaire sur une journée (lot F)", async () => {
  const { coversTime, kindLabel } = await import("../src/lib/absence-rules");
  assert.match(validateAbsence({ kind: "autre", startDay: "2026-12-18", endDay: "2026-12-18", reason: " " }, today)!, /motif/);
  assert.equal(validateAbsence({ kind: "autre", startDay: "2026-12-18", endDay: "2026-12-18", reason: "Rendez-vous médical" }, today), null);
  assert.equal(validateAbsence({ kind: "absent", startDay: "2026-12-18", endDay: "2026-12-18", startTime: "14:00", endTime: "16:30" }, today), null);
  assert.match(validateAbsence({ kind: "absent", startDay: "2026-12-18", endDay: "2026-12-19", startTime: "14:00", endTime: "16:00" }, today)!, /seule journée/);
  assert.match(validateAbsence({ kind: "absent", startDay: "2026-12-18", endDay: "2026-12-18", startTime: "14:00", endTime: "" }, today)!, /heure de fin/);
  assert.match(validateAbsence({ kind: "absent", startDay: "2026-12-18", endDay: "2026-12-18", startTime: "16:00", endTime: "14:00" }, today)!, /après/);
  assert.equal(kindLabel({ kind: "autre", reason: "Rendez-vous médical" }), "Rendez-vous médical");
  assert.equal(absenceLabel({ kind: "absent", startDay: today, endDay: today, startTime: "14:00", endTime: "16:30" }, today), "Absent aujourd’hui de 14 h à 16 h 30");
  assert.equal(absenceLabel({ kind: "autre", reason: "Dentiste", startDay: "2026-12-21", endDay: "2026-12-21", startTime: "09:00", endTime: "10:00" }, today), "Dentiste le lun. 21 déc. de 9 h à 10 h");
  assert.equal(coversTime({ startTime: "14:00", endTime: "16:00" }, "15:10"), true);
  assert.equal(coversTime({ startTime: "14:00", endTime: "16:00" }, "16:00"), false);
  assert.equal(coversTime({}, "08:00"), true);
});
