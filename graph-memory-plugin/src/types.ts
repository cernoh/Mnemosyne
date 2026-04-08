import { z } from "zod";

/**
 * Graph Node - represents an entity or concept in the knowledge graph
 */
export interface GraphNode {
  id: string; // UUID
  type: string; // e.g., "Entity", "Concept", "Function", "Module"
  label: string; // Human-readable label
  content: string; // Main content/description
  attributes: Record<string, any>; // Extensible metadata
  createdAt?: string; // ISO timestamp
  updatedAt?: string; // ISO timestamp
}

/**
 * Graph Edge - represents a relationship between two nodes
 */
export interface GraphEdge {
  id: string; // UUID or hash(source+dest+relationship)
  sourceId: string; // UUID of source node
  destId: string; // UUID of destination node
  relationship: string; // e.g., "IMPLEMENTS", "CALLS", "USES", "RELATES_TO"
  attributes: Record<string, any>; // Extensible metadata (e.g., weight, confidence)
  createdAt?: string; // ISO timestamp
}

/**
 * Subgraph result containing nodes and edges
 */
export interface Subgraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/**
 * Query parameters for graph search
 */
export interface QueryParams {
  query?: string; // Semantic search query
  nodeType?: string; // Filter by node type
  limit?: number; // Max results to return
  offset?: number; // Pagination offset
}

/**
 * Kratos memory wrapper - represents storage format
 */
export interface KratosMemory {
  id: string; // mem_* ID from kratos
  text: string; // JSON-serialized node or edge
  tags?: string[]; // Tags for filtering
  importance?: number; // 1-5 score
  createdAt?: string;
}

/**
 * Result type for operations that can fail
 */
export type Result<T, E = Error> =
  | { ok: true; value: T }
  | { ok: false; error: E };

// ===== ZOD SCHEMAS FOR VALIDATION =====

/**
 * Zod schema for GraphNode validation
 */
export const GraphNodeSchema = z.object({
  id: z.string().uuid(),
  type: z.string().min(1),
  label: z.string().min(1),
  content: z.string(),
  attributes: z.record(z.string(), z.any()).default({}),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

/**
 * Zod schema for creating a new node (ID optional)
 */
export const CreateNodeSchema = z.object({
  id: z.string().uuid().optional(),
  type: z.string().min(1),
  label: z.string().min(1),
  content: z.string(),
  attributes: z.record(z.string(), z.any()).default({}),
});

/**
 * Zod schema for GraphEdge validation
 */
export const GraphEdgeSchema = z.object({
  id: z.string().uuid(),
  sourceId: z.string().uuid(),
  destId: z.string().uuid(),
  relationship: z.string().min(1).toUpperCase(),
  attributes: z.record(z.string(), z.any()).default({}),
  createdAt: z.string().datetime().optional(),
});

/**
 * Zod schema for creating a new edge (ID optional)
 */
export const CreateEdgeSchema = z.object({
  id: z.string().uuid().optional(),
  sourceId: z.string().uuid(),
  destId: z.string().uuid(),
  relationship: z.string().min(1).toUpperCase(),
  attributes: z.record(z.string(), z.any()).default({}),
});

/**
 * Zod schema for query parameters
 */
export const QueryParamsSchema = z.object({
  query: z.string().optional(),
  nodeType: z.string().optional(),
  limit: z.number().int().positive().max(100).default(20),
  offset: z.number().int().nonnegative().default(0),
});

/**
 * Zod schema for neighbor query parameters
 */
export const NeighborQuerySchema = z.object({
  nodeId: z.string().uuid(),
  relationship: z.string().optional(), // Filter by relationship type
  direction: z.enum(["outgoing", "incoming", "both"]).default("both"),
  limit: z.number().int().positive().max(100).default(20),
});

/**
 * Zod schema for subgraph query parameters
 */
export const SubgraphQuerySchema = z.object({
  nodeIds: z.array(z.string().uuid()).min(1),
  depth: z.number().int().positive().max(5).default(2), // Max traversal depth
  limit: z.number().int().positive().max(200).default(50),
});

// Type exports derived from Zod schemas
export type CreateNodeInput = z.infer<typeof CreateNodeSchema>;
export type CreateEdgeInput = z.infer<typeof CreateEdgeSchema>;
export type QueryParamsInput = z.infer<typeof QueryParamsSchema>;
export type NeighborQueryInput = z.infer<typeof NeighborQuerySchema>;
export type SubgraphQueryInput = z.infer<typeof SubgraphQuerySchema>;
