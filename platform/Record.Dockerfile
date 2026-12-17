FROM node:24-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5 AS base

FROM base AS browser
WORKDIR /app
COPY package.json package-lock.json ./
RUN node --input-type=commonjs -e "const pkg=require('./package.json'); delete pkg.dependencies['kokoro-js']; require('fs').writeFileSync('package.json',JSON.stringify(pkg))" \
    && npm ci --omit=dev --ignore-scripts --no-audit --no-fund
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && node node_modules/playwright/cli.js install --with-deps --only-shell chromium \
    && rm -rf /var/lib/apt/lists/* /root/.npm

FROM browser
COPY brands/ brands/
COPY images/ images/
COPY src/ src/
COPY web/ web/
COPY platform/ platform/
ENV NODE_ENV=production HOME=/tmp
USER node
RUN node --input-type=module -e "await import('./platform/record.mjs'); await import('./platform/aks-browser.mjs'); await import('./src/presentation.js')" \
    && ffmpeg -version && ffprobe -version
WORKDIR /tmp
ENTRYPOINT ["node","/app/platform/record.mjs","--stdio"]
