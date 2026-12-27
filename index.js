const http = require("node:http");
const { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder } = require("discord.js");

const { DISCORD_TOKEN, CLIENT_ID, PORT = "10000" } = process.env;

if (!DISCORD_TOKEN || !CLIENT_ID) {
  console.error("Missing DISCORD_TOKEN or CLIENT_ID environment variable.");
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

const commands = [
  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Kiểm tra bot có hoạt động không.")
    .toJSON()
];

async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(DISCORD_TOKEN);
  await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
  console.log("Slash commands registered.");
}

function sendHealth(response) {
  const connected = client.isReady();
  const payload = {
    status: connected ? "ok" : "degraded",
    discord: connected ? "connected" : "disconnected"
  };

  response.writeHead(connected ? 200 : 503, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

const server = http.createServer((request, response) => {
  if (request.method === "GET" && request.url === "/health") {
    try {
      return sendHealth(response);
    } catch (error) {
      console.error("Health endpoint error:", error.message);
      if (!response.headersSent) {
        response.writeHead(503, { "Content-Type": "application/json; charset=utf-8" });
      }
      if (!response.writableEnded) {
        response.end(JSON.stringify({ status: "degraded", discord: "unknown" }));
      }
      return;
    }
  }

  response.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify({ error: "Not found" }));
});

client.once("ready", (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag}`);
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === "ping") {
    await interaction.reply({ content: "Pong! Bot đang hoạt động.", ephemeral: true });
  }
});

async function main() {
  server.listen(Number(PORT), "0.0.0.0", () => {
    console.log(`Health server listening on port ${PORT}.`);
  });

  await registerCommands();
  await client.login(DISCORD_TOKEN);
}

process.on("unhandledRejection", (error) => {
  console.error("Unhandled promise rejection:", error);
});

main().catch((error) => {
  console.error("Bot startup failed:", error);
  server.close();
  client.destroy();
  process.exit(1);
});

process.on("SIGTERM", () => {
  console.log("SIGTERM received; shutting down.");
  server.close();
  client.destroy();
  process.exit(0);
});
