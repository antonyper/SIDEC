# syntax=docker/dockerfile:1.7
FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY vendor ./vendor
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run lint && npm run build
# Signing imports the bindings; the real delegate secret is supplied only at runtime.
RUN --mount=type=secret,id=luxel_signing_key \
    if [ -s /run/secrets/luxel_signing_key ]; then \
      LUXEL_SESSION_DELEGATE_SECRET=build-time-placeholder-not-a-credential \
      LUXEL_SIGNING_KEY="$(cat /run/secrets/luxel_signing_key)" ./node_modules/.bin/luxel sign; \
    fi

FROM node:22-alpine
WORKDIR /app
ARG BACKEND_URL=http://sidec-backend:8000
ENV NODE_ENV=production
ENV PORT=3000
ENV SIDEC_LUXEL_BACKEND_URL=$BACKEND_URL
COPY --from=builder --chown=node:node /app ./
USER node
EXPOSE 3000
CMD ["node", "server/start.mjs"]
