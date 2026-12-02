# syntax=docker/dockerfile:1

# ---------- 1. deps ----------
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ---------- 2. build ----------
FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Bundle script migrate thành 1 file để không cần node_modules ở runtime
RUN npx esbuild scripts/migrate.mjs --bundle --platform=node --external:pg-native --outfile=scripts/migrate.cjs \
  && npm run build

# ---------- 3. runner ----------
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001

# Standalone output của Next
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs:nodejs /app/public ./public
# Script migrate đã bundle (chạy được với node thuần)
COPY --from=build --chown=nextjs:nodejs /app/scripts/migrate.cjs ./scripts/migrate.cjs
# Migration SQL
COPY --from=build --chown=nextjs:nodejs /app/drizzle ./drizzle

USER nextjs
EXPOSE 3000

# Chạy migrate trước khi khởi động server
CMD ["sh", "-c", "node scripts/migrate.cjs && node server.js"]
