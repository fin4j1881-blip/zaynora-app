# Build context repo köküdür (bkz. docker-compose.yml).

FROM golang:1.27-alpine AS build
WORKDIR /src
COPY apps/api/go.mod apps/api/go.sum ./
RUN go mod download
COPY apps/api/ ./
# timetzdata: DSN'deki loc=... için saat dilimi verisini binary'ye gömer.
RUN CGO_ENABLED=0 go build -trimpath -tags timetzdata -ldflags="-s -w" -o /out/zaynora .

# yt-dlp, YouTube için bir JavaScript çalışma zamanına (Deno) ihtiyaç duyar.
FROM denoland/deno:bin AS deno

FROM python:3.13-slim
RUN pip install --no-cache-dir "yt-dlp[default]"
COPY --from=deno /deno /usr/local/bin/deno

RUN useradd --system --uid 10001 --create-home zaynora
WORKDIR /app
COPY --from=build /out/zaynora /usr/local/bin/zaynora
COPY apps/web ./web
# Boş bir volume ilk bağlandığında repodaki dosyalar (rozetler vb.) içine kopyalanır.
COPY --chown=zaynora:zaynora apps/api/uploads ./uploads

ENV ZAYNORA_WEB_DIR=/app/web \
    ZAYNORA_UPLOADS_DIR=/app/uploads

USER zaynora
EXPOSE 8090/tcp 3478/udp
CMD ["zaynora"]
