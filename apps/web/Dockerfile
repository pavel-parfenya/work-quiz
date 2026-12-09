FROM node:22-bookworm-slim AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

RUN npm ci

COPY packages/shared packages/shared
COPY apps/web apps/web

RUN npm run build:shared && npm run build:web

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3333
ENV API_INTERNAL_URL=http://api:4444

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

RUN npm ci --omit=dev --workspace @work-quiz/shared --workspace @work-quiz/web --include-workspace-root \
  && chown -R node:node /app

COPY --from=builder --chown=node:node /app/packages/shared/dist packages/shared/dist
COPY --from=builder --chown=node:node /app/apps/web/.next apps/web/.next
COPY --from=builder --chown=node:node /app/apps/web/public apps/web/public
COPY --from=builder --chown=node:node /app/apps/web/next.config.ts apps/web/next.config.ts

USER node
EXPOSE 3333

HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3333/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "--workspace", "@work-quiz/web", "run", "start"]
