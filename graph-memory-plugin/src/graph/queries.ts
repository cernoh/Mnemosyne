import type {
  GraphNode,
  GraphEdge,
  Subgraph,
  QueryParamsInput,
  NeighborQueryInput,
  SubgraphQueryInput,
  Result,
} from "../types.js";
import {
  QueryParamsSchema,
  NeighborQuerySchema,
  SubgraphQuerySchema,
} from "../types.js";
import { kratosSearch } from "../kratos.js";
import { getNode } from "./nodes.js";
import { getEdgesBySource, getEdgesByDest, listEdges } from "./edges.js";

const NODE_TAG_PREFIX = "graph:node";

function deserializeNode(text: string): GraphNode {
  return JSON.parse(text) as GraphNode;
}

export async function searchNodes(
  params: QueryParamsInput
): Promise<Result<GraphNode[]>> {
  const parsed = QueryParamsSchema.safeParse(params);
  if (!parsed.success) {
    return { ok: false, error: new Error(parsed.error.message) };
  }

  const { query, nodeType, limit } = parsed.data;
  
  const tags = nodeType
    ? [NODE_TAG_PREFIX, `node_type:${nodeType}`]
    : [NODE_TAG_PREFIX];

  const searchQuery = query || "*";

  const searchResult = await kratosSearch({
    query: searchQuery,
    tags,
    limit,
  });

  if (!searchResult.ok) {
    return { ok: false, error: searchResult.error };
  }

  try {
    const nodes = searchResult.value.map((mem) => deserializeNode(mem.text));
    return { ok: true, value: nodes };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}

export async function getNeighbors(
  params: NeighborQueryInput
): Promise<Result<Subgraph>> {
  const parsed = NeighborQuerySchema.safeParse(params);
  if (!parsed.success) {
    return { ok: false, error: new Error(parsed.error.message) };
  }

  const { nodeId, relationship, direction, limit } = parsed.data;

  const nodeExists = await getNode(nodeId);
  if (!nodeExists.ok) {
    return { ok: false, error: new Error(`Node not found: ${nodeId}`) };
  }

  const allEdges: GraphEdge[] = [];
  const nodeIds = new Set<string>([nodeId]);

  if (direction === "outgoing" || direction === "both") {
    const outgoingResult = await getEdgesBySource(nodeId, limit);
    if (outgoingResult.ok) {
      const filtered = relationship
        ? outgoingResult.value.filter((e) => e.relationship === relationship)
        : outgoingResult.value;
      allEdges.push(...filtered);
      filtered.forEach((e) => nodeIds.add(e.destId));
    }
  }

  if (direction === "incoming" || direction === "both") {
    const incomingResult = await getEdgesByDest(nodeId, limit);
    if (incomingResult.ok) {
      const filtered = relationship
        ? incomingResult.value.filter((e) => e.relationship === relationship)
        : incomingResult.value;
      allEdges.push(...filtered);
      filtered.forEach((e) => nodeIds.add(e.sourceId));
    }
  }

  const nodes: GraphNode[] = [];
  for (const id of nodeIds) {
    const nodeResult = await getNode(id);
    if (nodeResult.ok) {
      nodes.push(nodeResult.value);
    }
  }

  return {
    ok: true,
    value: {
      nodes,
      edges: allEdges.slice(0, limit),
    },
  };
}

export async function getSubgraph(
  params: SubgraphQueryInput
): Promise<Result<Subgraph>> {
  const parsed = SubgraphQuerySchema.safeParse(params);
  if (!parsed.success) {
    return { ok: false, error: new Error(parsed.error.message) };
  }

  const { nodeIds, depth, limit } = parsed.data;

  const visited = new Set<string>();
  const allNodes: GraphNode[] = [];
  const allEdges: GraphEdge[] = [];
  
  let currentLevel = new Set(nodeIds);

  for (let d = 0; d <= depth; d++) {
    if (currentLevel.size === 0) break;
    if (allNodes.length >= limit) break;

    const nextLevel = new Set<string>();

    for (const nodeId of currentLevel) {
      if (visited.has(nodeId)) continue;
      if (allNodes.length >= limit) break;

      visited.add(nodeId);

      const nodeResult = await getNode(nodeId);
      if (nodeResult.ok) {
        allNodes.push(nodeResult.value);
      }

      if (d < depth) {
        const outgoingResult = await getEdgesBySource(nodeId, 50);
        if (outgoingResult.ok) {
          for (const edge of outgoingResult.value) {
            if (allEdges.length >= limit) break;
            allEdges.push(edge);
            if (!visited.has(edge.destId)) {
              nextLevel.add(edge.destId);
            }
          }
        }

        const incomingResult = await getEdgesByDest(nodeId, 50);
        if (incomingResult.ok) {
          for (const edge of incomingResult.value) {
            if (allEdges.length >= limit) break;
            if (!allEdges.find((e) => e.id === edge.id)) {
              allEdges.push(edge);
            }
            if (!visited.has(edge.sourceId)) {
              nextLevel.add(edge.sourceId);
            }
          }
        }
      }
    }

    currentLevel = nextLevel;
  }

  return {
    ok: true,
    value: {
      nodes: allNodes.slice(0, limit),
      edges: allEdges.slice(0, limit),
    },
  };
}
