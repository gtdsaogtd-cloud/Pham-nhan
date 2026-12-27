const http = require("node:http");
const crypto = require("node:crypto");

const {
  DISCORD_TOKEN,
  CLIENT_ID,
  DISCORD_PUBLIC_KEY,
  PORT = "10000"
} = process.env;

if (!DISCORD_TOKEN || !CLIENT_ID || !DISCORD_PUBLIC_KEY) {
  console.error("Missing DISCORD_TOKEN, CLIENT_ID, or DISCORD_PUBLIC_KEY environment variable.");
  process.exit(1);
}

if (!/^[a-f0-9]{64}$/i.test(DISCORD_PUBLIC_KEY)) {
  console.error("DISCORD_PUBLIC_KEY must be 64 hexadecimal characters.");
  process.exit(1);
}

const publicKeyDerPrefix = Buffer.from("302a300506032b6570032100", "hex");
const publicKey = crypto.createPublicKey({
  key: Buffer.concat([publicKeyDerPrefix, Buffer.from(DISCORD_PUBLIC_KEY, "hex")]),
  format: "der",
  type: "spki"
});

function verifyDiscordRequest(rawBody, signature, timestamp) {
  if (!signature || !timestamp || !/^[a-f0-9]{128}$/i.test(signature)) {
    return false;
  }

  const timestampSeconds = Number(timestamp);
  if (!Number.isFinite(timestampSeconds) ||
      Math.abs(Date.now() / 1000 - timestampSeconds) > 300) {
    return false;
  }

  try {
    return crypto.verify(
      null,
      Buffer.concat([Buffer.from(timestamp), rawBody]),
      publicKey,
      Buffer.from(signature, "hex")
    );
  } catch {
    return false;
  }
}

async function registerSlashCommands() {
  const endpoint = `https://discord.com/api/v10/applications/${CLIENT_ID}/commands`;
  const response = await fetch(endpoint, {
    method: "PUT",
    headers: {
      Authorization: `Bot ${DISCORD_TOKEN}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify([
      {
        name: "ping",
        description: "Kiểm tra bot có hoạt động không."
      }
    ]),
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    const details = (await response.text()).slice(0, 500);
    throw new Error(`Discord command registration failed (${response.status}): ${details}`);
  }

  console.log("Slash command /ping registered.");
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

const server = http.createServer((request, response) => {
  if (request.method === "GET" && request.url === "/health") {
    return sendJson(response, 200, { ok: true });
  }

  if (request.method !== "POST" || request.url !== "/interactions") {
    return sendJson(response, 404, { error: "Not found" });
  }

  const chunks = [];
  let bodySize = 0;
  const maxBodySize = 1024 * 1024;

  request.on("data", (chunk) => {
    bodySize += chunk.length;
    if (bodySize > maxBodySize) {
      sendJson(response, 413, { error: "Request too large" });
      request.destroy();
      return;
    }
    chunks.push(chunk);
  });

  request.on("end", () => {
    if (response.writableEnded) return;

    const rawBody = Buffer.concat(chunks);
    const signature = request.headers["x-signature-ed25519"];
    const timestamp = request.headers["x-signature-timestamp"];

    if (!verifyDiscordRequest(rawBody, signature, timestamp)) {
      return sendJson(response, 401, { error: "Invalid request signature" });
    }

    let interaction;
    try {
      interaction = JSON.parse(rawBody.toString("utf8"));
    } catch {
      return sendJson(response, 400, { error: "Invalid JSON" });
    }

    // Discord sends type 1 when checking that the Interactions URL is valid.
    if (interaction.type === 1) {
      return sendJson(response, 200, { type: 1 });
    }

    // Type 2 is an application command interaction.
    if (interaction.type === 2 && interaction.data?.name === "ping") {
      return sendJson(response, 200, {
        type: 4,
        data: {
          content: "Pong! Bot đang hoạt động.",
          flags: 64
        }
      });
    }

    return sendJson(response, 200, {
      type: 4,
      data: { content: "Lệnh này chưa được hỗ trợ." }
    });
  });

  request.on("error", () => {
    if (!response.writableEnded) {
      sendJson(response, 400, { error: "Could not read request" });
    }
  });
});

server.listen(Number(PORT), "0.0.0.0", () => {
  console.log(`HTTP interactions server listening on port ${PORT}.`);
  registerSlashCommands().catch((error) => {
    console.error("Could not register Discord slash commands:", error.message);
  });
});

process.on("SIGTERM", () => {
  console.log("SIGTERM received; shutting down.");
  server.close(() => process.exit(0));
});

process.on("SIGINT", () => {
  server.close(() => process.exit(0));
});
