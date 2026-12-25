// ═══════════════════════════════════════════════════════════
//    MAP.JS — мапа світу (BlueMap)
//    Сторінка: map.html?server=terrafirmagreg
//    Потребує: core.js (MC_SERVERS, t)
// ═══════════════════════════════════════════════════════════
 
const mapPage = document.getElementById('mapPage');

function initMap() {
    // ?server=vanilla → сервер зі списку (невідомий → перший)
    const id = new URLSearchParams(window.location.search).get('server');
    const server = MC_SERVERS.find(s => s.id === id) || MC_SERVERS[0];

    // Назва сервера в заголовку (перекладається разом з іншими текстами)
    const title = document.getElementById('mapServer');
    if (title) {
        title.dataset.i18n = server.key;
        title.textContent = t(server.key, server.id);
    }

    const frame = /** @type {HTMLIFrameElement | null} */ (document.getElementById('mapFrame'));
    const open = /** @type {HTMLAnchorElement | null} */ (document.getElementById('mapOpen'));
    const message = document.getElementById('mapMessage');

    // Для цього сервера мапи немає — показуємо повідомлення замість неї
    if (!server.map) {
        if (frame) frame.hidden = true;
        if (open) open.hidden = true;
        if (message) message.hidden = false;
        return;
    }

    if (frame) frame.src = server.map;
    if (open) open.href = server.map;
}

if (mapPage) {
    initMap();
}