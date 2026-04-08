import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";

const serverPath = path.resolve(process.cwd(), "dist/mcp/server.js");

function createClient() {
  const proc = spawn("node", [serverPath], {
    stdio: ["pipe", "pipe", "pipe"],
  });

  let buffer = "";
  const waiters = new Map();

  proc.stdout.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.trim()) continue;
      const response = JSON.parse(line);
      if (response.id !== undefined && waiters.has(response.id)) {
        const resolve = waiters.get(response.id);
        waiters.delete(response.id);
        resolve(response);
      }
    }
  });

  let id = 0;
  const request = (method, params) => {
    id += 1;
    const reqId = id;
    const payload = {
      jsonrpc: "2.0",
      id: reqId,
      method,
      params,
    };

    return new Promise((resolve, reject) => {
      waiters.set(reqId, resolve);
      proc.stdin.write(`${JSON.stringify(payload)}\n`, (err) => {
        if (err) {
          waiters.delete(reqId);
          reject(err);
        }
      });
      setTimeout(() => {
        if (waiters.has(reqId)) {
          waiters.delete(reqId);
          reject(new Error(`Timed out waiting for response to ${method}`));
        }
      }, 10000);
    });
  };

  const close = () => {
    if (!proc.killed) {
      proc.kill();
    }
  };

  return { request, close };
}

test("MCP server lists five tools", async () => {
  const client = createClient();
  try {
    const init = await client.request("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "tests", version: "1.0.0" },
    });
    assert.equal(init.error, undefined);
    assert.equal(init.result.protocolVersion, "2025-11-25");

    const listed = await client.request("tools/list", {});
    assert.equal(listed.error, undefined);
    const names = listed.result.tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      "get_neighbors",
      "query_graph",
      "retrieve_context",
      "store_edge",
      "store_node",
    ]);
  } finally {
    client.close();
  }
});

test("MCP validation errors return JSON-RPC -32602", async () => {
  const client = createClient();
  try {
    await client.request("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "tests", version: "1.0.0" },
    });

    const invalid = await client.request("tools/call", {
      name: "store_node",
      arguments: { label: "missing type and content" },
    });

    assert.ok(invalid.error);
    assert.equal(invalid.error.code, -32602);
    assert.equal(invalid.error.message, "Invalid params");
  } finally {
    client.close();
  }
});
