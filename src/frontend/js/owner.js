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
let auditEntries = [];          // усі показані записи (щоб перемалювати при зміні мови)