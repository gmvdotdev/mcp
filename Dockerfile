FROM node:22-alpine

LABEL org.opencontainers.image.title="gmv-mcp" \
      org.opencontainers.image.description="Official zero-dependency stdio-to-Streamable-HTTP MCP bridge for GMV (https://mcp.gmv.dev)" \
      org.opencontainers.image.url="https://gmv.dev/mcp" \
      org.opencontainers.image.source="https://github.com/gmvdotdev/mcp" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="1.0.1"

ENV NODE_ENV=production \
    GMV_MCP_URL=https://mcp.gmv.dev

WORKDIR /app

COPY package.json ./
COPY bin/gmv-mcp.mjs ./bin/gmv-mcp.mjs

USER node

ENTRYPOINT ["node", "/app/bin/gmv-mcp.mjs"]
