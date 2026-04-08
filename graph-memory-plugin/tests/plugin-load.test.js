import test from "node:test";
import assert from "node:assert/strict";
import plugin from "../dist/index.js";

test("plugin loads and registers all graph tools", async () => {
  const result = await plugin({
    client: {},
    project: {},
    directory: process.cwd(),
    worktree: process.cwd(),
    serverUrl: new URL("http://localhost"),
    $: {},
  });

  assert.ok(result.tool, "plugin should expose tool hook");

  const toolNames = Object.keys(result.tool).sort();
  assert.deepEqual(toolNames, [
    "get_neighbors",
    "query_graph",
    "retrieve_context",
    "store_edge",
    "store_node",
  ]);
});
