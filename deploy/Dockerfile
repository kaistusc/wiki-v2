FROM node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e AS build
ENV HUSKY=0 NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_KAI_DEV=1
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack pnpm install --frozen-lockfile
COPY . .
RUN test -s app/api/build/route.ts
RUN --network=none node unit.cjs && node --experimental-strip-types --test tests/*.test.mjs
RUN --network=none corepack pnpm run build --webpack

FROM node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_KAI_DEV=1
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/package.json /app/next.config.ts ./
COPY --from=build --chown=node:node /app/.next ./.next
USER node
CMD ["node","node_modules/next/dist/bin/next","start","-H","0.0.0.0"]
