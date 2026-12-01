// ═══════════════════════════════════════════════════════════
//    ADMIN.JS — адмін-панель (список користувачів, зміна ролей)
//    Сторінка: admin.html
//    Потребує: core.js (API_BASE_URL, t, showToast, getErrorMessage,
//              readJson, requireToken, authHeaders, handleAccessError,
//              displayName)
// ═══════════════════════════════════════════════════════════

const usersTableBody = document.getElementById('usersTableBody');

// id поточного адміна (щоб не показувати кнопку біля себе)
let currentUserId = null;

// Ролі, які поточний адмін може видавати (приходять з сервера: GET /api/roles)
let assignableRoles = [];

// Останній завантажений список (щоб перемалювати після зміни мови без запиту)
let users = [];

// ─────────────────────────────────────────────
//  1. ТАБЛИЦЯ
// ─────────────────────────────────────────────

// Комірка з текстом (безпечно, без innerHTML)
function createCell(text) {
    const td = document.createElement('td');
    td.textContent = text;
    return td;
}

// Назва ролі мовою сайту: "admin" → "Адміністратор"
function roleName(role) {
    return t(`roles.${role}`, role);
}

// Випадний список ролей для одного користувача
function createRoleSelect(user) {
    const select = document.createElement('select');
    select.className = 'role-select';

     // Змінювати можна, якщо це не я і роль користувача нижча за мою
     const canEdit = user.id !== currentUserId && assignableRoles.includes(user.role);

     // Можна редагувати — доступні ролі; ні — лише поточна (неактивний список)
     const roles = canEdit ? assignableRoles : [user.role];
     roles.forEach(role => {
        const option =document.createElement('option');
        option.value = role;
        option.textContent = roleName(role);
        select.appendChild(option);
     });

     select.value = user.role;
     select.disabled = !canEdit;

     select.addEventListener('change', async () => {
        const changed = await changeRole(user, select.value);
        if (!changed) {
            // Скасовано або помилка — повертаємо як було
            select.value = user.role;
        }
     });

     return select;
}

// Рядок таблиці для одного користувача
function createUserRow(user) {
    const tr = document.createElement('tr');

    // Ім'я: нікнейм жирним, під ним @логін (якщо нікнейм є)
    const tdName = document.createElement('td');
    const strong = document.createElement('strong');
    strong.textContent = displayName(user);
    tdName.appendChild(strong);
    if (user.nickname) {
        const login = document.createElement('small');
        login.className = "user-login";
        login.textContent = ` @${user.username}`;
        tdName.appendChild(login);
    }

    const tdAction = document.createElement('td');
    tdAction.appendChild(createRoleSelect(user));

    tr.append(
        createCell(user.id),
        tdName,
        createCell(user.email),
        createCell(roleName(user.role)),
        tdAction
    );
    return tr;
}

// Перемалювати таблицю з уже завантаженого списку
function renderUsers() {
    usersTableBody.replaceChildren(...users.map(createUserRow));
}

// Завантажити список з сервера і намалювати
async function loadUsers() {
    try {
        const response = await fetch(`${API_BASE_URL}/users`, { headers: authHeaders() });
        if (handleAccessError(response)) return;

        const data = await readJson(response);
        users = Array.isArray(data) ? data : [];
        renderUsers();
    } catch (error) {
        console.error('Помилка завантаження користувачів', error);
        showToast(t('alert.connection_error', 'Помилка з\'єднання з сервером'), 'error');
    }
}

// ─────────────────────────────────────────────
//  2. ЗМІНА РОЛІ
// ─────────────────────────────────────────────

// Повертає true, якщо роль змінено; false — якщо скасовано або помилка
async function changeRole(user, newRole) {
    const question = `${t('admin.confirm_role', 'Змінити роль')} ${displayName(user)} -> ${roleName(newRole)}?`;
    if (!confirm(question)) return false;

    try {
        const url = `${API_BASE_URL}/users/${user.id}/role?role=${encodeURIComponent(newRole)}`;
        const response = await fetch(url, { method: 'PATCH', headers: authHeaders() });
        if (handleAccessError(response)) return false;

        if (response.ok) {
            showToast(t('alert.role_success', 'Роль змінено'), 'success');
            loadUsers();
            return true;
        }

        const data = await readJson(response);
        showToast(getErrorMessage(data, t('alert.role_change_error', 'Помилка зміни ролі')), 'error');
        return false;
    } catch (error) {
        console.error(error);
        showToast(t('alert.connection_error', 'Помилка з\'єднання з сервером'), 'error');
        return false;
    }
}

// ─────────────────────────────────────────────
//  3. ЗАПУСК
// ─────────────────────────────────────────────

async function initAdmin() {
    if (!requireToken()) return;
    
    try {
        // Хто ми (потрібен id, щоб не дати змінити свою роль)
        const meResponse = await fetch(`${API_BASE_URL}/me`, { headers: authHeaders() });
        if (handleAccessError(meResponse)) return;
        const me = await readJson(meResponse);
        currentUserId = me.id;

        // Які ролі можемо видавати
        const rolesResponse = await fetch(`${API_BASE_URL}/roles`, { headers: authHeaders() });
        if (handleAccessError(rolesResponse)) return;
        const roles = await readJson(rolesResponse);
        assignableRoles = Array.isArray(roles) ? roles : [];
    } catch (error) {
        console.error(error);
    }

    loadUsers();
}

if (usersTableBody) {
    initAdmin();

    // Змінилась мова — перемалювати назви ролей (без нового запиту)
    document.addEventListener('languagechange', renderUsers);
}