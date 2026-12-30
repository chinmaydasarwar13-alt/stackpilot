# Stage 1: Build Vite frontend (with Brotli & Gzip pre-compressed assets)
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Stage 2: Stateless API runtime (runs as non-root user)
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
ENV COOKIE_SECURE=true
RUN addgroup -S stackpilot && adduser -S stackpilot -G stackpilot
COPY --chown=stackpilot:stackpilot package.json ./
COPY --chown=stackpilot:stackpilot server ./server
COPY --chown=stackpilot:stackpilot --from=builder /app/dist ./dist
USER stackpilot
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s \
  CMD node -e "fetch('http://127.0.0.1:3001/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/index.mjs"]
