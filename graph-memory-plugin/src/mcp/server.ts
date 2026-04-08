#!/usr/bin/env node

import { createInterface } from "readline";
import { z } from "zod";
import { createNode } from "../graph/nodes.js";
import { createEdge } from "../graph/edges.js";
import { searchNodes, getNeighbors, getSubgraph } from "../graph/queries.js";
import {
  CreateNodeSchema,
  CreateEdgeSchema,
  QueryParamsSchema,
  NeighborQuerySchema,
  SubgraphQuerySchema,
} from "../types.js";

const PROTOCOL_VERSION = "2025-11-25";
const SERVER_NAME = "graph-memory";
const SERVER_VERSION = "1.0.0";

interface JsonRpcRequest {
  jsonrpc: string;
  id?: string | number;
  method: string;
  params?: any;
}

interface JsonRpcResponse {
  jsonrpc: string;
  id?: string | number;
  result?: any;
  error?: {
    code: number;
    message: string;
    data?: any;
  };
}

function zodToJsonSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
  const { $schema, ...rest } = jsonSchema;
  return rest;
}

function invalidParamsResponse(
  id: string | number,
  details: unknown
): JsonRpcResponse {
  return {
    jsonrpc: "2.0",
    id,
    error: {
      code: -32602,
      message: "Invalid params",
      data: details,
    },
  };
}

function toolExecutionErrorResponse(
  id: string | number,
  message: string
): JsonRpcResponse {
  return {
    jsonrpc: "2.0",
    id,
    error: {
      code: -32000,
      message: "Tool execution error",
      data: message,
    },
  };
}

const TOOLS = [
  {
    name: "store_node",
    description: "Create or update a node in the graph memory",
    inputSchema: zodToJsonSchema(CreateNodeSchema),
  },
  {
    name: "store_edge",
    description: "Create a relationship between two nodes",
    inputSchema: zodToJsonSchema(CreateEdgeSchema),
  },
  {
    name: "query_graph",
    description: "Search nodes using semantic FTS5 search",
    inputSchema: zodToJsonSchema(QueryParamsSchema),
  },
  {
    name: "get_neighbors",
    description: "Get neighboring nodes connected by edges",
    inputSchema: zodToJsonSchema(NeighborQuerySchema),
  },
  {
    name: "retrieve_context",
    description: "Retrieve subgraph context around node(s) with BFS traversal",
    inputSchema: zodToJsonSchema(SubgraphQuerySchema),
  },
];

async function handleInitialize(id: string | number): Promise<JsonRpcResponse> {
  return {
    jsonrpc: "2.0",
    id,
    result: {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {
        tools: { listChanged: true },
      },
      serverInfo: {
        name: SERVER_NAME,
        version: SERVER_VERSION,
      },
    },
  };
}

async function handleToolsList(id: string | number): Promise<JsonRpcResponse> {
  return {
    jsonrpc: "2.0",
    id,
    result: {
      tools: TOOLS,
    },
  };
}

async function handleToolsCall(
  id: string | number,
  params: any
): Promise<JsonRpcResponse> {
  const { name, arguments: args } = params;

  try {
    let result: any;

    switch (name) {
      case "store_node": {
        const parsed = CreateNodeSchema.safeParse(args);
        if (!parsed.success) {
          return invalidParamsResponse(id, parsed.error.flatten());
        }
        const nodeResult = await createNode(parsed.data);
        if (!nodeResult.ok) {
          return toolExecutionErrorResponse(id, nodeResult.error.message);
        }
        result = nodeResult.value;
        break;
      }

      case "store_edge": {
        const parsed = CreateEdgeSchema.safeParse(args);
        if (!parsed.success) {
          return invalidParamsResponse(id, parsed.error.flatten());
        }
        const edgeResult = await createEdge(parsed.data);
        if (!edgeResult.ok) {
          return toolExecutionErrorResponse(id, edgeResult.error.message);
        }
        result = edgeResult.value;
        break;
      }

      case "query_graph": {
        const parsed = QueryParamsSchema.safeParse(args);
        if (!parsed.success) {
          return invalidParamsResponse(id, parsed.error.flatten());
        }
        const queryResult = await searchNodes(parsed.data);
        if (!queryResult.ok) {
          return toolExecutionErrorResponse(id, queryResult.error.message);
        }
        result = queryResult.value;
        break;
      }

      case "get_neighbors": {
        const parsed = NeighborQuerySchema.safeParse(args);
        if (!parsed.success) {
          return invalidParamsResponse(id, parsed.error.flatten());
        }
        const neighborResult = await getNeighbors(parsed.data);
        if (!neighborResult.ok) {
          return toolExecutionErrorResponse(id, neighborResult.error.message);
        }
        result = neighborResult.value;
        break;
      }

      case "retrieve_context": {
        const parsed = SubgraphQuerySchema.safeParse(args);
        if (!parsed.success) {
          return invalidParamsResponse(id, parsed.error.flatten());
        }
        const subgraphResult = await getSubgraph(parsed.data);
        if (!subgraphResult.ok) {
          return toolExecutionErrorResponse(id, subgraphResult.error.message);
        }
        result = subgraphResult.value;
        break;
      }

      default:
        return {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32601,
            message: "Method not found",
            data: `Unknown tool: ${name}`,
          },
        };
    }

    return {
      jsonrpc: "2.0",
      id,
      result: {
        content: [{ type: "text", text: JSON.stringify(result) }],
        structuredContent: result,
        isError: false,
      },
    };
  } catch (error) {
    return toolExecutionErrorResponse(
      id,
      error instanceof Error ? error.message : String(error)
    );
  }
}

async function handleRequest(request: JsonRpcRequest): Promise<JsonRpcResponse> {
  const { method, id, params } = request;

  if (request.jsonrpc !== "2.0") {
    return {
      jsonrpc: "2.0",
      id,
      error: {
        code: -32600,
        message: "Invalid Request",
        data: "jsonrpc must be '2.0'",
      },
    };
  }

  switch (method) {
    case "initialize":
      return handleInitialize(id!);
    case "tools/list":
      return handleToolsList(id!);
    case "tools/call":
      return handleToolsCall(id!, params);
    default:
      return {
        jsonrpc: "2.0",
        id,
        error: {
          code: -32601,
          message: "Method not found",
          data: `Unknown method: ${method}`,
        },
      };
  }
}

function startServer() {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: false,
  });

  rl.on("line", async (line) => {
    try {
      const request = JSON.parse(line);
      const response = await handleRequest(request);
      console.log(JSON.stringify(response));
    } catch (error) {
      const response: JsonRpcResponse = {
        jsonrpc: "2.0",
        error: {
          code: -32700,
          message: "Parse error",
          data: error instanceof Error ? error.message : String(error),
        },
      };
      console.log(JSON.stringify(response));
    }
  });

  console.error(`${SERVER_NAME} MCP server started (protocol ${PROTOCOL_VERSION})`);
}

startServer();
