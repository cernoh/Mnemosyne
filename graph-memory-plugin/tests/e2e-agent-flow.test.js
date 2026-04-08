import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import plugin from "../dist/index.js";

test("end-to-end agent flow works through plugin tools", async () => {
  const hooks = await plugin({
    client: {},
    project: {},
    directory: process.cwd(),
    worktree: process.cwd(),
    serverUrl: new URL("http://localhost"),
    $: {},
  });

  assert.ok(hooks.tool, "plugin should expose tool map");

  const nodeA = randomUUID();
  const nodeB = randomUUID();

  const storeNode = hooks.tool.store_node.execute;
  const storeEdge = hooks.tool.store_edge.execute;
  const getNeighbors = hooks.tool.get_neighbors.execute;
  const retrieveContext = hooks.tool.retrieve_context.execute;

  const nodeAResult = JSON.parse(
    await storeNode(
      {
        id: nodeA,
        type: "concept",
        label: "Auth Module",
        content: "JWT authentication module",
        attributes: {},
      },
      {}
    )
  );
  assert.equal(nodeAResult.id, nodeA);

  const nodeBResult = JSON.parse(
    await storeNode(
      {
        id: nodeB,
        type: "concept",
        label: "Token Service",
        content: "Token issuance service",
        attributes: {},
      },
      {}
    )
  );
  assert.equal(nodeBResult.id, nodeB);

  const edgeResult = JSON.parse(
    await storeEdge(
      {
        sourceId: nodeA,
        destId: nodeB,
        relationship: "USES",
        attributes: {},
      },
      {}
    )
  );
  assert.equal(edgeResult.sourceId, nodeA);
  assert.equal(edgeResult.destId, nodeB);

  const neighborsResult = JSON.parse(
    await getNeighbors(
      {
        nodeId: nodeA,
        direction: "outgoing",
        limit: 20,
      },
      {}
    )
  );
  assert.ok(neighborsResult.nodes.some((n) => n.id === nodeA));
  assert.ok(neighborsResult.nodes.some((n) => n.id === nodeB));
  assert.ok(neighborsResult.edges.some((e) => e.sourceId === nodeA && e.destId === nodeB));

  const contextResult = JSON.parse(
    await retrieveContext(
      {
        nodeIds: [nodeA],
        depth: 2,
        limit: 50,
      },
      {}
    )
  );
  assert.ok(contextResult.nodes.length >= 2);
  assert.ok(contextResult.edges.length >= 1);
});
