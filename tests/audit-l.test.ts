import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { errorOf, readJson } from "../src/lib/read-json";

// Lot L (second audit React / Next.js du 23/12/2026).

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}
const read = (p: string) => readFileSync(p, "utf8");

test("session : personne ne lit auth() en direct, tout passe par currentAccount (numéro de version contrôlé)", () => {
  // auth.ts définit auth() ; session.ts l'utilise dans currentAccount ; la page d'accueil publique n'affiche qu'un bouton.
  const allowed = new Set(["src/auth.ts", "src/lib/session.ts", "src/app/page.tsx"]);
  const offenders = files("src").filter((f) => !allowed.has(f) && /\bawait auth\(\)/.test(read(f)));
  assert.deepEqual(offenders, []);
  // Le contrôle de version est dans currentAccount, sur le compte déjà lu.
  assert.match(read("src/lib/session.ts"), /sessionVersion !== \(session\.sv \?\? 0\)/);
});

test("paquets client : TipTap et le catalogue d'émojis restent hors des modules partagés", () => {
  // chat.tsx est chargé par la liste des conversations ; people-picker.tsx par l'administration.
  for (const f of ["src/components/client/chat.tsx", "src/components/client/people-picker.tsx"]) {
    assert.doesNotMatch(read(f), /from "@\/components\/client\/rich-editor"/, f);
  }
  // Le catalogue n'est chargé qu'à la première suggestion « :xx ».
  const editor = read("src/components/client/rich-editor.tsx");
  assert.doesNotMatch(editor, /^import [^\n]*"@\/lib\/emoji-(codes|data|search)"/m);
  assert.match(editor, /import\("@\/lib\/emoji-codes"\)/);
});

test("readJson et errorOf : type explicite, repli sur erreur ou corps illisible", async () => {
  const ok = new Response(JSON.stringify({ items: [1, 2] }), { status: 200 });
  assert.deepEqual(await readJson<{ items: number[] }>(ok, { items: [] }), { items: [1, 2] });
  assert.deepEqual(await readJson(new Response("pas du JSON", { status: 200 }), { items: [] }), { items: [] });
  assert.deepEqual(await readJson(new Response("{}", { status: 500 }), { items: [] }), { items: [] });
  assert.equal(await errorOf(new Response(JSON.stringify({ error: "Fichier trop lourd." }), { status: 413 }), "Repli"), "Fichier trop lourd.");
  assert.equal(await errorOf(new Response(JSON.stringify({ error: { code: 1 } }), { status: 400 }), "Repli"), "Repli");
  assert.equal(await errorOf(new Response("<html>", { status: 502 }), "Repli"), "Repli");
});
