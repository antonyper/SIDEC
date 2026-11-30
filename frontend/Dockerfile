FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY vendor ./vendor
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run lint && npm run build

FROM node:22-alpine
WORKDIR /app
ARG BACKEND_URL=http://sidec-backend:8000
ENV NODE_ENV=production
ENV PORT=3000
ENV SIDEC_AEGIS_BACKEND_URL=$BACKEND_URL
COPY --from=builder --chown=node:node /app ./
USER node
EXPOSE 3000
CMD ["node", "server/start.mjs"]
