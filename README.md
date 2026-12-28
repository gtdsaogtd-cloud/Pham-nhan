# Pham-nhan Discord Bot

Discord.js Gateway bot hosted as a Render Free Web Service, with a lightweight HTTP health endpoint and an interactive Linh Thu RPG module.

## Environment variables

- `DISCORD_TOKEN`: Discord bot token.
- `CLIENT_ID`: Discord application ID.
- `DATABASE_URL`: PostgreSQL connection string for the pet game. Optional during initial bot startup; without it, /ping remains online and pet commands show a database setup notice.
- `DATABASE_SSL`: Set to `true` only when the PostgreSQL provider requires TLS (for example, an external database URL). For Render internal same-region connections, leave unset.
- `PORT`: supplied by Render automatically.

Set secrets in Render Environment. Never commit real tokens or database credentials to GitHub.

## Linh Thu commands

- `/pet-bat-dau`: choose one of Bạch Hồ, Phong Lang, or Huyền Quy.
- `/pet`: open the interactive pet dashboard.
- `/pet-bo-suu-tap`: view owned pets.
- `/pet-tu-luyen`: gain EXP (30-minute cooldown).
- `/pet-cho-an`: increase bond (6-hour cooldown).
- `/pet-dau`: start a turn-based battle against a random creature.
- `/pet-bang-xep-hang`: top 10 active pets.
- `/pet-dex`: view starter creature information.
- `/ping`: retained health test command.

The database schema is created automatically on startup when DATABASE_URL is configured and reachable.

## Run locally

```bash
npm install
DISCORD_TOKEN=... CLIENT_ID=... DATABASE_URL=... npm start
```

## Health check

- `GET /health` returns HTTP 200 while the Discord Gateway client is ready.
- The JSON response includes the pet database connection state.
