import { spawn, ChildProcessWithoutNullStreams } from "child_process";
import { existsSync, readFileSync } from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import { tool, type Plugin, type PluginInput } from "@opencode-ai/plugin";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class MCPClient {
  private process: ChildProcessWithoutNullStreams | null = null;
  private requestId = 0;
  private responseBuffer = "";
  private pendingRequests = new Map<
    number,
    { resolve: (value: any) => void; reject: (error: Error) => void }
  >();

  constructor(private serverPath: string) {}

  async start(): Promise<void> {
    this.process = spawn("node", [this.serverPath], {
      stdio: ["pipe", "pipe", "pipe"],
    });

    this.process.stdout!.on("data", (data: Buffer) => {
      this.responseBuffer += data.toString();
      this.processResponses();
    });

    this.process.stderr!.on("data", (data: Buffer) => {
      console.error(`MCP server stderr: ${data.toString()}`);
    });

    this.process.on("exit", (code: number | null) => {
      console.error(`MCP server exited with code ${code}`);
      this.cleanup();
    });

    await this.initialize();
  }

  private processResponses(): void {
    const lines = this.responseBuffer.split("\n");
    this.responseBuffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.trim() || line.includes("MCP server started")) continue;

      try {
        const response = JSON.parse(line);
        if (response.id !== undefined) {
          const pending = this.pendingRequests.get(response.id);
          if (pending) {
            this.pendingRequests.delete(response.id);
            if (response.error) {
              pending.reject(
                new Error(response.error.message || "MCP server error")
              );
            } else {
              pending.resolve(response.result);
            }
          }
        }
      } catch (err) {
        console.error(`Failed to parse MCP response: ${line}`, err);
      }
    }
  }

  private async sendRequest(method: string, params: any): Promise<any> {
    if (!this.process || this.process.killed) {
      throw new Error("MCP server not running");
    }

    const id = ++this.requestId;
    const request = {
      jsonrpc: "2.0",
      id,
      method,
      params,
    };

    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, { resolve, reject });

      this.process!.stdin!.write(JSON.stringify(request) + "\n", (err) => {
        if (err) {
          this.pendingRequests.delete(id);
          reject(err);
        }
      });

      setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error(`Request ${id} timed out`));
        }
      }, 30000);
    });
  }

  private async initialize(): Promise<void> {
    await this.sendRequest("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: {
        name: "graph-memory-plugin",
        version: "1.0.0",
      },
    });
  }

  async callTool(name: string, args: any): Promise<any> {
    const result = await this.sendRequest("tools/call", {
      name,
      arguments: args,
    });

    if (result.isError) {
      throw new Error(
        result.content?.[0]?.text || "Tool execution failed"
      );
    }

    return result.structuredContent || result.content?.[0]?.text;
  }

  cleanup(): void {
    if (this.process && !this.process.killed) {
      this.process.kill();
    }
    this.pendingRequests.clear();
  }
}

const GraphNodeInputSchema = {
  id: tool.schema.string().uuid().optional(),
  type: tool.schema.string(),
  label: tool.schema.string(),
  content: tool.schema.string(),
  attributes: tool.schema.record(tool.schema.string(), tool.schema.unknown()).optional(),
};

const GraphEdgeInputSchema = {
  id: tool.schema.string().uuid().optional(),
  sourceId: tool.schema.string().uuid(),
  destId: tool.schema.string().uuid(),
  relationship: tool.schema.string(),
  attributes: tool.schema.record(tool.schema.string(), tool.schema.unknown()).optional(),
};

const QueryParamsInputSchema = {
  query: tool.schema.string().optional(),
  nodeType: tool.schema.string().optional(),
  limit: tool.schema.number().optional(),
  offset: tool.schema.number().optional(),
};

const NeighborQueryInputSchema = {
  nodeId: tool.schema.string().uuid(),
  relationship: tool.schema.string().optional(),
  direction: tool.schema.enum(["outgoing", "incoming", "both"]).optional(),
  limit: tool.schema.number().optional(),
};

const SubgraphQueryInputSchema = {
  nodeIds: tool.schema.array(tool.schema.string().uuid()),
  depth: tool.schema.number().optional(),
  limit: tool.schema.number().optional(),
};

function resolveServerPath(): string {
  const fromEnv = process.env.GRAPH_MEMORY_SERVER_PATH;
  if (fromEnv) {
    return path.resolve(fromEnv);
  }

  const manifestPath = path.resolve(process.cwd(), ".claude-plugin/plugin.json");
  if (existsSync(manifestPath)) {
    const raw = readFileSync(manifestPath, "utf8");
    const parsed = JSON.parse(raw) as { config?: { serverPath?: string } };
    const configuredPath = parsed.config?.serverPath;
    if (configuredPath) {
      return path.resolve(process.cwd(), ".claude-plugin", configuredPath);
    }
  }

  return path.resolve(__dirname, "../dist/mcp/server.js");
}

const plugin: Plugin = async function plugin(input: PluginInput) {
  const serverPath = resolveServerPath();

  const callMcpTool = async (name: string, args: unknown): Promise<string> => {
    const mcpClient = new MCPClient(serverPath);
    await mcpClient.start();

    try {
      const result = await mcpClient.callTool(name, args);
      return JSON.stringify(result);
    } finally {
      mcpClient.cleanup();
    }
  };

  return {
    tool: {
      store_node: tool({
        description:
          "Create or update a node in the graph memory. Nodes represent concepts, entities, tasks, or any knowledge unit. Each node has a type (e.g., 'concept', 'task', 'entity'), a label (short identifier), content (main text), and optional attributes (JSON metadata).",
        args: GraphNodeInputSchema,
        execute: async (args) => callMcpTool("store_node", args),
      }),
      store_edge: tool({
        description:
          "Create a relationship between two nodes in the graph memory. Edges represent semantic connections like 'DEPENDS_ON', 'RELATED_TO', 'ENABLES', 'IMPLEMENTS', etc. Source and destination nodes must exist before creating an edge.",
        args: GraphEdgeInputSchema,
        execute: async (args) => callMcpTool("store_edge", args),
      }),
      query_graph: tool({
        description:
          "Search nodes using semantic FTS5 full-text search. Queries match against node content, label, and type. Returns nodes ranked by relevance. Supports filtering by node type and pagination.",
        args: QueryParamsInputSchema,
        execute: async (args) => callMcpTool("query_graph", args),
      }),
      get_neighbors: tool({
        description:
          "Get neighboring nodes connected by edges. Traverse the graph from a starting node following relationships. Direction can be 'outgoing' (nodes this node points to), 'incoming' (nodes pointing to this node), or 'both'. Optionally filter by relationship type.",
        args: NeighborQueryInputSchema,
        execute: async (args) => callMcpTool("get_neighbors", args),
      }),
      retrieve_context: tool({
        description:
          "Retrieve subgraph context around one or more nodes using BFS traversal. Returns nodes and edges within N hops of the starting nodes. Useful for understanding the full context around a concept or gathering related knowledge for reasoning.",
        args: SubgraphQueryInputSchema,
        execute: async (args) => callMcpTool("retrieve_context", args),
      }),
    },
  };
};

export default plugin;
