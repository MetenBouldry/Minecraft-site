// ═══════════════════════════════════════════════════════════
//    CONSOLE.JS — консоль сервера (RCON) і чат
//    Сторінка: console.html?server=vanilla
//    Потребує: core.js (API_BASE_URL, MC_SERVERS, navUser, t,
//              getErrorMessage, readJson, requireToken, authHeaders,
//              handleAccessError)
// ═══════════════════════════════════════════════════════════

const consolePage = document.getElementById('consolePage');

// Як часто питати нові рядки журналу і список гравців (мс)
const LOG_INTERVAL = 2000;
const PLAYERS_INTERVAL = 15000;

// Скільки рядків тримати на екрані (старі видаляються — щоб сторінка не гальмувала)
const MAX_LINES = 1000;

// Історія команд (↑/↓): скільки пам'ятати і де зберігати
const HISTORY_MAX = 50;
const HISTORY_KEY = 'consoleHistori';

// Скільки підказок показувати
const MAX_SUGGESTION = 8;

// Кольори Minecraft: §a → зелений і т.д.
const MC_COLORS = {
    '0': '#000000', '1': '#0000aa', '2': '#00aa00', '3': '#00aaaa',
    '4': '#aa0000', '5': '#aa00aa', '6': '#ffaa00', '7': '#aaaaaa',
    '8': '#555555', '9': '#5555ff', 'a': '#55ff55', 'b': '#55ffff',
    'c': '#ff5555', 'd': '#ff55ff', 'e': '#ffff55', 'f': '#ffffff'
};

// ── Стан сторінки ──
let consoleServer = null;                   // сервер з адреси (?server=)
let logOffcet = -1;                         // звідки читати журнал далі (-1 — з кінця)
let consoleCommand = [];                    // команди, доступні моїй ролі (для підказок)
let onlinePlayers = [];                     // імена гравців онлайн (для підказок)
let commandHistory = loadHistory();
let historyIndex = commandHistory.length;   // = length → «нова команда»
let suggestion = [];                        // поточні підказки: [{ label, value }]
let suggestionIndex = -1;                   // вибрана підказка (-1 — жодна)

// Історія з localStorage (зіпсовані дані — починаємо з порожньої)
function loadHistory() {
    try {
        const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
        return Array.isArray(saved) ? saved : [];
    } catch {
        return [];
    }
}

// ─────────────────────────────────────────────
//  1. КОЛЬОРИ: "§aПривіт §lсвіт" → <span style="color:…">…</span>
// ─────────────────────────────────────────────

// Розбирає рядок з §-кодами на шматки з кольором і стилем.
// Текст ставимо лише через textContent — HTML з журналу ніколи не виконається
function parseColor(text) {
    const fragment = document.createDocumentFragment();
    let style = { color: '', bold: false, italic: false, underline: false, strike: false };

    // split з дужками лишає самі коди в масиві: ["", "§a", "Привіт ", "§l", "світ"]
    text.split(/(§.)/).forEach(part => {
        if (/(§.)/.test(part)) {
            const code = part[1].toLowerCase();
            if (MC_COLORS[code]) {
                // Новий колір скидає жирність і т.д. (так працює Minecraft)
                style = { color: MC_COLORS[code], bold: false, italic: false, underline: false, strike: false };
            } else if (code === 'l') style.bold = true;
            else if (code === 'o') style.italic = true;
            else if (code === 'n') style.underline = true;
            else if (code === 'm') style.strike = true;
            else if (code === 'r') style = { color: '', bold: false, italic: false, underline: false, strike: false };
            return; // §k та невідомі коди просто пропускаємо
        }
        if (!part) return;

        const span = document.createElement('span');
        span.textContent = part;
        if (style.color) span.style.color = style.color;
        if (style.bold) span.style.fontWeight = 'bold';
        if (style.italic) span.style.fontStyle = 'italic';
        const lines = [style.underline && 'underline', style.strike && 'line-through'].filter(Boolean);
        if (lines.length) span.style.textDecoration = lines.join(' ');
        fragment.append(span);
    });
    return fragment;
}

// Клас рядка за рівнем журналу: [Server thread/WARN] → жовтий
function levelClass(line) {
    if (/\/(ERROR|FATAL)\]/.test(line)) return 'log-error';
    if (/\/WARN\]/.test(line)) return 'log-warn';
    return '';
}

// ─────────────────────────────────────────────
//  2. ВИВІД У КОНСОЛЬ
// ─────────────────────────────────────────────

// Додає рядок. type: '' (журнал), 'own' (моя команда), 'chat', 'system', 'error'
function appendLine(text, type = '') {
    const log = document.getElementById('consoleLog');
    if (!log) return;

    // Користувач був унизу? Тоді після додавання прокрутимо далі.
    // Якщо він гортає вгору й читає — не заважаємо
    const atButton = log.scrollHeight - log.scrollTop - log.clientHeight < 40;

    const div = document.createElement('div');
    div.className = 'console-line';
    const cls = type ? `console-${type}` : levelClass(text);
    if (cls) div.classList.add(cls);
    div.append(parseColor(text));
    log.append(div);

    // Забагато рядків — прибираємо найстаріші
    while (log.childElementCount > MAX_LINES) {
        log.firstElementChild?.remove();
    }

    if (atButton) log.scrollTop = log.scrollHeight;
}

// Повідомлення сторінки (перекладене)
function appendSystem(key, fallback, type = 'system') {
    appendLine(t(key, fallback), type);
}

// ─────────────────────────────────────────────
//  3. ЖУРНАЛ НАЖИВО (GET /api/logs/{server}/live?offset=…)
// ─────────────────────────────────────────────
async function pollLog() {
    // Вкладка прихована — не навантажуємо сервер
    if (document.hidden) {
        setTimeout(pollLog, LOG_INTERVAL);
        return;
    }

    try{
        const url = `${API_BASE_URL}/log/${consoleServer.id}/live?offcet=${logOffcet}`;
        const response = await fetch(url, { headers: authHeaders()});
        if (handleAccessError(response)) return; //перенаправлення — далі не питаємо

        if (response.ok) {
            const data = await readJson(response);

            // reset: перше підключення або сервер перезапустився (новий latest.log)
            if (data.reset && logOffcet != -1) {
                appendSystem('console.restarted', '— Сервер перезапущено —');
            }
            (data.lines || []).forEach(line => appendLine(line));
            logOffcet = data.offset;
        } else  if (logOffcet === -1) {
            appendSystem('console.no_log', 'Журнал недоступний', 'error');
        } 
    } catch (error) {
            console.error('Помилка журналу', 'error');
    }

    // setTimeout, а не setInterval: новий запит — лише після відповіді на попередній
    setTimeout(pollLog, LOG_INTERVAL);
}

// ─────────────────────────────────────────────
//  4. ГРАВЦІ ОНЛАЙН І СПИСОК КОМАНД (для підказок)
// ─────────────────────────────────────────────
async function loadPlayers() {
    if (document.hidden) return;

    try {
        const response = await fetch(`${API_BASE_URL}/console/${consoleServer.id}/players`, {
            headers: authHeaders()
        });
        const data = response.ok ? await readJson(response) : [];
        onlinePlayers = Array.isArray(data) ? data : [];
    } catch (error) {
        onlinePlayers = []; //сервер вимкнений — просто без підказок
    }
    showPlayer();
}

// «Онлайн: Steve, Alex» над консоллю
function showPlayers() {
    const el = document.getElementById('consolePlayers');
    if (!el) return;
    const names = onlinePlayers.length ? onlinePlayers.join(', ') : t('console.nobode', 'нікого');
    el.textContent = `${t('console.online', 'Онлайн')}: ${names}`;
}

async function loadCommands() {

    try {
        const response = await fetch(`${API_BASE_URL}/console/commands`, { headers: authHeaders() });
        if (handleAccessError(response)) return false; // не модератор — на головну
        const data = await readJson(response);
        consoleCommand = Array.isArray(data) ? data : [];
        return true;
    } catch (error) {
        console.error(error);
        return true; //без підказок, але консоль працює
    }
}

// ─────────────────────────────────────────────
//  5. ПІДКАЗКИ (автодоповнення)
// ─────────────────────────────────────────────

// Варіанти для того, що зараз у полі.
//   "/ki"         → команди:  "/kick ", "/kill "
//   "/kick St"    → гравці:   "/kick Steve "
//   текст без "/" → чат, підказок немає