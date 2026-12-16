// Canal privé (lot C6) : règles et non-régression. Lancer : npm test
// 1) Règles pures (visibilité, fusion, mentions collectives).
// 2) Garde-fou : chaque point d'accès listé dans l'étude C6 doit appliquer le contrôle du canal privé.
//    Un nouveau point d'accès aux canaux, messages ou fichiers doit être ajouté ici avec son contrôle.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canMerge, canSeeChannel, channelVisibleWhere, mentionAudience } from "../src/lib/channel-access-rules";

test("canal privé : visibilité", () => {
  assert.equal(canSeeChannel({ visibility: "standard" }, false), true);
  assert.equal(canSeeChannel({ visibility: null }, false), true);
  assert.equal(canSeeChannel({ visibility: "private" }, false), false);
  assert.equal(canSeeChannel({ visibility: "private" }, true), true);
  assert.deepEqual(channelVisibleWhere("u1"), { OR: [{ visibility: { not: "private" } }, { channelMembers: { some: { userId: "u1" } } }] });
});

test("canal privé : fusion interdite", () => {
  assert.equal(canMerge({ visibility: "standard" }, { visibility: "standard" }), true);
  assert.equal(canMerge({ visibility: "private" }, { visibility: "standard" }), false);
  assert.equal(canMerge({ visibility: "standard" }, { visibility: "private" }), false);
});

test("canal privé : @canal et @équipe ne touchent que ses membres", () => {
  const team = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(mentionAudience({ visibility: "private" }, team, new Set(["a", "b"])).map((u) => u.id), ["a", "b"]);
  assert.equal(mentionAudience({ visibility: "standard" }, team, new Set()).length, 3);
});

/** Points d'accès de l'étude C6 et le contrôle attendu dans chacun (nom de fonction du module channel-access). */
const GUARDS: [string, string, RegExp][] = [
  ["1. Lecture du canal (page, À propos, Fichiers)", "src/lib/session.ts", /canSeeChannel|channelVisibleWhere/],
  ["1. Fil de discussion", "src/components/thread-view.tsx", /canAccessChannel|assertChannelAccess|canSeeChannel/],
  ["2. Liste des équipes et canaux", "src/app/(app)/(equipes)/layout.tsx", /channelVisibleWhere/],
  ["2. Vue d'ensemble de l'équipe", "src/app/(app)/(equipes)/t/[team]/page.tsx", /channelVisibleWhere|canSeeChannel/],
  ["3. Page Recherche", "src/app/(app)/recherche/page.tsx", /channelVisibleWhere|messageVisibleWhere/],
  ["3. Volet de recherche du canal", "src/app/api/channels/[id]/search/route.ts", /canAccessChannel/],
  ["3. Recherche en direct", "src/app/api/search/suggest/route.ts", /messageVisibleWhere|channelVisibleWhere/],
  ["4. Ctrl+K", "src/app/api/quick/route.ts", /channelVisibleWhere/],
  ["5. Notifications et e-mails", "src/lib/notify.ts", /privateMemberIds|mentionAudience/],
  ["6. Activité", "src/lib/activity.ts", /messageVisibleWhere|channelVisibleWhere/],
  ["6. Discussions suivies", "src/app/(app)/(equipes)/suivies/page.tsx", /channelVisibleWhere/],
  ["7. Téléchargement d'un fichier", "src/app/api/files/[id]/route.ts", /canAccessChannel/],
  ["7. Page d'un fichier", "src/app/(app)/files/[id]/page.tsx", /canAccessChannel/],
  ["7. Dépôt de fichiers", "src/app/api/upload/route.ts", /assertChannelAccess|canAccessChannel/],
  ["9. Fusion de canaux", "src/lib/actions.ts", /canMerge/],
  ["10. Transfert", "src/lib/forward-actions.ts", /assertChannelAccess|channelVisibleWhere/],
  ["10. Publication dans plusieurs canaux", "src/lib/post-extras.ts", /assertChannelAccess|channelVisibleWhere|canAccessChannel/],
  ["11. Éléments enregistrés et actions sur un message", "src/lib/actions.ts", /assertChannelAccess/],
  ["12. Tâche créée depuis un message", "src/lib/task-card-actions.ts", /assertChannelAccess/],
  ["12. Actions de canal (favori, notifications…)", "src/lib/channel-actions.ts", /assertChannelAccess/],
  ["12. Rappels et suivi de fil", "src/lib/lotb-actions.ts", /assertChannelAccess/],
  ["11. Éléments enregistrés (page et accueil)", "src/lib/saved.ts", /channelVisibleWhere/],
  ["11 bis. Accueil, messages non lus des canaux", "src/app/(app)/accueil/page.tsx", /channelVisibleWhere/],
  ["3. Filtre « Dans » de la recherche", "src/components/search-filters.tsx", /channelVisibleWhere/],
];

for (const [label, file, re] of GUARDS) {
  test(`canal privé : contrôle présent, ${label}`, () => {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.match(src, re, `${file} doit appliquer le contrôle du canal privé`);
  });
}
