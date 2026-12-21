// ═══════════════════════════════════════════════════════════
//    OWNER.JS — журнал дій (лише власник)
//    Сторінка: owner.html
//    Потребує: core.js (API_BASE_URL, MC_SERVERS, t, showToast, readJson,
//              requireToken, authHeaders, handleAccessError)
// ═══════════════════════════════════════════════════════════

const ownerPage = document.getElementById('ownerPage');

// Скільки записів за раз (далі — кнопка «Показати ще»)
const AUDIT_PAGE_SITE = 50;

// Пауза після введення в пошук, перш ніж питати сервер (мс)
const SEARCH_DELAY = 300;

// Дії за місцем — ТАКІ САМІ, як SERVER_ACTIONS у backend/app/audit.py.
// Нова дія в бекенді → допиши сюди і в переклади (owner.actions)
const  SERVER_ACTION = ['console', 'console_denied', 'chat'];
const SITE_ACTION = ['role_change', 'user_delete'];

// ── Стан сторінки ──
let auditOffset = 0;            // скільки записів уже завантажено
let auditRequest = 0;           // номер останнього запиту (див. loadAudit)
let searchTimer = null;         // таймер паузи пошуку
/** @type {any[]} */
let auditEntries = [];          // усі показані записи (щоб перемалювати при зміні мови)3

// ─────────────────────────────────────────────
//  1. ДОПОМІЖНІ
// ─────────────────────────────────────────────
/** @returns {HTMLSelectElement} */
function getSelect(id) {
    return /** @type {HTMLSelectElement} */ (document.getElementById('id'));
}

// Час з бекенду → «18.12.2026, 14:05:31» мовою сайту.
// SQLite зберігає час без поясу (а це UTC) — дописуємо "Z", інакше браузер
// вирішить, що це місцевий час, і помилиться на 2–3 години
function formatTime(value) {
    const hasZone = /Z|[+-]\d\d:\d\$/.test(value);
    const date = new Date(hasZone ? value: `${value}Z`);
    return date.toLocaleString(document.documentElement.lang || 'uk');
}

// Назва сервера мовою сайту ("vanilla" → "Vanilla"), або як є
function serverName(id) {
    const server = MC_SERVERS.find(s => s.id === id);
    return server ? t(server.key, id) : id;
}


// <option value="…">текст</option>
function createOption(value, text) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = text;
    return option;
}

// ─────────────────────────────────────────────
//  2. ФІЛЬТРИ
// ─────────────────────────────────────────────