const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require("discord.js");
const db = require("./database");
const game = require("./pet-game");

const commands = [
  new SlashCommandBuilder().setName("pet-bat-dau").setDescription("Chọn linh thú khởi đầu của bạn."),
  new SlashCommandBuilder().setName("pet").setDescription("Mở trung tâm điều khiển Linh Thú."),
  new SlashCommandBuilder().setName("pet-bo-suu-tap").setDescription("Xem bộ sưu tập linh thú."),
  new SlashCommandBuilder().setName("pet-tu-luyen").setDescription("Tu luyện để nhận EXP (hồi sau 30 phút)."),
  new SlashCommandBuilder().setName("pet-cho-an").setDescription("Cho linh thú ăn để tăng thân thiết (hồi sau 6 giờ)."),
  new SlashCommandBuilder().setName("pet-dau").setDescription("Bắt đầu trận chiến theo lượt với yêu thú."),
  new SlashCommandBuilder().setName("pet-bang-xep-hang").setDescription("Xem top 10 người nuôi linh thú."),
  new SlashCommandBuilder().setName("pet-dex").setDescription("Xem bách khoa ba linh thú khởi đầu.")
].map((command) => command.toJSON());

function unavailableEmbed() {
  return new EmbedBuilder()
    .setColor(0xD97706)
    .setTitle("🗄️ Linh Thú đang bảo trì dữ liệu")
    .setDescription("PostgreSQL chưa được kết nối. Quản trị viên cần cấu hình DATABASE_URL trong Render Environment. Lệnh /ping vẫn hoạt động bình thường.");
}

function petEmbed(pet) {
  const species = game.getSpecies(pet.species_key);
  const nextExp = Number(pet.level) * 100;
  return new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle((species?.emoji || "🐾") + " " + pet.nickname + " · Linh Thú")
    .setDescription((species?.description || "Linh thú đồng hành.") + "\nCảnh giới: **" + (Number(pet.level) >= 20 ? "Tiên Thú" : Number(pet.level) >= 12 ? "Thánh Thú" : Number(pet.level) >= 6 ? "Yêu Thú" : Number(pet.level) >= 3 ? "Linh Thú" : "Ấu Thú") + "**")
    .addFields(
      { name: "⭐ Cấp độ", value: "Lv. " + pet.level + " · " + pet.exp + "/" + nextExp + " EXP", inline: true },
      { name: "❤️ HP", value: String(pet.hp), inline: true },
      { name: "⚔️ ATK", value: String(pet.atk), inline: true },
      { name: "🛡️ DEF", value: String(pet.defense), inline: true },
      { name: "🤝 Thân thiết", value: String(pet.bond) + "/100", inline: true },
      { name: "✨ Linh kỹ", value: species?.skill || "Linh kỹ", inline: true }
    )
    .setFooter({ text: "Phàm Nhân • Linh Thú V1" });
}

function dashboardRows(userId) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("petui:" + userId + ":train").setLabel("Tu luyện").setEmoji("⚔️").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("petui:" + userId + ":feed").setLabel("Cho ăn").setEmoji("🍎").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId("petui:" + userId + ":battle").setLabel("Chiến đấu").setEmoji("🐉").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId("petui:" + userId + ":collection").setLabel("Bộ sưu tập").setEmoji("📖").setStyle(ButtonStyle.Secondary)
    )
  ];
}

function battleEmbed(battle, pet, extraText) {
  const enemyPercent = Math.max(0, Math.round((Number(battle.enemy_hp) / Number(battle.enemy_max_hp)) * 100));
  const petPercent = Math.max(0, Math.round((Number(battle.pet_hp) / Number(battle.pet_max_hp)) * 100));
  return new EmbedBuilder()
    .setColor(battle.status === "won" ? 0x22C55E : battle.status === "lost" ? 0xEF4444 : 0xB45309)
    .setTitle("⚔️ Bí cảnh chiến đấu · Lượt " + battle.turn)
    .setDescription("**" + pet.nickname + "** đối đầu **" + battle.enemy_name + "**\n\n❤️ Linh thú: **" + battle.pet_hp + "/" + battle.pet_max_hp + "** (" + petPercent + "%)\n👹 Địch: **" + battle.enemy_hp + "/" + battle.enemy_max_hp + "** (" + enemyPercent + "%)\n\n" + (extraText || "Chọn hành động cho lượt tiếp theo."))
    .setFooter({ text: "Phàm Nhân • Chiến đấu theo lượt" });
}

function battleRows(battleId, disabled) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("petbattle:" + battleId + ":attack").setLabel("Tấn công").setEmoji("⚔️").setStyle(ButtonStyle.Danger).setDisabled(disabled),
      new ButtonBuilder().setCustomId("petbattle:" + battleId + ":defend").setLabel("Phòng thủ").setEmoji("🛡️").setStyle(ButtonStyle.Secondary).setDisabled(disabled),
      new ButtonBuilder().setCustomId("petbattle:" + battleId + ":skill").setLabel("Linh kỹ").setEmoji("✨").setStyle(ButtonStyle.Primary).setDisabled(disabled)
    )
  ];
}

function starterEmbed() {
  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle("🐉 Chọn linh thú khởi đầu")
    .setDescription("Chọn một người bạn đồng hành. Lựa chọn này sẽ gắn với tài khoản của bạn.")
    .setFooter({ text: "Mỗi người chơi chỉ chọn linh thú khởi đầu một lần." });

  for (const species of Object.values(game.SPECIES)) {
    embed.addFields({
      name: species.emoji + " " + species.name,
      value: species.description + "\n❤️ " + species.hp + " · ⚔️ " + species.atk + " · 🛡️ " + species.defense + "\nLinh kỹ: **" + species.skill + "**",
      inline: true
    });
  }
  return embed;
}

function starterRows(userId) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("petstarter:" + userId + ":bach_ho").setLabel("Bạch Hồ").setEmoji("🦊").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("petstarter:" + userId + ":phong_lang").setLabel("Phong Lang").setEmoji("🐺").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId("petstarter:" + userId + ":huyen_quy").setLabel("Huyền Quy").setEmoji("🐢").setStyle(ButtonStyle.Secondary)
    )
  ];
}

async function requireDatabase(interaction) {
  if (db.isDatabaseReady()) return true;
  await interaction.reply({ embeds: [unavailableEmbed()], flags: MessageFlags.Ephemeral });
  return false;
}

async function showDashboard(interaction, update) {
  const pet = await game.getActivePet(interaction.user.id);
  if (!pet) {
    const payload = {
      content: "Bạn chưa có linh thú. Dùng **/pet-bat-dau** để chọn người bạn đồng hành đầu tiên.",
      embeds: [],
      components: []
    };
    if (update) return interaction.update(payload);
    return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
  }
  const payload = { embeds: [petEmbed(pet)], components: dashboardRows(interaction.user.id) };
  if (update) return interaction.update(payload);
  return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
}

async function handlePetCommand(interaction) {
  if (!commands.some((command) => command.name === interaction.commandName)) return false;
  if (!await requireDatabase(interaction)) return true;

  try {
    const userId = interaction.user.id;
    switch (interaction.commandName) {
      case "pet-bat-dau": {
        const pet = await game.getActivePet(userId);
        if (pet) {
          await interaction.reply({ content: "Bạn đã có linh thú đồng hành. Dùng /pet để xem thông tin.", flags: MessageFlags.Ephemeral });
        } else {
          await interaction.reply({ embeds: [starterEmbed()], components: starterRows(userId), flags: MessageFlags.Ephemeral });
        }
        break;
      }
      case "pet":
        await showDashboard(interaction, false);
        break;
      case "pet-bo-suu-tap": {
        const pets = await game.getCollection(userId);
        const description = pets.length
          ? pets.map((pet, index) => {
              const species = game.getSpecies(pet.species_key);
              return (index + 1) + ". " + (species?.emoji || "🐾") + " **" + pet.nickname + "** · Lv." + pet.level + (pet.is_active ? " · Đang đồng hành" : "");
            }).join("\n")
          : "Bạn chưa sở hữu linh thú. Dùng /pet-bat-dau để bắt đầu.";
        await interaction.reply({
          embeds: [new EmbedBuilder().setColor(0x5865F2).setTitle("📖 Bộ sưu tập linh thú").setDescription(description)],
          flags: MessageFlags.Ephemeral
        });
        break;
      }
      case "pet-tu-luyen": {
        const result = await game.trainPet(userId);
        if (result.error === "NO_PET") return interaction.reply({ content: "Bạn chưa có linh thú. Dùng /pet-bat-dau.", flags: MessageFlags.Ephemeral });
        if (result.error === "COOLDOWN") return interaction.reply({ content: "Linh thú cần nghỉ thêm " + Math.ceil(result.remaining / 60000) + " phút trước khi tu luyện tiếp.", flags: MessageFlags.Ephemeral });
        await interaction.reply({ embeds: [petEmbed(result.pet).setTitle("⚔️ Tu luyện thành công").setDescription("Nhận +" + result.gainedExp + " EXP." + (result.levelsGained ? " Tăng " + result.levelsGained + " cấp!" : "") )], flags: MessageFlags.Ephemeral });
        break;
      }
      case "pet-cho-an": {
        const result = await game.feedPet(userId);
        if (result.error === "NO_PET") return interaction.reply({ content: "Bạn chưa có linh thú. Dùng /pet-bat-dau.", flags: MessageFlags.Ephemeral });
        if (result.error === "COOLDOWN") return interaction.reply({ content: "Linh thú đã ăn rồi. Có thể cho ăn lại sau khoảng " + Math.ceil(result.remaining / 3600000) + " giờ.", flags: MessageFlags.Ephemeral });
        await interaction.reply({ embeds: [petEmbed(result.pet).setTitle("🍎 Cho ăn thành công").setDescription("Độ thân thiết tăng thêm. Hãy tiếp tục chăm sóc linh thú!")], flags: MessageFlags.Ephemeral });
        break;
      }
      case "pet-dau": {
        const result = await game.startBattle(userId);
        if (result.error === "NO_PET") return interaction.reply({ content: "Bạn chưa có linh thú. Dùng /pet-bat-dau.", flags: MessageFlags.Ephemeral });
        if (result.error === "BATTLE_EXISTS") return interaction.reply({ content: "Bạn đang có trận chiến chưa kết thúc. Hãy quay lại tin nhắn trận đấu hiện tại.", flags: MessageFlags.Ephemeral });
        await interaction.reply({ embeds: [battleEmbed(result.battle, result.pet)], components: battleRows(result.battle.id, false), flags: MessageFlags.Ephemeral });
        break;
      }
      case "pet-bang-xep-hang": {
        const rows = await game.getRanking();
        const description = rows.length
          ? rows.map((row, index) => (index + 1) + ". <@" + row.owner_id + "> — **" + row.nickname + "** · Lv." + row.level + " · " + row.exp + " EXP").join("\n")
          : "Chưa có người chơi nào trên bảng xếp hạng.";
        await interaction.reply({ embeds: [new EmbedBuilder().setColor(0xF59E0B).setTitle("🏆 Top 10 Linh Thú").setDescription(description)], flags: MessageFlags.Ephemeral });
        break;
      }
      case "pet-dex": {
        await interaction.reply({ embeds: [starterEmbed()], flags: MessageFlags.Ephemeral });
        break;
      }
    }
  } catch (error) {
    console.error("Pet command error:", error);
    const payload = { content: "Có lỗi khi xử lý Linh Thú. Vui lòng thử lại sau.", flags: MessageFlags.Ephemeral };
    if (interaction.replied || interaction.deferred) await interaction.followUp(payload);
    else await interaction.reply(payload);
  }
  return true;
}

async function handlePetButton(interaction) {
  const id = interaction.customId || "";
  if (!id.startsWith("petstarter:") && !id.startsWith("petbattle:") && !id.startsWith("petui:")) return false;
  if (!db.isDatabaseReady()) {
    await interaction.reply({ embeds: [unavailableEmbed()], flags: MessageFlags.Ephemeral });
    return true;
  }

  try {
    if (id.startsWith("petstarter:")) {
      const parts = id.split(":");
      const ownerId = parts[1];
      const speciesKey = parts[2];
      if (ownerId !== interaction.user.id) {
        await interaction.reply({ content: "Lựa chọn linh thú này không dành cho bạn.", flags: MessageFlags.Ephemeral });
        return true;
      }
      const result = await game.createStarter(ownerId, speciesKey);
      if (!result.created) {
        await interaction.update({ content: "Bạn đã có linh thú khởi đầu rồi. Dùng /pet để xem.", embeds: [], components: [] });
      } else {
        await interaction.update({ content: "🎉 Bạn đã kết duyên với **" + result.pet.nickname + "**! Dùng /pet để mở trung tâm Linh Thú.", embeds: [petEmbed(result.pet)], components: [] });
      }
      return true;
    }

    if (id.startsWith("petui:")) {
      const parts = id.split(":");
      const ownerId = parts[1];
      const action = parts[2];
      if (ownerId !== interaction.user.id) {
        await interaction.reply({ content: "Bảng điều khiển này không thuộc về bạn.", flags: MessageFlags.Ephemeral });
        return true;
      }
      if (action === "train") {
        const result = await game.trainPet(ownerId);
        if (result.error === "COOLDOWN") {
          await interaction.reply({ content: "Cần nghỉ thêm " + Math.ceil(result.remaining / 60000) + " phút.", flags: MessageFlags.Ephemeral });
          return true;
        }
        if (result.error === "NO_PET") return showDashboard(interaction, true);
        await interaction.update({ embeds: [petEmbed(result.pet).setDescription("Tu luyện thành công: +" + result.gainedExp + " EXP.")], components: dashboardRows(ownerId) });
      } else if (action === "feed") {
        const result = await game.feedPet(ownerId);
        if (result.error === "COOLDOWN") {
          await interaction.reply({ content: "Có thể cho ăn lại sau khoảng " + Math.ceil(result.remaining / 3600000) + " giờ.", flags: MessageFlags.Ephemeral });
          return true;
        }
        if (result.error === "NO_PET") return showDashboard(interaction, true);
        await interaction.update({ embeds: [petEmbed(result.pet).setDescription("🍎 Đã cho linh thú ăn. Thân thiết được tăng!")], components: dashboardRows(ownerId) });
      } else if (action === "battle") {
        const result = await game.startBattle(ownerId);
        if (result.error === "BATTLE_EXISTS") {
          await interaction.reply({ content: "Bạn đang có trận chiến khác chưa kết thúc.", flags: MessageFlags.Ephemeral });
          return true;
        }
        if (result.error === "NO_PET") return showDashboard(interaction, true);
        await interaction.update({ embeds: [battleEmbed(result.battle, result.pet)], components: battleRows(result.battle.id, false) });
      } else if (action === "collection") {
        const pets = await game.getCollection(ownerId);
        const description = pets.length ? pets.map((pet) => "🐾 **" + pet.nickname + "** · Lv." + pet.level).join("\n") : "Chưa có linh thú.";
        await interaction.reply({ embeds: [new EmbedBuilder().setTitle("📖 Bộ sưu tập").setDescription(description)], flags: MessageFlags.Ephemeral });
      }
      return true;
    }

    if (id.startsWith("petbattle:")) {
      const parts = id.split(":");
      const battleId = parts[1];
      const action = parts[2];
      const result = await game.takeBattleTurn(interaction.user.id, battleId, action);
      if (result.error === "BATTLE_NOT_FOUND") {
        await interaction.reply({ content: "Không tìm thấy trận đấu của bạn.", flags: MessageFlags.Ephemeral });
        return true;
      }
      if (result.error === "BATTLE_FINISHED") {
        await interaction.reply({ content: "Trận đấu này đã kết thúc.", flags: MessageFlags.Ephemeral });
        return true;
      }
      if (result.error === "SKILL_COOLDOWN") {
        await interaction.reply({ content: "Linh kỹ chỉ sẵn sàng ở lượt 1, 4, 7... Hãy chọn hành động khác.", flags: MessageFlags.Ephemeral });
        return true;
      }
      const disabled = result.battle.status !== "active";
      await interaction.update({
        embeds: [battleEmbed(result.battle, result.pet, result.message)],
        components: battleRows(result.battle.id, disabled)
      });
      return true;
    }
  } catch (error) {
    console.error("Pet button error:", error);
    if (interaction.replied || interaction.deferred) await interaction.followUp({ content: "Có lỗi khi xử lý thao tác. Vui lòng thử lại.", flags: MessageFlags.Ephemeral });
    else await interaction.reply({ content: "Có lỗi khi xử lý thao tác. Vui lòng thử lại.", flags: MessageFlags.Ephemeral });
    return true;
  }
  return false;
}

module.exports = { commands, handlePetCommand, handlePetButton };
