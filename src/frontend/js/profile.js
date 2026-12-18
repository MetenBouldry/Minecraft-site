// ═══════════════════════════════════════════════════════════
//    PROFILE.JS — профіль користувача
//    Сторінка: profile.html#tab-general | #tab-security | #tab-avatar
//    Потребує: core.js (API_BASE_URL, DEFAULT_AVATAR, navUser, fillNavProfile,
//              t, showToast, getErrorMessage, getInputValue, readJson,
//              requireToken, authHeaders, handleAccessError)
// ═══════════════════════════════════════════════════════════

const profileContainer = document.querySelector('.profile-container');

// Максимальний розмір аватара (так само, як на бекенді)
const MAX_AVATAR_SIZE = 2 * 1024 * 1024;

// Вкладка за замовчуванням
const DEFAULT_TAB = 'tab-general'

// ─────────────────────────────────────────────
//  1. ЗОБРАЖЕННЯ
// ─────────────────────────────────────────────

// Повна адреса аватара (refresh = true — щоб браузер не показав стару з кешу)
function avatarUrl(user, refresh = false) {
    if (!user.avatar_url) return DEFAULT_AVATAR;
    const url = `${API_ORIGIN}${user.avatar_url}`;
    return refresh ? `${url}?t=${Date.now()}` : url;
}

// Ставить аватар в обидва місця (бічна панель і вкладка «Аватар»)
function setAvatar(url) {
    ['mainAvatar', 'navAvatar'].forEach(id => {
        const img = /** @type {HTMLImageElement | null} */ (document.getElementById(id));
        if (img) img.src = url;
    });
}

// Кнопка «Видалити» — лише коли є власний аватар
function toggleDeleteButton(user) {
    const btn = document.getElementById('deleteAvatarBtn');
    if (btn) btn.hidden = !user.avatar_url;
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
    setAvatar(avatarUrl(user));
    toggleDeleteButton(user);
}

// ─────────────────────────────────────────────
//  2. ВКЛАДКИ (з адреси: profile.html#tab-security)
// ─────────────────────────────────────────────

// Відкриває вкладку за id. Повертає false, якщо такої немає
function openTab(tabId) {
    const target = document.getElementById(tabId);
    if (!target || !target.classList.contains('tab-pane')) return false;

    document.querySelectorAll('.tab-pane').forEach(pane => {
        pane.classList.toggle('active', pane === target);
    });
    return true;
}

// Вкладка з адреси. Немає або невідома — «Загальні», і записуємо її в адресу
function openTabFromHash() {
    if (!openTab(window.location.hash.slice(1))) {
        openTab(DEFAULT_TAB);
        history.replaceState(null, '', `#${DEFAULT_TAB}`);
    }
}

// Вкладка з адреси. Немає або невідома — «Загальні», і записуємо її в адресу
function initTabs() {
    // Адреса змінилась (пункт у панелі, «Назад» у браузері
    window.addEventListener('hashchange', openTabFromHash);

    // Перша вкладка — з адреси
    openTabFromHash();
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

        // Нове ім'я — одразу і в бічній панелі (navUser і fillNavProfile — з core.js)
        navUser = user;
        fillNavProfile();
    }
}

// Вкладка «Безпека»: зміна пароля
async function changePassword(e) {
    e.preventDefault();

    const payload = {
        current_password: getInputValue('currentPassword'),
        new_password: getInputValue('newPassword')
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
            toggleDeleteButton(data);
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

async function deleteAvatar() {
    if (!confirm(t('alert.avatar_delete_confirm', 'Видалити аватар?'))) return;

    try {
        const response = await fetch(`${API_BASE_URL}/me/avatar`, {
            method: 'DELETE',
            headers: authHeaders()
        });
        if (handleAccessError(response)) return;

        const data = await readJson(response);
        if (response.ok) {
            setAvatar(DEFAULT_AVATAR);
            toggleDeleteButton(data);
            showToast(t('alert.avatar_deleted', 'Аватар видалено'), 'success');
        } else {
            showToast(getErrorMessage(data, t('alert.unknown_error', 'Невідома помилка')), 'error');
        }
    } catch (error) {
        console.error(error);
        showToast(t('alert.connection_error', 'Помилка з\'єднання з сервером'), 'error');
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
    document.getElementById('deleteAvatarBtn')?.addEventListener('click', deleteAvatar);

    loadProfile();
}

if (profileContainer) {
    initProfile();
}