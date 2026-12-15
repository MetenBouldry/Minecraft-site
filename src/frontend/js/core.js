// ═══════════════════════════════════════
//     1. АДРЕСА БЕКЕНДУ (одна на весь сайт)
// ═══════════════════════════════════════
const API_ORIGIN = `https://core-back.metlab.pp.ua`;
const API_BASE_URL = `${API_ORIGIN}/api`;

// ═══════════════════════════════════════
//     2. СИСТЕМА СПОВІЩЕНЬ (ТОСТИ)
// ═══════════════════════════════════════
function showToast(message, type = 'info') {
    // 1. Створюємо контейнер, якщо його ще немає
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        document.body.appendChild(container);
    }

    // 2. Створюємо саме сповіщення
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    // 3. Вибираємо іконку
    let icon = 'ℹ️';
    if (type === 'success') icon = '✅';
    if (type === 'error') icon = '❌';

    // 4. Наповнюємо безпечно (textContent замість innerHTML)
    const iconEl = document.createElement('span');
    iconEl.className = 'toast-icon';
    iconEl.textContent = icon;

    const messageEl = document.createElement('span');
    messageEl.className = 'toast-message';
    messageEl.textContent = message;

    toast.append(iconEl, messageEl);

    // 5. Додаємо на сторінку
    container.appendChild(toast);

    // 6. Видаляємо через 3 секунди (з анімацією)
    setTimeout(() => {
        toast.classList.add('hide');
        toast.addEventListener('animationend', () => toast.remove());
    }, 3000);
}

// Текст помилки з відповіді сервера.
// FastAPI повертає detail як рядок, а помилки валідації (422) — як масив
function getErrorMessage(data, fallback) {
    if (!data || !data.detail) return fallback;
    if (typeof data.detail === 'string') return data.detail;
    if (Array.isArray(data.detail)) return data.detail.map(e => e.msg).join('; ');
    return fallback;
}

// Значення поля введення за id (порожній рядок, якщо поля немає)
function getInputValue(id) {
    const input = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
    return input ? input.value: '';
}

// Безпечно читає JSON з відповіді (якщо сервер повернув не JSON — порожній об'єкт)
async function readJson(response) {
    try {
        return await response.json();
    } catch {
        return {};
    }
}

// Токен входу. Якщо його немає — перенаправляє на сторінку входу.
// (Використовується на сторінках у /pages, тому шлях 'login.html')
function requireToken() {
    const token = localStorage.getItem('token');
    if (!token) {
        window.location.href = 'login.html';
    }
    return token;
}

// Заголовок авторизації для запитів до API
function authHeaders() {
    return { 'Authorization': 'Bearer ' + localStorage.getItem('token') };
}

// ═══════════════════════════════════════
//     2.1. ДОСТУП І РОЛІ
// ═══════════════════════════════════════

// Рівні ролей — ТАКІ САМІ, як у backend/app/roles.py.
// На фронтенді лише для показу/приховування кнопок; справжню перевірку робить сервер
const ROLE_LEVELS = { user: 0, moderator: 1, admin: 2, owner: 3 };

// Чи має роль права не нижче за minRole: hasRole('admin', 'moderator') → true
function hasRole(role, minRole) {
    return (ROLE_LEVELS[role] ?? 0) >= ROLE_LEVELS[minRole];
}

// Ім'я для показу: нікнейм, а якщо його немає — логін
function displayName(user) {
    return user.nickname || user.username;
}

// Обробка 401/403. Повертає true, якщо доступу немає і користувача вже перенаправлено.
// (Використовується на сторінках у /pages)
function handleAccessError(response) {
    if (response.status === 401) {
        // Токен застарів або недійсний — на вхід
        localStorage.removeItem('token');
        window.location.href = 'login.html';
        return true;
    }
    if (response.status === 403) {
        showToast(t('alert.access_denied', 'У вас немає прав на цю сторінку'), 'error');
        setTimeout(() => { window.location.href = '../index.html'; }, 1500);
        return true;
    }
    return false;
}

// Завантаження файлу з токеном.
// Звичайне посилання <a href> не підійде: воно не передає заголовок Authorization
async function downloadWithAuth(url, filename) {
    const response = await fetch(url, { headers: authHeaders() });
    if (handleAccessError(response)) return;
    if (!response.ok) throw new Error('HTTP' + response.status);

    const blob = await response.blob();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// ═══════════════════════════════════════
//     3. ПЕРЕКЛАДИ (i18n)
// ═══════════════════════════════════════

// Прапорці мов. Щоб додати мову — додай рядок сюди і в LANG_NAMES
const FLAGS = {
    uk: 'https://flagcdn.com/24x18/ua.png',
    en: 'https://flagcdn.com/24x18/gb.png'
};

// Назви мов для меню
const LANG_NAMES = {
    uk: 'Українська',
    en: 'English'
};

// Поточні переклади
let translations = {};

// Дістає значення з вкладеного об'єкта за шляхом "main.login"
function getNestedValue(obj, path) {
    return path.split('.').reduce((acc, part) => acc && acc[part], obj);
}

// Бере текст з JSON за ключем. Якщо ключа немає — повертає fallback
function t(key, fallback) {
    const translation = getNestedValue(translations, key);
    return translation || fallback;
}

// Завантаження та застосування мови
async function loadLanguage(lang) {
    try {
        const basePath = window.location.pathname.includes('/pages') ? '../' : '';
        const response = await fetch(`${basePath}lang/${lang}.json`);
        const data = await response.json();

        translations = data; // Зберігаємо для функції t()

        // Оновлюємо всі елементи з атрибутом data-i18n
        document.querySelectorAll('[data-i18n]').forEach(el => {
            const key = el.getAttribute('data-i18n'); // Наприклад, "main.login"
            const translation = getNestedValue(data, key);
            if (translation) {
                el.textContent = translation;
            }
        });

        // Мова документа та заголовок вкладки
        document.documentElement.lang = lang;
        if (data.page && data.page.title){
            document.title = data.page.title;
        }

        // Прапорець на кнопці перемикача
        const currentLangEl = document.getElementById('currentLang');
        if (currentLangEl) {
            const flag = document.createElement('img');
            flag.src = FLAGS[lang];
            flag.alt = '';
            currentLangEl.replaceChildren(flag);
        }

        // Запам'ятовуємо вибір
        localStorage.setItem('lang', lang);

        // Оновлюємо URL (без перезавантаження і без нового запису в історії)
        const url = new URL(window.location.href);
        url.searchParams.set('lang', lang);
        history.replaceState({}, '', url);

        // Повідомляємо інші скрипти, що мова змінилася
        // (наприклад, server-status.js оновить підказки статусу)
        document.dispatchEvent(new CustomEvent('languagechange'));
    } catch (error) {
        console.error('Помилка завантаження мови', error);       
    }
}

// ═══════════════════════════════════════
//     4. ПЕРЕМИКАЧ МОВ (створюється з JS)
//     У HTML: <div class="lang-switch" id="langSwitcher"></div>
// ═══════════════════════════════════════
function renderLangSwitcher() {
    const holder = document.getElementById('langSwitcher');
    if (!holder) return; // на цій сторінці перемикача немає

    // ── Кнопка: [🌐] ▼ ──
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'lang-toggle';

    const current = document.createElement('span');
    current.id = 'currentLang'; // сюди loadLanguage() поставить прапорець
    current.textContent = '🌐';

    toggle.append(current, ' ▼');

    // ── Випадне меню ──
    const menu = document.createElement('div');
    menu.className = 'lang-menu';
    menu.id = 'langMenu';

    // Кнопка для кожної мови з FLAGS
    Object.keys(FLAGS).forEach(lang => {
        const btn = document.createElement('button');
        btn.type = 'button';

        const img = document.createElement('img');
        img.src = FLAGS[lang];
        img.alt = '';

        btn.append(img, ' ', LANG_NAMES[lang]);
        btn.addEventListener('click', () => {
            loadLanguage(lang);
            menu.classList.remove('show');
        });

        menu.appendChild(btn);
    });

    // Відкрити / закрити меню
    toggle.addEventListener('click', () => menu.classList.toggle('show'));

    holder.append(toggle, menu);
}

// Закрити меню після клацання поза ним
document.addEventListener('click', (e) => {
    const menu = document.getElementById('langMenu');
    const toggle = document.querySelector('.lang-toggle');
    const target = /** @type {Node} */ (e.target);
    if (menu && toggle && !menu.contains(target) && !toggle.contains(target)) {
        menu.classList.remove('show');
    }
});

// ═══════════════════════════════════════
//     5. ПОКАЗАТИ / СХОВАТИ ПАРОЛЬ
//     У HTML: onclick="togglePassword('password', this)"
// ═══════════════════════════════════════
function togglePassword(inputId, iconElement) {
    const input = /** @type {HTMLInputElement | null} */ (document.getElementById(inputId));
    if (!input) return;

    if (input.type === 'password') {
        input.type = 'text';
        iconElement.textContent = '🚫'; // закрите вічко.
    } else {
        input.type = 'password';
        iconElement.textContent = '👁️';
    }
}

// ═══════════════════════════════════════
//     6. БІЧНА ПАНЕЛЬ (ліворуч)
//     Створюється повністю з JS — у HTML нічого додавати не треба.
//     Два режими: звичайний і «режим сервера» (після кліку по серверу)
// ═══════════════════════════════════════

// Типовий аватар (сірий силует), якщо свого немає
const DEFAULT_AVATAR = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="%23333"/><circle cx="50" cy="40" r="15" fill="%23888"/><path d="M20 90c0-15 15-25 30-25s30 10 30 25" fill="%23888"/></svg>';

// Ми на сторінці з теки /pages? Від цього залежать шляхи посилань
const IS_SUB_PAGE = window.location.pathname.includes('/pages');

// Шлях до сторінки з /pages звідусіль: pagePath('login.html')
function pagePath(file) {
    return IS_SUB_PAGE ? file : `pages/${file}`; 
}

// Шлях до головної звідусіль
function homePath() {
    return IS_SUB_PAGE ? '../index.html' : 'index.html';
}

// ── Налаштування меню ──

// Сервери Minecraft: id — як у бекенді (mc_server.py), key — переклад назви.
// Новий сервер = новий рядок тут
const MC_SERVERS = [
    { id: 'terrafirmagreg', key: 'index.server.tfg',     icon: '🔧' },
    { id: 'vanilla',        key: 'index.server.vanilla', icon: '🌳' }
];

// Сторінки кожного сервера.
// role — мінімальна роль (null — усім, навіть гостям)
// wip  — сторінка ще в роботі: бачить лише власник (з позначкою 🚧)
const SERVER_PAGES =[
    { icon: '📊', key: 'nav.stats',   page: 'stats.html',   role: null,},
    { icon: '💻', key: 'nav.console', page: 'console.html', role: 'moderator', wip: true},
    { icon: '🗺️', key: 'nav.map',     page: 'map.html',     role: null,        wip: true}
];

// Як часто перевіряти статус серверів (мілісекунди)
const STATUS_INTERVAL = 30000;

// ── Стан панелі ──
let navUser = null;                     // користувач з /api/me (null — гість)
let navServerId = null;                 // вибраний сервер (null — звичайний режим)
const openGroups = new Set();           // які випадаючі списки відкриті (щоб не згортались)
const serverStatus = {};                // id сервера → 'online' / 'offline' / 'unknown' / 'checking'

// ── Доступ ──

// Чи показувати пункт цьому користувачу
function canSee(item) {
    const role = navUser ? navUser.role : null;
    if (item.wip) return role === 'owner';
    if (!item.role) return true;
    return Boolean(role) && hasRole(role, item.role);
}

// ── Будівельні блоки ──

// Текст із перекладом: <span data-i18n="key">…</span>
// (loadLanguage оновить його при зміні мови)
function i18nSpan(key) {
    const span = document.createElement('span');
    span.dataset.i18n = key;
    span.textContent = t(key, '');
    return span;
}

// Іконка пункту (окремий span — щоб усі тексти стояли рівно в стовпчик)
function navIcon(icon) {
    const span = document.createElement('span');
    span.className = 'nav-icon';
    span.textContent = icon;
    return span;
}

// Позначка «в роботі» (бачить лише власник)
function wipBadge() {
    const span = document.createElement('span');
    span.className = 'nav-wip';
    span.textContent = '🚧';
    return span;
}

// Шлях без ".html" і без "index": Cloudflare прибирає .html з адреси,
// тому /pages/profile.html і /pages/profile — одна й та сама сторінка
function claenPath(pathname) {
    return pathname.replace(/\.html$/, '').replace(/\.index$/, '/')
}

// Чи веде адреса на сторінку, де ми зараз.
// Порівнюємо шлях, #вкладку і ?server= (решту, як ?lang=, ігноруємо)
function isCurrentPage(href) {
    const url = new URL(href, window.location.href);
    const here = new URL(window.location.href);
    return claenPath(url.pathname) === claenPath(here.pathname)
    && url.hash === here.hash
    && url.searchParams.get('server') === here.searchParams.get('server');
}

// Посилання панелі: іконка + текст
function navLink(icon, key, href) {
    const a = document.createElement('a');
    a.className = 'nav-link';
    a.href = href;
    a.append(navIcon(icon), i18nSpan(key));

    if (isCurrentPage(a.href)) {
        a.classList.add('active')
    }
    return a;
}

// Кнопка панелі (дія, а не перехід — наприклад «Вихід»)
function navAction(icon, key, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nav-link';
    btn.append(navIcon(icon), i18nSpan(key));
    btn.addEventListener('click', onClick);
    return btn;
}

// Випадаючий пункт: натиснули — розкрився список під ним
function navGroup(icon, key, items) {
    const group = document.createElement('div');
    group.className = 'nav-group';

    const head = navAction(icon, key, () => {
        const isOpen = group.classList.toggle('open');
        if (isOpen) openGroups.add(key);
        else openGroups.delete(key);
    });
    head.classList.add('nav-group-head');

    const list = document.createElement('div');
    list.className = 'nav-sub';
    list.append(...items);

    // Відкритий, якщо був відкритий раніше або всередині поточна сторінка
    if (openGroups.has(key) || list.querySelector('.active')) {
        group.classList.add('open');
    }

    group.append(head, list);
    return group;
}

// ── Статус серверів (крапки) ──

// Крапка статусу (колір — через класи з components.css)
function statusDot(serverId) {
    const dot =document.createElement('span');
    dot.className = 'status-icon';
    dot.dataset.server = serverId;
    paintDot(dot);
    return dot;
}

// Фарбує крапку за поточним статусом і ставить підказку

function paintDot(dot) {
    const state = serverStatus[dot.dataset.server] || 'checking';
    dot.classList.remove('online', 'offline', 'checking');
    if (state !== 'unknown') dot.classList.add(state);
    dot.title = t(`status.${state}`, state);
}

// Перефарбувати всі крапки (після перевірки або зміни мови)
function paintAllDots() {
    document.querySelectorAll('.status-icon[data-server]').forEach(paintDot);
}

// Перевіряє статус одного сервера (GET /api/status/{id})
async function checkServerStatus(serverId) {
    try {
        const response = await fetch(`${API_BASE_URL}/status/${serverId}`);
        if (!response.ok) {
            serverStatus[serverId] = 'unknown';
            return;
        }
        const data = await readJson(response);
        serverStatus[serverId] = data.online ? 'online' : 'offline';
    } catch (error) {
        console.error('Помилка перевірки статусу', error);
        serverStatus[serverId] = 'unknown';
    }
}

// Перевіряє всі сервери одночасно і перефарбовує крапки
async function checkAllStatuses()  {
    if (document.hidden) return; // вкладка прихована — не навантажуємо сервер
    await Promise.all(MC_SERVERS.map(server => checkServerStatus(server.id)));
    paintAllDots();
}

// ── Меню: звичайний режим ──
function buildMainMenu() {
    const items = /** @type {HTMLElement[]} */ ([navLink('🏠', 'nav.main', homePath())]);

    // Сервери: клік перемикає панель у режим сервера (сторінка не перезавантажується)
    const servers = MC_SERVERS.map(server => {
        const btn = navAction(server.icon, server.key, () => {
            navServerId = server.id;
            renderNavMenu();
        });
        btn.classList.add('nav-server-btn');
        btn.append(statusDot(server.id));
        return btn;
    });
    items.push(navGroup('🖥️', 'nav.servers', servers));

    if(!navUser) {
        // Гість
        items.push(
            navLink('🔑', 'nav.login', pagePath('login.html')),
            navLink('📝', 'nav.register', pagePath('register.html'))
        );
        return items;
    }

    // Профіль: кожна вкладка — окремий пункт
    items.push(navGroup('👤', 'nav.profile', [
        navLink('📝', 'profile.general',  pagePath('profile.html#tab-general')),
        navLink('🔒', 'profile.security', pagePath('profile.html#tab-security')),
        navLink('🖼️', 'profile.avatar',   pagePath('profile.html#tab-avatar'))
    ]));

    // Адмінка — адмін і вище (справжню перевірку однаково робить сервер)
    if (hasRole(navUser.role, 'admin')) {
        items.push(navGroup('🛡️', 'nav.admin', [
            navLink('👥', 'nav.users', pagePath('admin.html'))
        ]));
    }

    // Сторінка власника (поки в роботі)
    const ownerItem = { role: 'owner', wip: true };
    if (canSee(ownerItem)) {
        const owner = navLink('👑', 'nav.owner', pagePath('owner.html'));
        owner.append(wipBadge());
        items.push(owner);
    }

    items.push(navAction('🚪', 'nav.logout', logoutUser));
    return items;
}

// ── Меню: режим сервера ──

function buildServerMenu(server) {
    const items = /** @type {HTMLElement[]} */ ([
        navLink('🏠', 'nav.main',homePath()),
        navAction('←', 'nav.back', () => {
            navServerId = null;
            renderNavMenu();
        })
    ]);

    // Заголовок: який сервер вибрано
    const head = document.createElement('div');
    head.className = 'nav-server-head';
    head.append(navIcon(server.icon), i18nSpan(server.key), statusDot(server.id));
    items.push(head);

    // Сторінки сервера — лише ті, які цьому користувачу можна бачити
    SERVER_PAGES.filter(canSee).forEach(item => {
        const link = navLink(item.icon, item.key, pagePath(`${item.page}?server=${server.id}`));
        if (item.wip) link.append(wipBadge());
        items.push(link);
    });

    if (navUser) {
        items.push(navAction('🚪', 'nav.logout', logoutUser));
    }
    return items;
}

// Перемальовує меню відповідно до стану (користувач, режим)
function renderNavMenu() {
    const menu = document.getElementById('navMenu');
    if (!menu) return;

    const server = MC_SERVERS.find(s => s.id === navServerId);
    menu.replaceChildren(...(server ? buildServerMenu(server) : buildMainMenu()));
}

// ── Верх панелі: аватар та ім'я ──

function fillNavProfile() {
    const link = /** @type {HTMLAnchorElement | null} */ (document.getElementById('navProfile'));
    const avatar = /** @type {HTMLImageElement | null} */ (document.getElementById('navAvatar'));
    const name = document.getElementById('navName');

    // Клік по аватару: гість — на вхід, інакше — у профіль
    if (link) {
        link.href = pagePath(navUser ? 'profile.html#tab-avatar' : 'login.html');
    }

    if (avatar) {
        avatar.src = navUser && navUser.avatar_url
        ? `${API_BASE_URL}${navUser.avatar_url}`
        : DEFAULT_AVATAR
    }

    if (name) {
        if (navUser) {
            delete name.dataset.i18n;                       // ім'я не перекладається
            name.textContent = displayName(navUser) || '';  // поки не завантажилось — порожньо
        } else {
            name.dataset.i18n = 'nav.guest';
            name.textContent = t('nav.guest', '');
        }
    }
}

// ── Користувач ──

// Вихід з акаунта
function logoutUser() {
    localStorage.removeItem('token');
    window.location.href = homePath();
}

// Дані користувача з сервера: ім'я, роль, аватар
async function loadNavUser() {
    if (!localStorage.getItem('token')) return; // гість — нічого не завантажуємо

    try {
        const response = await fetch(`${API_BASE_URL}/me` ,{ headers: authHeaders() });

        if (response.status === 401) {
            // Токен застарів — тепер ми гість
            localStorage.removeItem('token');
            navUser = null;
        } else if (response.ok) {
            navUser = await readJson(response);
        } else {
            return;
        }

        fillNavProfile();
        renderNavMenu();
    } catch (error) {
        console.error('Помилка завантаження користувача для панелі', error);
    }
}

// ── Відкрити / закрити (телефон) ──

function setNavOpen (open) {
    document.getElementById('navPanel')?.classList.toggle('open', open);
    document.getElementById('navOverlay')?.classList.toggle('show', open);
}

// ── Створення панелі ──

function renderNavPanel() {
    // Кнопка ☰ (видно лише на телефоні)
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'nav-toggle';
    toggle.textContent = '☰';
    toggle.title = 'Menu';

    // Затемнення фону (телефон; клік по ньому закриває панель)
    const overlay = document.createElement('div');
    overlay.id = 'navOverlay';
    overlay.className = 'nav-overlay';

    // Панель
    const panel = document.createElement('nav');
    panel.id = 'navPanel';
    panel.className = 'nav-panel';

    // Верх: великий аватар та ім'я
    const profile = document.createElement('a');
    profile.id = 'navProfile';
    profile.className = 'nav-profile';

    const avatar = document.createElement('img');
    avatar.id = 'navAvatar';
    avatar.className = 'nav-avatar';
    avatar.alt = '';

    const name = document.createElement('div');
    name.id = 'navName';
    name.className = 'nav-name';

    profile.append(avatar, name);

    // Меню (вміст малює renderNavMenu)
    const menu = document.createElement('div');
    menu.id = 'navMenu';
    menu.className = 'nav-menu';

    panel.append(profile, menu);
    document.body.append(overlay, panel, toggle);
    document.body.classList.add('has-nav'); // звільнити місце під панель (CSS)

    // ── Події ──
    toggle.addEventListener('click', () => setNavOpen(!panel.classList.contains('open')));
    overlay.addEventListener('click', () => setNavOpen(false));
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') setNavOpen(false);
    });

    // Змінилась лише #вкладка (сторінка не перезавантажується) — оновити підсвічування
    window.addEventListener('hashchange', () => {
        renderNavMenu();
        setNavOpen(false);
    });

    // Змінилась мова — оновити підказки на крапках статусу
    document.addEventListener('languagechange', paintAllDots);

    // ── Початковий стан ──
    // Ми на сторінці сервера (?server=...) — одразу режим сервера
    const urlServer = new URLSearchParams(window.location.search).get('server');
    if (MC_SERVERS.some(s => s.id === urlServer)) {
        navServerId = urlServer;
    }

    // Поки чекаємо на сервер: є токен — «просто користувач» без імені
    navUser = localStorage.getItem('token') ? { role: 'user' } : null;
    fillNavProfile();
    renderNavMenu();
    loadNavUser();

    // Статус серверів: одразу і далі кожні 30 секунд
    checkAllStatuses();
    setInterval(checkAllStatuses, STATUS_INTERVAL);
}

// ═══════════════════════════════════════
//     7. ЗАПУСК ПІСЛЯ ЗАВАНТАЖЕННЯ СТОРІНКИ
// ═══════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
    // ── 1. Створюємо перемикач мов (до loadLanguage — йому потрібен #currentLang) ──
    renderLangSwitcher();
    renderNavPanel();

    // ── 2. Визначення мови ──
    // Порядок: URL → localStorage → мова браузера → українська
    let lang = new URLSearchParams(window.location.search).get('lang')
        || localStorage.getItem('lang')
        || (navigator.language.startsWith('uk') ? 'uk' : 'en');

    if (!FLAGS[lang]) {
        lang = 'uk';
    }
    loadLanguage(lang);
});