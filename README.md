# Project Zaynora

Monorepo layout separated into backend (`apps/api`) and frontend (`apps/web`).

## Structure

```text
project-zaynora/
├── apps/
│   ├── api/
│   │   ├── main.go                 # API entry point
│   │   ├── internal/
│   │   │   ├── server/             # HTTP routes, feature handlers, SSE, bot gateway and TURN
│   │   │   ├── database/           # MySQL connection pool, schema migrations and seed data
│   │   │   ├── model/              # Shared types, grouped by feature
│   │   │   ├── media/              # YouTube and Klipy clients
│   │   │   ├── uploads/            # File validation, serving and image resizing
│   │   │   ├── credentials/        # Password hashing and verification
│   │   │   ├── httpx/              # HTTP compression middleware
│   │   │   └── textutil/           # Shared text helpers
│   │   └── uploads/                # Uploaded files served under /uploads/
│   └── web/        # Static web client (HTML, CSS, JS, images, SDK)
├── .gitignore
└── README.md
```

Register HTTP routes in `apps/api/internal/server/routes.go` and place handlers in the corresponding feature file. Schema upgrades run in order through `Migrate` in `apps/api/internal/database/schema.go`.

## Running with Docker Compose

```bash
cp .env.example .env   # fill in the three required passwords
docker compose up -d --build
```

Open <http://localhost:8090>. MariaDB data and uploads are kept in named volumes; `docker compose down -v` deletes them.

On a Linux server, run the API on the host network so that TURN relay ports are reachable (set `ZAYNORA_PUBLIC_IP`, open UDP in the firewall):

```bash
docker compose -f docker-compose.yml -f docker-compose.host.yml up -d --build
```

`yt-dlp` is installed at image build time; update it with `docker compose build --no-cache app`.

> A fresh database is seeded with demo accounts (`deniz`, `melis`, `kaan`, `selin`, `emir`) that all use the password `123456`. Change or remove them before exposing the server.

## Running the API & Web Server

```bash
cd apps/api
go run .
```

### Optional Environment Variables

- `ZAYNORA_WEB_DIR` — Override path to `apps/web` (auto-detected by default).
- `ZAYNORA_UPLOADS_DIR` — Override path to `uploads/` (defaults to `./uploads` inside `apps/api`).
- `ZAYNORA_DSN` — MySQL/MariaDB connection string.
- `ZAYNORA_PUBLIC_IP` — Public IP for the built-in STUN/TURN server.

## Profile effects

The store ships 3 WebGL sprite-sheet packs (Karanlık Samuray, Gölge Ejderi, Kutsal Melek) and 16 Zaynora Katalog packs. Each pack includes an avatar decoration, a profile card effect and a nameplate. Assets live in `apps/web/img/effects` and `apps/web/img/zaynora-katalog`. Catalog metadata is in `apps/web/js/cosmetic-catalog.js` and the renderer is `apps/web/js/webgl-profil-efekti.js`. Store entries are in `apps/api/internal/model/store.go` and are seeded into the database on startup.

## Social features

- **Queue voting:** anyone in a listening room can upvote queued tracks. The queue is ranked by votes, and "Sıradakini Başlat" plays the top-voted track.
- **Music showcase:** profiles show the 5 most-played tracks of the last 30 days plus weekly stats (plays, unique tracks, active days, top artist). Hidden when the user turns off activity sharing. History older than 90 days is pruned.
- **Daily effect chest:** once a day, a user can open a chest that equips a random unowned cosmetic for 24 hours. When it expires, their previous choice comes back.
- **Listening party links:** `/parti/<username>` connects the visitor to that user's live playback. Visitors who are not signed in are asked to sign up first and join automatically afterwards.

## Notes for self-hosting

- Copy `.env.example` to `.env` and set strong passwords. Never commit `.env`.
- On a fresh database, demo users are seeded with the password `123456`. Change or delete them before going public.
- `zaynora.example.com` is a placeholder domain. Replace it with your own (TURN realm, SDK base URL, legal page).

## Credits

Originally built by [erentuncer338-stack](https://github.com/erentuncer338-stack) and contributors as Project Sonora, with profile effects by [fin4j1881-blip](https://github.com/fin4j1881-blip).

## License

[MIT](LICENSE)
