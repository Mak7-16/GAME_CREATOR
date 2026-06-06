require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Telegraf, Markup } = require('telegraf');

const token = process.env.TELEGRAM_TOKEN?.trim();
if (!token) {
  console.error('Помилка: TELEGRAM_TOKEN не знайдено. Створи файл .env поруч із bot.js і додай TELEGRAM_TOKEN=тут_твій_токен');
  process.exit(1);
}

const bot = new Telegraf(token);
const GAMES_FILE = path.join(__dirname, 'games.json');
const STATS_FILE = path.join(__dirname, 'stats.json');
const gameSessions = new Map();
const gameCreation = new Map();

// ============ ЗАГАЛЬНІ ФУНКЦІЇ ============
function loadGames() {
  try {
    if (!fs.existsSync(GAMES_FILE)) {
      fs.writeFileSync(GAMES_FILE, JSON.stringify([]));
      return [];
    }
    return JSON.parse(fs.readFileSync(GAMES_FILE, 'utf8') || '[]');
  } catch (e) {
    return [];
  }
}

function saveGames(games) {
  fs.writeFileSync(GAMES_FILE, JSON.stringify(games, null, 2));
}

function loadStats() {
  try {
    if (!fs.existsSync(STATS_FILE)) {
      fs.writeFileSync(STATS_FILE, JSON.stringify({}));
      return {};
    }
    return JSON.parse(fs.readFileSync(STATS_FILE, 'utf8') || '{}');
  } catch (e) {
    return {};
  }
}

function saveStats(stats) {
  fs.writeFileSync(STATS_FILE, JSON.stringify(stats, null, 2));
}

function addPoints(userId, points) {
  const stats = loadStats();
  if (!stats[userId]) {
    stats[userId] = { points: 0, gamesPlayed: 0 };
  }
  stats[userId].points += points;
  stats[userId].gamesPlayed += 1;
  saveStats(stats);
}

function getLeaderboard() {
  const stats = loadStats();
  return Object.entries(stats)
    .map(([id, data]) => ({ id, ...data }))
    .sort((a, b) => b.points - a.points)
    .slice(0, 10);
}

function cbData(ctx) {
  return ctx.callbackQuery?.data || '';
}

function cbSuffix(ctx, prefix) {
  const data = cbData(ctx);
  return data.startsWith(prefix) ? data.slice(prefix.length) : data;
}

// ============ ТИПИ ІГОР ============
const GAME_TYPES = {
  QUIZ: 'quiz',
  GUESS_NUMBER: 'guess_number',
  REACTION: 'reaction',
  CLICKER: 'clicker',
  FARMING: 'farming',
  SIMULATOR: 'simulator',
  OBBY: 'obby',
};

const VALID_GAME_TYPES = Object.values(GAME_TYPES);

const GAME_ICONS = {
  quiz: '📝',
  guess_number: '🔢',
  reaction: '⚡',
  clicker: '🖱️',
  farming: '🌾',
  simulator: '🤖',
  obby: '🏃',
};

const GAME_TYPE_NAMES = {
  quiz: 'Вікторина',
  guess_number: 'Вгадай число',
  reaction: 'Рефлекси',
  clicker: 'Кліцкер',
  farming: 'Ферма',
  simulator: 'Симулятор',
  obby: 'Roblox Obby',
};

const GAMES_PER_PAGE = 6;

const FILTER_CODES = {
  all: 'all',
  quiz: 'quiz',
  guess: 'guess_number',
  react: 'reaction',
  click: 'clicker',
  farm: 'farming',
  sim: 'simulator',
  obby: 'obby',
};

const FILTER_TO_CODE = Object.fromEntries(
  Object.entries(FILTER_CODES).map(([code, type]) => [type, code])
);
FILTER_TO_CODE.all = 'all';

function filterCodeToType(code) {
  return FILTER_CODES[code] || 'all';
}

function filterTypeToCode(type) {
  return FILTER_TO_CODE[type] || 'all';
}

function isValidGameType(type) {
  return VALID_GAME_TYPES.includes(type);
}

function getValidGames() {
  return loadGames().filter(g => isValidGameType(g.type));
}

function getGameIcon(type) {
  return GAME_ICONS[type] || '🎮';
}

function getGameTypeName(type) {
  return GAME_TYPE_NAMES[type] || 'Невідомий тип';
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('uk-UA');
}

function incrementPlayCount(gameId) {
  const games = loadGames();
  const game = games.find(g => g.id === gameId);
  if (game) {
    game.playCount = (game.playCount || 0) + 1;
    saveGames(games);
  }
}

function sortGames(games, sortBy = 'popular') {
  const sorted = [...games];
  if (sortBy === 'popular') {
    sorted.sort((a, b) => (b.playCount || 0) - (a.playCount || 0));
  } else if (sortBy === 'newest') {
    sorted.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  } else {
    sorted.sort((a, b) => a.title.localeCompare(b.title, 'uk'));
  }
  return sorted;
}

function filterGames(games, filter) {
  if (!filter || filter === 'all') return games;
  return games.filter(g => g.type === filter);
}

const OBBY_LEVELS = [
  [
    '#######',
    '#S....#',
    '#.💰..#',
    '#..L..#',
    '#...F.#',
    '#######',
  ],
  [
    '########',
    '#S..L..#',
    '#.##.💰#',
    '#....L.#',
    '#.💰..F#',
    '########',
  ],
  [
    '#########',
    '#S..L.L.#',
    '#.##.💰.#',
    '#..L...L#',
    '#.💰.##.#',
    '#....L.F#',
    '#########',
  ],
];

function parseObbyMap(lines) {
  const map = lines.map(row => row.split(''));
  let start = { x: 1, y: 1 };
  map.forEach((row, y) => {
    row.forEach((cell, x) => {
      if (cell === 'S') {
        start = { x, y };
        map[y][x] = '.';
      }
    });
  });
  return { map, start };
}

function renderObbyMap(map, px, py) {
  const tiles = { '#': '🟫', '.': '⬜', 'L': '🔥', 'C': '💰', 'F': '🏁' };
  return map.map((row, y) =>
    row.map((cell, x) => {
      if (x === px && y === py) return '🧍';
      if (cell === '💰') return '💰';
      if (cell === 'F' || cell === '🏁') return '🏁';
      return tiles[cell] || '⬜';
    }).join('')
  ).join('\n');
}

function ensureDefaultGames() {
  const games = loadGames();
  let changed = false;

  const fifa = games.find(g => g.id === '1780503561301_hrjonq');
  if (fifa && !isValidGameType(fifa.type)) {
    fifa.type = GAME_TYPES.SIMULATOR;
    fifa.description = fifa.description || 'граєш карєру за гравця';
    fifa.levels = 3;
    changed = true;
  }

  if (!games.some(g => g.type === GAME_TYPES.OBBY)) {
    games.unshift({
      id: 'roblox_obby_default',
      title: 'ROBLOX OBBY',
      description: 'Проходь рівні, збирай монети, уникай лави — як у Roblox!',
      type: GAME_TYPES.OBBY,
      authorId: 0,
      authorName: 'Roblox',
      levels: 3,
      playCount: 0,
      createdAt: new Date().toISOString(),
    });
    changed = true;
  }

  if (changed) saveGames(games);
}

function showGameHub(ctx, page = 0, filter = 'all', sortBy = 'popular') {
  const allGames = getValidGames();
  const filtered = filterGames(allGames, filter);
  const sorted = sortGames(filtered, sortBy);
  const totalPages = Math.max(1, Math.ceil(sorted.length / GAMES_PER_PAGE));
  const safePage = Math.min(Math.max(0, page), totalPages - 1);
  const pageGames = sorted.slice(safePage * GAMES_PER_PAGE, (safePage + 1) * GAMES_PER_PAGE);

  if (!allGames.length) {
    return ctx.reply('❌ Ігри ще не створено. Створи першу! /create');
  }

  const totalPlayers = Object.keys(loadStats()).length;
  const popular = sortGames(allGames, 'popular').slice(0, 3);

  let text =
    `<b>🎮 GAME HUB</b> — обирай гру і грай!\n\n` +
    `📊 <b>${allGames.length}</b> ігор у каталозі` +
    (totalPlayers ? ` · <b>${totalPlayers}</b> гравців` : '') +
    `\n\n`;

  if (popular.length && safePage === 0 && filter === 'all') {
    text += `<b>🔥 Популярні:</b>\n`;
    popular.forEach((g, i) => {
      const plays = g.playCount || 0;
      text += `${['🥇', '🥈', '🥉'][i]} ${getGameIcon(g.type)} <b>${g.title}</b> — ${plays} гравців\n`;
    });
    text += `\n`;
  }

  const filterLabel = filter === 'all' ? 'Всі ігри' : getGameTypeName(filter);
  text +=
    `<b>📂 ${filterLabel}</b> · стор. ${safePage + 1}/${totalPages}\n\n`;

  if (!pageGames.length) {
    text += `Немає ігор у цій категорії.`;
  } else {
    pageGames.forEach((g, i) => {
      const num = safePage * GAMES_PER_PAGE + i + 1;
      const plays = g.playCount || 0;
      text +=
        `${num}. ${getGameIcon(g.type)} <b>${g.title}</b>\n` +
        `   👤 ${g.authorName} · 👥 ${plays} · ${getGameTypeName(g.type)}\n\n`;
    });
  }

  text += `👇 Натисни <b>▶️ JOIN</b> щоб одразу зайти в гру (як Roblox)!`;

  const fCode = filterTypeToCode(filter);

  const filterRow = [
    Markup.button.callback(filter === 'all' ? '✅ Всі' : 'Всі', 'ghub_f_all'),
    Markup.button.callback(filter === 'quiz' ? '✅ 📝' : '📝', 'ghub_f_quiz'),
    Markup.button.callback(filter === 'clicker' ? '✅ 🖱️' : '🖱️', 'ghub_f_click'),
    Markup.button.callback(filter === 'simulator' ? '✅ 🤖' : '🤖', 'ghub_f_sim'),
  ];

  const filterRow2 = [
    Markup.button.callback(filter === 'obby' ? '✅ 🏃' : '🏃', 'ghub_f_obby'),
    Markup.button.callback(filter === 'reaction' ? '✅ ⚡' : '⚡', 'ghub_f_react'),
    Markup.button.callback(filter === 'farming' ? '✅ 🌾' : '🌾', 'ghub_f_farm'),
    Markup.button.callback(filter === 'guess_number' ? '✅ 🔢' : '🔢', 'ghub_f_guess'),
  ];

  const sortRow = [
    Markup.button.callback(sortBy === 'popular' ? '✅ 🔥 Популярні' : '🔥 Популярні', `ghub_s_popular:${fCode}`),
    Markup.button.callback(sortBy === 'newest' ? '✅ 🆕 Нові' : '🆕 Нові', `ghub_s_newest:${fCode}`),
    Markup.button.callback(sortBy === 'name' ? '✅ А-Я' : 'А-Я', `ghub_s_name:${fCode}`),
  ];

  const gameRows = pageGames.map(g => [
    Markup.button.callback(`▶️ JOIN: ${g.title}`, `gplay_${g.id}`),
    Markup.button.callback('ℹ️', `ginfo_${g.id}`),
  ]);

  const navRow = [];
  if (safePage > 0) {
    navRow.push(Markup.button.callback('◀️ Назад', `ghub_p_${safePage - 1}:${fCode}:${sortBy}`));
  }
  if (safePage < totalPages - 1) {
    navRow.push(Markup.button.callback('Далі ▶️', `ghub_p_${safePage + 1}:${fCode}:${sortBy}`));
  }

  const keyboard = [filterRow, filterRow2, sortRow, ...gameRows];
  if (navRow.length) keyboard.push(navRow);
  keyboard.push([Markup.button.callback('➕ Створити гру', 'ghub_create')]);

  return ctx.replyWithHTML(text, Markup.inlineKeyboard(keyboard));
}

function showGameCard(ctx, game) {
  const plays = game.playCount || 0;
  const desc = game.description || 'Без опису';

  const text =
    `<b>${getGameIcon(game.type)} ${game.title}</b>\n\n` +
    `📋 <b>Тип:</b> ${getGameTypeName(game.type)}\n` +
    `👤 <b>Автор:</b> ${game.authorName}\n` +
    `📅 <b>Створено:</b> ${formatDate(game.createdAt)}\n` +
    `👥 <b>Зіграно:</b> ${plays} разів\n\n` +
    `📖 <b>Опис:</b>\n${desc}\n\n` +
    `Готовий грати? Натисни <b>▶️ ГРАТИ</b>!`;

  return ctx.replyWithHTML(
    text,
    Markup.inlineKeyboard([
      [Markup.button.callback('▶️ ГРАТИ', `gplay_${game.id}`)],
      [Markup.button.callback('◀️ До каталогу', 'ghub_back')],
    ])
  );
}

// ============ КОМАНДИ ============
bot.start((ctx) => {
  const name = ctx.from.first_name || 'друже';
  ctx.replyWithHTML(
    `🎮 <b>Привіт, ${name}!</b>\n\n` +
    `Ласкаво просимо до <b>GAME CREATOR</b> - бота де ти можеш створювати та грати в ігри!\n\n` +
    `📋 <b>КОМАНДИ:</b>\n` +
    `/games або /roblox - каталог ігор (як Roblox)\n` +
    `/create - створити власну гру\n` +
    `/myquests - переглянути свої ігри\n` +
    `/leaderboard - переглянути рейтинг\n` +
    `/stats - твоя статистика\n` +
    `/help - довідка`
  );
});

bot.command('help', (ctx) => {
  ctx.replyWithHTML(
    `<b>🎮 GAME CREATOR - Довідка</b>\n\n` +
    `<b>Грай в ігри:</b>\n` +
    `/games - каталог усіх ігор та запуск\n` +
    `/game або /play - те саме що /games\n\n` +
    `<b>Створи гру:</b>\n` +
    `/create - створити нову гру\n` +
    `/myquests - переглянути свої ігри\n\n` +
    `<b>Статистика:</b>\n` +
    `/stats - твої очки і статистика\n` +
    `/leaderboard - топ-10 гравців\n\n` +
    `<b>Типи ігор:</b>\n` +
    `📝 <b>Вікторина</b> — питання + бонус за серію\n` +
    `🔢 <b>Детектив чисел</b> — гарячо/холодно\n` +
    `⚡ <b>Світлофор</b> — чекай зеленого!\n` +
    `💼 <b>Тайкун</b> — будуй бізнес, апгрейди\n` +
    `🌾 <b>Ферма</b> — садь, поливай, збирай\n` +
    `🤖 <b>Симулятор життя</b> — вибори й стати\n` +
    `🏃 <b>Roblox Obby</b> — карта, монети, лава`
  );
});

bot.command('roblox', (ctx) => showGameHub(ctx));

bot.command('stats', (ctx) => {
  const stats = loadStats()[ctx.from.id];
  if (!stats) {
    return ctx.replyWithHTML('У тебе ще немає записів. Почни грати командою /games');
  }
  ctx.replyWithHTML(
    `<b>📊 Твоя статистика</b>\n\n` +
    `💰 Очки: <b>${stats.points}</b>\n` +
    `🎯 Ігор зіграно: <b>${stats.gamesPlayed}</b>\n` +
    `📈 Середнє за гру: <b>${Math.round(stats.points / stats.gamesPlayed)}</b>`
  );
});

bot.command('leaderboard', (ctx) => {
  const lb = getLeaderboard();
  if (!lb.length) {
    return ctx.reply('Лідерборд ще порожній. Стань першим! /games');
  }
  let text = '<b>🏆 ТОП-10 ГРАВЦІВ</b>\n\n';
  lb.forEach((user, i) => {
    const medal = ['🥇', '🥈', '🥉'][i] || `${i + 1}️⃣`;
    text += `${medal} <b>${i + 1}.</b> Гравець #${user.id} - ${user.points} очків\n`;
  });
  ctx.replyWithHTML(text);
});

bot.command('play', (ctx) => showGameHub(ctx));

// ============ ГРОМАДЯНСЬКЕ СТВОРЕННЯ ІГОР ============
bot.command('create', (ctx) => {
  gameCreation.set(ctx.from.id, { step: 'type' });
  ctx.replyWithHTML(
    `<b>🎮 Створення гри</b>\n\n` +
    `Вибери тип гри:`,
    Markup.inlineKeyboard([
      [Markup.button.callback('📝 Вікторина', 'create_quiz')],
      [Markup.button.callback('🔢 Вгадай число', 'create_guess')],
      [Markup.button.callback('⚡ Рефлекси', 'create_reaction')],
      [Markup.button.callback('🖱️ Кліцкер', 'create_clicker')],
      [Markup.button.callback('🌾 Ферма', 'create_farming')],
      [Markup.button.callback('🤖 Симулятор', 'create_simulator')],
      [Markup.button.callback('🏃 Roblox Obby', 'create_obby')],
    ])
  );
});

bot.action('create_obby', async (ctx) => {
  try {
    const session = gameCreation.get(ctx.from.id);
    if (!session) return ctx.answerCbQuery('Помилка', true);
    session.type = GAME_TYPES.OBBY;
    session.step = 'title';
    await ctx.answerCbQuery();
    ctx.reply('Назва Obby-гри (макс. 50 символів):');
  } catch (error) {
    console.error('Помилка в create_obby:', error);
  }
});

bot.action('create_quiz', async (ctx) => {
  try {
    const session = gameCreation.get(ctx.from.id);
    if (!session) return ctx.answerCbQuery('Помилка', true);
    session.type = GAME_TYPES.QUIZ;
    session.step = 'title';
    await ctx.answerCbQuery();
    ctx.reply('Назва гри (макс. 50 символів):');
  } catch (error) {
    console.error('Помилка в create_quiz:', error);
  }
});

bot.action('create_guess', async (ctx) => {
  try {
    const session = gameCreation.get(ctx.from.id);
    if (!session) return ctx.answerCbQuery('Помилка', true);
    session.type = GAME_TYPES.GUESS_NUMBER;
    session.step = 'title';
    await ctx.answerCbQuery();
    ctx.reply('Назва гри (макс. 50 символів):');
  } catch (error) {
    console.error('Помилка в create_guess:', error);
  }
});

bot.action('create_reaction', async (ctx) => {
  try {
    const session = gameCreation.get(ctx.from.id);
    if (!session) return ctx.answerCbQuery('Помилка', true);
    session.type = GAME_TYPES.REACTION;
    session.step = 'title';
    await ctx.answerCbQuery();
    ctx.reply('Назва гри (макс. 50 символів):');
  } catch (error) {
    console.error('Помилка в create_reaction:', error);
  }
});

bot.action('create_clicker', async (ctx) => {
  try {
    const session = gameCreation.get(ctx.from.id);
    if (!session) return ctx.answerCbQuery('Помилка', true);
    session.type = GAME_TYPES.CLICKER;
    session.step = 'title';
    await ctx.answerCbQuery();
    ctx.reply('Назва гри (макс. 50 символів):');
  } catch (error) {
    console.error('Помилка в create_clicker:', error);
  }
});

bot.action('create_farming', async (ctx) => {
  try {
    const session = gameCreation.get(ctx.from.id);
    if (!session) return ctx.answerCbQuery('Помилка', true);
    session.type = GAME_TYPES.FARMING;
    session.step = 'title';
    await ctx.answerCbQuery();
    ctx.reply('Назва гри (макс. 50 символів):');
  } catch (error) {
    console.error('Помилка в create_farming:', error);
  }
});

bot.action('create_simulator', async (ctx) => {
  try {
    const session = gameCreation.get(ctx.from.id);
    if (!session) return ctx.answerCbQuery('Помилка', true);
    session.type = GAME_TYPES.SIMULATOR;
    session.step = 'title';
    await ctx.answerCbQuery();
    ctx.reply('Назва гри (макс. 50 символів):');
  } catch (error) {
    console.error('Помилка в create_simulator:', error);
  }
});

bot.command('myquests', (ctx) => {
  const games = loadGames().filter(g => g.authorId === ctx.from.id);
  if (!games.length) {
    return ctx.reply('У тебе ще немає ігор. Створи першу! /create');
  }
  let text = '<b>🎮 Твої ігри</b>\n\n';
  games.forEach(g => {
    const icons = {
      quiz: '📝',
      guess_number: '🔢',
      reaction: '⚡',
      clicker: '🖱️',
      farming: '🌾',
      simulator: '🤖',
    };
    const icon = icons[g.type] || '🎮';
    text += `${icon} <b>${g.title}</b>\n`;
  });
  ctx.replyWithHTML(text);
});

// ============ ОБРОБКА ТЕКСТУ ПІД ЧАС СТВОРЕННЯ ============
bot.on('text', async (ctx, next) => {
  const text = ctx.message.text.trim();

  const guessSession = gameSessions.get(ctx.from.id);
  if (guessSession?.game.type === GAME_TYPES.GUESS_NUMBER && /^\d+$/.test(text)) {
    return handleGuessNumberInput(ctx, guessSession);
  }

  const session = gameCreation.get(ctx.from.id);
  if (!session) return next();


  if (session.step === 'title') {
    if (text.length > 50) {
      return ctx.reply('Максимум 50 символів! Спробуй коротше.');
    }
    session.title = text;
    session.step = session.type === GAME_TYPES.QUIZ ? 'questions' : 'description';
    
    if (session.type === GAME_TYPES.QUIZ) {
      ctx.reply('Введи питання у форматі: "Питання?|Відповідь 1|Відповідь 2|Відповідь 3|Номер правильної (1-3)"\nНаприклад: "2+2=?|3|4|5|2"\nВведи кілька питань по одному. Коли скінчиш, напиши ГОТОВО');
    } else {
      ctx.reply('Опис гри (макс. 100 символів):');
    }
    return;
  }

  if (session.step === 'description') {
    if (text.length > 100) {
      return ctx.reply('Максимум 100 символів!');
    }
    session.description = text;
    
    if (session.type === GAME_TYPES.GUESS_NUMBER) {
      session.step = 'difficulty';
      ctx.reply('Вибери складність:', Markup.inlineKeyboard([
        [Markup.button.callback('🟢 Легко (1-50)', 'diff_easy')],
        [Markup.button.callback('🟡 Середня (1-100)', 'diff_medium')],
        [Markup.button.callback('🔴 Важко (1-1000)', 'diff_hard')],
      ]));
    } else if (session.type === GAME_TYPES.REACTION) {
      session.step = 'rounds';
      ctx.reply('Кількість раундів (1-10):');
    } else if (session.type === GAME_TYPES.CLICKER) {
      session.step = 'target';
      ctx.reply('Ціль кліцків (наприклад: 100):');
    } else if (session.type === GAME_TYPES.FARMING) {
      session.step = 'duration';
      ctx.reply('Тривалість ферми у секундах (10-60):');
    } else if (session.type === GAME_TYPES.SIMULATOR) {
      session.step = 'levels';
      ctx.reply('Кількість рівнів (1-5):');
    } else if (session.type === GAME_TYPES.OBBY) {
      session.levels = 3;
      saveNewGame(ctx, session);
      gameCreation.delete(ctx.from.id);
    }
    return;
  }

  if (session.step === 'target') {
    const target = parseInt(text);
    if (isNaN(target) || target < 10 || target > 1000) {
      return ctx.reply('Введи число від 10 до 1000.');
    }
    session.clickTarget = target;
    saveNewGame(ctx, session);
    gameCreation.delete(ctx.from.id);
    return;
  }

  if (session.step === 'duration') {
    const duration = parseInt(text);
    if (isNaN(duration) || duration < 10 || duration > 60) {
      return ctx.reply('Введи число від 10 до 60 секунд.');
    }
    session.duration = duration;
    saveNewGame(ctx, session);
    gameCreation.delete(ctx.from.id);
    return;
  }

  if (session.step === 'levels') {
    const levels = parseInt(text);
    if (isNaN(levels) || levels < 1 || levels > 5) {
      return ctx.reply('Введи число від 1 до 5.');
    }
    session.levels = levels;
    saveNewGame(ctx, session);
    gameCreation.delete(ctx.from.id);
    return;
  }

  if (session.step === 'questions') {
    if (text.toUpperCase() === 'ГОТОВО') {
      if (!session.questions || session.questions.length === 0) {
        return ctx.reply('Додай хоча б одне питання!');
      }
      saveNewGame(ctx, session);
      gameCreation.delete(ctx.from.id);
      return;
    }

    const parts = text.split('|');
    if (parts.length !== 5) {
      return ctx.reply('Неправильний формат! Повинно бути: "Питання?|Відп 1|Відп 2|Відп 3|Номер правильної"');
    }

    if (!session.questions) session.questions = [];
    session.questions.push({
      question: parts[0],
      answers: [parts[1], parts[2], parts[3]],
      correct: parseInt(parts[4]) - 1,
    });
    ctx.reply(`✅ Питання додано (всього: ${session.questions.length}). Додай ще або напиши ГОТОВО.`);
    return;
  }

  if (session.step === 'rounds') {
    const rounds = parseInt(text);
    if (isNaN(rounds) || rounds < 1 || rounds > 10) {
      return ctx.reply('Введи число від 1 до 10.');
    }
    session.rounds = rounds;
    saveNewGame(ctx, session);
    gameCreation.delete(ctx.from.id);
    return;
  }
});

bot.action(/^diff_/, async (ctx) => {
  try {
    const session = gameCreation.get(ctx.from.id);
    if (!session) {
      return ctx.answerCbQuery('Сесія не знайдена', true);
    }
    const difficulty = cbSuffix(ctx, 'diff_');
    const ranges = { easy: 50, medium: 100, hard: 1000 };
    session.maxNumber = ranges[difficulty];
    session.rounds = 3;
    await ctx.answerCbQuery();
    saveNewGame(ctx, session);
    gameCreation.delete(ctx.from.id);
  } catch (error) {
    console.error('Помилка в diff:', error);
  }
});

function saveNewGame(ctx, session) {
  const games = loadGames();
  const newGame = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title: session.title,
    description: session.description,
    type: session.type,
    authorId: ctx.from.id,
    authorName: ctx.from.first_name || 'Гравець',
    rounds: session.rounds || 3,
    questions: session.questions || [],
    maxNumber: session.maxNumber || 100,
    clickTarget: session.clickTarget || 100,
    duration: session.duration || 30,
    levels: session.levels || 3,
    playCount: 0,
    createdAt: new Date().toISOString(),
  };
  games.push(newGame);
  saveGames(games);
  ctx.replyWithHTML(
    `🎉 <b>Гра створена!</b>\n${newGame.title}\n\nТепер люди можуть грати в неї! /games`,
    Markup.inlineKeyboard([[Markup.button.callback('🎮 Відкрити каталог', 'ghub_back')]])
  );
}

// ============ GAME HUB (як Roblox) ============
bot.command('games', (ctx) => showGameHub(ctx));
bot.command('game', (ctx) => showGameHub(ctx));

bot.action('ghub_back', async (ctx) => {
  try {
    await ctx.answerCbQuery();
    await showGameHub(ctx);
  } catch (error) {
    console.error('Помилка ghub_back:', error);
  }
});

bot.action('ghub_create', async (ctx) => {
  try {
    await ctx.answerCbQuery();
    gameCreation.set(ctx.from.id, { step: 'type' });
    ctx.replyWithHTML(
      `<b>🎮 Створення гри</b>\n\nВибери тип гри:`,
      Markup.inlineKeyboard([
        [Markup.button.callback('📝 Вікторина', 'create_quiz')],
        [Markup.button.callback('🔢 Вгадай число', 'create_guess')],
        [Markup.button.callback('⚡ Рефлекси', 'create_reaction')],
        [Markup.button.callback('🖱️ Кліцкер', 'create_clicker')],
        [Markup.button.callback('🌾 Ферма', 'create_farming')],
        [Markup.button.callback('🤖 Симулятор', 'create_simulator')],
        [Markup.button.callback('🏃 Roblox Obby', 'create_obby')],
        [Markup.button.callback('◀️ До каталогу', 'ghub_back')],
      ])
    );
  } catch (error) {
    console.error('Помилка ghub_create:', error);
  }
});

bot.action(/^ghub_f_/, async (ctx) => {
  try {
    const code = cbSuffix(ctx, 'ghub_f_');
    await ctx.answerCbQuery();
    await showGameHub(ctx, 0, filterCodeToType(code));
  } catch (error) {
    console.error('Помилка ghub_f:', error);
  }
});

bot.action(/^ghub_s_/, async (ctx) => {
  try {
    const payload = cbSuffix(ctx, 'ghub_s_');
    const [sortBy, fCode] = payload.split(':');
    await ctx.answerCbQuery();
    await showGameHub(ctx, 0, filterCodeToType(fCode), sortBy);
  } catch (error) {
    console.error('Помилка ghub_s:', error);
  }
});

bot.action(/^ghub_p_/, async (ctx) => {
  try {
    const payload = cbSuffix(ctx, 'ghub_p_');
    const [pageStr, fCode, sortBy] = payload.split(':');
    await ctx.answerCbQuery();
    await showGameHub(ctx, parseInt(pageStr), filterCodeToType(fCode), sortBy || 'popular');
  } catch (error) {
    console.error('Помилка ghub_p:', error);
  }
});

bot.action(/^ginfo_/, async (ctx) => {
  try {
    const gameId = cbSuffix(ctx, 'ginfo_');
    const game = loadGames().find(g => g.id === gameId);

    if (!game || !isValidGameType(game.type)) {
      return ctx.answerCbQuery('❌ Гра не знайдена!', true);
    }

    await ctx.answerCbQuery();
    await showGameCard(ctx, game);
  } catch (error) {
    console.error('Помилка ginfo:', error);
  }
});

bot.action(/^gplay_/, async (ctx) => {
  try {
    const gameId = cbSuffix(ctx, 'gplay_');
    const game = loadGames().find(g => g.id === gameId);

    if (!game || !isValidGameType(game.type)) {
      return ctx.answerCbQuery('❌ Гра не знайдена!', true);
    }

    await ctx.answerCbQuery('🎮 Заходимо на сервер...');
    ctx.reply('🔄 <b>Завантаження світу...</b>', { parse_mode: 'HTML' });
    setTimeout(() => startGame(ctx, game), 400);
  } catch (error) {
    console.error('Помилка gplay:', error);
    await ctx.answerCbQuery('⚠️ Помилка при запуску', true);
  }
});

bot.action(/^play_/, async (ctx) => {
  try {
    const gameId = cbSuffix(ctx, 'play_');
    const game = loadGames().find(g => g.id === gameId);

    if (!game) {
      return ctx.answerCbQuery('❌ Гра не знайдена!', true);
    }

    await ctx.answerCbQuery();
    if (isValidGameType(game.type)) {
      await showGameCard(ctx, game);
    } else {
      ctx.replyWithHTML('⚠️ Ця гра має невідомий тип. Обери іншу в /games');
    }
  } catch (error) {
    console.error('Помилка play_:', error);
  }
});

function startGame(ctx, game) {
  const userId = ctx.from.id;
  incrementPlayCount(game.id);
  const gameSession = { gameId: game.id, userId, score: 0, round: 0, game };

  if (game.type === GAME_TYPES.QUIZ) {
    playQuiz(ctx, gameSession);
  } else if (game.type === GAME_TYPES.GUESS_NUMBER) {
    playGuessNumber(ctx, gameSession);
  } else if (game.type === GAME_TYPES.REACTION) {
    playReaction(ctx, gameSession);
  } else if (game.type === GAME_TYPES.CLICKER) {
    playClicker(ctx, gameSession);
  } else if (game.type === GAME_TYPES.FARMING) {
    playFarming(ctx, gameSession);
  } else if (game.type === GAME_TYPES.SIMULATOR) {
    playSimulator(ctx, gameSession);
  } else if (game.type === GAME_TYPES.OBBY) {
    playObby(ctx, gameSession);
  } else {
    ctx.replyWithHTML('⚠️ Невідомий тип гри. Спробуй іншу гру або створи нову командою /create.');
  }
}

// ============ ВІКТОРИНА (стріки + бонуси) ============
function playQuiz(ctx, session) {
  session.questions = session.game.questions || [];
  session.currentQuestion = 0;
  session.streak = 0;
  session.maxStreak = 0;
  gameSessions.set(ctx.from.id, session);
  ctx.replyWithHTML(
    `<b>📝 ВІКТОРИНА: ${session.game.title}</b>\n\n` +
    `🧠 Відповідай на питання! Серія правильних відповідей дає <b>бонус</b>.\n` +
    `❓ Питань: ${session.questions.length}`
  );
  setTimeout(() => showQuizQuestion(ctx, session), 800);
}

function showQuizQuestion(ctx, session) {
  if (session.currentQuestion >= session.questions.length) {
    if (session.maxStreak >= 3) session.score += session.maxStreak * 5;
    return finishGame(ctx, session);
  }

  const q = session.questions[session.currentQuestion];
  const progress = '█'.repeat(session.currentQuestion) + '░'.repeat(session.questions.length - session.currentQuestion);
  const keyboard = q.answers.map((ans, i) => [
    Markup.button.callback(`${['🅰️', '🅱️', '🅾️'][i]} ${ans}`, `answer_${i}`),
  ]);

  ctx.replyWithHTML(
    `<b>❓ Питання ${session.currentQuestion + 1}/${session.questions.length}</b>\n` +
    `${progress}\n\n` +
    `<i>${q.question}</i>\n\n` +
    `🔥 Серія: <b>${session.streak}</b> · 💰 Очки: <b>${session.score}</b>`,
    Markup.inlineKeyboard(keyboard)
  );
}

bot.action(/^answer_/, async (ctx) => {
  try {
    const session = gameSessions.get(ctx.from.id);
    if (!session || session.game.type !== GAME_TYPES.QUIZ) {
      return ctx.answerCbQuery('❌ Гра не активна', true);
    }

    const answer = parseInt(cbSuffix(ctx, 'answer_'));
    if (isNaN(answer)) return ctx.answerCbQuery('❌ Невірна відповідь', true);

    const q = session.questions[session.currentQuestion];
    await ctx.answerCbQuery();

    if (answer === q.correct) {
      session.streak += 1;
      session.maxStreak = Math.max(session.maxStreak, session.streak);
      const bonus = session.streak >= 3 ? session.streak * 2 : 0;
      const points = 10 + bonus;
      session.score += points;
      const msg = bonus
        ? `✅ Правильно! +${points} (бонус серії 🔥x${session.streak})`
        : `✅ Правильно! +${points}`;
      ctx.reply(msg);
    } else {
      session.streak = 0;
      ctx.reply(`❌ Неправильно! Відповідь: <b>${q.answers[q.correct]}</b>`, { parse_mode: 'HTML' });
    }

    session.currentQuestion++;
    setTimeout(() => showQuizQuestion(ctx, session), 1000);
  } catch (error) {
    console.error('Помилка в обробці відповіді:', error);
  }
});

// ============ ВГАДАЙ ЧИСЛО (гарячо/холодно) ============
function playGuessNumber(ctx, session) {
  const maxNum = session.game.maxNumber || 100;
  session.game.maxNumber = maxNum;
  session.secretNumber = Math.floor(Math.random() * maxNum) + 1;
  session.attempts = 0;
  session.minGuess = 1;
  session.maxGuess = maxNum;
  gameSessions.set(ctx.from.id, session);
  ctx.replyWithHTML(
    `<b>🔢 ДЕТЕКТИВ ЧИСЕЛ</b> — ${session.game.title}\n\n` +
    `🕵️ Я загадув число від <b>1</b> до <b>${maxNum}</b>\n` +
    `📨 <b>Напиши число в чат</b> — підкажу гарячо/холодно!\n` +
    `🎯 10 спроб · діапазон звужується після кожної`
  );
}

function getHeatEmoji(diff, max) {
  const ratio = diff / max;
  if (ratio <= 0.02) return '🔥🔥🔥 ПАЛАЄ!';
  if (ratio <= 0.08) return '🔥🔥 Дуже гарячо!';
  if (ratio <= 0.2) return '🔥 Тепло';
  if (ratio <= 0.4) return '🌤️ Прохолодно';
  return '🧊 Холодно';
}

function handleGuessNumberInput(ctx, session) {
  const maxNum = session.game.maxNumber || 100;
  const guess = parseInt(ctx.message.text);

  if (guess < 1 || guess > maxNum) {
    return ctx.reply(`❌ Число має бути від 1 до ${maxNum}`);
  }

  session.attempts++;
  const diff = Math.abs(guess - session.secretNumber);

  if (guess === session.secretNumber) {
    const points = Math.max(80 - session.attempts * 5, 15);
    session.score += points;
    ctx.replyWithHTML(
      `🎉 <b>ЗНАЙДЕНО!</b>\n` +
      `🕵️ Число: <b>${session.secretNumber}</b>\n` +
      `📊 Спроб: ${session.attempts} · +${points} очків`
    );
    return finishGame(ctx, session);
  }

  if (guess < session.secretNumber) session.minGuess = Math.max(session.minGuess, guess + 1);
  else session.maxGuess = Math.min(session.maxGuess, guess - 1);

  if (session.attempts >= 10) {
    ctx.replyWithHTML(`💀 <b>Час вийшов!</b>\n🕵️ Число було: <b>${session.secretNumber}</b>`);
    return finishGame(ctx, session);
  }

  const heat = getHeatEmoji(diff, maxNum);
  const dir = guess < session.secretNumber ? '📈 Більше' : '📉 Менше';
  return ctx.replyWithHTML(
    `${heat}\n` +
    `${dir} · Діапазон: <b>${session.minGuess}—${session.maxGuess}</b>\n` +
    `Спроб: ${session.attempts}/10`
  );
}

// ============ РЕФЛЕКСИ (світлофор) ============
function playReaction(ctx, session) {
  session.round = 1;
  session.reactionTimes = [];
  session.falseStarts = 0;
  session.phase = 'wait';
  gameSessions.set(ctx.from.id, session);
  ctx.replyWithHTML(
    `<b>⚡ СВІТЛОФОР</b> — ${session.game.title}\n\n` +
    `🔴 Чекай <b>ЗЕЛЕНОГО</b> світла!\n` +
    `⛔ Якщо натиснеш на червоному — штраф!\n` +
    `🏁 Раундів: ${session.game.rounds}`
  );
  setTimeout(() => nextReactionRound(ctx, session), 1000);
}

function nextReactionRound(ctx, session) {
  if (session.round > session.game.rounds) {
    return finishGame(ctx, session);
  }

  session.phase = 'wait';
  const delay = 1500 + Math.random() * 3500;
  ctx.replyWithHTML(
    `<b>⚡ Раунд ${session.round}/${session.game.rounds}</b>\n\n` +
    `🔴🔴🔴 <b>СТІЙ!</b> Не натискай...`,
    Markup.inlineKeyboard([[Markup.button.callback('⛔ Чекай...', `rwait_${ctx.from.id}`)]])
  );

  session.waitTimeout = setTimeout(() => {
    session.phase = 'go';
    session.goTime = Date.now();
    ctx.replyWithHTML(
      `🟢🟢🟢 <b>БІГТИ!</b>\n\nНатисни зараз!`,
      Markup.inlineKeyboard([[Markup.button.callback('⚡ РВАНУВ!', `rgo_${ctx.from.id}`)]])
    );
  }, delay);
}

bot.action(/^rwait_/, async (ctx) => {
  try {
    const session = gameSessions.get(ctx.from.id);
    if (!session || session.game.type !== GAME_TYPES.REACTION) {
      return ctx.answerCbQuery('Гра не активна', true);
    }
    if (session.phase !== 'wait') return ctx.answerCbQuery();

    session.falseStarts += 1;
    session.score = Math.max(0, session.score - 15);
    await ctx.answerCbQuery('⛔ Фальстарт!', true);
    ctx.replyWithHTML(`⛔ <b>Фальстарт!</b> -15 очків · Штрафів: ${session.falseStarts}`);
  } catch (error) {
    console.error('Помилка rwait:', error);
  }
});

bot.action(/^rgo_/, async (ctx) => {
  try {
    const session = gameSessions.get(ctx.from.id);
    if (!session || session.game.type !== GAME_TYPES.REACTION) {
      return ctx.answerCbQuery('Гра не активна', true);
    }
    if (session.phase !== 'go') {
      return ctx.answerCbQuery('⛔ Ще рано!', true);
    }

    const reactionTime = Date.now() - session.goTime;
    const points = Math.max(120 - Math.floor(reactionTime / 8), 15);
    session.score += points;
    session.reactionTimes.push(reactionTime);
    session.phase = 'done';
    await ctx.answerCbQuery();

    const rank = reactionTime < 200 ? '🏆 Блискавка!' : reactionTime < 400 ? '⚡ Швидко!' : '👍 Непогано';
    ctx.reply(`${rank} ${reactionTime}ms · +${points} очків`);

    session.round++;
    setTimeout(() => nextReactionRound(ctx, session), 1500);
  } catch (error) {
    console.error('Помилка rgo:', error);
  }
});

// ============ КЛІЦКЕР (тайкун-бізнес) ============
function showClickerBoard(ctx, session) {
  const target = session.game.clickTarget;
  const progress = Math.min(100, Math.floor((session.money / target) * 100));
  const bar = '▓'.repeat(Math.floor(progress / 10)) + '░'.repeat(10 - Math.floor(progress / 10));

  ctx.replyWithHTML(
    `<b>💼 ТАЙКУН</b> — ${session.game.title}\n\n` +
    `💵 Баланс: <b>$${session.money}</b> / $${target}\n` +
    `${bar} ${progress}%\n\n` +
    `📊 Дохід за клік: <b>$${session.income}</b>\n` +
    `🏭 Авто: <b>$${session.autoRate}</b>/сек · x${session.multiplier}\n\n` +
    `<i>Працюй, інвестуй, купуй апгрейди!</i>`,
    Markup.inlineKeyboard([
      [Markup.button.callback('💼 Працювати', `clk_work_${ctx.from.id}`)],
      [
        Markup.button.callback('📈 Інвест (+$5/клік, $50)', `clk_inv_${ctx.from.id}`),
        Markup.button.callback('⚙️ Апгрейд (x2, $100)', `clk_upg_${ctx.from.id}`),
      ],
    ])
  );
}

function playClicker(ctx, session) {
  session.money = 0;
  session.income = 1;
  session.multiplier = 1;
  session.autoRate = 0;
  session.startTime = Date.now();
  gameSessions.set(ctx.from.id, session);

  session.autoTimer = setInterval(() => {
    const s = gameSessions.get(ctx.from.id);
    if (!s || s.game.type !== GAME_TYPES.CLICKER) return;
    if (s.autoRate > 0) {
      s.money += s.autoRate;
      if (s.money >= s.game.clickTarget) {
        clearInterval(s.autoTimer);
        s.score = s.money + Math.floor((Date.now() - s.startTime) / 1000);
        finishGame(ctx, s);
      }
    }
  }, 1000);

  ctx.replyWithHTML(`<b>💼 ТАЙКУН</b>\n\nЗароби <b>$${session.game.clickTarget}</b> — не просто клікай, <b>розвивай бізнес</b>!`);
  setTimeout(() => showClickerBoard(ctx, session), 600);
}

function checkClickerWin(ctx, session) {
  if (session.money >= session.game.clickTarget) {
    clearInterval(session.autoTimer);
    session.score = session.money + Math.floor((Date.now() - session.startTime) / 1000) * 2;
    ctx.replyWithHTML(`🏆 <b>МІЛЬЙОНЕР!</b> Бізнес досяг $${session.money}!`);
    finishGame(ctx, session);
    return true;
  }
  return false;
}

bot.action(/^clk_work_/, async (ctx) => {
  try {
    const session = gameSessions.get(ctx.from.id);
    if (!session || session.game.type !== GAME_TYPES.CLICKER) {
      return ctx.answerCbQuery('Гра не активна', true);
    }
    session.money += session.income * session.multiplier;
    await ctx.answerCbQuery(`+$${session.income * session.multiplier}`);
    if (!checkClickerWin(ctx, session)) showClickerBoard(ctx, session);
  } catch (error) {
    console.error('Помилка clk_work:', error);
  }
});

bot.action(/^clk_inv_/, async (ctx) => {
  try {
    const session = gameSessions.get(ctx.from.id);
    if (!session || session.game.type !== GAME_TYPES.CLICKER) {
      return ctx.answerCbQuery('Гра не активна', true);
    }
    if (session.money < 50) return ctx.answerCbQuery('Потрібно $50!', true);
    session.money -= 50;
    session.income += 5;
    await ctx.answerCbQuery('Інвестиція!');
    ctx.reply('📈 Дохід за клік +$5!');
    if (!checkClickerWin(ctx, session)) showClickerBoard(ctx, session);
  } catch (error) {
    console.error('Помилка clk_inv:', error);
  }
});

bot.action(/^clk_upg_/, async (ctx) => {
  try {
    const session = gameSessions.get(ctx.from.id);
    if (!session || session.game.type !== GAME_TYPES.CLICKER) {
      return ctx.answerCbQuery('Гра не активна', true);
    }
    if (session.money < 100) return ctx.answerCbQuery('Потрібно $100!', true);
    session.money -= 100;
    session.multiplier *= 2;
    session.autoRate += 2;
    await ctx.answerCbQuery('Апгрейд!');
    ctx.reply(`⚙️ Множник x${session.multiplier}! Авто +$2/сек`);
    if (!checkClickerWin(ctx, session)) showClickerBoard(ctx, session);
  } catch (error) {
    console.error('Помилка clk_upg:', error);
  }
});

// ============ ФЕРМА (поле 3x3) ============
const FARM_TILES = { 0: '⬜', 1: '🌱', 2: '🌿', 3: '🌾' };

function createFarmField() {
  return Array(9).fill(0);
}

function renderFarmField(field, selected) {
  return field.map((t, i) => {
    const tile = FARM_TILES[t];
    return i === selected ? `[${tile}]` : ` ${tile} `;
  }).reduce((rows, cell, i) => {
    const row = Math.floor(i / 3);
    if (!rows[row]) rows[row] = [];
    rows[row].push(cell);
    return rows;
  }, []).map(r => r.join('')).join('\n');
}

function showFarmBoard(ctx, session) {
  const left = Math.max(0, Math.ceil((session.endTime - Date.now()) / 1000));
  ctx.replyWithHTML(
    `<b>🌾 ФЕРМА</b> — ${session.game.title}\n\n` +
    `⏱️ Час: <b>${left}с</b> · 🌾 Урожай: <b>${session.harvestedTotal}</b>\n` +
    `🌱 Насіння: ${session.seeds} · 💧 Вода: ${session.water}\n\n` +
    `<pre>${renderFarmField(session.field, session.selectedCell)}</pre>\n\n` +
    `⬜ порожньо · 🌱 посаджено · 🌿 росте · 🌾 готово\n` +
    `1️⃣ Обери клітинку → 2️⃣ Дія`,
    Markup.inlineKeyboard([
      [
        Markup.button.callback('1', `frm_c_0_${ctx.from.id}`),
        Markup.button.callback('2', `frm_c_1_${ctx.from.id}`),
        Markup.button.callback('3', `frm_c_2_${ctx.from.id}`),
      ],
      [
        Markup.button.callback('4', `frm_c_3_${ctx.from.id}`),
        Markup.button.callback('5', `frm_c_4_${ctx.from.id}`),
        Markup.button.callback('6', `frm_c_5_${ctx.from.id}`),
      ],
      [
        Markup.button.callback('7', `frm_c_6_${ctx.from.id}`),
        Markup.button.callback('8', `frm_c_7_${ctx.from.id}`),
        Markup.button.callback('9', `frm_c_8_${ctx.from.id}`),
      ],
      [
        Markup.button.callback('🌱 Посадити', `frm_plant_${ctx.from.id}`),
        Markup.button.callback('💧 Полити', `frm_water_${ctx.from.id}`),
        Markup.button.callback('🌾 Зібрати', `frm_pick_${ctx.from.id}`),
      ],
    ])
  );
}

function playFarming(ctx, session) {
  session.field = createFarmField();
  session.selectedCell = 0;
  session.seeds = 6;
  session.water = 8;
  session.harvestedTotal = 0;
  session.startTime = Date.now();
  session.endTime = Date.now() + (session.game.duration * 1000);
  gameSessions.set(ctx.from.id, session);

  ctx.replyWithHTML(
    `<b>🌾 ФЕРМА</b>\n\n` +
    `Керуй справжнім полем! Посади → полий → збери урожай.\n` +
    `⏱️ ${session.game.duration} секунд`
  );

  session.farmTimer = setTimeout(() => {
    const s = gameSessions.get(ctx.from.id);
    if (s && s.game.type === GAME_TYPES.FARMING && s.gameId === session.gameId) {
      s.score = s.harvestedTotal * 15;
      ctx.replyWithHTML(`⏱️ <b>Сезон кінчився!</b>\n🌾 Зібрано: ${s.harvestedTotal} · ${s.score} очків`);
      finishGame(ctx, s);
    }
  }, session.game.duration * 1000 + 500);

  setTimeout(() => showFarmBoard(ctx, session), 600);
}

bot.action(/^frm_c_/, async (ctx) => {
  try {
    const session = gameSessions.get(ctx.from.id);
    if (!session || session.game.type !== GAME_TYPES.FARMING) {
      return ctx.answerCbQuery('Гра не активна', true);
    }
    const parts = cbData(ctx).split('_');
    session.selectedCell = parseInt(parts[2]);
    await ctx.answerCbQuery(`Клітинка ${session.selectedCell + 1}`);
    showFarmBoard(ctx, session);
  } catch (error) {
    console.error('Помилка frm_c:', error);
  }
});

bot.action(/^frm_plant_/, async (ctx) => {
  try {
    const session = gameSessions.get(ctx.from.id);
    if (!session || session.game.type !== GAME_TYPES.FARMING) {
      return ctx.answerCbQuery('Гра не активна', true);
    }
    const cell = session.field[session.selectedCell];
    if (cell !== 0) return ctx.answerCbQuery('Тут вже щось є!', true);
    if (session.seeds <= 0) return ctx.answerCbQuery('Немає насіння!', true);
    session.field[session.selectedCell] = 1;
    session.seeds -= 1;
    await ctx.answerCbQuery('Посаджено!');
    showFarmBoard(ctx, session);
  } catch (error) {
    console.error('Помилка frm_plant:', error);
  }
});

bot.action(/^frm_water_/, async (ctx) => {
  try {
    const session = gameSessions.get(ctx.from.id);
    if (!session || session.game.type !== GAME_TYPES.FARMING) {
      return ctx.answerCbQuery('Гра не активна', true);
    }
    if (session.water <= 0) return ctx.answerCbQuery('Немає води!', true);
    const cell = session.field[session.selectedCell];
    if (cell === 1) session.field[session.selectedCell] = 2;
    else if (cell === 2) session.field[session.selectedCell] = 3;
    else return ctx.answerCbQuery('Нема що поливати!', true);
    session.water -= 1;
    await ctx.answerCbQuery('Полито!');
    showFarmBoard(ctx, session);
  } catch (error) {
    console.error('Помилка frm_water:', error);
  }
});

bot.action(/^frm_pick_/, async (ctx) => {
  try {
    const session = gameSessions.get(ctx.from.id);
    if (!session || session.game.type !== GAME_TYPES.FARMING) {
      return ctx.answerCbQuery('Гра не активна', true);
    }
    if (session.field[session.selectedCell] !== 3) {
      return ctx.answerCbQuery('Ще не готово!', true);
    }
    session.field[session.selectedCell] = 0;
    session.harvestedTotal += 1;
    session.score += 15;
    await ctx.answerCbQuery('Зібрано!');
    ctx.reply('🌾 +1 урожай!');
    showFarmBoard(ctx, session);
  } catch (error) {
    console.error('Помилка frm_pick:', error);
  }
});

// ============ СИМУЛЯТОР (життя — вибори) ============
const SIM_EVENTS = [
  {
    text: '🎓 Тобі пропонують підробіток після школи',
    choices: [
      { label: '💼 Працювати', stats: { money: 15, happy: -5 } },
      { label: '📚 Вчитися', stats: { mind: 15, money: -5 } },
    ],
  },
  {
    text: '💪 У спортзалі пропонують тренування',
    choices: [
      { label: '🏋️ Качатися', stats: { power: 15, happy: 5 } },
      { label: '😴 Відпочити', stats: { happy: 10, power: -5 } },
    ],
  },
  {
    text: '💰 Знайшов інвестиційну можливість',
    choices: [
      { label: '📈 Інвестувати', stats: { money: 20, mind: 5 } },
      { label: '🛡️ Зберегти', stats: { money: 5, happy: 5 } },
    ],
  },
  {
    text: '🎉 Друзі кличуть на вечірку',
    choices: [
      { label: '🥳 Йти', stats: { happy: 20, mind: -5 } },
      { label: '📖 Навчання', stats: { mind: 15, happy: -5 } },
    ],
  },
  {
    text: '🏆 Змагання — брати участь?',
    choices: [
      { label: '⚔️ Битися', stats: { power: 20, money: 10 } },
      { label: '🧠 Стратегія', stats: { mind: 20, power: -5 } },
    ],
  },
];

function showSimStats(session) {
  const s = session.stats;
  return `💪${s.power} 🧠${s.mind} 💰${s.money} 😊${s.happy}`;
}

function playSimulator(ctx, session) {
  session.level = 1;
  session.totalLevels = session.game.levels;
  session.stats = { power: 20, mind: 20, money: 20, happy: 20 };
  gameSessions.set(ctx.from.id, session);
  ctx.replyWithHTML(
    `<b>🤖 СИМУЛЯТОР ЖИТТЯ</b> — ${session.game.title}\n\n` +
    `Приймай <b>рішення</b> — кожен вибір змінює твої стати!\n` +
    `🏁 Рівнів: ${session.totalLevels}`
  );
  setTimeout(() => showSimulatorLevel(ctx, session), 800);
}

function showSimulatorLevel(ctx, session) {
  if (session.level > session.totalLevels) {
    const s = session.stats;
    session.score = s.power + s.mind + s.money + s.happy;
    ctx.replyWithHTML(
      `<b>🎊 Життя прожито!</b>\n\n` +
      `💪 Сила: ${s.power} · 🧠 Розум: ${s.mind}\n` +
      `💰 Гроші: ${s.money} · 😊 Щастя: ${s.happy}\n` +
      `📊 Разом: <b>${session.score}</b> очків`
    );
    return finishGame(ctx, session);
  }

  const event = SIM_EVENTS[(session.level - 1) % SIM_EVENTS.length];
  const keyboard = event.choices.map((c, i) => [
    Markup.button.callback(c.label, `sim_ch_${session.level}_${i}`),
  ]);

  ctx.replyWithHTML(
    `<b>📅 Рівень ${session.level}/${session.totalLevels}</b>\n` +
    `${showSimStats(session)}\n\n` +
    `${event.text}\n\n` +
    `<i>Обери свій шлях:</i>`,
    Markup.inlineKeyboard(keyboard)
  );
}

bot.action(/^sim_ch_/, async (ctx) => {
  try {
    const session = gameSessions.get(ctx.from.id);
    if (!session || session.game.type !== GAME_TYPES.SIMULATOR) {
      return ctx.answerCbQuery('Гра не активна', true);
    }

    const parts = cbData(ctx).split('_');
    const choiceIdx = parseInt(parts[3]);
    const event = SIM_EVENTS[(session.level - 1) % SIM_EVENTS.length];
    const choice = event.choices[choiceIdx];

    Object.entries(choice.stats).forEach(([key, val]) => {
      session.stats[key] = Math.max(0, session.stats[key] + val);
    });

    await ctx.answerCbQuery();
    ctx.reply(`➡️ ${choice.label} · ${showSimStats(session)}`);

    const total = Object.values(session.stats).reduce((a, b) => a + b, 0);
    if (total <= 5) {
      session.score = total;
      ctx.replyWithHTML('💀 <b>Всі стати на нулі — гра закінчена!</b>');
      return finishGame(ctx, session);
    }

    session.level++;
    setTimeout(() => showSimulatorLevel(ctx, session), 1000);
  } catch (error) {
    console.error('Помилка sim_ch:', error);
  }
});

// ============ ROBLOX OBBY ============
function playObby(ctx, session) {
  session.level = 1;
  session.lives = 3;
  session.coins = 0;
  session.totalLevels = Math.min(session.game.levels || 3, OBBY_LEVELS.length);
  loadObbyLevel(session, 0);
  gameSessions.set(ctx.from.id, session);
  showObbyBoard(ctx, session);
}

function loadObbyLevel(session, levelIndex) {
  const raw = OBBY_LEVELS[levelIndex % OBBY_LEVELS.length];
  const { map, start } = parseObbyMap(raw);
  session.map = map;
  session.px = start.x;
  session.py = start.y;
}

function showObbyBoard(ctx, session) {
  const visual = renderObbyMap(session.map, session.px, session.py);
  ctx.replyWithHTML(
    `<b>🏃 ${session.game.title}</b> — Roblox Obby\n` +
    `🗺️ Рівень <b>${session.level}</b>/${session.totalLevels}\n` +
    `❤️ Життя: <b>${session.lives}</b> · 💰 Монети: <b>${session.coins}</b>\n\n` +
    `<pre>${visual}</pre>\n\n` +
    `⬆️⬇️⬅️➡️ Рухайся до <b>🏁</b>. Уникай <b>🔥</b>!`,
    Markup.inlineKeyboard([
      [Markup.button.callback('⬆️ Вперед', `oby_u_${ctx.from.id}`)],
      [
        Markup.button.callback('⬅️', `oby_l_${ctx.from.id}`),
        Markup.button.callback('⬇️', `oby_d_${ctx.from.id}`),
        Markup.button.callback('➡️', `oby_r_${ctx.from.id}`),
      ],
    ])
  );
}

function moveObby(session, dx, dy) {
  const nx = session.px + dx;
  const ny = session.py + dy;
  if (!session.map[ny] || !session.map[ny][nx] || session.map[ny][nx] === '#') {
    return 'wall';
  }

  session.px = nx;
  session.py = ny;
  const cell = session.map[ny][nx];

  if (cell === 'L') {
    session.lives -= 1;
    loadObbyLevel(session, session.level - 1);
    return session.lives <= 0 ? 'dead' : 'lava';
  }
  if (cell === '💰') {
    session.map[ny][nx] = '.';
    session.coins += 1;
    session.score += 10;
    return 'coin';
  }
  if (cell === 'F') {
    return 'finish';
  }
  return 'ok';
}

bot.action(/^oby_[udlr]_/, async (ctx) => {
  try {
    const session = gameSessions.get(ctx.from.id);
    if (!session || session.game.type !== GAME_TYPES.OBBY) {
      return ctx.answerCbQuery('Гра не активна', true);
    }

    const dir = cbData(ctx)[4];
    const moves = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };
    const [dx, dy] = moves[dir];
    const result = moveObby(session, dx, dy);

    await ctx.answerCbQuery();

    if (result === 'wall') {
      return ctx.reply('🟫 Стіна! Не можна туди йти.');
    }
    if (result === 'dead') {
      session.score += session.coins * 10;
      return finishGame(ctx, session);
    }
    if (result === 'lava') {
      await ctx.replyWithHTML(`🔥 <b>Лава!</b> -1 життя. Рівень починається знову.`);
      return showObbyBoard(ctx, session);
    }
    if (result === 'coin') {
      ctx.reply('💰 +10 очків!');
    }
    if (result === 'finish') {
      if (session.level >= session.totalLevels) {
        session.score += session.coins * 10 + session.level * 50;
        ctx.replyWithHTML(`🏆 <b>ОБІ ПРОЙДЕНО!</b> Всі рівні завершено!`);
        return finishGame(ctx, session);
      }
      session.level += 1;
      loadObbyLevel(session, session.level - 1);
      ctx.replyWithHTML(`✅ <b>Рівень ${session.level - 1} пройдено!</b> Наступний рівень...`);
      return showObbyBoard(ctx, session);
    }
    showObbyBoard(ctx, session);
  } catch (error) {
    console.error('Помилка obby:', error);
  }
});

// ============ ЗАВЕРШЕННЯ ГРИ ============
function finishGame(ctx, session) {
  if (session.autoTimer) clearInterval(session.autoTimer);
  if (session.farmTimer) clearTimeout(session.farmTimer);
  if (session.waitTimeout) clearTimeout(session.waitTimeout);

  const finalScore = session.score;
  addPoints(ctx.from.id, finalScore);
  gameSessions.delete(ctx.from.id);

  ctx.replyWithHTML(
    `<b>🏁 ГРА ЗАВЕРШЕНА!</b>\n\n` +
    `📊 Твій результат: <b>${finalScore} очків</b>\n` +
    `🎮 Гра: ${session.game.title}\n\n` +
    `Що далі?`,
    Markup.inlineKeyboard([
      [Markup.button.callback('🔄 Грати знову', `gplay_${session.game.id}`)],
      [Markup.button.callback('🎮 До каталогу', 'ghub_back')],
      [Markup.button.callback('🏆 Рейтинг', 'ghub_leaderboard')],
    ])
  );
}

bot.action('ghub_leaderboard', async (ctx) => {
  try {
    await ctx.answerCbQuery();
    const lb = getLeaderboard();
    if (!lb.length) {
      return ctx.reply('Лідерборд ще порожній. Стань першим!');
    }
    let text = '<b>🏆 ТОП-10 ГРАВЦІВ</b>\n\n';
    lb.forEach((user, i) => {
      const medal = ['🥇', '🥈', '🥉'][i] || `${i + 1}️⃣`;
      text += `${medal} <b>${i + 1}.</b> Гравець #${user.id} - ${user.points} очків\n`;
    });
    ctx.replyWithHTML(text, Markup.inlineKeyboard([[Markup.button.callback('◀️ До каталогу', 'ghub_back')]]));
  } catch (error) {
    console.error('Помилка ghub_leaderboard:', error);
  }
});

// ============ ЗАПУСК ============
bot.catch((err) => console.error('Помилка бота:', err));

(async () => {
  try {
    ensureDefaultGames();
    console.log('🎮 GAME CREATOR: token loaded, launching bot...');
    await bot.telegram.deleteWebhook({ drop_pending_updates: true });
    await bot.launch({ dropPendingUpdates: true });
    console.log('🎮 GAME CREATOR запущено! Команди: /games /roblox');
  } catch (err) {
    console.error('Помилка запуску:', err?.response?.description || err);
    console.error('💡 Зупини інші копії бота: закрий інші термінали з node bot.js');
    process.exit(1);
  }
})();

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));

