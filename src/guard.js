/* MIGA · Molestias del navegador.
 * - Notificaciones: la web cree que ya dijiste que no; nunca sale «¿Permitir notificaciones?».
 * - «¿Seguro que quieres salir?»: se ignora.
 * - Vídeos que se reproducen solos: se pausan hasta que pulses tú.
 * - Enlaces limpios: sin utm_, fbclid… y sin pasar por redirecciones de Google, Facebook, etc.
 * - «Olvidar esta web»: borra el almacenamiento de la página (las cookies las borra el fondo).
 * Se carga en document_start para adelantarse a los scripts de la web.
 */
(() => {
  "use strict";
  if (globalThis.__migaGuard) return;
  globalThis.__migaGuard = true;

  const api = globalThis.browser ?? globalThis.chrome;
  const ROOT = document.documentElement;
  const IS_TOP = window === window.top;

  // Hasta leer los ajustes se asume lo de fábrica (todo activado).
  const on = { notif: true, leave: true, autoplay: true, links: true };

  // ======================= Notificaciones =======================
  // Firefox: se parchea la página con exportFunction (sin inyectar <script>, así no lo frena la CSP).
  // Chrome: lo hace guard-main.js en el mundo de la página, leyendo el atributo data-miga-nonotif.
  function patchNotificationsFirefox() {
    const w = window.wrappedJSObject;
    if (!w || typeof exportFunction !== "function") return false;
    try {
      const N = w.Notification;
      if (N) {
        const desc = Object.getOwnPropertyDescriptor(N, "permission");
        const real = () => (desc && desc.get ? desc.get.call(N) : "default");
        const origReq = N.requestPermission;
        exportFunction(
          function (cb) {
            if (on.notif && real() === "default") {
              if (typeof cb === "function") cb("denied");
              return new w.Promise(exportFunction((resolve) => resolve("denied"), w));
            }
            return cb === undefined ? origReq.call(N) : origReq.call(N, cb);
          },
          N,
          { defineAs: "requestPermission" }
        );
        if (desc && desc.get) {
          Object.defineProperty(N, "permission", {
            configurable: true,
            enumerable: true,
            get: exportFunction(function () {
              const p = real();
              return on.notif && p === "default" ? "denied" : p;
            }, w),
          });
        }
      }
      const PM = w.PushManager && w.PushManager.prototype;
      if (PM && PM.subscribe) {
        const origSub = PM.subscribe;
        exportFunction(
          function (opts) {
            if (on.notif && w.Notification && w.Notification.permission !== "granted") {
              return w.Promise.reject(new w.DOMException("Permission denied", "NotAllowedError"));
            }
            return origSub.call(this, opts);
          },
          PM,
          { defineAs: "subscribe" }
        );
      }
      return true;
    } catch (_) {
      return false;
    }
  }
  const firefoxPatched = patchNotificationsFirefox();
  const syncNotifFlag = () => {
    if (!firefoxPatched) ROOT.toggleAttribute("data-miga-nonotif", on.notif);
  };
  syncNotifFlag();

  // ======================= ¿Seguro que quieres salir? =======================
  // Nuestro oyente se registra antes que los de la web, así que puede cortar el evento.
  window.addEventListener(
    "beforeunload",
    (e) => {
      if (on.leave) e.stopImmediatePropagation();
    },
    true
  );

  // ======================= Autoplay =======================
  let lastGesture = 0;
  const allowed = new WeakSet();
  // Si ya has reproducido algo en esta página, lo siguiente también vale: la siguiente canción de
  // una lista, las teclas multimedia, los controles del sistema o del navegador (que no son clics).
  let userPlayed = false;
  // Webs de música y audio: ahí reproducir es justo lo que quieres.
  const MUSIC = /(^|\.)(music\.youtube\.com|open\.spotify\.com|soundcloud\.com|deezer\.com|tidal\.com|music\.apple\.com|music\.amazon\.[a-z.]+|bandcamp\.com|mixcloud\.com|audiomack\.com|ivoox\.com|podimo\.com|tunein\.com)$/;
  const isMusicSite = MUSIC.test(location.hostname);
  for (const t of ["pointerdown", "mousedown", "keydown", "touchstart"]) {
    window.addEventListener(t, (e) => { if (e.isTrusted) lastGesture = Date.now(); }, true);
  }
  document.addEventListener(
    "play",
    (e) => {
      const m = e.target;
      if (!on.autoplay || isMusicSite || userPlayed || !(m instanceof HTMLMediaElement) || allowed.has(m)) return;
      // Los «GIF» de vídeo (en bucle, sin sonido y sin controles) no molestan.
      if (m.loop && m.muted && !m.controls) return;
      if (Date.now() - lastGesture < 5000) {
        allowed.add(m); // lo has pedido tú: a partir de aquí, libre
        userPlayed = true;
        return;
      }
      m.autoplay = false;
      m.pause();
    },
    true
  );

  // ======================= Enlaces limpios =======================
  const TRACK_PARAMS = new Set([
    "fbclid", "gclid", "gclsrc", "dclid", "gbraid", "wbraid", "msclkid", "yclid", "twclid", "ttclid",
    "li_fat_id", "mc_cid", "mc_eid", "_hsenc", "_hsmi", "__hssc", "__hstc", "__hsfp", "hsctatracking",
    "mkt_tok", "igshid", "igsh", "oly_anon_id", "oly_enc_id", "vero_conv", "vero_id", "_gl", "wickedid",
    "rb_clickid", "s_kwcid", "ef_id", "srsltid", "epik", "_branch_match_id", "__twitter_impression",
    "spm", "scm", "trk", "trkinfo", "refsrc", "cmpid", "ito", "ns_mchannel", "ns_source", "ns_campaign",
  ]);
  const SITE_PARAMS = [
    [/(^|\.)(youtube\.com|youtu\.be)$/, ["si", "pp", "feature"]],
    [/(^|\.)open\.spotify\.com$/, ["si", "context"]],
    [/(^|\.)(twitter\.com|x\.com)$/, ["s", "t", "ref_src", "ref_url"]],
    [/(^|\.)instagram\.com$/, ["img_index"]],
    [/(^|\.)amazon\.[a-z.]+$/, ["pf_rd_*", "pd_rd_*", "ref_", "qid", "sr", "sprefix", "crid", "dib", "dib_tag", "_encoding", "content-id"]],
    [/(^|\.)aliexpress\.[a-z.]+$/, ["algo_*", "btsid", "ws_ab_test", "pdp_*", "gatewayadapt", "aff_*"]],
    [/(^|\.)linkedin\.com$/, ["trackingid", "lipi", "refid", "midtoken", "midsig", "trk"]],
    [/(^|\.)reddit\.com$/, ["share_id", "rdt", "correlation_id", "ref", "ref_source"]],
    [/(^|\.)tiktok\.com$/, ["_r", "_t", "is_from_webapp", "sender_device", "sender_web_id", "share_app_id", "share_item_id", "share_link_id", "u_code", "tt_from"]],
    [/(^|\.)facebook\.com$/, ["mibextid", "__tn__", "__cft__[0]", "ref", "rdid", "sfnsn"]],
  ];
  const UNWRAP = [
    [/(^|\.)google\.[a-z.]+$/, /^\/url$/, ["q", "url"]],
    [/^(l|lm)\.facebook\.com$/, /^\/l\.php$/, ["u"]],
    [/^l\.instagram\.com$/, /^\/$/, ["u"]],
    [/^l\.threads\.(net|com)$/, /^\/$/, ["u"]],
    [/(^|\.)youtube\.com$/, /^\/redirect$/, ["q"]],
    [/^out\.reddit\.com$/, /.*/, ["url"]],
    [/(^|\.)steamcommunity\.com$/, /^\/linkfilter\/?$/, ["u", "url"]],
    [/^t\.umblr\.com$/, /^\/redirect$/, ["z"]],
    [/(^|\.)linkedin\.com$/, /^\/safety\/go\/?$/, ["url"]],
    [/(^|\.)duckduckgo\.com$/, /^\/l\/?$/, ["uddg"]],
    [/(^|\.)bing\.com$/, /^\/ck\/a$/, ["u"]],
    [/(^|\.)vk\.com$/, /^\/away\.php$/, ["to"]],
    [/^slack-redir\.net$/, /^\/link$/, ["url"]],
    [/^away\.vk\.com$/, /.*/, ["to"]],
  ];

  function decodeTarget(v, host) {
    if (/bing\.com$/.test(host) && /^a1/.test(v)) {
      try { v = atob(v.slice(2).replace(/-/g, "+").replace(/_/g, "/")); } catch (_) { return null; }
    }
    return /^https?:\/\//i.test(v) ? v : null;
  }

  function cleanUrl(href) {
    let u;
    try { u = new URL(href, location.href); } catch (_) { return href; }
    if (!/^https?:$/.test(u.protocol)) return href;
    // 1) redirecciones
    for (let i = 0; i < 3; i++) {
      const rule = UNWRAP.find(([h, p]) => h.test(u.hostname) && p.test(u.pathname));
      if (!rule) break;
      const target = rule[2].map((k) => u.searchParams.get(k)).find(Boolean);
      const dest = target && decodeTarget(target, u.hostname);
      if (!dest) break;
      try { u = new URL(dest); } catch (_) { break; }
    }
    // 2) parámetros de rastreo
    const site = SITE_PARAMS.filter(([h]) => h.test(u.hostname)).flatMap(([, list]) => list);
    let changed = false;
    // (En Firefox, searchParams.keys() no es iterable desde la extensión: se usa forEach.)
    const keys = [];
    u.searchParams.forEach((_v, k) => keys.includes(k) || keys.push(k));
    for (const k of keys) {
      const lk = k.toLowerCase();
      const drop =
        lk.startsWith("utm_") ||
        TRACK_PARAMS.has(lk) ||
        site.some((p) => (p.endsWith("*") ? lk.startsWith(p.slice(0, -1)) : lk === p));
      if (drop) { u.searchParams.delete(k); changed = true; }
    }
    // Amazon mete «/ref=…» en la ruta.
    if (/(^|\.)amazon\./.test(u.hostname) && /\/ref=[^/]*$/.test(u.pathname)) {
      u.pathname = u.pathname.replace(/\/ref=[^/]*$/, "");
      changed = true;
    }
    const out = u.toString();
    return changed || out !== new URL(href, location.href).toString() ? out.replace(/\?$/, "") : href;
  }

  function fixLink(e) {
    if (!on.links || !e.isTrusted) return;
    const path = e.composedPath ? e.composedPath() : [e.target];
    const a = path.find((n) => n instanceof HTMLAnchorElement && n.hasAttribute("href"));
    if (!a) return;
    a.removeAttribute("ping");
    const raw = a.getAttribute("href");
    if (!raw || raw.startsWith("#") || /^(javascript|mailto|tel):/i.test(raw)) return;
    const clean = cleanUrl(a.href);
    if (clean !== a.href) a.href = clean;
  }
  // mousedown (y menú contextual para «Copiar enlace»), y otra vez en click por si la web lo cambió entre medias.
  for (const t of ["mousedown", "contextmenu", "auxclick", "click"]) window.addEventListener(t, fixLink, true);

  function cleanAddressBar() {
    if (!IS_TOP || !on.links) return;
    const clean = cleanUrl(location.href);
    if (clean !== location.href) {
      try { history.replaceState(history.state, "", clean); } catch (_) {}
    }
  }

  // ======================= Olvidar esta web (almacenamiento de la página) =======================
  async function forgetPageStorage() {
    const done = [];
    try { localStorage.clear(); done.push("localStorage"); } catch (_) {}
    try { sessionStorage.clear(); done.push("sessionStorage"); } catch (_) {}
    try {
      if (indexedDB.databases) {
        for (const db of await indexedDB.databases()) if (db.name) indexedDB.deleteDatabase(db.name);
        done.push("indexedDB");
      }
    } catch (_) {}
    try {
      if (globalThis.caches) {
        for (const k of await caches.keys()) await caches.delete(k);
        done.push("cache");
      }
    } catch (_) {}
    try {
      if (navigator.serviceWorker) {
        for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
        done.push("serviceWorkers");
      }
    } catch (_) {}
    return done;
  }

  if (IS_TOP) {
    api.runtime.onMessage.addListener((msg, _s, sendResponse) => {
      if (msg?.type !== "miga-forget-page") return;
      forgetPageStorage().then((done) => sendResponse({ done }));
      return true;
    });
  }

  // ======================= Ajustes =======================
  function apply(cfg) {
    const off = cfg.disabledSites.includes(location.hostname);
    on.notif = !off && cfg.blockNotifications;
    on.leave = !off && cfg.blockLeaveDialogs;
    on.autoplay = !off && cfg.stopAutoplay;
    on.links = !off && cfg.cleanLinks;
    syncNotifFlag();
  }
  globalThis.MIGA.get().then((cfg) => {
    apply(cfg);
    cleanAddressBar();
  });
  api.storage.onChanged.addListener((changes, area) => {
    if (area === "local") globalThis.MIGA.get().then(apply);
  });
})();
