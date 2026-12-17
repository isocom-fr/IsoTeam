import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizePoll, tally, validateVote } from "../src/lib/poll-rules";

test("sondage : saisie nettoyée et contrôlée", () => {
  const ok = normalizePoll({ question: "  Date du repas ?  ", options: ["Jeudi", " jeudi ", "", "Vendredi"], multiple: true, anonymous: "oui" });
  assert.deepEqual(ok.poll, { question: "Date du repas ?", options: ["Jeudi", "Vendredi"], multiple: true, anonymous: false });
  assert.match(normalizePoll({ question: "", options: ["a", "b"] }).error!, /question/);
  assert.match(normalizePoll({ question: "Q", options: ["a", "A"] }).error!, /deux choix/);
  assert.match(normalizePoll({ question: "Q", options: Array.from({ length: 11 }, (_, i) => `c${i}`) }).error!, /10 choix/);
});

test("sondage : votes contrôlés et décomptés", () => {
  assert.deepEqual(validateVote([1], 3, false), { choices: [1] });
  assert.match(validateVote([0, 1], 3, false).error!, /Un seul/);
  assert.deepEqual(validateVote([2, 0, 2], 3, true), { choices: [0, 2] });
  assert.match(validateVote([3], 3, true).error!, /inconnu/);
  assert.match(validateVote("1", 3, true).error!, /invalide/);
  assert.deepEqual(validateVote([], 3, true), { choices: [] }); // retirer son vote
  assert.deepEqual(tally([{ userId: "a", option: 0 }, { userId: "a", option: 2 }, { userId: "b", option: 2 }], 3), { counts: [1, 0, 2], voters: 2 });
});

test("sondage : accès vérifié côté serveur (conversation ou canal, privé compris), clôture par le créateur", async () => {
  const { readFileSync } = await import("node:fs");
  const s = readFileSync(new URL("../src/lib/poll-actions.ts", import.meta.url), "utf8");
  assert.match(s, /requireConversationMember\(poll\.chatMessage\.conversationId, userId\)/);
  assert.match(s, /canAccessChannel\(poll\.message\.channelId, userId\)/);
  assert.match(s, /assertConversationWritable\(conversationId\)/);
  assert.match(s, /assertChannelAccess\(channel\.id, user\.id\)/);
  assert.match(s, /poll\.createdById !== user\.id/);
  assert.match(s, /if \(poll\.closedAt\) return \{ error: "Ce sondage est clos\." \}/);
});
