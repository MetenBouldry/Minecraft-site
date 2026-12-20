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
const PLAYERS_INTERVAL = 60000;

// Скільки рядків тримати на екрані (старі видаляються — щоб сторінка не гальмувала)
const MAX_LINES = 1000;

// Історія команд (↑/↓): скільки пам'ятати і де зберігати
const HISTORY_MAX = 50;
const HISTORY_KEY = 'consoleHistory';

// Скільки підказок показувати
const MAX_SUGGESTIONS = 8;


// Службові рядки RCON (кожне підключення сайту) — у консолі не показуємо
const HIDDEN_LOG = /\[RCON (Listener|Client)/;

// Кольори Minecraft: §a → зелений і т.д.
const MC_COLORS = {
    '0': '#000000', '1': '#0000aa', '2': '#00aa00', '3': '#00aaaa',
    '4': '#aa0000', '5': '#aa00aa', '6': '#ffaa00', '7': '#aaaaaa',
    '8': '#555555', '9': '#5555ff', 'a': '#55ff55', 'b': '#55ffff',
    'c': '#ff5555', 'd': '#ff55ff', 'e': '#ffff55', 'f': '#ffffff'
};

// ── Стан сторінки ──
let consoleServer = null;                   // сервер з адреси (?server=)
let logOffset = -1;                         // звідки читати журнал далі (-1 — з кінця)
/** @type {string[]} */                         
let consoleCommands = [];                   // команди, доступні моїй ролі (для підказок)
/** @type {string[]} */                    
let onlinePlayers = [];                     // імена гравців онлайн (для підказок)
let commandHistory = loadHistory();
let historyIndex = commandHistory.length;   // = length → «нова команда»
let suggestions = [];                        // поточні підказки: [{ label, value }]
let suggestIndex = -1;                         // вибрана підказка (-1 — жодна)
let logErrorShown = false;                      // «Журнал недоступний» уже показали    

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
function parseColors(text) {
    const fragment = document.createDocumentFragment();
    let style = { color: '', bold: false, italic: false, underline: false, strike: false };

    // split з дужками лишає самі коди в масиві: ["", "§a", "Привіт ", "§l", "світ"]
    text.split(/(§.)/).forEach(part => {
        if (/^§.$/.test(part)) {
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
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;

    const div = document.createElement('div');
    div.className = 'console-line';
    const cls = type ? `console-${type}` : levelClass(text);
    if (cls) div.classList.add(cls);
    div.append(parseColors(text));
    log.append(div);

    // Забагато рядків — прибираємо найстаріші
    while (log.childElementCount > MAX_LINES) {
        log.firstElementChild?.remove();
    }

    if (atBottom) log.scrollTop = log.scrollHeight;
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
        const url = `${API_BASE_URL}/logs/${consoleServer.id}/live?offset=${logOffset}`;
        const response = await fetch(url, { headers: authHeaders()});
        if (handleAccessError(response)) return; //перенаправлення — далі не питаємо

        if (response.ok) {
            const data = await readJson(response);

            // reset: перше підключення або сервер перезапустився (новий latest.log)
            if (data.reset && logOffset !== -1) {
                appendSystem('console.restarted', '— Сервер перезапущено —');
            }
            (data.lines || [])
            .filter(line => !HIDDEN_LOG.test(line))
            .forEach(line => appendLine(line));
            logOffset = data.offset;
            logErrorShown = false; // журнал знову працює — наступну помилку покажемо
        } else  if (!logErrorShown) {
            appendSystem('console.no_log', 'Журнал недоступний', 'error');
            logErrorShown = true;
        } 
    } catch (error) {
            console.error('Помилка журналу', error);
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
    showPlayers();
}

// «Онлайн: Steve, Alex» над консоллю
function showPlayers() {
    const el = document.getElementById('consolePlayers');
    if (!el) return;
    const names = onlinePlayers.length ? onlinePlayers.join(', ') : t('console.nobody', 'нікого');
    el.textContent = `${t('console.online', 'Онлайн')}: ${names}`;
}

async function loadCommands() {

    try {
        const response = await fetch(`${API_BASE_URL}/console/commands`, { headers: authHeaders() });
        if (handleAccessError(response)) return false; // не модератор — на головну
        const data = await readJson(response);
        consoleCommands = Array.isArray(data) ? data : [];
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
function getSuggestions(value) {
    if (!value.startsWith('/')) return [];

    const parts = value.slice(1).split(' ');
    const last = parts[parts.length - 1];
    const prefix = last.toLowerCase();

    // Перше слово — назва команди
    if (parts.length === 1) {
        return consoleCommands
            .filter(name => name.startsWith(prefix) && name !== prefix)
            .slice(0, MAX_SUGGESTIONS)
            .map(name => ({ label: name, value: `/${name}` }));
    }

    // Далі — аргументи: підставляємо імена гравців
    if (!last) return [];
    const before = parts.slice(0, -1).join(' ');
    return onlinePlayers
        .filter(name => name.toLowerCase().startsWith(prefix) && name !== last)
        .slice(0, MAX_SUGGESTIONS)
        .map(name => ({ label: name, value: `/${before} ${name}` }));
}

// Малює список підказок над полем
function renderSuggestions() {
    const list = document.getElementById('consoleSuggest');
    if (!list) return;

    list.replaceChildren(...suggestions.map((item, index) => {
        const li = document.createElement('li');
        li.textContent = item.label;
        if (index === suggestIndex) li.classList.add('active');
        // mousedown, а не click: інакше поле втратить фокус раніше
        li.addEventListener('mousedown', (e) => {
            e.preventDefault();
            applySuggestion(index);
        });
        return li;
    }));
    list.hidden = suggestions.length === 0;
}

function updateSuggestions() {
    const input = /** @type {HTMLInputElement} */ (document.getElementById('consoleInput'));
    suggestions = getSuggestions(input.value);
    suggestIndex = -1;
    renderSuggestions();
}

function hideSuggestions() {
    suggestions = [];
    suggestIndex = -1;
    renderSuggestions();
}

// Підставляє підказку в поле
function applySuggestion(index) {
    const item = suggestions[index];
    if (!item) return;
    const input = /** @type {HTMLInputElement} */ (document.getElementById('consoleInput'));
    input.value = item.value;
    input.focus();
    updateSuggestions(); // одразу наступні підказки (наприклад, гравці)
    updateMode();
}

// ─────────────────────────────────────────────
//  6. РЕЖИМ (команда / чат) та ІСТОРІЯ
// ─────────────────────────────────────────────

// Значок ліворуч від поля: ">" — команда, "💬" — чат
function updateMode() {
    const input = /** @type {HTMLInputElement} */ (document.getElementById('consoleInput'));
    const mode = document.getElementById('consoleMode');
    const isCommand = input.value.startsWith('/');
    if (mode) mode.textContent = isCommand ? '>' : '💬';
    input.classList.toggle('is-chat', !isCommand && input.value !== '');
}

// Підказка в порожньому полі (перекладається при зміні мови)
function setPlaceholder() {
    const input = /** @type {HTMLInputElement | null} */ (document.getElementById('consoleInput'));
    if (input) input.placeholder = t('console.placeholder', '/команда або повідомлення в чат');
}

function saveToHistory(value) {
    // Однакову команду двічі поспіль не зберігаємо
    if (commandHistory[commandHistory.length - 1] !== value) {
        commandHistory.push(value);
        commandHistory = commandHistory.slice(-HISTORY_MAX);
        localStorage.setItem(HISTORY_KEY, JSON.stringify(commandHistory));
    }
    historyIndex = commandHistory.length;
}

// step: -1 — старіша (↑), +1 — новіша (↓)
function browseHistory(step) {
    const input = /** @type {HTMLInputElement} */ (document.getElementById('consoleInput'));
    historyIndex = Math.max(0, Math.min(historyIndex + step, commandHistory.length));
    input.value = commandHistory[historyIndex] || ''; // за кінцем історії — порожнє поле
    updateMode();
}

// ─────────────────────────────────────────────
//  7. ВІДПРАВКА
// ─────────────────────────────────────────────

// POST з JSON; повертає { ok, data }
async function postJson(path, body) {
    const response = await fetch(`${API_BASE_URL}${path}`, {
        method: 'POST',
        headers: { ...authHeaders(), "Content-Type": 'application/json' },
        body: JSON.stringify(body)
    });
    if (handleAccessError(response)) return { ok: false, data: {}, redirected: true };
    return { ok: response.ok, data: await readJson(response) };
}

async function sendCommand(command) {
    appendLine(`> /${command}`, 'own');
    const { ok, data, redirected } = await postJson(`/console/${consoleServer.id}`, { command });
    if (redirected) return;

    if (!ok) {
        appendLine(getErrorMessage(data, t('alert.unknown_error', 'Невідома помилка')), 'error');
        return;
    }
    // Відповідь може бути з кількох рядків
    /** @type {string} */
    const text = data.response || t('console.no_response', '(без відповіді)');
    text.split('\n').forEach(line => appendLine(line));
}

async function sendChat(message) {
    const { ok, data, redirected } = await postJson(`/chat/${consoleServer.id}`, { message });
    if (redirected) return;

    if (ok) {
        // tellraw не потрапляє в журнал сервера — показуємо самі
        const name = navUser ? (navUser.nickname || navUser.username) : '';
        appendLine(`[Сайт] ${name}: ${data.message}`, 'chat');
    } else {
        appendLine(getErrorMessage(data, t('alert.unknown_error', 'Невідома помилка')), 'error');
    }
}

async function onSubmit(e) {
    e.preventDefault();
    const input = /** @type {HTMLInputElement} */ (document.getElementById('consoleInput'));
    const button = /** @type {HTMLButtonElement | null} */ (document.querySelector('#consoleForm button'));
    const value = input.value.trim();
    if(!value) return;

    saveToHistory(value);
    input.value = '';
    hideSuggestions();
    updateMode();
    if (button) button.disabled = true;

    try {
        if (value.startsWith('/')) {
            await sendCommand(value.slice(1));
        } else {
            await sendChat(value);
        }
    } catch (error) {
        console.error(error);
        appendSystem('alert.connection_error', 'Помилка з\'єднання з сервером', 'error');
    } finally {
        if (button) button.disabled = false;
        input.focus();
    }
}

// ─────────────────────────────────────────────
//  8. КЛАВІШІ: Tab, ↑/↓, Enter, Esc
// ─────────────────────────────────────────────
/** @param {KeyboardEvent} e */
function onKeyDown(e) {
    const hasSuggestions = suggestions.length > 0;

    if (e.key === 'Tab' && hasSuggestions) {
        e.preventDefault();                         // інакше фокус піде на кнопку
        applySuggestion(Math.max(suggestIndex, 0)); // вибрана, або перша
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hasSuggestions) {
        e.preventDefault();
        const step = e.key === 'ArrowDown' ? 1 : -1;
        // По колу: після останньої — знову перша
        suggestIndex = (suggestIndex + step + suggestions.length) % suggestions.length;
        renderSuggestions();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        browseHistory(e.key === 'ArrowUp' ? -1 : 1);
    } else if (e.key === 'Enter' && suggestIndex >= 0) {
        e.preventDefault();
        applySuggestion(suggestIndex);
    } else if (e.key === 'Escape') {
        hideSuggestions();
    }
}

// Завантажити весь latest.log (GET /api/logs/{server}/latest.log/download)
function downloadLatestLog() {
    const url = `${API_BASE_URL}/logs/${consoleServer.id}/latest.log/download`;
    downloadWithAuth(url, `${consoleServer.id} -latest.log`).catch(error => {
        console.error(error);
        showToast(t('alert.unknown_error', 'Невідома помилка'), 'error');
    });
}

// ─────────────────────────────────────────────
//  9. ЗАПУСК
// ─────────────────────────────────────────────
async function initConsole() {
    if (!requireToken()) return;

    // ?server=vanilla → сервер зі списку (невідомий → перший)
    const id = new URLSearchParams(window.location.search). get('server');
    consoleServer = MC_SERVERS.find(server => server.id === id ) || MC_SERVERS[0];

    const title = document.getElementById('consoleServer');
    if (title) {
        title.dataset.i18n = consoleServer.key;
        title.textContent = t(consoleServer.key, consoleServer.id);
    }

    // Немає прав — handleAccessError уже перенаправляє, далі нічого не робимо
    if (!(await loadCommands())) return;

    const input = document.getElementById('consoleInput');
    input?.addEventListener('input', () =>  {updateSuggestions(); updateMode(); });
    input?.addEventListener('keydown', onKeyDown);
    input?.addEventListener('blur', hideSuggestions);
    document.getElementById('consoleForm')?.addEventListener('submit', onSubmit);
    document.getElementById('downloadLog')?.addEventListener('click',downloadLatestLog);
    document.getElementById('clearLog')?.addEventListener('click', () => {
        document.getElementById('consoleLog')?.replaceChildren();
    });
    document.addEventListener('languagechange', () => { showPlayers(); setPlaceholder(); });

    setPlaceholder();
    updateMode();
    pollLog();
    loadPlayers();
    setInterval(loadPlayers, PLAYERS_INTERVAL);
}

if (consolePage) {
    initConsole();
}

