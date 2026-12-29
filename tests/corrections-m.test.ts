import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import nextConfig, { CSP_SOURCE } from "../next.config";
import { ownText } from "../src/lib/own-text";
import { batchTooHeavy } from "../src/lib/upload-size";
import { errorText, OUTDATED } from "../src/lib/user-error";
import { parisWallTime } from "../src/lib/status";

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = path.join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });
const read = (f: string) => readFileSync(f, "utf8");

test("SVG piégé : la politique globale ne vise pas les routes de fichiers, qui posent la leur", async () => {
  const rules = await nextConfig.headers!();
  const withCsp = rules.filter((r) => r.headers.some((h) => h.key === "Content-Security-Policy"));
  assert.deepEqual(withCsp.map((r) => r.source), [CSP_SOURCE]);
  const re = new RegExp(`^${CSP_SOURCE}$`);
  for (const p of ["/api/files/abc", "/api/taches/pieces-jointes/abc", "/api/logo"]) assert.equal(re.test(p), false, p);
  for (const p of ["/", "/accueil", "/api/upload", "/taches/b/x", "/oauth/autoriser"]) assert.equal(re.test(p), true, p);
  const src = read("src/lib/file-response.ts");
  assert.match(src, /RISKY = \/html\|xml\|svg\|javascript/);
  assert.match(src, /download"\) === "1" \|\| RISKY\.test\(mime\)/);
});

test("useTransition : toujours la version qui rattrape les erreurs", () => {
  const bad = files("src").filter((f) => /\.tsx?$/.test(f) && !f.endsWith("use-safe-transition.ts") && /import \{[^}]*\buseTransition\b[^}]*\} from "react"/.test(read(f)));
  assert.deepEqual(bad, []);
});

test("clés d'Activité : chaque préfixe produit est accepté par « marquer comme lu » et « supprimer »", () => {
  const re = new RegExp(/const ACTIVITY_KEY_RE = \/(.+)\/;/.exec(read("src/lib/actions.ts"))![1]);
  const prefixes = [...read("src/lib/activity.ts").matchAll(/key: `([a-z]+)-\$\{/g)].map((m) => m[1]);
  assert.ok(prefixes.length >= 9);
  for (const p of prefixes) assert.ok(re.test(`${p}-cmabcdef123456`), p);
});

test("texte écrit par l'auteur : citations retirées, y compris imbriquées", () => {
  assert.equal(ownText({ body: "x", html: "<blockquote><p>@canal ancien</p><blockquote><p>@équipe</p></blockquote></blockquote><p>D’accord</p>" }), "D’accord");
  assert.equal(ownText({ body: "@canal bonjour", html: null }), "@canal bonjour");
});

test("poids d'un envoi : refusé avant de partir au-delà de 30 Mo", () => {
  assert.equal(batchTooHeavy([{ size: 10e6 }, { size: 15e6 }]), null);
  assert.match(batchTooHeavy([{ size: 20e6 }, { size: 20e6 }])!, /30 Mo au plus/);
});

test("onglet ouvert avant une mise en ligne : message en français", () => {
  const e = new Error('Server Action "abc" was not found on the server.');
  e.name = "UnrecognizedActionError";
  assert.equal(errorText(e), OUTDATED);
});

test("heure de Paris juste autour des changements d'heure", () => {
  assert.equal(parisWallTime("2027-03-28", "01:30").toISOString(), "2027-03-28T00:30:00.000Z");
  assert.equal(parisWallTime("2027-03-28", "09:00").toISOString(), "2027-03-28T07:00:00.000Z");
  assert.equal(parisWallTime("2027-10-31", "09:00").toISOString(), "2027-10-31T08:00:00.000Z");
});
