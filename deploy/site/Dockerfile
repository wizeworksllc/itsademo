# Marketing site for itsademo.app: the home and "your AI" pages from web/public,
# served as static files. Studio lives on studio.itsademo.app.
# Build from the repository root: docker build -f deploy/site/Dockerfile .
FROM node:24-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5 AS fonts
WORKDIR /build
COPY package.json package-lock.json ./
RUN node --input-type=commonjs -e "const pkg=require('./package.json'); pkg.dependencies=Object.fromEntries(Object.entries(pkg.dependencies).filter(([k])=>k.startsWith('@fontsource/'))); require('fs').writeFileSync('package.json',JSON.stringify(pkg))" \
    && npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
    && mkdir /out \
    && for f in inter-400 inter-500 inter-700 montserrat-700 montserrat-800; do \
         family=${f%-*}; weight=${f#*-}; \
         cp node_modules/@fontsource/$family/files/$family-latin-$weight-normal.woff2 /out/$f.woff2; \
       done

FROM nginxinc/nginx-unprivileged:1.29-alpine
COPY deploy/site/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=fonts /out/ /usr/share/nginx/html/
COPY web/public/index.html web/public/your-ai.html web/public/forma.html \
     web/public/recorder.html web/public/recorder-privacy.html web/public/forma.itsademo.json \
     web/public/privacy.html web/public/terms.html \
     web/public/site-connections.html web/public/recording-storage.html \
     web/public/site-connections.css web/public/site-connections.mjs \
     web/public/base.css web/public/site.css web/public/your-ai.css \
     web/public/site.mjs web/public/ui.mjs web/public/your-ai.mjs web/public/model.mjs \
     web/public/frame-1.png web/public/frame-6.png web/public/frame-11.png \
     web/public/showcase.mp4 web/public/guide.mp4 /usr/share/nginx/html/
COPY images/logo-full.png /usr/share/nginx/html/logo.png
COPY images/logo-mark.png /usr/share/nginx/html/mark.png
# Account emails load the mark from here (platform/email/kit.mjs).
COPY images/email/mark.png /usr/share/nginx/html/email/mark.png
COPY images/favicon-128.png /usr/share/nginx/html/favicon.png
# AI stores and the MCP server show this icon.
COPY images/favicon-512.png /usr/share/nginx/html/icon-512.png
COPY deploy/site/mcp-registry-auth.txt /usr/share/nginx/html/mcp-registry-auth.txt
COPY images/favicon.ico /usr/share/nginx/html/favicon.ico
EXPOSE 8080
