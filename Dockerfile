# Stage 1: Build the frontend and backend bundle
FROM node:20-alpine AS builder

# Install build dependencies for better-sqlite3 native compilation
RUN apk add --no-cache python3 make g++

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Prune devDependencies so only production node_modules remain
RUN npm prune --production

# Stage 2: Minimal runner stage
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Copy compiled frontend and bundled backend server
COPY --from=builder /app/dist ./dist
# Copy pruned production-ready node_modules (including native sqlite binaries built in Alpine)
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package*.json ./

# Create directory for persistent SQLite database
RUN mkdir -p /app/data

EXPOSE 3000

# Run the compiled common JS application server
CMD ["node", "dist/server.cjs"]