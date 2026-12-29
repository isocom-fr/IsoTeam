import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isMcpOwner } from "../src/lib/mcp/owner";

test("agents IA : seul le responsable désigné ouvre l'accès", () => {
  process.env.MCP_ADMIN_EMAIL = "Chef@exemple.fr";
  assert.equal(isMcpOwner("chef@exemple.fr"), true);
  assert.equal(isMcpOwner("autre@exemple.fr"), false);
  delete process.env.MCP_ADMIN_EMAIL;
  assert.equal(isMcpOwner("autre@exemple.fr"), true);
  assert.match(readFileSync("apphosting.yaml", "utf8"), /MCP_ADMIN_EMAIL\n\s+value: \S+@\S+/);
});
