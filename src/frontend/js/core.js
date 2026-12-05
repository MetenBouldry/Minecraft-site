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
//     6. НАВІГАЦІЙНА ПАНЕЛЬ (праворуч)
//     Створюється повністю з JS — у HTML нічого додавати не треба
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
    return IS_SUB_PAGE ? '../index.html' : "index.html";
}

// Сервери Minecraft: id — як у бекенді (mc_server.py), key — переклад назви
const MC_SERVERS = [
    { id: 'terrafirmagreg', key: 'index.server.tfg',     icon: '🔧' },
    { id: 'vanilla',        key: 'index.server.vanilla', icon: '🌳' }
];

// Скільки вільних слотів показувати під серверами
const NAV_EMPTY_SLOT = 2;

// Текст із перекладом: <span data-i18n="key">…</span>
// (loadLanguage оновить його при зміні мови)
function i18nSpan(key) {
    const span = document.createElement('span');
    span.dataset.i18n = key;
    span.textContent = t(key, '');
    return span;
}

// Заголовок розділу панелі
function navTitle(key) {
    const title = document.createElement('div');
    title.className = 'nav-title';
    title.append(i18nSpan(key));
    return title;
}

// Посилання панелі: іконка + текст
function navLink(icon, key, href) {
    const a = document.createElement('a');
    a.className = 'nav-link';
    a.href = href;
    a.append(`${icon} `, i18nSpan(key));

    // Підсвічуємо сторінку, на якій ми зараз
    // (stats.html?server=vanilla і stats.html?server=terrafirmagreg — різні сторінки)
    const url = new URL(a.href);
    const here = new URL(window.location.href);
    if(url.pathname === here.pathname
        && url.hash === here.hash
        && url.searchParams.get('server') === here.searchParams.get('server')) {
        a.classList.add('active');
    }
    return a;
}

// Вільний слот (не посилання — нікуди не веде)
function navSlot(icon, key) {
    const slot = document.createElement('div');
    slot.className = 'nav-slot';
    slot.append(`${icon} `, i18nSpan(key));
    return slot;
}

// Випадаючий пункт: натиснули — розкрився список під ним
function navGroup(icon, key, items) {
    const group = document.createElement('div');
    group.className = 'nav-group';

    const head = document.createElement('button');
    head.type = 'button';
    head.className = 'nav-link nav-group-head';
    head.append(`${icon} `, i18nSpan(key));
    head.addEventListener('click', () => group.classList.toggle('open'));

    const list = document.createElement('div');
    list.className = 'nav-sub';
    list.append(...items);

    // Ми зараз на одній зі сторінок усередині — список одразу відкритий
    if (list.querySelector('.active')) {
        group.classList.add('open');
    }

    group.append(head, list);
    return group;
}

// Пункти «сервер → сторінка» для випадаючого списку + вільні слоти
// serverLinks('stats.html') → stats.html?server=terrafirmagreg, ...
function serverLinks(page) {
    /** @type {HTMLElement[]} */
    const links = MC_SERVERS.map(server =>
        navLink(server.icon, server.key, pagePath(`${page}?server=${server.id}`)));

    for (let i =0; i < NAV_EMPTY_SLOT; i++) {
        links.push(navSlot('➕', 'nav.slot_empty'))
    }
    return links;
}

// Відкрити / закрити панель
function setNavOpen(open) {
    document.getElementById('navPanel')?.classList.toggle('open', open);
    document.getElementById('navOverlay')?.classList.toggle('show', open);
}

// Вихід з акаунта
function logoutUser() {
    localStorage.removeItem('token');
    window.location.href = homePath();
}

// Нижня частина панелі: гість — вхід/реєстрація, інакше — профіль/адмінка/вихід
// user: null — гість
function fillNavAccount(user) {
    const account = document.getElementById('navAccount');
    if (!account) return;
    account.replaceChildren(); // очищаємо старий вміст

    if (!user) {
        account.append(
            navLink('🔑', 'nav.login', pagePath('login.html')),
            navLink('📝', 'nav.register', pagePath('register.html'))
        );
        return;
    }

    // Ім'я (поки дані не прийшли з сервера — його ще немає)
    const name = displayName(user);
    if (name) {
        const nameEl = document.createElement('div');
        nameEl.className = 'nav-user';
        nameEl.textContent = name;
        account.append(nameEl);
    }

    account.append(navLink('👤', 'nav.profile', pagePath('profile.html')));

    // Лише адміну і вище (справжню перевірку однаково робить сервер)
    if (hasRole(user.role, 'admin')) {
        account.append(navLink('🛡️', 'nav.admin', pagePath('admin.html')));
        // Коли з'явиться журнал:
        // account.append(navLink('📜', 'nav.logs', pagePath('logs.html')));
    }

    const logout = navLink('🚪', 'nav.logout', '#');
    logout.addEventListener('click', (e) => {
        e.preventDefault();
        logoutUser();
    });
    account.append(logout);
}

// Дані користувача з сервера: ім'я, роль, аватар
async function loadNavUser() {
    if (!localStorage.getItem('token')) return; // гість — нічого не завантажуємо

    try {
        const response = await fetch(`${API_BASE_URL}/me`, { headers: authHeaders() });

        if (response.status === 401) {
            // Токен застарів — тепер ми гість
            localStorage.removeItem('token');
            fillNavAccount(null);
            return;
        }
        if (!response.ok) return;

        const user = await readJson(response);
        fillNavAccount(user);

        const avatar = /** @type {HTMLImageElement | null} */ (document.getElementById('navAvatar'));
        if (avatar && user.avatar_url) {
            avatar.src = `${API_BASE_URL}${user.avatar_url}`;
        }
    } catch (error) {
        console.error('Помилка завантаження користувача для панелі', error);
    }
}

// Створює кнопку-аватар, затемнення і саму панель
function renderNavPanel() {
    // ── Кнопка-аватар (вгорі праворуч) ──
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'nav-toggle';
    toggle.title = 'Menu';

    const avatar = document.createElement('img');
    avatar.id = 'navAvatar';
    avatar.src = DEFAULT_AVATAR;
    avatar.alt = '';
    toggle.append(avatar);

    // ── Затемнення фону (клік по ньому закриває панель) ──
    const overlay = document.createElement('div');
    overlay.id = 'navOverlay';
    overlay.className = 'nav-overlay';

    // ── Панель ──
    const panel = document.createElement('nav');
    panel.id = 'navPanel';
    panel.className = 'nav-panel';

    panel.append(navLink('🏠', 'nav.main', homePath()));

    // Сервери
    panel.append(navTitle('nav.servers'));
    panel.append(navGroup('📊', 'nav.stats', serverLinks('stats.html')))

    // Акаунт (вміст заповнює fillNavAccount)
    panel.append(navTitle('nav.account'));
    const account = document.createElement('div');
    account.id = 'navAccount';
    panel.append(account);

    document.body.append(overlay, panel, toggle);

    // ── Події ──
    toggle.addEventListener('click', () => setNavOpen(!panel.classList.contains('open')));
    overlay.addEventListener('click', () => setNavOpen(false));
    document.addEventListener('keydown' , (e) => {
        if (e.key === 'Escape') setNavOpen(false);
    });

    // Поки чекаємо на сервер: є токен — показуємо профіль і вихід, немає — вхід
    fillNavAccount(localStorage.getItem('token') ? { role : 'user' } : null);
    loadNavUser();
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