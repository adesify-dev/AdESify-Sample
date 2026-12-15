# Stage 1: Build Svelte 5 + Vite SPA
FROM node:22-alpine AS frontend-builder
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm install
COPY frontend/ ./
RUN npm run build

# Stage 2: Build Go backend (pure-Go SQLite via modernc.org/sqlite, CGO_ENABLED=0)
FROM golang:1.23-alpine AS backend-builder
WORKDIR /src/backend
COPY backend/ ./
RUN go mod tidy && CGO_ENABLED=0 GOOS=linux go build -o /out/signing-portal ./cmd/server

# Stage 3: Minimal runtime image
FROM alpine:3.20
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app
COPY --from=backend-builder /out/signing-portal /app/signing-portal
COPY --from=frontend-builder /src/frontend/dist /app/static

ENV PORT=8090 \
    STATIC_DIR=/app/static \
    PORTAL_DATA_DIR=/app/data \
    CERTS_DIR=/storage/certs

EXPOSE 8090
ENTRYPOINT ["/app/signing-portal"]
