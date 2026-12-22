# Private QA / development only. Not production infrastructure.
# Docker Official Images manifest index verified for Node 24 on Debian Bookworm.
FROM docker.io/library/node:24-bookworm@sha256:94e2ee3f505eff24c7ce2b866a6df9285f9652c42c9beefd1070ec3effc13e1f

ARG SOURCE_REVISION
LABEL org.opencontainers.image.revision=${SOURCE_REVISION} \
      org.opencontainers.image.title="UOkay API (private QA)" \
      io.uokay.scope="private-qa-development"

WORKDIR /workspace
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY patches/ ./patches/
COPY packages/contracts/ ./packages/contracts/
COPY apps/api/ ./apps/api/

# API-only staging omits the mobile workspace; allow the unused Expo patch here only.
RUN printf '\nallowUnusedPatches: true\n' >> pnpm-workspace.yaml

# Corepack reads package.json's exact pin. Keep the frozen lockfile, normal
# integrity and age policies, and the repository's allowBuilds configuration.
RUN corepack enable \
    && test "$(pnpm --version)" = 11.25.0 \
    && CI=true pnpm --filter '@uokay/api...' install --frozen-lockfile

# Prisma config requires a syntactically valid URL even for generation.
# The loopback placeholder isn't used to connect; no migrations or seed run.
RUN DATABASE_URL=postgresql://qa_build@127.0.0.1:1/unused \
    pnpm --filter @uokay/api db:generate \
    && pnpm --filter @uokay/api build \
    && test -s apps/api/dist/src/main.js \
    && test -s apps/api/dist/src/auth.service.js \
    && test -s apps/api/dist/src/release-notes.controller.js

COPY docker/api-entrypoint.mjs ./docker/api-entrypoint.mjs

ENV NODE_ENV=development
USER node
EXPOSE 8080
ENTRYPOINT ["node"]
CMD ["docker/api-entrypoint.mjs"]