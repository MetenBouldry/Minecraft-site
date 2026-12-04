// ═══════════════════════════════════════════════════════════
//    PROFILE.JS — профіль користувача
//    Сторінка: profile.html
//    Потребує: core.js (API_ORIGIN, API_BASE_URL, t, showToast,
//              getErrorMessage, getInputValue, readJson, requireToken,
//              authHeaders, handleAccessError, hasRole, displayName)
// ═══════════════════════════════════════════════════════════

const profileContainer = document.querySelector('.profile-container');

// Типовий аватар (сірий силует), якщо свого немає
const DEFAULT_AVATAR = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="%23333"/><circle cx="50" cy="40" r="15" fill="%23888"/><path d="M20 90c0-15 15-25 30-25s30 10 30 25" fill="%23888"/></svg>';

// Максимальний розмір аватара (так само, як на бекенді)
const MAX_AVATAR_SIZE = 2 * 1024 * 1024;

// ─────────────────────────────────────────────
//  1. ЗОБРАЖЕННЯ
// ─────────────────────────────────────────────

// Повна адреса аватара (refresh = true — щоб браузер не показав стару з кешу)
function avatarUrl(user, refresh = false) {
    if (!user.avatar_url) return DEFAULT_AVATAR;
    const url = `${API_BASE_URL}${user.avatar_url}`;
    return refresh ? `${url}?t=${Date.now()}` : url;
}

// Ставить аватар в обидва місця (бічна панель і вкладка «Аватар»)
function setAvatar(url) {
    ['sidebarAvatar', 'mainAvatar', 'navAvatar'].forEach(id => {
        const img = /** @type {HTMLImageElement | null} */ (document.getElementById(id));
        if (img) img.src = url;
    });
}

// Значення в поле вводу (якщо таке поле є на сторінці)
function setInputValue(id, value) {
    const input = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
    if (input) input.value = value || '';
}

// Заповнює сторінку даними користувача
function fillProfile(user) {
    setInputValue('profileUsername', user.username);
    setInputValue('profileEmail', user.email);
    setInputValue('profileNickname', user.nickname);

    const sidebarName = document.getElementById('sidebarUsername');
    if (sidebarName) sidebarName.textContent = displayName(user);

    setAvatar(avatarUrl(user));

    // Кнопка «Адмінка» — лише адміну і вище
    const adminTabBtn = document.getElementById('adminTabBtn');
    if (adminTabBtn) {
        adminTabBtn.style.display = hasRole(user.role, 'admin') ? 'block' : 'none';
    }
}

// ─────────────────────────────────────────────
//  2. ВКЛАДКИ
// ─────────────────────────────────────────────

function initTabs() {
    const navButtons = document.querySelectorAll('.nav-btn');
    const tabPanes = document.querySelectorAll('.tab-pane');

    navButtons.forEach(btn => {
        btn.addEventListener('click', () =>{
            // «Адмінка» — це окрема сторінка, а не вкладка
            if (btn.id === 'adminTabBtn') {
                window.location.href = 'admin.html';
                return;
            }

            navButtons.forEach(b => b.classList.remove('active'));
            tabPanes.forEach(pane => pane.classList.remove('active'));

            btn.classList.add('active');
            const target =document.getElementById(btn.getAttribute('data-tab'));
            if (target) target.classList.add('active');
        });
    });
}

// ─────────────────────────────────────────────
//  3. ЗАВАНТАЖЕННЯ ПРОФІЛЮ
// ─────────────────────────────────────────────

async function loadProfile() {
    try {
        const response = await fetch(`${API_BASE_URL}/me`, { headers: authHeaders() });
        if (handleAccessError(response)) return;

        if (!response.ok) {
            showToast(t('alert.load_error', 'Не вдалося завантажити профіль'), 'error');
            return;
        }

        fillProfile(await readJson(response));
    } catch (error) {
        console.error('Помилка завантаження профілю', error);
        showToast(t('alert.connection_error', 'Помилка з\'єднання з сервером'), 'error');
    }
}

// ─────────────────────────────────────────────
//  4. ЗБЕРЕЖЕННЯ (PATCH /api/me)
// ─────────────────────────────────────────────

// Спільна функція для «Загальних» і «Безпеки».
// Повертає дані користувача при успіху, або null
async function updateMe(payload, errorFallback) {
    try{
        const response =await fetch(`${API_BASE_URL}/me`, {
            method: 'PATCH',
            headers: { ...authHeaders(), 'Content-Type': 'application/json'},
            body: JSON.stringify(payload)
        });
        if (handleAccessError(response)) return null;

        const data = await readJson(response);
        if (!response.ok) {
            showToast(getErrorMessage(data, errorFallback), 'error');
            return null;
        }
        return data;
    } catch (error) {
        console.error(error);
        showToast(t('alert.connection_error', 'Помилка з\'єднання з сервером'), 'error');
        return null;
    }
}

// Вкладка «Загальні»: логін, email, нікнейм
async function saveGeneral(e) {
    e.preventDefault();

    const payload = {
        username: getInputValue('profileUsername').trim(),
        email: getInputValue('profileEmail').trim()
    };

    // Нікнейм — лише якщо поле є на сторінці.
    // Інакше getInputValue поверне '' і бекенд ВИДАЛИВ би нікнейм
    if (document.getElementById('profileNickname')) {
        payload.nickname = getInputValue('profileNickname').trim();
    }

    const user = await updateMe(payload, t('alert.save_error', 'Помилка збереження'));
    if (user) {
        showToast(t('alert.settings_saved', 'Дані успішно оновлено!'), 'success');
        fillProfile(user);
    }
}

// Вкладка «Безпека»: зміна пароля
async function changePassword(e) {
    e.preventDefault();

    const payload = {
        current_password: getInputValue('currentPassword'),
        new_password: getInputValue('nemPassword')
    };

    const user = await updateMe(payload, t('alert.change_password_error', 'Помилка зміни пароля'));
    if (user) {
        showToast(t('alert.success_password', 'Пароль успішно змінено!'), 'success');
        /** @type {HTMLFormElement} */ (e.target).reset();// очищаємо поля
    }
}

// ─────────────────────────────────────────────
//  5. АВАТАР
// ─────────────────────────────────────────────

async function uploadAvatar(e) {
    const input = /** @type {HTMLInputElement} */ (e.target);
    const file = input.files && input.files[0];
    if (!file) return;

    // Перевірка розміру ще до відправки (бекенд однаково перевірить)
    if (file.size > MAX_AVATAR_SIZE) {
        showToast(t('alert.big_file', 'Файл занадто великий! Максимум 2 МБ.'), 'error');
        input.value = '';
        return;
    }

    const formData = new FormData();
    formData.append('file', file);

    const mainAvatar = document.getElementById('mainAvatar');
    if (mainAvatar) mainAvatar.style.opacity = '0.5'; // «завантажується»

    try {
        const response = await fetch(`${API_BASE_URL}/me/avatar`, {
            method: 'POST',
            headers: authHeaders(), // Content-Type НЕ вказуємо — браузер сам поставить multipart
            body: formData
        });
        if (handleAccessError(response)) return;

        const data = await readJson(response);
        if (response.ok) {
            setAvatar(avatarUrl(data, true));
            showToast(t('alert.avatar_success', 'Аватар успішно оновлено!'), 'success');
        } else {
            showToast(getErrorMessage(data, t('alert.avatar_load_error', 'Помилка завантаження аватара')), 'error');
        }
    } catch (error) {
        console.error(error);
        showToast(t('alert.connection_error', 'Помилка з\'єднання з сервером'), 'error');
    } finally {
        if (mainAvatar) mainAvatar.style.opacity = '1';
        input.value = ''; // щоб можна було вибрати той самий файл ще раз
    }
}

// ─────────────────────────────────────────────
//  6. ЗАПУСК
// ─────────────────────────────────────────────

function initProfile() {
    if(!requireToken()) return;

    initTabs();

    document.getElementById('generalForm')?.addEventListener('submit', saveGeneral);
    document.getElementById('securityForm')?.addEventListener('submit', changePassword);
    document.getElementById('avatarInput')?.addEventListener('change', uploadAvatar);

    loadProfile();
}

if (profileContainer) {
    initProfile();
}