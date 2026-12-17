import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { allowedRedirect, checkAuthorize, connectionName, pkceOk, redirectMatches, redirectWith, validClientId, type AuthorizeParams } from "../src/lib/mcp/oauth-rules";

const MCP = "https://isoteams.example/api/mcp";
const verifier = "a".repeat(20) + "-._~" + "B".repeat(30);
const challenge = createHash("sha256").update(verifier).digest("base64url");
const base: AuthorizeParams = {
  response_type: "code",
  client_id: "https://claude.ai/oauth/mcp-oauth-client-metadata",
  redirect_uri: "https://claude.ai/api/mcp/auth_callback",
  code_challenge: challenge,
  code_challenge_method: "S256",
  state: "xyz",
  scope: "",
  resource: MCP,
};

test("client_id : seulement l'identité publiée de Claude en https", () => {
  assert.ok(validClientId("https://claude.ai/oauth/claude-code-client-metadata"));
  assert.ok(validClientId("https://claude.com/oauth/x"));
  assert.equal(validClientId("http://claude.ai/oauth/x"), null);
  assert.equal(validClientId("https://claude.ai.evil.com/x"), null);
  assert.equal(validClientId("https://evil.com/claude.ai"), null);
  assert.equal(validClientId("https://user@claude.ai/x"), null);
  assert.equal(validClientId("https://claude.ai/"), null);
  assert.equal(validClientId("https://claude.ai:8443/x"), null);
  assert.equal(validClientId("pas une url"), null);
});

test("adresses de retour : Claude hébergé ou boucle locale /callback", () => {
  assert.ok(allowedRedirect("https://claude.ai/api/mcp/auth_callback"));
  assert.ok(allowedRedirect("https://claude.com/api/mcp/auth_callback"));
  assert.ok(allowedRedirect("http://localhost:53682/callback"));
  assert.ok(allowedRedirect("http://127.0.0.1/callback"));
  assert.ok(!allowedRedirect("https://claude.ai/autre"));
  assert.ok(!allowedRedirect("https://evil.com/api/mcp/auth_callback"));
  assert.ok(!allowedRedirect("http://localhost:1234/autre"));
  assert.ok(!allowedRedirect("http://evil.com/callback"));
  assert.ok(redirectMatches("http://localhost/callback", "http://localhost:53682/callback"));
  assert.ok(!redirectMatches("http://localhost/callback", "http://127.0.0.1:5/callback"));
  assert.ok(!redirectMatches("https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"));
  assert.equal(connectionName("http://localhost:4/callback"), "Claude Code");
  assert.equal(connectionName("https://claude.ai/api/mcp/auth_callback"), "Claude.ai");
});

test("PKCE S256", () => {
  assert.ok(pkceOk(verifier, challenge));
  assert.ok(!pkceOk(verifier + "x", challenge));
  assert.ok(!pkceOk("court", challenge));
});

test("paramètres d'autorisation", () => {
  assert.equal(checkAuthorize(base, MCP), null);
  assert.equal(checkAuthorize({ ...base, resource: "" }, MCP), null);
  assert.match(checkAuthorize({ ...base, client_id: "https://evil.com/x" }, MCP)!, /Claude/);
  assert.match(checkAuthorize({ ...base, redirect_uri: "https://evil.com/cb" }, MCP)!, /retour/);
  assert.match(checkAuthorize({ ...base, code_challenge_method: "plain" }, MCP)!, /PKCE/);
  assert.match(checkAuthorize({ ...base, code_challenge: "" }, MCP)!, /PKCE/);
  assert.match(checkAuthorize({ ...base, response_type: "token" }, MCP)!, /réponse/);
  assert.match(checkAuthorize({ ...base, resource: "https://autre/api/mcp" }, MCP)!, /Ressource/);
});

test("retour avec code et state", () => {
  assert.equal(redirectWith("https://claude.ai/api/mcp/auth_callback", { code: "c1", state: "s&1", error: "" }), "https://claude.ai/api/mcp/auth_callback?code=c1&state=s%261");
});
