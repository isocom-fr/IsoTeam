/**
 * Lecture minimale d'un fichier iCalendar (RFC 5545) pour les abonnements ICS de l'agenda (lot C5).
 * Pur : sans réseau ni base, testé par `npm test`.
 * Gère : VEVENT, DTSTART / DTEND / DURATION (date seule, UTC « Z », heure locale avec TZID, heure flottante = Paris),
 * SUMMARY, LOCATION, URL, STATUS:CANCELLED, RRULE simple (DAILY, WEEKLY avec BYDAY, MONTHLY, YEARLY ; INTERVAL,
 * COUNT, UNTIL), EXDATE, RECURRENCE-ID (occurrence modifiée qui remplace l'occurrence d'origine).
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

/** Décalage (ms) du fuseau `tz` à l'instant `utc` ; fuseau inconnu = Paris. */
function tzOffset(utc: number, tz: string) {
  let f: Intl.DateTimeFormat;
  try {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return tzOffset(utc, PARIS);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(utc)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return asUtc - utc;
}

/** Heure locale (champs) dans le fuseau `tz` → instant UTC (deux passes pour les changements d'heure). */
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const first = guess - tzOffset(guess, tz);
  return guess - tzOffset(first, tz);
}

/** Valeur DATE ou DATE-TIME → { iso, allDay }. Les TZID Windows ou inconnus retombent sur Paris. */
export function parseIcsDate(value: string, params: Record<string, string> = {}): { iso: string; allDay: boolean } | null {
  const v = value.trim();
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (h === undefined || params.VALUE === "DATE") return { iso: new Date(zonedToUtc(+y, +mo, +d, 0, 0, 0, PARIS)).toISOString(), allDay: true };
  if (z) return { iso: new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +(s ?? 0))).toISOString(), allDay: false };
  const tz = params.TZID && /^[A-Za-z_]+\/[A-Za-z_\-/]+$/.test(params.TZID) ? params.TZID : PARIS;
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
  return out;
}

function toEvent(props: Record<string, Prop[]>): IcsEvent | null {
  const one = (n: string) => props[n]?.[0];
  if (one("STATUS")?.value.trim().toUpperCase() === "CANCELLED") return null;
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
  const exdates = (props.EXDATE ?? []).flatMap((p) => p.value.split(",").map((v) => parseIcsDate(v, p.params)?.iso).filter((x): x is string => !!x));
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
  };
}

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** Champs de date en heure de Paris (les récurrences se calculent en heure locale, pour garder l'heure malgré l'heure d'été). */
function parisParts(ms: number) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: PARIS, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short" })
      .formatToParts(new Date(ms))
      .map((x) => [x.type, x.value]),
  );
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second, wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) };
}

export type Occurrence = { uid: string; title: string; start: Date; end: Date; allDay: boolean; location: string | null; url: string | null };

/**
 * Occurrences comprises dans [from, to[ : événements simples et séries RRULE développées
 * (au plus 1 000 occurrences par série, pour borner le calcul).
 */
export function expandIcs(events: IcsEvent[], from: Date, to: Date): Occurrence[] {
  const out: Occurrence[] = [];
  const overrides = new Map<string, IcsEvent>();
  for (const e of events) if (e.recurrenceId) overrides.set(`${e.uid}|${e.recurrenceId}`, e);
  const push = (e: IcsEvent, s: number, f: number) => {
    if (s < to.getTime() && f > from.getTime()) out.push({ uid: `${e.uid}:${s}`, title: e.title, start: new Date(s), end: new Date(f), allDay: e.allDay, location: e.location, url: e.url });
  };
  for (const e of events) {
    if (e.recurrenceId) {
      push(e, Date.parse(e.start), Date.parse(e.end));
      continue;
    }
    const s0 = Date.parse(e.start);
    const len = Date.parse(e.end) - s0;
    if (!e.rrule) {
      push(e, s0, s0 + len);
      continue;
    }
    const r = Object.fromEntries(e.rrule.split(";").map((kv) => kv.split("=") as [string, string]).map(([k, v]) => [k.toUpperCase(), v]));
    const freq = r.FREQ;
    if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(freq)) {
      push(e, s0, s0 + len);
      continue;
    }
    const interval = Math.max(1, Number(r.INTERVAL) || 1);
    const count = r.COUNT ? Number(r.COUNT) : Infinity;
    // UNTIL en date seule (AAAAMMJJ) : le jour entier est inclus (RFC 5545), donc jusqu'à la fin de ce jour.
    const untilDate = r.UNTIL ? parseIcsDate(r.UNTIL) : null;
    const until = untilDate ? Date.parse(untilDate.iso) + (untilDate.allDay ? 86400_000 - 1 : 0) : Infinity;
    const byDay = freq === "WEEKLY" && r.BYDAY ? r.BYDAY.split(",").map((d) => DAYS.indexOf(d.slice(-2))).filter((d) => d >= 0) : null;
    const ex = new Set(e.exdates.map((x) => Date.parse(x)));
    const base = parisParts(s0);
    const at = (y: number, mo: number, d: number) => zonedToUtc(y, mo, d, base.h, base.mi, base.s, PARIS);
    let n = 0;
    const emit = (ms: number) => {
      if (ms < s0 || ms > until || n >= count) return false;
      n++;
      if (!ex.has(ms) && !overrides.has(`${e.uid}|${new Date(ms).toISOString()}`)) push(e, ms, ms + len);
      return true;
    };
    // Série sans COUNT commencée il y a longtemps : on saute directement près de la période affichée.
    const period = (freq === "DAILY" ? 1 : 7) * interval * 86400_000;
    const skip = count === Infinity && (freq === "DAILY" || freq === "WEEKLY") ? Math.max(0, Math.floor((from.getTime() - s0 - len) / period) - 1) : 0;
    for (let i = skip; i < skip + 1000 && n < count; i++) {
      let stop = false;
      if (freq === "DAILY") {
        const ms = at(base.y, base.mo, base.d + i * interval);
        if (ms > until || ms >= to.getTime()) break;
        emit(ms);
      } else if (freq === "WEEKLY") {
        const monday = base.d - ((base.wd + 6) % 7) + i * 7 * interval;
        const days = (byDay ?? [base.wd]).map((wd) => (wd + 6) % 7).sort((a, b) => a - b);
        for (const off of days) {
          const ms = at(base.y, base.mo, monday + off);
          if (ms > until || ms >= to.getTime()) {
            stop = true;
            break;
          }
          emit(ms);
        }
      } else if (freq === "MONTHLY") {
        const mo = base.mo + i * interval;
        const probe = new Date(Date.UTC(base.y, mo - 1, base.d));
        if (probe.getUTCDate() !== base.d) continue; // le 31 n'existe pas ce mois-ci
        const ms = at(base.y, mo, base.d);
        if (ms > until || ms >= to.getTime()) break;
        emit(ms);
      } else {
        const y = base.y + i * interval;
        const probe = new Date(Date.UTC(y, base.mo - 1, base.d));
        if (probe.getUTCMonth() !== base.mo - 1) continue; // 29 février
        const ms = at(y, base.mo, base.d);
        if (ms > until || ms >= to.getTime()) break;
        emit(ms);
      }
      if (stop) break;
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}
