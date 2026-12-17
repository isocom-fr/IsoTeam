import { test } from "node:test";
import assert from "node:assert/strict";
import { dedupeEvents } from "../src/lib/agenda";

test("dedupeEvents : même événement dans plusieurs agendas affiché une fois", () => {
  const s = new Date("2026-12-18T10:30:00Z");
  const e = new Date("2026-12-18T12:00:00Z");
  const ev = (calendarId: string, extra: Partial<{ title: string; meetUrl: string | null; canRespond: boolean; start: Date }> = {}) => ({ calendarId, title: "Commission Collaborateur #1", start: s, end: e, allDay: false, meetUrl: null as string | null, ...extra });
  const out = dedupeEvents([
    ev("perso"),
    ev("cjd", { title: "  commission   collaborateur #1 ", meetUrl: "https://meet.google.com/abc" }),
    ev("partage", { canRespond: true }),
    ev("perso", { start: new Date("2026-12-18T11:00:00Z") }),
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].calendarId, "partage"); // copie où l'on peut répondre
  assert.equal(out[0].meetUrl, "https://meet.google.com/abc"); // lien Meet repris
});

test("nextWorkday : lendemain en semaine, lundi après vendredi, samedi et dimanche", async () => {
  const { nextWorkday } = await import("../src/lib/agenda");
  assert.equal(nextWorkday("2026-12-17"), "2026-12-18"); // jeudi → vendredi
  assert.equal(nextWorkday("2026-12-18"), "2026-12-21"); // vendredi → lundi
  assert.equal(nextWorkday("2026-12-19"), "2026-12-21"); // samedi → lundi
  assert.equal(nextWorkday("2026-12-20"), "2026-12-21"); // dimanche → lundi
});
