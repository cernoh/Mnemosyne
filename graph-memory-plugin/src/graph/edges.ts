import { createHash, randomUUID } from "crypto";
import type {
  GraphEdge,
  CreateEdgeInput,
  Result,
} from "../types.js";
import { CreateEdgeSchema } from "../types.js";
import {
  kratosSave,
  kratosSearch,
  kratosForget,
} from "../kratos.js";
import { getNode } from "./nodes.js";

const EDGE_TAG_PREFIX = "graph:edge";

function makeEdgeTypeTags(relationship: string): string[] {
  return [EDGE_TAG_PREFIX, `edge_type:${relationship}`];
}

function generateEdgeId(sourceId: string, destId: string, relationship: string): string {
  const hash = createHash("sha256");
  hash.update(`${sourceId}:${destId}:${relationship}`);
  return hash.digest("hex").substring(0, 32);
}

function serializeEdge(edge: GraphEdge): string {
  return JSON.stringify(edge);
}

function deserializeEdge(text: string): GraphEdge {
  return JSON.parse(text) as GraphEdge;
}

async function findEdgeMemoryById(
  edgeId: string
): Promise<Result<{ memoryId: string; edge: GraphEdge }>> {
  const searchResult = await kratosSearch({
    query: `"${edgeId}"`,
    tags: [EDGE_TAG_PREFIX],
    limit: 200,
  });

  if (!searchResult.ok) {
    return { ok: false, error: searchResult.error };
  }

  for (const memory of searchResult.value) {

    try {
      const edge = deserializeEdge(memory.text);
      if (edge.id === edgeId) {
        return { ok: true, value: { memoryId: memory.id, edge } };
      }
    } catch {
      continue;
    }
  }

  return { ok: false, error: new Error(`Edge not found: ${edgeId}`) };
}

export async function createEdge(
  input: CreateEdgeInput
): Promise<Result<GraphEdge>> {
  const parsed = CreateEdgeSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: new Error(parsed.error.message) };
  }

  const sourceExists = await getNode(input.sourceId);
  if (!sourceExists.ok) {
    return { ok: false, error: new Error(`Source node not found: ${input.sourceId}`) };
  }

  const destExists = await getNode(input.destId);
  if (!destExists.ok) {
    return { ok: false, error: new Error(`Destination node not found: ${input.destId}`) };
  }

  const edgeId = input.id || generateEdgeId(input.sourceId, input.destId, input.relationship);

  const existingEdge = await getEdge(edgeId);
  if (existingEdge.ok) {
    return { ok: false, error: new Error(`Edge already exists: ${edgeId}`) };
  }

  const edge: GraphEdge = {
    id: edgeId,
    sourceId: input.sourceId,
    destId: input.destId,
    relationship: input.relationship,
    attributes: input.attributes || {},
    createdAt: new Date().toISOString(),
  };

  const tags = makeEdgeTypeTags(edge.relationship);
  const text = serializeEdge(edge);

  const result = await kratosSave({ text, tags, importance: 2 });

  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  return { ok: true, value: edge };
}

export async function getEdge(edgeId: string): Promise<Result<GraphEdge>> {
  const found = await findEdgeMemoryById(edgeId);
  if (!found.ok) {
    return found;
  }

  return { ok: true, value: found.value.edge };
}

export async function listEdges(
  nodeId?: string,
  relationship?: string,
  limit: number = 20
): Promise<Result<GraphEdge[]>> {
  const tags = relationship
    ? makeEdgeTypeTags(relationship)
    : [EDGE_TAG_PREFIX];

  const query = nodeId
    ? `sourceId:"${nodeId}" OR destId:"${nodeId}"`
    : "*";

  const searchResult = await kratosSearch({
    query,
    tags,
    limit,
  });

  if (!searchResult.ok) {
    return { ok: false, error: searchResult.error };
  }

  try {
    const edges = searchResult.value.map((mem) => deserializeEdge(mem.text));
    return { ok: true, value: edges };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}

export async function deleteEdge(edgeId: string): Promise<Result<void>> {
  const found = await findEdgeMemoryById(edgeId);
  if (!found.ok) {
    return found;
  }

  const memoryId = found.value.memoryId;
  return await kratosForget(memoryId);
}

export async function getEdgesBySource(
  sourceId: string,
  limit: number = 20
): Promise<Result<GraphEdge[]>> {
  const searchResult = await kratosSearch({
    query: `sourceId:"${sourceId}"`,
    tags: [EDGE_TAG_PREFIX],
    limit,
  });

  if (!searchResult.ok) {
    return { ok: false, error: searchResult.error };
  }

  try {
    const edges = searchResult.value.map((mem) => deserializeEdge(mem.text));
    return { ok: true, value: edges };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}

export async function getEdgesByDest(
  destId: string,
  limit: number = 20
): Promise<Result<GraphEdge[]>> {
  const searchResult = await kratosSearch({
    query: `destId:"${destId}"`,
    tags: [EDGE_TAG_PREFIX],
    limit,
  });

  if (!searchResult.ok) {
    return { ok: false, error: searchResult.error };
  }

  try {
    const edges = searchResult.value.map((mem) => deserializeEdge(mem.text));
    return { ok: true, value: edges };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}
