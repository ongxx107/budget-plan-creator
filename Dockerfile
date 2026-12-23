# syntax=docker/dockerfile:1

# --- Build the shared package and both apps ----------------------------------
FROM node:24-slim AS build
WORKDIR /app

# The Prisma command-line tool looks for OpenSSL. This stage runs it to generate the database
# client and, from docker-compose.yml, to apply migrations. The app itself does not need it.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci

COPY . .
RUN npm run build

# --- Runtime: the API, serving the built web app ------------------------------
FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
# npm ci checks the lockfile against every workspace, so the web manifest is needed too.
COPY apps/web/package.json apps/web/
# Without optional packages as well: the Prisma client names the Prisma command-line tool as
# an optional peer, which would bring it, its engines and TypeScript into this image. The app
# needs none of them; migrations run from the build stage (see docker-compose.yml).
RUN npm ci --omit=dev --omit=optional --workspace apps/api --workspace packages/shared \
  && npm cache clean --force

COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/web/dist apps/web/dist

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s \
  CMD node -e "fetch('http://localhost:3000/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "apps/api/dist/main.js"]
