FROM node:24-alpine
WORKDIR /app/mcp
COPY mcp/package.json mcp/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY mcp/guide.mjs mcp/server.mjs ./
COPY web/public/model.mjs /app/web/public/model.mjs
ENV PORT=4180 MCP_BIND=0.0.0.0 NODE_ENV=production
USER node
EXPOSE 4180
CMD ["node", "server.mjs"]
