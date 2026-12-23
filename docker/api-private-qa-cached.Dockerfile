ARG CACHE_BASE=uokay-api-cache-pinned:explicit-id-required
FROM ${CACHE_BASE}
ARG SOURCE_REVISION
ARG BASE_IMAGE_ID
ARG SOURCE_ARCHIVE_SHA256
LABEL org.opencontainers.image.revision=${SOURCE_REVISION} \
      org.opencontainers.image.title="UOkay API (private QA cached dependency build)" \
      io.uokay.scope="private-qa-development" \
      io.uokay.cache-base-image-id=${BASE_IMAGE_ID} \
      io.uokay.source-archive-sha256=${SOURCE_ARCHIVE_SHA256}
USER root
WORKDIR /workspace
RUN rm -rf /workspace/apps/api/src /workspace/apps/api/prisma /workspace/apps/api/dist /workspace/packages/contracts/src
COPY apps/api/src/ ./apps/api/src/
COPY apps/api/prisma/ ./apps/api/prisma/
COPY apps/api/prisma.config.ts apps/api/tsconfig.json apps/api/tsconfig.build.json apps/api/nest-cli.json ./apps/api/
COPY packages/contracts/src/ ./packages/contracts/src/
COPY packages/contracts/tsconfig.json ./packages/contracts/
COPY docker/api-entrypoint.mjs ./docker/api-entrypoint.mjs
RUN --network=none test "$(pnpm --version)" = 11.25.0 \
    && export NODE_OPTIONS=--max-old-space-size=768 DATABASE_URL=postgresql://qa_build@127.0.0.1:1/unused CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1 \
    && pnpm --filter @uokay/api exec prisma validate \
    && pnpm --filter @uokay/api db:generate \
    && pnpm --filter @uokay/api build \
    && test -s apps/api/dist/src/main.js \
    && test -s apps/api/dist/src/auth.service.js \
    && test -s apps/api/dist/src/release-notes.controller.js \
    && test -s apps/api/dist/src/spin-admob-ssv.js \
    && test -s apps/api/dist/src/location-detection.js
ENV NODE_ENV=development
USER node
EXPOSE 8080
ENTRYPOINT ["node"]
CMD ["docker/api-entrypoint.mjs"]

