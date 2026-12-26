# Pham-nhan Discord Bot

Node.js Discord bot deployed as a Render Background Worker.

## Required environment variables

- `DISCORD_TOKEN`: bot token from the Discord Developer Portal.
- `CLIENT_ID`: Discord application ID.

Set both values in Render Environment. Do not commit real tokens to GitHub.

## Run locally

```bash
npm install
DISCORD_TOKEN=... CLIENT_ID=... npm start
```

The starter bot provides the global slash command `/ping`.
