const http = require("node:http");
const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  MessageFlags,
  PermissionFlagsBits
} = require("discord.js");
const database = require("./src/database");
const petCommands = require("./src/pet-commands");

const { DISCORD_TOKEN, CLIENT_ID, PORT = "10000" } = process.env;

if (!DISCORD_TOKEN || !CLIENT_ID) {
  console.error("Missing DISCORD_TOKEN or CLIENT_ID environment variable.");
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const spamCooldowns = new Map();
const SPAM_COOLDOWN_MS = 60_000;
const SPAM_INTERVAL_MS = 2_000;
const MAX_SPAM_COUNT = 5;

const commands = [
  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Kiểm tra bot có hoạt động không.")
    .toJSON(),
  new SlashCommandBuilder()
    .setName("spam")
    .setDescription("Gửi một số tin nhắn thử nghiệm trong kênh hiện tại.")
    .addStringOption(option =>
      option
        .setName("noidung")
        .setDescription("Nội dung tin nhắn (không ping thành viên).")
        .setRequired(true)
        .setMaxLength(1800)
    )
    .addIntegerOption(option =>
      option
        .setName("solan")
        .setDescription("Số lần gửi, tối đa 5.")
        .setRequired(true)
        .setMinValue(1)
        .setMaxValue(MAX_SPAM_COUNT)
    )
    .toJSON(),
  ...petCommands.commands
];

async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(DISCORD_TOKEN);
  await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
  console.log("Slash commands registered: /ping, /spam and Linh Thu commands.");
}

async function handleSpamCommand(interaction) {
  if (!interaction.inGuild()) {
    await interaction.reply({
      content: "Lệnh này chỉ dùng được trong máy chủ Discord.",
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
    await interaction.reply({
      content: "Bạn cần quyền Quản lý tin nhắn để dùng lệnh này.",
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  const content = interaction.options.getString("noidung", true).trim();
  const count = interaction.options.getInteger("solan", true);
  if (!content) {
    await interaction.reply({
      content: "Nội dung tin nhắn không được để trống.",
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  const cooldownKey = `${interaction.guildId}:${interaction.user.id}`;
  const now = Date.now();
  const lastUsed = spamCooldowns.get(cooldownKey) || 0;
  const remaining = SPAM_COOLDOWN_MS - (now - lastUsed);
  if (remaining > 0) {
    await interaction.reply({
      content: `Vui lòng chờ ${Math.ceil(remaining / 1000)} giây trước khi dùng lại.`,
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  spamCooldowns.set(cooldownKey, now);
  await interaction.reply({
    content: `Đang gửi ${count} tin nhắn trong kênh này. Mỗi tin cách nhau 2 giây; lượt gửi có thể dừng nếu bot mất quyền.`,
    flags: MessageFlags.Ephemeral
  });

  for (let i = 0; i < count; i += 1) {
    try {
      await interaction.channel.send({
        content,
        allowedMentions: { parse: [] }
      });
    } catch (error) {
      console.error("Spam command send failed:", error.message);
      await interaction.followUp({
        content: `Đã dừng sau ${i}/${count} tin nhắn do lỗi gửi tin.`,
        flags: MessageFlags.Ephemeral
      }).catch(() => {});
      break;
    }
    if (i < count - 1) {
      await new Promise(resolve => setTimeout(resolve, SPAM_INTERVAL_MS));
    }
  }
}

function sendHealth(response) {
  const connected = client.isReady();
  const payload = {
    status: connected ? "ok" : "degraded",
    discord: connected ? "connected" : "disconnected",
    petDatabase: database.isDatabaseReady() ? "connected" : "unavailable"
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
      if (!response.headersSent) response.writeHead(503, { "Content-Type": "application/json; charset=utf-8" });
      if (!response.writableEnded) response.end(JSON.stringify({ status: "degraded", discord: "unknown" }));
      return;
    }
  }
  response.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify({ error: "Not found" }));
});

client.once("ready", (readyClient) => {
  console.log("Logged in as " + readyClient.user.tag);
});

client.on("interactionCreate", async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "ping") {
        await interaction.reply({ content: "Pong! Bot đang hoạt động.", flags: MessageFlags.Ephemeral });
        return;
      }
      if (interaction.commandName === "spam") {
        await handleSpamCommand(interaction);
        return;
      }
      await petCommands.handlePetCommand(interaction);
      return;
    }
    if (interaction.isButton()) {
      await petCommands.handlePetButton(interaction);
    }
  } catch (error) {
    console.error("Interaction handler error:", error);
    const payload = { content: "Bot gặp lỗi khi xử lý yêu cầu.", flags: MessageFlags.Ephemeral };
    if (interaction.replied || interaction.deferred) await interaction.followUp(payload).catch(() => {});
    else await interaction.reply(payload).catch(() => {});
  }
});

async function main() {
  server.listen(Number(PORT), "0.0.0.0", () => {
    console.log("Health server listening on port " + PORT + ".");
  });

  try {
    await database.initDatabase();
  } catch (error) {
    console.error("Pet PostgreSQL unavailable; /ping will remain online:", error.message);
  }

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

async function shutdown() {
  console.log("Shutdown signal received.");
  server.close();
  client.destroy();
  await database.closeDatabase().catch(() => {});
  process.exit(0);
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
