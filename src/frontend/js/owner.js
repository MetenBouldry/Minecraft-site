// ═══════════════════════════════════════════════════════════
//    OWNER.JS — журнал дій (лише власник)
//    Сторінка: owner.html
//    Потребує: core.js (API_BASE_URL, MC_SERVERS, t, showToast, readJson,
//              requireToken, authHeaders, handleAccessError)
// ═══════════════════════════════════════════════════════════

const ownerPage = document.getElementById('ownerPage');

// Скільки записів за раз (далі — кнопка «Показати ще»)
const AUDIT_PAGE_SIZE = 50;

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
let auditEntries = [];          // усі показані записи (щоб перемалювати при зміні мови)

// ─────────────────────────────────────────────
//  1. ДОПОМІЖНІ
// ─────────────────────────────────────────────
/** @returns {HTMLSelectElement} */
function getSelect(id) {
    return /** @type {HTMLSelectElement} */ (document.getElementById(id));
}

// Час з бекенду → «18.12.2026, 14:05:31» мовою сайту.
// SQLite зберігає час без поясу (а це UTC) — дописуємо "Z", інакше браузер
// вирішить, що це місцевий час, і помилиться на 2–3 години
function formatTime(value) {
    const hasZone = /Z|[+-]\d\d:\d\d$/.test(value);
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
function fillServerOptions() {
    const select = getSelect('auditServer');
    const current = select.value;
    select.replaceChildren(
        createOption('', t('owner.all_servers', 'Усі сервери')),
        ...MC_SERVERS.map(server => createOption(server.id, t(server.key, server.id)))
    );
    select.value = current;
}

// Список дій залежить від «де»: сервери → лише серверні дії і т.д.
function fillActionOptions() {
    const scope = getSelect('auditScope').value;
    const select = getSelect('auditAction');
    const current = select.value;

    let actions = [...SERVER_ACTIONS, ...SITE_ACTIONS];
    if (scope === 'server') actions = SERVER_ACTIONS;
    if (scope === 'site') actions = SITE_ACTIONS;

    select.replaceChildren(
        createOption('', t('owner.all_actions', 'Усі дії')),
        ...actions.map(action => createOption(action, t(`owner.actions.${action}`, action)))
    );
    // Вибрана дія зникла зі списку → «Усі дії»
    select.value = actions.includes(current) ? current : '';
}

// Параметри запиту з фільтрів: ?scope=server&server=vanilla&search=Steve...
function buildParams(offset) {
    const params = new URLSearchParams({ limit: String(AUDIT_PAGE_SIZE), offset: String(offset) });
    const scope = getSelect('auditScope').value;
    const server = getSelect('auditServer').value;
    const action = getSelect('auditAction').value;
    const search = /** @type {HTMLInputElement} */ (document.getElementById('auditSearch')).value.trim();

    if (scope) params.set('scope', scope);
    if (scope === 'server' && server) params.set('server', server);
    if (action) params.set('action', action);
    if (search) params.set('search', search);
    return params;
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

function createAuditRow(entry) {
    const tr = document.createElement('tr');

    // Хто: ім'я, під ним роль на момент дії
    const who = document.createElement('td');
    const name = document.createElement('strong');
    name.textContent = entry.username;
    const role = document.createElement('small');
    role.className = 'audit-Role';
    role.textContent = t(`roles.${entry.role}`, entry.role);
    who.append(name, document.createElement('br'), role);

    // Дія: кольорова позначка (колір — з owner.css за назвою дії)
    const actionCell = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = `audit-action action-${entry.action}`;
    badge.textContent = t(`owner.actions.${entry.action}`, entry.action);
    actionCell.append(badge);

    // Ціль: для серверних дій — назва сервера, інакше — логін
    const target = SERVER_ACTIONS.includes(entry.action)
    ? serverName(entry.target)
    : entry.target;

    tr.append(
        createCell(formatTime(entry.created_at), 'audit-time'),
        who,
        actionCell,
        createCell(target || '—'),
        createCell(entry.details || '—', 'audit-details')
    );
    return tr;
}

// Малює всі записи заново (після зміни мови)
function renderAudit() {
    const body = document.getElementById('auditBody');
    body?.replaceChildren(...auditEntries.map(createAuditRow));

    const empty = document.getElementById('auditEmpty');
    if (empty) empty.hidden = auditEntries.length > 0;
}

// ─────────────────────────────────────────────
//  4. ЗАВАНТАЖЕННЯ (GET /api/audit)
// ─────────────────────────────────────────────

// reset = true  — фільтри змінились: починаємо з початку
// reset = false — «Показати ще»: дописуємо наступні записи
async function loadAudit(reset = true) {
    if (reset) auditOffset = 0;

    // Кожен запит отримує номер. Якщо, поки чекали відповідь, пішов новий
    // запит (наприклад, ти ще друкуєш у пошуку) — стару відповідь викидаємо,
    // інакше вона могла б прийти пізніше і показати застарілі записи
    const requestId = ++auditRequest;

     try {
        const response = await fetch(`${API_BASE_URL}/audit?${buildParams(auditOffset)}`, {
            headers: authHeaders()
        });
        if (handleAccessError(response)) return;
        if (requestId !== auditRequest) return;

        const data = await readJson(response);
        const entries = Array.isArray(data) ? data : [];

        auditEntries = reset ? entries : [...auditEntries, ...entries];
        auditOffset += entries.length;
        renderAudit();

        // Прийшло менше, ніж просили, — більше записів немає
        const more = document.getElementById('auditMore');
        if (more) more.hidden = entries.length < AUDIT_PAGE_SIZE;
     } catch (error) {
        console.error('Помилка завантаження журналу', error);
        showToast(t('alert.connection_error', 'Помилка з\'єднання з сервером'), 'error');
     }
}

// Пошук: чекаємо паузу у введенні, а не шлемо запит на кожну літеру
function onSearchInput() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadAudit(), SEARCH_DELAY);
}

function onScopeChange() {
    getSelect('auditServer').hidden = getSelect('auditScope').value !== 'server';
    fillActionOptions();
    loadAudit();
}

// Підказка в полі пошуку (перекладається при зміні мови)
function setSearchPlaceholder() {
    const input = /** @type {HTMLInputElement | null} */ (document.getElementById('auditSearch'));
    if (input) input.placeholder = t('owner.search', 'Пошук: ім\'я, ціль, команда…');
}

// ─────────────────────────────────────────────
//  5. ЗАПУСК
// ─────────────────────────────────────────────
function initOwner() {
    if (!requireToken()) return;

    fillServerOptions();
    fillActionOptions();
    setSearchPlaceholder();

    getSelect('auditScope').addEventListener('change', onScopeChange);
    getSelect('auditServer').addEventListener('change', () => loadAudit());
    getSelect('auditAction').addEventListener('change', () => loadAudit());
    document.getElementById('auditSearch')?.addEventListener('input', onSearchInput);
    document.getElementById('auditMore')?.addEventListener('click', () => loadAudit(false));

    // Змінилась мова — перекласти списки, підказку і таблицю (без нового запиту)
    document.addEventListener('languagechange', () => {
        fillServerOptions();
        fillActionOptions();
        setSearchPlaceholder();
        renderAudit();
    });

    loadAudit();
}

if (ownerPage) {
    initOwner();
}