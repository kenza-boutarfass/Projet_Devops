# Pinned lightweight Alpine base image (no "latest" tag)
FROM node:22-alpine

RUN apk upgrade --no-cache

WORKDIR /app

ENV NODE_ENV=production \
    PORT=5000

# Copy manifest files first to leverage Docker layer caching
COPY package*.json ./
# The runtime starts Node directly and does not need npm or its bundled dependencies.
RUN npm ci --omit=dev && npm cache clean --force \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

# Copy application source with non-root ownership
COPY --chown=node:node src ./src

# Drop root privileges (principle of least privilege)
USER node

EXPOSE 5000

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
