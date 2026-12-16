// Lecture des abonnements ICS de l'agenda (lot C5). Lancer : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { expandIcs, parseIcs, parseIcsDate } from "../src/lib/ics";

const ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "UID:ascension",
  "DTSTART;VALUE=DATE:20250529",
  "DTEND;VALUE=DATE:20250530",
  "SUMMARY:Ascension",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:hebdo",
  "DTSTART;TZID=Europe/Paris:20261005T093000",
  "DTEND;TZID=Europe/Paris:20261005T100000",
  "RRULE:FREQ=WEEKLY;BYDAY=MO,TH",
  "EXDATE;TZID=Europe/Paris:20261029T093000",
  "SUMMARY:Point d\\, équipe",
  " (suite)",
  "BEGIN:VALARM",
  "SUMMARY:alarme",
  "END:VALARM",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:annule",
  "DTSTART:20261101T100000Z",
  "STATUS:CANCELLED",
  "SUMMARY:Annulé",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

test("ics : dates", () => {
  assert.deepEqual(parseIcsDate("20261216T090000Z"), { iso: "2026-12-16T09:00:00.000Z", allDay: false });
  assert.equal(parseIcsDate("20260715T100000", { TZID: "Europe/Paris" })?.iso, "2026-07-15T08:00:00.000Z");
  assert.equal(parseIcsDate("20261216T100000", { TZID: "Europe/Paris" })?.iso, "2026-12-16T09:00:00.000Z");
  assert.equal(parseIcsDate("20261216")?.iso, "2026-12-15T23:00:00.000Z");
});

test("ics : lecture, lignes repliées, annulation, alarme ignorée", () => {
  const ev = parseIcs(ICS);
  assert.equal(ev.length, 2);
  assert.equal(ev[1].title, "Point d, équipe(suite)");
  assert.equal(ev[0].allDay, true);
});

test("ics : récurrence hebdomadaire avec heure d'été et EXDATE", () => {
  const ev = parseIcs(ICS);
  const occ = expandIcs(ev, new Date("2026-10-20T00:00:00Z"), new Date("2026-11-03T00:00:00Z"));
  const hebdo = occ.filter((o) => o.title.startsWith("Point"));
  // 22/10 (été, 07:30 Z), 26/10 (hiver, 08:30 Z), 29/10 exclu, 2/11
  assert.deepEqual(hebdo.map((o) => o.start.toISOString()), ["2026-10-22T07:30:00.000Z", "2026-10-26T08:30:00.000Z", "2026-11-02T08:30:00.000Z"]);
});

test("ics : UNTIL en date seule inclut le dernier jour (RFC 5545)", () => {
  const ev = parseIcs(["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:u", "DTSTART;TZID=Europe/Paris:20261026T093000", "DTEND;TZID=Europe/Paris:20261026T100000", "RRULE:FREQ=DAILY;UNTIL=20261028", "SUMMARY:Quotidien", "END:VEVENT", "END:VCALENDAR"].join("\r\n"));
  const occ = expandIcs(ev, new Date("2026-10-25T00:00:00Z"), new Date("2026-11-05T00:00:00Z"));
  assert.equal(occ.length, 3);
});
