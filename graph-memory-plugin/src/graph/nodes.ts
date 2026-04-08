import { randomUUID } from "crypto";
import type {
  GraphNode,
  CreateNodeInput,
  Result,
} from "../types.js";
import { CreateNodeSchema } from "../types.js";
import {
  kratosSave,
  kratosSearch,
  kratosUpdate,
  kratosForget,
} from "../kratos.js";

const NODE_TAG_PREFIX = "graph:node";

function makeNodeTypeTags(type: string): string[] {
  return [NODE_TAG_PREFIX, `node_type:${type}`];
}

function serializeNode(node: GraphNode): string {
  return JSON.stringify(node);
}

function deserializeNode(text: string): GraphNode {
  return JSON.parse(text) as GraphNode;
}

async function findNodeMemoryById(
  nodeId: string
): Promise<Result<{ memoryId: string; node: GraphNode }>> {
  const searchResult = await kratosSearch({
    query: `"${nodeId}"`,
    tags: [NODE_TAG_PREFIX],
    limit: 200,
  });

  if (!searchResult.ok) {
    return { ok: false, error: searchResult.error };
  }

  for (const memory of searchResult.value) {
    try {
      const node = deserializeNode(memory.text);
      if (node.id === nodeId) {
        return { ok: true, value: { memoryId: memory.id, node } };
      }
    } catch {
      continue;
    }
  }

  return { ok: false, error: new Error(`Node not found: ${nodeId}`) };
}

export async function createNode(
  input: CreateNodeInput
): Promise<Result<GraphNode>> {
  const parsed = CreateNodeSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: new Error(parsed.error.message) };
  }

  const node: GraphNode = {
    id: input.id || randomUUID(),
    type: input.type,
    label: input.label,
    content: input.content,
    attributes: input.attributes || {},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const tags = makeNodeTypeTags(node.type);
  const text = serializeNode(node);

  const result = await kratosSave({ text, tags, importance: 3 });

  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  return { ok: true, value: node };
}

export async function getNode(nodeId: string): Promise<Result<GraphNode>> {
  const found = await findNodeMemoryById(nodeId);
  if (!found.ok) {
    return found;
  }

  return { ok: true, value: found.value.node };
}

export async function updateNode(
  nodeId: string,
  updates: Partial<Omit<GraphNode, "id" | "createdAt">>
): Promise<Result<GraphNode>> {
  const existingResult = await getNode(nodeId);

  if (!existingResult.ok) {
    return existingResult;
  }

  const updatedNode: GraphNode = {
    ...existingResult.value,
    ...updates,
    id: nodeId,
    updatedAt: new Date().toISOString(),
  };

  const found = await findNodeMemoryById(nodeId);
  if (!found.ok) {
    return found;
  }

  const memoryId = found.value.memoryId;
  const text = serializeNode(updatedNode);

  const updateResult = await kratosUpdate(memoryId, text);

  if (!updateResult.ok) {
    return { ok: false, error: updateResult.error };
  }

  return { ok: true, value: updatedNode };
}

export async function listNodes(
  nodeType?: string,
  limit: number = 20
): Promise<Result<GraphNode[]>> {
  const tags = nodeType
    ? makeNodeTypeTags(nodeType)
    : [NODE_TAG_PREFIX];

  const searchResult = await kratosSearch({
    query: "*",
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

export async function deleteNode(nodeId: string): Promise<Result<void>> {
  const found = await findNodeMemoryById(nodeId);
  if (!found.ok) {
    return found;
  }

  const memoryId = found.value.memoryId;
  return await kratosForget(memoryId);
}
