// ═══════════════════════════════════════════════════════════
//    STATS.JS — статистика гравців
//    Сторінка: stats.html?server=terrafirmagreg&player=Steve
//    Потребує: core.js (API_BASE_URL, MC_SERVERS, t, readJson)
// ═══════════════════════════════════════════════════════════

const statsPage = document.getElementById('statsPage');

// Символи для ефекту «розшифровування» (як у Матриці)
const MATRIX_CHARS = 'アイウエオカキクケコサシスセソタチツテト0123456789';

// Скільки триває розшифровування одного значення (мс)
const DECODE_DURATION = 900;

// Затримка між показниками — вони «оживають» по черзі (мс)
const DECODE_STAGGER = 150;

// Поточна анімація кожного елемента (щоб зупинити стару, якщо почалась нова)
const decodeFrames = new WeakMap();

// Гравці поточного сервера (з API)
let players = [];

// ─────────────────────────────────────────────
//  1. ЕФЕКТ «РОЗШИФРОВУВАННЯ»
// ─────────────────────────────────────────────

function randomMatrixChar() {
    return MATRIX_CHARS[Math.floor(Math.random() * MATRIX_CHARS.length)];
}

// Текст спочатку з випадкових символів, які зліва направо
// по черзі «застигають» у правильні
function decodeText(el, finalText, delay = 0) {
    cancelAnimationFrame(decodeFrames.get(el)); // Зупинка попередньої анімації

    const start = performance.now() + delay;

    function frame(now) {
        // progress: 0 → нічого не розшифровано, 1 → усе
        const progress = Math.max(0, Math.min((now - start) / DECODE_DURATION, 1));
        const revealed = Math.floor(progress * finalText.length);

        let text = finalText.slice(0, revealed);
        for (let i = revealed; i < finalText.length; i++) {
            text +=randomMatrixChar();
        }
        el.textContent = text;

        if (progress < 1) {
            decodeFrames.set(el, requestAnimationFrame(frame));
        }
    }

    decodeFrames.set(el, requestAnimationFrame(frame));
}

// ─────────────────────────────────────────────
//  2. СЕРВЕР І ГРАВЕЦЬ З АДРЕСИ СТОРІНКИ
// ─────────────────────────────────────────────

// ?server=vanilla → сервер зі списку MC_SERVERS (невідомий → перший)
function getCurrentServer() {
    const id = new URLSearchParams(window.location.search).get('server');
    return MC_SERVERS.find(server => server.id === id) || MC_SERVERS[0];
}

// Запам'ятовує гравця в адресі (можна скопіювати посилання)
function setPlayerInUrl(name) {
    const url = new URL(window.location.href);
    url.searchParams.set('player', name);
    history.replaceState({}, '', url);
}

// ─────────────────────────────────────────────
//  3. ВІДОБРАЖЕННЯ
// ─────────────────────────────────────────────

// Повідомлення замість статистики (порожньо / помилка)
function showStatsMessage(key, fallback) {
    const message = document.getElementById('statsMessage');
    const content = document.getElementById('statsContent');
    if (message) {
        message.dataset.i18n = key;
        message.textContent = t(key, fallback);
        message.hidden = false;
    }
    if (content) content.hidden = true;
}

// Показує статистику одного гравця
function showPlayer(player) {
    const nameEl = document.getElementById('playerName');
    if (nameEl) decodeText(nameEl, player.nema);

    // Кожен елемент з data-field="..." отримує своє значення з API
    document.querySelectorAll('#statsContent [data-field]').forEach((el, index) => {
        const field = el.getAttribute('data-field') || '';
        const value = player[field] ?? 0;
        decodeText(el, String(value), (index + 1) * DECODE_STAGGER);
    });
}

// Заповнює список гравців
function fillPlayerSelect(selectedName) {
    const select = /** @type {HTMLSelectElement | null} */ (document.getElementById('playerSelect'));
    if (!select) return;

    select.replaceChildren();
    players.forEach(player => {
        const option = document.createElement('option');
        option.value = player.name;
        option.textContent = player.name;
        select.append(option);
    });
    select.value = selectedName;
}

// Обрано іншого гравця у списку
    function onPlayerChange(e) {
        const name = /** @type {HTMLSelectElement} */ (e.target).value;
        const player = players.find(p => p.name === name);
        if (!player) return;

        setPlayerInUrl(name);
        showPlayer(player);
}

// ─────────────────────────────────────────────
//  4. ЗАВАНТАЖЕННЯ (GET /api/stats/players/{server})
// ─────────────────────────────────────────────

async function loadStats(server) {
    try {
        const response = await fetch(`${API_BASE_URL}/stats/players/${server.id}`);
    if (!response.ok) {
        showStatsMessage('stats.not_found', 'Статистика недоступна');
        return;
    }

    const data = await readJson(response);
    players = Array.isArray(data) ? data : [];

    if (players.length === 0) {
        showStatsMessage('stats.no_players', 'Ще ніхто не грав');
        return;
    }

    // Гравець з адреси, а якщо його немає — перший (найбільше годин у грі)
    const wanted = new URLSearchParams(window.location.search).get('player');
    const player = players.find(p => p.name === wanted) || players[0];

    fillPlayerSelect(player.name);
    showPlayer(player);
    } catch (error) {
        console.error('Помилка завантаження статистики', error);
        showStatsMessage('alert.connection_error', 'Помилка з\'єднання з сервером');
    }
}

// ─────────────────────────────────────────────
//  5. ЗАПУСК
// ─────────────────────────────────────────────

function initStats() {
    const server = getCurrentServer();

    // Назва сервера в заголовку (перекладається разом з іншими текстами)
    const serverName = document.getElementById('statsServer');
    if (serverName) {
        serverName.dataset.i18n = server.key;
        serverName.textContent = t(server.key, server.id);
    }

    document.getElementById('playerSelect')?.addEventListener('change', onPlayerChange);

    loadStats(server);
}

if (statsPage) {
    initStats();
}