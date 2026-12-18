FROM node:24-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5 AS base

FROM base AS packages
WORKDIR /build
COPY package.json package-lock.json ./
# Use the root lock for the same fonts and native canvas versions as Studio.
RUN node --input-type=commonjs -e "const pkg=require('./package.json'); for (const key of ['playwright','kokoro-js']) delete pkg.dependencies[key]; require('fs').writeFileSync('package.json',JSON.stringify(pkg))" \
    && npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM base
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=packages /build/node_modules/@fontsource/ node_modules/@fontsource/
COPY --from=packages /build/node_modules/@napi-rs/ node_modules/@napi-rs/
COPY --from=packages /build/node_modules/yaml/ node_modules/yaml/
COPY package.json ./
COPY src/evidence.js src/redact.js src/
COPY src/presentation.js src/camera.js src/brand.js src/watermark.js src/
COPY images/logo-full.png images/logo-mark.png images/logo-full-with-domain.png images/
COPY brands/itsademo.yaml brands/
COPY platform/browser-render.mjs platform/
COPY web/local-assembly.mjs web/local-masks.mjs web/local-audio.mjs web/
COPY web/public/cut-plan.mjs web/public/annotation-plan.mjs web/public/camera-plan.mjs web/public/title-card.mjs web/public/mask-plan.mjs web/public/mix-plan.mjs web/public/caption-plan.mjs web/public/
COPY platform/render.mjs platform/render-io.mjs platform/
ENV NODE_ENV=production HOME=/tmp
USER node
RUN node --input-type=module -e "await import('./web/local-assembly.mjs'); await import('@napi-rs/canvas')" \
    && ffmpeg -version && ffprobe -version
WORKDIR /tmp
ENTRYPOINT ["node","/app/platform/render.mjs","--stdio"]
