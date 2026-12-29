// Corrections de l'audit du 28/12/2026, deuxième partie. Lancer : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { expandIcs, parseIcs } from "../src/lib/ics";
import { clockMinutes, isHoliday, layoutDay, nextWorkday, pickNext, whenText } from "../src/lib/agenda";
import { parseCsv } from "../src/lib/csv";
import { htmlToText, sanitizeRich } from "../src/lib/rich";
import { splitPost } from "../src/lib/mcp/split-post";

const cal = (...events: string[][]) => ["BEGIN:VCALENDAR", ...events.flatMap((e) => ["BEGIN:VEVENT", ...e, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");
const days = (lines: string[], from: string, to: string) => expandIcs(parseIcs(cal(["UID:u", ...lines])), new Date(from), new Date(to)).map((o) => o.start.toISOString().slice(0, 16));

test("ics : dernier vendredi, deuxième mardi, 31 du mois, 29 février", () => {
  assert.deepEqual(days(["DTSTART:20260130T100000Z", "RRULE:FREQ=MONTHLY;BYDAY=-1FR"], "2026-06-01", "2026-08-01"), ["2026-06-26T10:00", "2026-07-31T10:00"]);
  assert.deepEqual(days(["DTSTART:20260113T100000Z", "RRULE:FREQ=MONTHLY;BYDAY=2TU"], "2026-02-01", "2026-04-01"), ["2026-02-10T10:00", "2026-03-10T10:00"]);
  assert.deepEqual(days(["DTSTART:20260131T100000Z", "RRULE:FREQ=MONTHLY"], "2026-02-01", "2026-05-01"), ["2026-03-31T10:00"]);
  assert.deepEqual(days(["DTSTART:20240229T100000Z", "RRULE:FREQ=YEARLY"], "2025-01-01", "2029-01-01"), ["2028-02-29T10:00"]);
});

test("ics : dernier jour ouvré (BYSETPOS), COUNT compté depuis le début", () => {
  assert.deepEqual(days(["DTSTART:20260130T100000Z", "RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1"], "2026-05-01", "2026-07-01"), ["2026-05-29T10:00", "2026-06-30T10:00"]);
  assert.equal(days(["DTSTART:20260101T100000Z", "RRULE:FREQ=DAILY;COUNT=40"], "2026-02-01", "2026-03-01").length, 9);
});

test("ics : série dans un autre fuseau, garde son heure locale", () => {
  // 9 h à New York : 15 h à Paris, sauf entre les deux changements d'heure (14 h).
  const out = days(["DTSTART;TZID=America/New_York:20260302T090000", "RRULE:FREQ=WEEKLY"], "2026-03-01", "2026-04-07");
  assert.deepEqual(out, ["2026-03-02T14:00", "2026-03-09T13:00", "2026-03-16T13:00", "2026-03-23T13:00", "2026-03-30T13:00", "2026-04-06T13:00"]);
});

test("ics : occurrence annulée, date ajoutée, journée entière au changement d'heure", () => {
  const text = cal(["UID:s", "DTSTART:20260601T100000Z", "RRULE:FREQ=DAILY;COUNT=3"], ["UID:s", "RECURRENCE-ID:20260602T100000Z", "DTSTART:20260602T100000Z", "STATUS:CANCELLED"]);
  assert.equal(expandIcs(parseIcs(text), new Date("2026-05-01"), new Date("2026-07-01")).length, 2);
  assert.equal(days(["DTSTART:20260601T100000Z", "RDATE:20260605T100000Z,20260609T100000Z"], "2026-05-01", "2026-07-01").length, 3);
  const [o] = expandIcs(parseIcs(cal(["UID:j", "DTSTART;VALUE=DATE:20270321", "RRULE:FREQ=WEEKLY"])), new Date("2027-03-27T23:00:00Z"), new Date("2027-04-01"));
  assert.equal(o.end.toISOString(), "2027-03-28T22:00:00.000Z"); // minuit à Paris, pas 1 h du matin
});

test("ics : fichier démesuré, calcul borné", () => {
  const many = cal(...Array.from({ length: 3000 }, (_, i) => [`UID:${i}`, "DTSTART:20200101T100000Z", "RRULE:FREQ=DAILY;COUNT=9000"]), ["UID:p", "DTSTART:20200101T100000Z", "RRULE:FREQ=DAILY;INTERVAL=999999999"]);
  const t = performance.now();
  expandIcs(parseIcs(many), new Date("2026-12-01"), new Date("2027-01-10"));
  assert.ok(performance.now() - t < 5000);
});

test("agenda : heures lues à l'horloge de Paris les jours de changement d'heure", () => {
  assert.equal(clockMinutes(new Date("2027-03-28T12:00:00Z")), 14 * 60);
  const [p] = layoutDay([{ id: "a", start: new Date("2027-10-31T13:00:00Z"), end: new Date("2027-10-31T14:00:00Z") }], "2027-10-31");
  assert.equal(p.top, 14 * 60);
  assert.equal(p.height, 60);
});

test("agenda : jours fériés et jour ouvré suivant", () => {
  for (const d of ["2027-01-01", "2027-03-29", "2027-05-06", "2027-05-17", "2027-07-14"]) assert.ok(isHoliday(d), d);
  assert.equal(nextWorkday("2026-12-31"), "2027-01-04");
  assert.equal(nextWorkday("2027-03-26"), "2027-03-30");
});

test("agenda : un salon de trois jours ne masque pas la réunion en cours", () => {
  const e = (id: string, start: string, end: string) => ({ id, start: new Date(start), end: new Date(end), allDay: false });
  const salon = e("salon", "2026-12-28T08:00:00Z", "2026-12-30T17:00:00Z");
  const point = e("point", "2026-12-29T09:00:00Z", "2026-12-29T10:00:00Z");
  assert.equal(pickNext([salon, point], new Date("2026-12-29T09:30:00Z"))?.id, "point");
  assert.equal(pickNext([salon, point], new Date("2026-12-29T08:30:00Z"))?.id, "point");
  assert.match(whenText(salon), /28 décembre.*30 décembre/);
});

test("fichiers : aperçu CSV d'Excel en français", () => {
  assert.deepEqual(parseCsv('\uFEFFRéf;Libellé;Prix\r\nA1;"Badge ; rond";1,20\r\n', 10), [["Réf", "Libellé", "Prix"], ["A1", "Badge ; rond", "1,20"]]);
  assert.deepEqual(parseCsv("a,b\n1,2", 1), [["a", "b"]]);
});

test("messages : milliers d'espaces ou de paragraphes vides sans blocage", () => {
  const t = performance.now();
  assert.equal(sanitizeRich(`<p>a</p>${"<p></p>".repeat(3000)}`), "<p>a</p>");
  assert.equal(htmlToText(`<p>a${" ".repeat(39000)}b</p>`).length, 39002);
  assert.ok(performance.now() - t < 1000);
});

test("agents IA : objet et texte d'une publication proposée", () => {
  assert.deepEqual(splitPost("Objet\n\nTexte"), { subject: "Objet", text: "Texte" });
  assert.equal(splitPost("x".repeat(300)).text.length, 300);
});
