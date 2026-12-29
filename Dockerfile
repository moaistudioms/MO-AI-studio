FROM node:24-bookworm-slim AS web
WORKDIR /app
COPY سایت/package*.json ./
RUN npm ci
COPY سایت/ ./
RUN npm run build
FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY *.mjs ./
COPY --from=web /app/dist ./سایت/dist
ENV HOST=0.0.0.0 PORT=4010
USER node
CMD ["node","server.mjs"]
