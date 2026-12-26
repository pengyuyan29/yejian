#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createYejianMcpServer } from '../shared/mcp-core.mjs'

async function main() {
  const server = createYejianMcpServer()
  const transport = new StdioServerTransport()
  await server.connect(transport)
  process.stderr.write('[yejian-mcp] stdio MCP server ready\n')
}

main().catch((err) => {
  process.stderr.write(`[yejian-mcp] fatal: ${err?.stack || err}\n`)
  process.exit(1)
})
