/**
 * Lecture minimale d'un fichier iCalendar (RFC 5545) pour les abonnements ICS de l'agenda (lot C5).
 * Pur : sans réseau ni base, testé par `npm test`.
 * Gère : VEVENT, DTSTART / DTEND / DURATION (date seule, UTC « Z », heure locale avec TZID, heure flottante = Paris),
 * SUMMARY, LOCATION, URL, STATUS:CANCELLED (série, ou occurrence seule), EXDATE, RDATE, RECURRENCE-ID (occurrence
 * modifiée qui remplace l'occurrence d'origine) et les répétitions RRULE par jour, semaine, mois ou année
 * (INTERVAL, COUNT, UNTIL, WKST, BYDAY avec rang, BYMONTHDAY, BYMONTH, BYYEARDAY, BYWEEKNO, BYSETPOS).
 * Le calcul se fait sur des numéros de jour : seules les occurrences de la période affichée sont converties en
 * heure réelle, et le travail total est borné, quel que soit le fichier reçu (audit du 28/12/2026).
 */

export type IcsEvent = {
  uid: string;
  title: string;
  /** ISO 8601 (UTC) ; pour une journée entière : minuit à Paris du jour de début */
  start: string;
  end: string;
  allDay: boolean;
  location: string | null;
  url: string | null;
  rrule: string | null;
  exdates: string[];
  /** Occurrence modifiée d'une série : début d'origine (ISO) */
  recurrenceId: string | null;
  /** Fuseau de l'heure de début (Paris si absent) : une série garde son heure locale d'origine */
  tz?: string;
  /** Dates ajoutées à la série (RDATE, ISO) */
  rdates?: string[];
};

const PARIS = "Europe/Paris";

/** Lignes repliées (RFC 5545 §3.1) : une ligne qui commence par une espace ou une tabulation continue la précédente. */
function unfold(text: string) {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

function unescape(v: string) {
  return v.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1").trim();
}

type Prop = { name: string; params: Record<string, string>; value: string };

function parseLine(line: string): Prop | null {
  // NOM;PARAM=val;PARAM="v:al":valeur : le premier « : » hors guillemets sépare la valeur.
  let inQuote = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    else if (c === ":" && !inQuote) {
      colon = i;
      break;
    }
  }
  if (colon < 0) return null;
  const head = line.slice(0, colon).split(";");
  const params: Record<string, string> = {};
  for (const p of head.slice(1)) {
    const eq = p.indexOf("=");
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: head[0].toUpperCase(), params, value: line.slice(colon + 1) };
}

/** Un seul format par fuseau, gardé en mémoire : sa création coûte bien plus cher que son usage. */
const formats = new Map<string, Intl.DateTimeFormat>();

function formatOf(tz: string): Intl.DateTimeFormat {
  const hit = formats.get(tz);
  if (hit) return hit;
  let f: Intl.DateTimeFormat;
  try {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    f = formatOf(PARIS); // fuseau inconnu = Paris
  }
  if (formats.size < 500) formats.set(tz, f);
  return f;
}

/** Date et heure locales (champs) dans le fuseau `tz`. */
function localParts(ms: number, tz: string) {
  const p = Object.fromEntries(formatOf(tz).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}

/** Décalage (ms) du fuseau `tz` à l'instant `utc`. */
function tzOffset(utc: number, tz: string) {
  const p = localParts(utc, tz);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - utc;
}

/** Heure locale (champs) dans le fuseau `tz` → instant UTC (deux passes pour les changements d'heure). */
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const first = guess - tzOffset(guess, tz);
  return guess - tzOffset(first, tz);
}

/** Noms de fuseau d'Outlook et d'Exchange les plus courants ; les autres noms inconnus retombent sur Paris. */
const WINDOWS_ZONES: Record<string, string> = {
  utc: "UTC",
  gmt: "UTC",
  "etc/utc": "UTC",
  "gmt standard time": "Europe/London",
  "greenwich standard time": "UTC",
  "gtb standard time": "Europe/Bucharest",
  "fle standard time": "Europe/Helsinki",
  "eastern standard time": "America/New_York",
  "central standard time": "America/Chicago",
  "mountain standard time": "America/Denver",
  "pacific standard time": "America/Los_Angeles",
  "china standard time": "Asia/Shanghai",
  "tokyo standard time": "Asia/Tokyo",
  "india standard time": "Asia/Kolkata",
};

function zoneOf(tzid: string | undefined) {
  if (!tzid) return PARIS;
  return WINDOWS_ZONES[tzid.toLowerCase()] ?? (/^[A-Za-z_]+\/[A-Za-z_\-/]+$/.test(tzid) ? tzid : PARIS);
}

/** Valeur DATE ou DATE-TIME → { iso, allDay }. Les TZID Windows ou inconnus retombent sur Paris. */
export function parseIcsDate(value: string, params: Record<string, string> = {}): { iso: string; allDay: boolean } | null {
  const v = value.trim();
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (h === undefined || params.VALUE === "DATE") return { iso: new Date(zonedToUtc(+y, +mo, +d, 0, 0, 0, PARIS)).toISOString(), allDay: true };
  if (z) return { iso: new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +(s ?? 0))).toISOString(), allDay: false };
  const tz = zoneOf(params.TZID);
  return { iso: new Date(zonedToUtc(+y, +mo, +d, +h, +mi, +(s ?? 0), tz)).toISOString(), allDay: false };
}

/** DURATION (P1D, PT1H30M, P1W…) en ms. */
function parseDuration(v: string) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m) return null;
  const [, sign, w, d, h, mi, s] = m;
  const ms = ((+(w ?? 0) * 7 + +(d ?? 0)) * 86400 + +(h ?? 0) * 3600 + +(mi ?? 0) * 60 + +(s ?? 0)) * 1000;
  return sign === "-" ? -ms : ms;
}

const MAX_EVENTS = 5000;

/** Lit les événements d'un fichier ICS. Les événements annulés ou sans date valide sont ignorés. */
export function parseIcs(text: string): IcsEvent[] {
  const out: IcsEvent[] = [];
  const cancelled: { uid: string; at: string }[] = []; // occurrences annulées d'une série
  let cur: Record<string, Prop[]> | null = null;
  let depth = 0; // VALARM et autres blocs imbriqués dans un VEVENT
  for (const line of unfold(text)) {
    if (/^BEGIN:VEVENT$/i.test(line)) {
      cur = {};
      depth = 0;
      continue;
    }
    if (!cur) continue;
    if (/^BEGIN:/i.test(line)) {
      depth++;
      continue;
    }
    if (/^END:VEVENT$/i.test(line) && depth === 0) {
      const rid = cur["RECURRENCE-ID"]?.[0];
      const at = rid && isCancelled(cur) ? parseIcsDate(rid.value, rid.params)?.iso : null;
      if (at) cancelled.push({ uid: cur.UID?.[0]?.value.trim() ?? "", at });
      const ev = toEvent(cur);
      if (ev) out.push(ev);
      cur = null;
      if (out.length >= MAX_EVENTS) break;
      continue;
    }
    if (/^END:/i.test(line)) {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth > 0) continue;
    const p = parseLine(line);
    if (p) (cur[p.name] ??= []).push(p);
  }
  if (cancelled.length) {
    const series = new Map(out.filter((e) => !e.recurrenceId).map((e) => [e.uid, e]));
    for (const c of cancelled) series.get(c.uid)?.exdates.push(c.at);
  }
  return out;
}

const isCancelled = (props: Record<string, Prop[]>) => props.STATUS?.[0]?.value.trim().toUpperCase() === "CANCELLED";

function toEvent(props: Record<string, Prop[]>): IcsEvent | null {
  const one = (n: string) => props[n]?.[0];
  if (isCancelled(props)) return null;
  const ds = one("DTSTART");
  const start = ds && parseIcsDate(ds.value, ds.params);
  if (!start) return null;
  const de = one("DTEND");
  let end = de ? parseIcsDate(de.value, de.params)?.iso ?? null : null;
  if (!end) {
    const dur = one("DURATION") && parseDuration(one("DURATION")!.value);
    end = new Date(new Date(start.iso).getTime() + (dur ?? (start.allDay ? 86400_000 : 0))).toISOString();
  }
  if (new Date(end).getTime() < new Date(start.iso).getTime()) end = start.iso;
  // Une période (« début/fin ») dans RDATE : seul le début compte.
  const dates = (name: string) => (props[name] ?? []).flatMap((p) => p.value.split(",").map((v) => parseIcsDate(v.split("/")[0], p.params)?.iso).filter((x): x is string => !!x)).slice(0, 2000);
  const exdates = dates("EXDATE");
  const rdates = dates("RDATE");
  const tz = start.allDay || /Z\s*$/.test(ds!.value) ? (start.allDay ? PARIS : "UTC") : zoneOf(ds!.params.TZID);
  const rid = one("RECURRENCE-ID");
  const url = one("URL")?.value.trim() ?? null;
  return {
    uid: one("UID")?.value.trim() || `${start.iso}:${one("SUMMARY")?.value ?? ""}`,
    title: unescape(one("SUMMARY")?.value ?? "") || "(Sans titre)",
    start: start.iso,
    end,
    allDay: start.allDay,
    location: one("LOCATION") ? unescape(one("LOCATION")!.value) || null : null,
    url: url && /^https:\/\//i.test(url) ? url : null,
    rrule: one("RRULE")?.value.trim() ?? null,
    exdates,
    recurrenceId: rid ? parseIcsDate(rid.value, rid.params)?.iso ?? null : null,
    ...(tz !== PARIS ? { tz } : {}),
    ...(rdates.length ? { rdates } : {}),
  };
}

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const DAY_MS = 86400_000;

/* ---------- Répétitions, en numéros de jour (jours écoulés depuis le 1/1/1970) ---------- */

const dayNo = (y: number, mo: number, d: number) => Date.UTC(y, mo - 1, d) / DAY_MS;
const weekday = (n: number) => (((n + 4) % 7) + 7) % 7; // 0 = dimanche
const ymd = (n: number) => {
  const d = new Date(n * DAY_MS);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate() };
};
const monthLength = (y: number, mo: number) => new Date(Date.UTC(y, mo, 0)).getUTCDate();

type Freq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
type Rule = {
  freq: Freq;
  interval: number;
  count: number;
  until: number;
  wkst: number;
  byDay: { rank: number; wd: number }[] | null;
  byMonthDay: number[] | null;
  byMonth: number[] | null;
  byYearDay: number[] | null;
  byWeekNo: number[] | null;
  bySetPos: number[] | null;
};

const intList = (v: string | undefined, max: number) => {
  if (!v) return null;
  const list = v.split(",").map(Number).filter((n) => Number.isInteger(n) && n !== 0 && Math.abs(n) <= max);
  return list.length ? list : null;
};

/** null : répétition non gérée (à l'heure, à la minute…) ; l'événement est alors affiché une seule fois. */
export function parseRule(text: string): Rule | null {
  const r = Object.fromEntries(text.toUpperCase().split(";").map((kv) => kv.split("=")).filter((kv) => kv.length === 2).map(([k, v]) => [k.trim(), v.trim()]));
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(r.FREQ)) return null;
  if (r.BYHOUR || r.BYMINUTE || r.BYSECOND) return null;
  // UNTIL en date seule (AAAAMMJJ) : le jour entier est inclus (RFC 5545), donc jusqu'à la fin de ce jour.
  const until = r.UNTIL ? parseIcsDate(r.UNTIL) : null;
  const byDay = (r.BYDAY ?? "")
    .split(",")
    .map((d) => /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(d.trim()))
    .filter((m) => m !== null)
    .map((m) => ({ rank: Number(m[1] ?? 0), wd: DAYS.indexOf(m[2]) }));
  return {
    freq: r.FREQ as Freq,
    interval: Math.max(1, Math.floor(Number(r.INTERVAL) || 1)),
    count: r.COUNT ? Math.max(1, Math.floor(Number(r.COUNT) || 1)) : Infinity,
    until: until ? Date.parse(until.iso) + (until.allDay ? DAY_MS - 1 : 0) : Infinity,
    wkst: Math.max(0, r.WKST ? DAYS.indexOf(r.WKST) : 1),
    byDay: byDay.length ? byDay : null,
    byMonthDay: intList(r.BYMONTHDAY, 31),
    byMonth: intList(r.BYMONTH, 12),
    byYearDay: intList(r.BYYEARDAY, 366),
    byWeekNo: intList(r.BYWEEKNO, 53),
    bySetPos: intList(r.BYSETPOS, 366),
  };
}

const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);

/** Jours d'une période [a, b[ qui portent les jours de semaine demandés ; le rang (« 2MO », « -1FR ») se compte dans la période. */
function byWeekday(a: number, b: number, byDay: { rank: number; wd: number }[]) {
  const out: number[] = [];
  for (const { rank, wd } of byDay) {
    const all: number[] = [];
    for (let n = a + ((wd - weekday(a) + 7) % 7); n < b; n += 7) all.push(n);
    if (rank === 0) out.push(...all);
    else {
      const n = all[rank > 0 ? rank - 1 : all.length + rank];
      if (n !== undefined) out.push(n);
    }
  }
  return out;
}

/** Jours d'un mois retenus par la règle. */
function daysOfMonth(y: number, mo: number, r: Rule, fallback: number) {
  const first = dayNo(y, mo, 1);
  const len = monthLength(y, mo);
  if (r.byMonthDay) {
    const days = r.byMonthDay.map((d) => (d > 0 ? d : len + d + 1)).filter((d) => d >= 1 && d <= len).map((d) => first + d - 1);
    return r.byDay ? days.filter((n) => r.byDay!.some((b) => b.wd === weekday(n))) : days;
  }
  if (r.byDay) return byWeekday(first, first + len, r.byDay);
  return fallback <= len ? [first + fallback - 1] : []; // le 31 n'existe pas ce mois-ci
}

/** Première semaine de l'année (au moins 4 jours dans l'année, RFC 5545). */
function firstWeek(y: number, wkst: number) {
  const jan1 = dayNo(y, 1, 1);
  const start = jan1 - ((weekday(jan1) - wkst + 7) % 7);
  return jan1 - start <= 3 ? start : start + 7;
}

/** Jours produits par la i-ième période d'une série commencée le jour `d0`, triés et sans doublon. */
function periodDays(r: Rule, d0: number, i: number): number[] {
  const s = ymd(d0);
  let days: number[];
  if (r.freq === "DAILY") {
    const n = d0 + i * r.interval;
    const p = ymd(n);
    const len = monthLength(p.y, p.mo);
    days =
      (!r.byMonth || r.byMonth.includes(p.mo)) && (!r.byMonthDay || r.byMonthDay.some((d) => (d > 0 ? d : len + d + 1) === p.d)) && (!r.byDay || r.byDay.some((b) => b.wd === weekday(n))) ? [n] : [];
  } else if (r.freq === "WEEKLY") {
    const week = d0 - ((weekday(d0) - r.wkst + 7) % 7) + i * 7 * r.interval;
    const wds = r.byDay ? r.byDay.map((b) => b.wd) : [weekday(d0)];
    days = wds.map((wd) => week + ((wd - r.wkst + 7) % 7)).filter((n) => !r.byMonth || r.byMonth.includes(ymd(n).mo));
  } else if (r.freq === "MONTHLY") {
    const m = s.y * 12 + (s.mo - 1) + i * r.interval;
    const y = Math.floor(m / 12);
    const mo = (m % 12) + 1;
    days = !r.byMonth || r.byMonth.includes(mo) ? daysOfMonth(y, mo, r, s.d) : [];
  } else {
    const y = s.y + i * r.interval;
    const from = dayNo(y, 1, 1);
    const to = dayNo(y + 1, 1, 1);
    if (r.byWeekNo) {
      const w1 = firstWeek(y, r.wkst);
      const weeks = Math.round((firstWeek(y + 1, r.wkst) - w1) / 7);
      const wds = r.byDay ? r.byDay.map((b) => b.wd) : [weekday(d0)];
      days = r.byWeekNo
        .map((w) => (w > 0 ? w : weeks + w + 1))
        .filter((w) => w >= 1 && w <= weeks)
        .flatMap((w) => wds.map((wd) => w1 + (w - 1) * 7 + ((wd - r.wkst + 7) % 7)));
    } else if (r.byYearDay) {
      days = r.byYearDay.map((d) => (d > 0 ? from + d - 1 : to + d)).filter((n) => n >= from && n < to);
      if (r.byDay) days = days.filter((n) => r.byDay!.some((b) => b.wd === weekday(n)));
    } else if (r.byMonth || r.byMonthDay) {
      days = (r.byMonth ?? range(1, 13)).filter((mo) => mo > 0).flatMap((mo) => daysOfMonth(y, mo, r, s.d));
    } else if (r.byDay) {
      days = byWeekday(from, to, r.byDay);
    } else {
      days = s.d <= monthLength(y, s.mo) ? [dayNo(y, s.mo, s.d)] : []; // 29 février
    }
  }
  days = [...new Set(days)].sort((a, b) => a - b);
  if (r.bySetPos) {
    const all = days;
    days = [...new Set(r.bySetPos.map((p) => all[p > 0 ? p - 1 : all.length + p]).filter((n): n is number => n !== undefined))].sort((a, b) => a - b);
  }
  return days;
}

export type Occurrence = { uid: string; title: string; start: Date; end: Date; allDay: boolean; location: string | null; url: string | null };

/** Travail maximal par calendrier (en périodes examinées) : un fichier démesuré ne peut pas bloquer le serveur. */
const MAX_WORK = 150_000;
const MAX_OCCURRENCES = 5000;
const WORK: Record<Freq, number> = { DAILY: 1, WEEKLY: 2, MONTHLY: 6, YEARLY: 12 };

/** Occurrences comprises dans [from, to[ : événements simples et séries développées. */
export function expandIcs(events: IcsEvent[], from: Date, to: Date): Occurrence[] {
  const out: Occurrence[] = [];
  const replaced = new Set(events.filter((e) => e.recurrenceId).map((e) => `${e.uid}|${Date.parse(e.recurrenceId!)}`));
  const push = (e: IcsEvent, s: number, f: number) => {
    if (s < to.getTime() && f > from.getTime()) out.push({ uid: `${e.uid}:${s}`, title: e.title, start: new Date(s), end: new Date(f), allDay: e.allDay, location: e.location, url: e.url });
  };
  let work = 0;
  for (const e of events) {
    if (out.length >= MAX_OCCURRENCES) break;
    const s0 = Date.parse(e.start);
    const len = Date.parse(e.end) - s0;
    if (e.recurrenceId || (!e.rrule && !e.rdates?.length)) {
      push(e, s0, s0 + len);
      continue;
    }
    // Journées entières : durée en jours, pour que la fin tombe à minuit même un jour de changement d'heure.
    const span = Math.max(1, Math.round(len / DAY_MS));
    const tz = e.allDay ? PARIS : (e.tz ?? PARIS);
    const base = localParts(s0, tz);
    const d0 = dayNo(base.y, base.mo, base.d);
    const at = (n: number) => {
      const p = ymd(n);
      return zonedToUtc(p.y, p.mo, p.d, base.h, base.mi, base.s, tz);
    };
    const ex = new Set(e.exdates.map((x) => Date.parse(x)));
    const done = new Set<number>();
    const emit = (ms: number, end: number) => {
      if (done.has(ms) || ex.has(ms) || replaced.has(`${e.uid}|${ms}`)) return;
      done.add(ms);
      push(e, ms, end);
    };
    const emitDay = (n: number) => emit(at(n), e.allDay ? at(n + span) : at(n) + len);
    for (const x of e.rdates ?? []) {
      const ms = Date.parse(x);
      if (ms < to.getTime() && ms + len > from.getTime()) emit(ms, ms + len);
    }
    const rule = e.rrule ? parseRule(e.rrule) : null;
    if (!rule) {
      emit(s0, s0 + len);
      continue;
    }
    // Fenêtre en jours, avec une marge pour les fuseaux ; hors d'elle, un jour est compté mais pas converti.
    const lo = Math.floor((from.getTime() - Math.max(len, 0)) / DAY_MS) - 2;
    const hi = Math.ceil(to.getTime() / DAY_MS) + 2;
    const untilDay = rule.until === Infinity ? Infinity : Math.floor(rule.until / DAY_MS) + 2;
    // Sans COUNT, on saute directement près de la période affichée.
    const size = { DAILY: 1, WEEKLY: 7, MONTHLY: 31, YEARLY: 366 }[rule.freq] * rule.interval;
    const skip = rule.count === Infinity ? Math.max(0, Math.floor((lo - d0) / size) - 1) : 0;
    let n = 0;
    for (let i = skip; n < rule.count && work < MAX_WORK; i++) {
      work += WORK[rule.freq];
      // Début de la période au plus tôt : au-delà de la fenêtre ou de la fin de série, plus rien à trouver.
      const earliest = d0 + i * { DAILY: 1, WEEKLY: 7, MONTHLY: 28, YEARLY: 365 }[rule.freq] * rule.interval - (rule.freq === "DAILY" ? 0 : rule.freq === "WEEKLY" ? 7 : rule.freq === "MONTHLY" ? 31 : 372);
      if (earliest > hi || earliest > untilDay) break;
      for (const day of periodDays(rule, d0, i)) {
        if (day < d0 || day > untilDay || n >= rule.count) continue;
        n++;
        if (day < lo || day > hi) continue;
        if (at(day) <= rule.until) emitDay(day);
      }
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}
