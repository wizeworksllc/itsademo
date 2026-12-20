# Hosted API, Studio and render worker. One image, two commands:
#   node platform/serve.mjs           the API (default)
#   node platform/render-worker.mjs   a render worker (ITSADEMO_RENDER_ORIGIN, ITSADEMO_RENDER_TOKEN)
# Build from the repository root: docker build -f platform/Dockerfile .
FROM node:24-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5 AS base

FROM base AS packages
WORKDIR /build
COPY package.json package-lock.json ./
# The API and renderer never launch a browser or a speech model.
RUN node --input-type=commonjs -e "const pkg=require('./package.json'); for (const key of ['playwright','kokoro-js']) delete pkg.dependencies[key]; require('fs').writeFileSync('package.json',JSON.stringify(pkg))" \
    && npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY platform/package.json platform/package-lock.json platform/
RUN npm ci --prefix platform --omit=dev --ignore-scripts --no-audit --no-fund
COPY mcp/package.json mcp/package-lock.json mcp/
RUN npm ci --prefix mcp --omit=dev --ignore-scripts --no-audit --no-fund

FROM base AS recorder_extension
RUN apt-get update && apt-get install -y --no-install-recommends zip
WORKDIR /extension
COPY extension/ ./
RUN node -e "for(const file of ['worker.js','studio.js'])if(!require('node:fs').readFileSync(file,'utf8').includes(\"const recorderBuild='\"+require('./manifest.json').version+\"'\"))throw Error('Check recorderBuild in '+file)"
RUN zip -X -q /recorder.zip manifest.json *.js *.html *.css *.png

FROM base
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=packages /build/node_modules/ node_modules/
COPY --from=packages /build/platform/node_modules/ platform/node_modules/
COPY --from=packages /build/mcp/node_modules/ mcp/node_modules/
COPY mcp/server.mjs mcp/guide.mjs mcp/
COPY package.json ./
COPY brands/ brands/
COPY profiles/ profiles/
COPY images/ images/
COPY src/ src/
COPY web/ web/
COPY platform/ platform/
COPY --from=recorder_extension /recorder.zip platform/.local/recorder.zip
COPY --from=recorder_extension /extension/manifest.json extension/manifest.json
ENV NODE_ENV=production HOME=/tmp PORT=4175
USER node
RUN node --input-type=module -e "await import('./platform/dev.mjs'); await import('./platform/render-worker.mjs'); await import('./platform/aks-orchestrator.mjs'); await import('@napi-rs/canvas')" \
    && ffmpeg -version >/dev/null && ffprobe -version >/dev/null
EXPOSE 4175
CMD ["node","platform/serve.mjs"]
