# syntax=docker/dockerfile:1.7
#
# Multi-stage build สำหรับ Next.js (output: 'standalone')
#
# Build:
#   docker build --secret id=dotenv,src=.env -t dorm-web .
#
# .env ถูก mount เข้ามาเฉพาะตอน `pnpm build` เท่านั้น (BuildKit secret) — ไม่ถูกเก็บลง layer ของ image
# เพราะ server/share/dto/env.dto.ts parse process.env ตอน import module และ next build import module
# ตอน "Collecting page data" — runtime ส่ง env ผ่าน env_file ของ docker-compose แทน

ARG NODE_VERSION=22-alpine

# ---------- deps: ติดตั้ง dependency ----------
FROM node:${NODE_VERSION} AS deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
# --ignore-scripts: ข้าม postinstall (prisma generate) เพราะ schema ยังไม่ถูก copy เข้ามาใน stage นี้
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts

# ---------- builder: prisma generate + next build ----------
FROM node:${NODE_VERSION} AS builder
WORKDIR /app
RUN corepack enable
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# prisma.config.ts เรียก env("DATABASE_URL") ซึ่ง throw ถ้าไม่มีค่า — generate ไม่ได้ต่อ DB จริง ใช้ค่า dummy ได้
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" pnpm exec prisma generate
RUN --mount=type=secret,id=dotenv,target=/app/.env \
    pnpm build

# ---------- runner: image สำหรับรันจริง ----------
FROM node:${NODE_VERSION} AS runner
WORKDIR /app
# เวอร์ชันที่แอปแสดงให้ผู้ใช้ที่ login แล้ว (server/share/libs/appVersion.ts) — CI ส่งค่าเดียวกับ label org.opencontainers.image.version/
# revision ของ image (.github/workflows/docker-image.yml) ว่าง = build นอก CI แสดง "dev" — ประกาศใน runner เท่านั้น ไม่ทำให้ cache ของ builder หลุด
ARG APP_VERSION=""
ARG APP_REVISION=""
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    APP_VERSION=${APP_VERSION} \
    APP_REVISION=${APP_REVISION}

RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# email template ถูกอ่านด้วย readFileSync(join(process.cwd(), ...)) — Next file tracing ตามไม่เจอ ต้อง copy เอง
COPY --from=builder --chown=nextjs:nodejs /app/server/share/email/email-templates ./server/share/email/email-templates

USER nextjs
EXPOSE 3000

# /signin เป็นหน้า public (proxy.ts ไม่ redirect) — ใช้เช็คว่า server render หน้าได้จริง
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:3000/signin || exit 1

CMD ["node", "server.js"]
