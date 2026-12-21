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
const  SERVER_ACTIONS = ['console', 'console_denied', 'chat'];
const SITE_ACTIONS = ['role_change', 'user_delete'];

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

// Список серверів: «Усі сервери» + кожен з MC_SERVERS
function fillServerOption() {
    const select = getSelect('auditServer');
    const current = select.value;
    select.replaceChildren(
        createOption('', t('owner.all_servers', 'Усі сервери')),
        ...MC_SERVERS.map(server => createOption(server.id, t(server.key, server.id)))
    );
    select.value = current;
}

// Список дій залежить від «де»: сервери → лише серверні дії і т.д.
function fillActionOption() {
    const scope = getSelect('auditScope').value;
    const select = getSelect('auditAction');
    const current = select.value;

    let actions = [...SERVER_ACTIONS, ...SITE_ACTIONS];
    if (scope === 'server') actions = SERVER_ACTIONS;
    if (scope === 'site') actions = SITE_ACTIONS;

    select.replaceChildren(
        createOption('', t('owner.all_action', 'Усі дії')),
        ...actions.map(action => createOption(action, t(`owner.actions/${action}`, action)))
    );
    // Вибрана дія зникла зі списку → «Усі дії»
    select.value = actions.includes(current) ? current : '';
}

// Параметри запиту з фільтрів: ?scope=server&server=vanilla&search=Steve...
function buildParams(offset) {
    const pararms = new URLSearchParams({ limit: String(AUDIT_PAGE_SITE), offset: String(offset) });
    const scope = getSelect('auditScope').value;
    const server = getSelect('auditServer').value;
    const action = getSelect('auditAction').value;
    const search = /** @type {HTMLInputElement} */ (document.getElementById('auditSearch')).value.trim();

    if (scope) pararms.set('scope', scope);
    if (scope === 'server' && server) pararms.set('server', server);
    if (action) pararms.set('action', action);
    if (search) pararms.set('search', search);
    return pararms;
}

// ─────────────────────────────────────────────
//  3. ТАБЛИЦЯ
// ─────────────────────────────────────────────
function createCell(text, className = '') {
    const td = document.createElement('td');
    td.textContent = text;
    if (className) td.className = className;
    return td;
}

function createAudtRow(entry) {
    const tr = document.createElement('tr');

    // Хто: ім'я, під ним роль на момент дії
    const who = document.createElement('td');
    const name = document.createElement('strong');
    name.textContent = entry.username;
    const role = document.createElement('small');
    role.className = 'auditRole';
    role.textContent = t(`role.${entry.role}`, entry.role);

    // Дія: кольорова позначка (колір — з owner.css за назвою дії)
    const actionCell = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = `audit-action action-${entry.action}`;
    badge.textContent = t(` owner.action.${entry.action}`, entry.action);
    actionCell.append(badge);

    // Ціль: для серверних дій — назва сервера, інакше — логін
    const target = SERVER_ACTIONS.includes(entry.action)
    ? serverName(entry.target)
    : entry.target;

    tr.append(
        createCell(formatTime(entry.created_at), 'audit-time'),
        who,
        actionCell,
        createCell(target || '_'),
        createCell(entry.details || '_', 'audit-details')
    );
    return tr;
}

// Малює всі записи заново (після зміни мови)
function renderAudit() {
    const body = document.getElementById('auditBody');
    body?.replaceChildren(...auditEntries.map(createAudtRow));

    const empty = document.getElementById('auditEmpty');
    if (empty) empty.hidden = auditEntries.length > 0;
}

// ─────────────────────────────────────────────
//  4. ЗАВАНТАЖЕННЯ (GET /api/audit)
// ─────────────────────────────────────────────