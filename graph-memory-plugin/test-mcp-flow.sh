#!/bin/bash

set -euo pipefail

SERVER="/home/davinceyr/Mnemosyne/graph-memory-plugin/dist/mcp/server.js"

cleanup() {
  if [[ -n "${SERVER_PID:-}" ]] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  rm -f "$REQ_PIPE" "$RESP_PIPE"
}

REQ_PIPE=$(mktemp -u)
RESP_PIPE=$(mktemp -u)
mkfifo "$REQ_PIPE" "$RESP_PIPE"
trap cleanup EXIT

node "$SERVER" <"$REQ_PIPE" >"$RESP_PIPE" 2>/tmp/graph-memory-mcp-stderr.log &
SERVER_PID=$!

exec 3>"$REQ_PIPE"
exec 4<"$RESP_PIPE"

send_request() {
  local id=$1
  local method=$2
  local params=$3
  printf '{"jsonrpc":"2.0","id":%s,"method":"%s","params":%s}\n' "$id" "$method" "$params" >&3
  local response
  read -r response <&4
  echo "$response"
}

echo "=== Test 1: Initialize ==="
send_request 1 "initialize" '{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"test","version":"1.0.0"}}'

echo -e "\n=== Test 2: List Tools ==="
send_request 2 "tools/list" '{}'

echo -e "\n=== Test 3: Create Node 1 ==="
send_request 3 "tools/call" '{"name":"store_node","arguments":{"id":"550e8400-e29b-41d4-a716-446655440010","type":"concept","label":"Node A","content":"First test node"}}'

echo -e "\n=== Test 4: Create Node 2 ==="
send_request 4 "tools/call" '{"name":"store_node","arguments":{"id":"550e8400-e29b-41d4-a716-446655440011","type":"concept","label":"Node B","content":"Second test node"}}'

echo -e "\n=== Test 5: Create Edge ==="
send_request 5 "tools/call" '{"name":"store_edge","arguments":{"sourceId":"550e8400-e29b-41d4-a716-446655440010","destId":"550e8400-e29b-41d4-a716-446655440011","relationship":"CONNECTS_TO"}}'

echo -e "\n=== Test 6: Get Neighbors ==="
send_request 6 "tools/call" '{"name":"get_neighbors","arguments":{"nodeId":"550e8400-e29b-41d4-a716-446655440010","direction":"outgoing"}}'

echo -e "\n=== Test 7: Retrieve Context ==="
send_request 7 "tools/call" '{"name":"retrieve_context","arguments":{"nodeIds":["550e8400-e29b-41d4-a716-446655440010"],"depth":2}}'

echo -e "\n=== Test Complete ==="
