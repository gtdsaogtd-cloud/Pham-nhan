# Pham-nhan Discord Bot

Discord.js Gateway bot hosted as a Render Free Web Service, with a lightweight HTTP health endpoint.

## Environment variables

- `DISCORD_TOKEN`: Discord bot token.
- `CLIENT_ID`: Discord application ID, used to register the global `/ping` command.
- `PORT`: supplied by Render automatically.

Set secrets in Render Environment. Never commit real tokens to GitHub.

## Run locally

```bash
npm install
DISCORD_TOKEN=... CLIENT_ID=... npm start
```

## Health check

- `GET /health` returns HTTP 200 and `{"status":"ok","discord":"connected"}` while the Discord Gateway client is ready.
- It returns HTTP 503 and `{"status":"degraded","discord":"disconnected"}` when the client is not ready.

The health endpoint does not replace the Discord Gateway connection.
