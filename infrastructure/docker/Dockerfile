FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts packages/contracts
RUN npm ci
COPY . .
RUN npm run db:generate && npm --prefix apps/api run build

FROM base AS api
RUN mkdir -p /app/uploads && chown node:node /app/uploads
USER node
EXPOSE 4000
CMD ["npm", "--prefix", "apps/api", "start"]

FROM base AS web
ENV API_INTERNAL_URL=http://api:4000
RUN npm --prefix apps/web run build
USER node
EXPOSE 3000
CMD ["npm", "--prefix", "apps/web", "start"]
