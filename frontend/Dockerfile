FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 BACKEND_ORIGIN=http://backend SPEKTRE_STANDALONE=1
RUN npm run build \
    && mkdir -p public .next/standalone/.next \
    && cp -R public .next/standalone/public \
    && cp -R .next/static .next/standalone/.next/static

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
USER node
EXPOSE 3000
CMD ["node", "server.js"]
