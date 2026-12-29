const { query, transaction } = require("./database");

const SPECIES = {
  bach_ho: {
    key: "bach_ho",
    name: "Bạch Hồ",
    emoji: "🦊",
    element: "Linh",
    hp: 112,
    atk: 18,
    defense: 10,
    skill: "Hồ Hỏa",
    description: "Linh thú nhanh nhẹn, cân bằng và khéo léo."
  },
  phong_lang: {
    key: "phong_lang",
    name: "Phong Lang",
    emoji: "🐺",
    element: "Phong",
    hp: 96,
    atk: 23,
    defense: 8,
    skill: "Phong Trảm",
    description: "Linh thú thiên về tấn công, ra đòn mạnh."
  },
  huyen_quy: {
    key: "huyen_quy",
    name: "Huyền Quy",
    emoji: "🐢",
    element: "Thủy",
    hp: 136,
    atk: 15,
    defense: 14,
    skill: "Thủy Thuẫn",
    description: "Linh thú bền bỉ, có sức phòng thủ cao."
  }
};

const ENEMIES = [
  { key: "tho_yeu", name: "Thỏ Yêu", hp: 85, atk: 12, defense: 4, exp: 45 },
  { key: "son_tinh", name: "Sơn Tinh Nhỏ", hp: 112, atk: 15, defense: 6, exp: 60 },
  { key: "doc_xa", name: "Độc Xà", hp: 105, atk: 17, defense: 5, exp: 65 }
];

function getSpecies(key) {
  return SPECIES[key] || null;
}

async function getActivePet(userId) {
  const result = await query(
    "SELECT * FROM pet_creatures WHERE owner_id = $1 AND is_active = TRUE LIMIT 1",
    [userId]
  );
  return result.rows[0] || null;
}

async function createStarter(userId, speciesKey) {
  const species = getSpecies(speciesKey);
  if (!species) throw new Error("INVALID_SPECIES");

  return transaction(async (db) => {
    await db.query(
      "INSERT INTO pet_players(discord_id) VALUES($1) ON CONFLICT DO NOTHING",
      [userId]
    );
    const existing = await db.query(
      "SELECT id FROM pet_creatures WHERE owner_id = $1 AND is_active = TRUE LIMIT 1",
      [userId]
    );
    if (existing.rows.length) return { created: false, pet: null };

    const result = await db.query(
      `INSERT INTO pet_creatures
        (owner_id, species_key, nickname, hp, atk, defense)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [userId, species.key, species.name, species.hp, species.atk, species.defense]
    );
    return { created: true, pet: result.rows[0] };
  });
}

async function getCollection(userId) {
  const result = await query(
    "SELECT * FROM pet_creatures WHERE owner_id = $1 ORDER BY is_active DESC, level DESC, id ASC",
    [userId]
  );
  return result.rows;
}

async function trainPet(userId) {
  return transaction(async (db) => {
    const result = await db.query(
      "SELECT * FROM pet_creatures WHERE owner_id = $1 AND is_active = TRUE FOR UPDATE",
      [userId]
    );
    const pet = result.rows[0];
    if (!pet) return { error: "NO_PET" };

    if (pet.last_trained_at) {
      const elapsed = Date.now() - new Date(pet.last_trained_at).getTime();
      const remaining = 30 * 60 * 1000 - elapsed;
      if (remaining > 0) return { error: "COOLDOWN", remaining };
    }

    let level = pet.level;
    let exp = pet.exp + 35;
    let levelsGained = 0;
    while (exp >= level * 100) {
      exp -= level * 100;
      level += 1;
      levelsGained += 1;
    }
    const hp = Number(pet.hp) + levelsGained * 8;
    const atk = Number(pet.atk) + levelsGained * 2;
    const defense = Number(pet.defense) + levelsGained;

    const updated = await db.query(
      `UPDATE pet_creatures
       SET level = $2, exp = $3, hp = $4, atk = $5, defense = $6, last_trained_at = NOW()
       WHERE id = $1 RETURNING *`,
      [pet.id, level, exp, hp, atk, defense]
    );
    return { pet: updated.rows[0], levelsGained, gainedExp: 35 };
  });
}

async function feedPet(userId) {
  return transaction(async (db) => {
    const result = await db.query(
      "SELECT * FROM pet_creatures WHERE owner_id = $1 AND is_active = TRUE FOR UPDATE",
      [userId]
    );
    const pet = result.rows[0];
    if (!pet) return { error: "NO_PET" };

    if (pet.last_fed_at) {
      const elapsed = Date.now() - new Date(pet.last_fed_at).getTime();
      const remaining = 6 * 60 * 60 * 1000 - elapsed;
      if (remaining > 0) return { error: "COOLDOWN", remaining };
    }

    const updated = await db.query(
      "UPDATE pet_creatures SET bond = LEAST(100, bond + 12), last_fed_at = NOW() WHERE id = $1 RETURNING *",
      [pet.id]
    );
    return { pet: updated.rows[0] };
  });
}

async function startBattle(userId) {
  return transaction(async (db) => {
    const active = await db.query(
      "SELECT * FROM pet_battles WHERE owner_id = $1 AND status = 'active' LIMIT 1 FOR UPDATE",
      [userId]
    );
    if (active.rows.length) {
      const existingBattle = active.rows[0];
      const existingPet = await db.query(
        "SELECT * FROM pet_creatures WHERE id = $1 AND owner_id = $2",
        [existingBattle.pet_id, userId]
      );
      if (existingPet.rows[0]) {
        return { battle: existingBattle, pet: existingPet.rows[0], resumed: true };
      }
    }

    const petResult = await db.query(
      "SELECT * FROM pet_creatures WHERE owner_id = $1 AND is_active = TRUE FOR UPDATE",
      [userId]
    );
    const pet = petResult.rows[0];
    if (!pet) return { error: "NO_PET" };

    const enemy = ENEMIES[Math.floor(Math.random() * ENEMIES.length)];
    const battle = await db.query(
      `INSERT INTO pet_battles
        (owner_id, pet_id, enemy_key, enemy_name, enemy_hp, enemy_max_hp,
         enemy_atk, enemy_def, pet_hp, pet_max_hp)
       VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,$8)
       RETURNING *`,
      [userId, pet.id, enemy.key, enemy.name, enemy.hp, enemy.atk, enemy.defense, pet.hp]
    );
    return { battle: battle.rows[0], pet };
  });
}

async function takeBattleTurn(userId, battleId, action) {
  if (!["attack", "defend", "skill"].includes(action)) throw new Error("INVALID_ACTION");

  return transaction(async (db) => {
    const battleResult = await db.query(
      "SELECT * FROM pet_battles WHERE id = $1 AND owner_id = $2 FOR UPDATE",
      [battleId, userId]
    );
    const battle = battleResult.rows[0];
    if (!battle) return { error: "BATTLE_NOT_FOUND" };
    if (battle.status !== "active") return { error: "BATTLE_FINISHED" };

    const petResult = await db.query(
      "SELECT * FROM pet_creatures WHERE id = $1 AND owner_id = $2 FOR UPDATE",
      [battle.pet_id, userId]
    );
    const pet = petResult.rows[0];
    if (!pet) return { error: "NO_PET" };

    let enemyHp = Number(battle.enemy_hp);
    let petHp = Number(battle.pet_hp);
    let playerDamage = 0;
    let enemyDamage = 0;
    let message = "";

    if (action === "attack") {
      playerDamage = Math.max(1, Number(pet.atk) + Math.floor(pet.level / 2) - Number(battle.enemy_def) + Math.floor(Math.random() * 5));
      enemyHp = Math.max(0, enemyHp - playerDamage);
      message = pet.nickname + " tấn công gây " + playerDamage + " sát thương.";
    } else if (action === "skill") {
      if (Number(battle.turn) % 3 !== 1) {
        return { error: "SKILL_COOLDOWN", battle, pet };
      }
      playerDamage = Math.max(1, Math.floor(Number(pet.atk) * 1.65) - Number(battle.enemy_def) + Math.floor(Math.random() * 5));
      enemyHp = Math.max(0, enemyHp - playerDamage);
      message = "✨ " + pet.nickname + " dùng " + (getSpecies(pet.species_key)?.skill || "Linh Kỹ") + ", gây " + playerDamage + " sát thương!";
    } else {
      message = "🛡️ " + pet.nickname + " dựng thế phòng thủ, giảm sát thương lượt này.";
    }

    let status = "active";
    let rewardExp = 0;
    if (enemyHp <= 0) {
      status = "won";
      rewardExp = ENEMIES.find((item) => item.key === battle.enemy_key)?.exp || 45;
      let level = pet.level;
      let exp = Number(pet.exp) + rewardExp;
      let levelsGained = 0;
      while (exp >= level * 100) {
        exp -= level * 100;
        level += 1;
        levelsGained += 1;
      }
      await db.query(
        `UPDATE pet_creatures
         SET level = $2, exp = $3, hp = hp + $4, atk = atk + $5, defense = defense + $6
         WHERE id = $1`,
        [pet.id, level, exp, levelsGained * 8, levelsGained * 2, levelsGained]
      );
      message += " Boss đã bị đánh bại! Nhận " + rewardExp + " EXP.";
      if (levelsGained) message += " Lên " + levelsGained + " cấp!";
    } else {
      const rawEnemyDamage = Math.max(1, Number(battle.enemy_atk) - Number(pet.defense) + Math.floor(Math.random() * 4));
      enemyDamage = action === "defend" ? Math.max(1, Math.floor(rawEnemyDamage * 0.35)) : rawEnemyDamage;
      petHp = Math.max(0, petHp - enemyDamage);
      message += " " + battle.enemy_name + " phản công gây " + enemyDamage + " sát thương.";
      if (petHp <= 0) {
        status = "lost";
        message += " Linh thú đã kiệt sức. Hãy nghỉ ngơi rồi thử lại.";
      }
    }

    const updated = await db.query(
      `UPDATE pet_battles
       SET enemy_hp = $2, pet_hp = $3, turn = turn + 1, status = $4::varchar,
           finished_at = CASE WHEN $4::varchar = 'active' THEN NULL ELSE NOW() END
       WHERE id = $1 RETURNING *`,
      [battle.id, enemyHp, petHp, status]
    );
    return { battle: updated.rows[0], pet, action, message, playerDamage, enemyDamage, rewardExp };
  });
}

async function getRanking() {
  const result = await query(
    `SELECT p.owner_id, p.nickname, p.level, p.exp, p.species_key
     FROM pet_creatures p
     WHERE p.is_active = TRUE
     ORDER BY p.level DESC, p.exp DESC, p.created_at ASC
     LIMIT 10`
  );
  return result.rows;
}

module.exports = {
  SPECIES,
  getSpecies,
  getActivePet,
  createStarter,
  getCollection,
  trainPet,
  feedPet,
  startBattle,
  takeBattleTurn,
  getRanking
};
