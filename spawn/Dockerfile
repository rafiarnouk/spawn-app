# getspawn.com web: Vite build served by web-server.js (Railway).
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Vite inlines this at build time (Railway passes service variables to ARGs).
ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY api ./api
COPY web-server.js ./
# Small footprint: the OG card renderer is the only memory-heavy part.
CMD ["node", "--max-old-space-size=192", "web-server.js"]
