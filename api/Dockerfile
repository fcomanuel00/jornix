# Imagen única: API NestJS + web (PWA) servida en la misma URL.
# Construir desde la raíz del repo:  docker build -f api/Dockerfile -t jornix .
FROM node:22-alpine AS build
WORKDIR /src/api
COPY api/package*.json ./
RUN npm ci
COPY api/ ./
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
ENV NODE_ENV=production PORT=3000 WEB_DIR=/srv/web
WORKDIR /srv/api
COPY --from=build /src/api/node_modules ./node_modules
COPY --from=build /src/api/dist ./dist
COPY api/migraciones ./migraciones
COPY api/package.json ./
COPY app/www /srv/web
USER node
EXPOSE 3000
CMD ["node", "dist/src/main.js"]
