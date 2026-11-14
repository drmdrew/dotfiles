# Sandboxed renderer for the excalidraw skill

# node:26-bookworm-slim, pinned by (multi-arch) digest. To update: docker pull
# node:26-bookworm-slim, then copy its RepoDigests entry here.
ARG NODE_IMAGE=node:26-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9

FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
# No install scripts run; esbuild and @napi-rs/canvas native binaries
RUN npm ci --ignore-scripts --no-audit --no-fund --loglevel=error
COPY render.mjs globals.mjs ./
RUN ./node_modules/.bin/esbuild render.mjs --bundle --platform=node --format=esm \
      --outfile=dist/render.mjs --external:@napi-rs/canvas \
      --loader:.css=empty --loader:.woff2=empty --log-level=error \
      "--banner:js=import{createRequire}from'module';const require=createRequire(import.meta.url);"

# Runtime: just node, the bundle, the native canvas module and the fonts.
FROM ${NODE_IMAGE}
WORKDIR /app
COPY --from=build /app/dist/render.mjs dist/render.mjs
COPY --from=build /app/node_modules/@napi-rs node_modules/@napi-rs
COPY --from=build /app/node_modules/@excalidraw/excalidraw/dist/prod/fonts node_modules/@excalidraw/excalidraw/dist/prod/fonts
USER node
ENTRYPOINT ["node", "/app/dist/render.mjs"]
