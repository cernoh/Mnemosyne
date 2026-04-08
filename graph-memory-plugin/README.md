# Graph Memory Plugin for OpenCode

OpenCode plugin that provides graph-based memory capabilities using kratos-memory as the storage backend, exposed via MCP (Model Context Protocol).

## Features

- **Graph Memory Structure**: Store knowledge as nodes and edges
- **Project-Scoped Storage**: Memories tied to current project via kratos-memory
- **Token-Efficient**: Leverages kratos FTS5 search and compression
- **MCP Protocol**: Standard tool interface for AI agents
- **5 Core Tools**:
  - `store_node` - Create/update graph nodes
  - `store_edge` - Create relationships between nodes
  - `query_graph` - Semantic search across graph
  - `get_neighbors` - Traverse graph edges
  - `retrieve_context` - Get subgraph context

## Architecture

- **Storage**: kratos-memory (SQLite + FTS5)
- **Protocol**: MCP JSON-RPC over stdio
- **Graph Mapping**: Nodes/edges as JSON in kratos memories with tags
- **Language**: TypeScript/Node.js

## Installation

```bash
npm install
npm run build
```

## Usage with OpenCode

The plugin automatically registers tools with OpenCode. Agents can invoke:

```typescript
// Store a concept node
store_node({
  type: "Concept",
  label: "Authentication Flow",
  content: "JWT-based authentication with refresh tokens..."
})

// Create relationship
store_edge({
  source_id: "node-uuid-1",
  dest_id: "node-uuid-2", 
  relationship: "IMPLEMENTS"
})

// Query graph
query_graph({
  query: "JWT token validation",
  limit: 10
})
```

## Development

```bash
npm run dev      # Watch mode
npm run build    # Build
npm run test     # Run tests
```

## License

MIT
