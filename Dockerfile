FROM node:24-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

COPY index.html tsconfig*.json vite.config.ts ./
COPY server/security-headers.json ./server/
COPY public/ ./public/
COPY shared/ ./shared/
COPY src/ ./src/
ARG VITE_USE_MOCKS=false
ARG HERMES_UI_BUILD_VERSION
RUN npm run build

FROM node:24-alpine AS runtime

WORKDIR /app
LABEL org.opencontainers.image.licenses="MIT"
ENV NODE_ENV=production HOST=127.0.0.1 PORT=8080 HERMES_UI_ENV_FILE=/config/.env
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && mkdir /config && chown node:node /config
COPY LICENSE ./
COPY server/ ./server/
COPY shared/ ./shared/
COPY --from=build /app/dist/ ./dist/

USER node
EXPOSE 8080
CMD ["npm", "start"]
