/**
 * Les pages principales s'affichent, servies par la version compilée (npm run build) sur une vraie base d'exemple.
 * La mise en page est commune à tous les écrans : une seule requête refusée par PostgreSQL les mettrait tous en erreur.
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { db } from "../../src/lib/db";
import { demoUsers, skip } from "./base-jetable";

const PORT = Number(process.env.PORT_ESSAI ?? 3199);
const base = `http://127.0.0.1:${PORT}`;

after(() => db.$disconnect());

test("les pages principales s'affichent sans erreur", { skip: skip || (existsSync(".next/BUILD_ID") ? false : "version non compilée (npm run build)") }, async (t) => {
  const camille = (await demoUsers()).find((u) => u.email === "camille@isoteams.dev")!;
  let log = "";
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"], {
    env: { ...process.env, NODE_ENV: "production", AUTH_URL: base, AUTH_TRUST_HOST: "true" },
  });
  for (const s of [server.stdout, server.stderr]) s.on("data", (d) => (log += d));
  t.after(() => server.kill());

  const cookies = new Map<string, string>();
  const call = async (path: string, init: RequestInit = {}) => {
    const res = await fetch(base + path, { redirect: "manual", ...init, headers: { ...init.headers, cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; ") } });
    for (const c of res.headers.getSetCookie()) cookies.set(c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1).split(";")[0]);
    return res;
  };
  for (let i = 0; ; i++) {
    const ok = await fetch(`${base}/api/sante`).then((r) => r.ok, () => false);
    if (ok) break;
    assert.ok(i < 60, `le serveur ne répond pas :\n${log}`);
    await new Promise((r) => setTimeout(r, 500));
  }

  const { csrfToken } = await (await call("/api/auth/csrf")).json();
  await call("/api/auth/callback/credentials", { method: "POST", body: new URLSearchParams({ csrfToken, email: camille.email, password: "isoteams-demo" }) });
  assert.ok([...cookies.keys()].some((k) => k.endsWith("session-token")), `connexion refusée :\n${log}`);

  const conv = await db.conversationMember.findFirstOrThrow({ where: { userId: camille.id, conversation: { messages: { some: {} } } } });
  const post = await db.message.findFirstOrThrow({
    where: { parentId: null, deletedAt: null, channel: { visibility: "standard", team: { memberships: { some: { userId: camille.id } } } } },
    include: { channel: { include: { team: true } } },
    orderBy: { createdAt: "desc" },
  });
  const pages = ["/accueil", "/conversations", `/conversations/${conv.conversationId}`, `/t/${post.channel.team.slug}/${post.channel.slug}`, "/suivies", "/activite", "/taches", "/agenda", "/absences", "/enregistres", "/brouillons", "/recherche?q=badges", "/compte", "/admin"];
  for (const p of pages) {
    const res = await call(p);
    const html = await res.text();
    assert.equal(res.status, 200, `${p} : ${res.status} ${res.headers.get("location") ?? ""}\n${log}`);
    // Une erreur pendant l'affichage n'empêche ni la réponse 200 ni la fin de la page : elle se lit dans le contenu et le journal.
    assert.ok(html.includes("</html>") && !/E\{\\"digest\\":\\"\d/.test(html) && !log.includes("⨯"), `${p} : page en erreur\n${log}`);
  }

  // Une page qui vient d'être rendue est à jour : mêmes empreintes que la surveillance, sinon elle se recalculerait sans fin.
  const html = await (await call(`/conversations/${conv.conversationId}`)).text();
  const live = await (await call(`/api/changements?portee=c:${conv.conversationId}`)).json();
  assert.ok(live.c && live.s && Array.isArray(live.ecrit) && typeof live.pause === "number", JSON.stringify(live));
  assert.ok(html.includes(live.c) && html.includes(live.s), "empreintes de la page différentes de celles de /api/changements");
  const badge = await call("/api/badge");
  assert.equal(badge.status, 200, log);
  assert.equal(typeof (await badge.json()).total, "number");
  assert.ok(!log.includes("⨯"), log);
});
