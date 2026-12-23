import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { errorText, isNextInternal, UserError } from "../src/lib/user-error";
import { sanitizeRich } from "../src/lib/rich";
import { isPushEndpointAllowed } from "../src/lib/push-endpoint";
import { remindTime } from "../src/lib/reminder-times";
import { parisDayStart } from "../src/lib/status";

// Lot K (audit du 23/12/2026).

test("erreurs : le message d'une UserError traverse la production (digest), les autres non", () => {
  const e = new UserError("Nommez un autre propriétaire avant de quitter l’équipe.");
  // Ce que reçoit le navigateur en production : message générique, digest conservé.
  const seen = Object.assign(new Error("An error occurred in the Server Components render. The specific message is omitted in production builds"), { digest: e.digest });
  assert.equal(errorText(seen), "Nommez un autre propriétaire avant de quitter l’équipe.");
  assert.equal(errorText(Object.assign(new Error("secret base de données"), { digest: "1234567" }), "Repli"), "Repli");
  assert.equal(errorText(new TypeError("Failed to fetch"), "Réseau"), "Réseau");
  assert.equal(errorText(new Error("Message du navigateur")), "Message du navigateur");
  assert.equal(errorText(null, "Repli"), "Repli");
  assert.ok(isNextInternal({ digest: "NEXT_REDIRECT;replace;/login;307;" }));
  assert.ok(!isNextInternal(e));
});

test("nettoyage HTML : scripts, attributs d'événement et liens javascript: retirés", () => {
  assert.equal(sanitizeRich(`<p onclick="x()">a<script>alert(1)</script></p>`), "<p>a</p>");
  assert.ok(!/javascript:/i.test(sanitizeRich(`<a href="javascript:alert(1)">l</a>`)));
  assert.equal(sanitizeRich(`<img src="x" onerror="alert(1)">`), "");
  assert.equal(sanitizeRich(`<iframe src="https://e"></iframe><svg><script>1</script></svg>`), "");
  assert.ok(!/url\(/i.test(sanitizeRich(`<p style="background:url(javascript:1)">s</p>`)));
  assert.match(sanitizeRich(`<a href="https://ex.fr">ok</a>`), /href="https:\/\/ex\.fr".*rel="noopener noreferrer nofollow"/);
});

test("notifications push : seuls les services connus sont appelés", () => {
  for (const ok of ["https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/Q", "https://wns2-par02p.notify.windows.com/w/?token=1"])
    assert.ok(isPushEndpointAllowed(ok), ok);
  for (const ko of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "https://169.254.169.254/", "https://evil.com/fcm.googleapis.com", "https://fcm.googleapis.com.evil.com/", "pas une adresse"])
    assert.ok(!isPushEndpointAllowed(ko), ko);
});

test("rappels : « Demain 9 h » juste un jour de changement d'heure", () => {
  assert.equal(remindTime("tomorrow", new Date("2026-03-28T19:00:00Z")).toISOString(), "2026-03-29T07:00:00.000Z"); // heure d'été
  assert.equal(remindTime("tomorrow", new Date("2026-10-24T19:00:00Z")).toISOString(), "2026-10-25T08:00:00.000Z"); // heure d'hiver
  assert.equal(remindTime("monday", new Date("2026-12-23T10:00:00Z")).toISOString(), "2026-12-28T08:00:00.000Z");
});

test("dates saisies « du / au » : minuit à Paris, pas en heure du serveur", () => {
  assert.equal(parisDayStart("2026-12-23")?.toISOString(), "2026-12-22T23:00:00.000Z");
  assert.equal(parisDayStart("2026-07-14", 1)?.toISOString(), "2026-07-14T22:00:00.000Z");
  assert.equal(parisDayStart("23/12/2026"), null);
});

// Contrôle fonction par fonction (les anciens tests cherchaient un mot dans le fichier entier).
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
function exportedFunctions(src: string) {
  const out: { name: string; body: string }[] = [];
  const re = /export async function (\w+)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let i = src.indexOf("{", src.indexOf(")", m.index));
    // corps : accolades équilibrées
    let depth = 0;
    const start = i;
    for (; i < src.length; i++) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}" && --depth === 0) break;
    }
    out.push({ name: m[1], body: src.slice(start, i + 1) });
  }
  return out;
}

test("canaux privés : chaque action de canal vérifie l'accès (fonction par fonction)", () => {
  const ACCESS = /channelOf\(|assertChannelAccess\(|canAccessChannel\(|channelVisibleWhere\(/;
  const EXEMPT = new Set(["reorderTeams"]); // ordre des équipes : aucun canal en jeu
  for (const f of exportedFunctions(read("src/lib/channel-actions.ts"))) {
    if (EXEMPT.has(f.name)) continue;
    assert.match(f.body, ACCESS, `channel-actions.ts : ${f.name} doit vérifier l'accès au canal privé`);
  }
});

test("canaux privés : chaque route d'API qui reçoit un canal vérifie l'accès", () => {
  const files: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (n === "route.ts") files.push(p);
    }
  };
  walk(new URL("../src/app/api", import.meta.url).pathname);
  const concerned = files.filter((p) => /channelId|channels\/\[id\]/.test(readFileSync(p, "utf8")) || p.includes("channels/[id]"));
  assert.ok(concerned.length >= 4);
  for (const p of concerned) assert.match(readFileSync(p, "utf8"), /canAccessChannel\(|assertChannelAccess\(|channelVisibleWhere\(/, `${p} doit vérifier l'accès au canal privé`);
});
