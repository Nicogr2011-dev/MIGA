/* MIGA · módulo de cookies y avisos anti-bloqueador
 * 1) Intenta pulsar "Rechazar" / "Solo necesarias" en CMPs conocidos y genéricos.
 * 2) Si no hay botón, oculta el banner y su fondo oscuro.
 * 3) Restaura el scroll si el banner lo bloqueaba.
 */
(() => {
  "use strict";
  const api = globalThis.browser ?? globalThis.chrome;

  const ROOT = document.documentElement;
  const IS_TOP = window === window.top;

  // Botones de rechazo de CMPs conocidos (se prueban en orden).
  const REJECT_SELECTORS = [
    "#onetrust-reject-all-handler",
    ".ot-pc-refuse-all-handler",
    "#CybotCookiebotDialogBodyButtonDecline",
    "#CybotCookiebotDialogBodyLevelButtonLevelOptinDeclineAll",
    "#didomi-notice-disagree-button",
    ".didomi-continue-without-agreeing",
    '.qc-cmp2-summary-buttons button[mode="secondary"]',
    '[data-testid="uc-deny-all-button"]',
    ".cky-btn-reject",
    ".cmplz-deny",
    ".osano-cm-denyAll",
    ".iubenda-cs-reject-btn",
    "#truste-consent-required",
    ".fc-cta-do-not-consent",
    "#tarteaucitronAllDenied2",
    ".cmpboxbtnno",
    "#cookie_action_close_header_reject",
    ".cc-deny",
    'button[data-role="necessary"]',
    "#axeptio_btn_dismiss",
    ".klaro .cn-decline",
    "#hs-eu-decline-button",
    "#ccc-reject-settings",
    "#shopify-pc__banner__btn-decline",
    "#BorlabsCookieBox a[data-cookie-refuse]",
    'button[title="Reject All"]',
    'button[title="Rechazar todo"]',
  ];

  // Texto de botones de rechazo (ES, EN, FR, DE, IT, PT, CA, GL).
  const REJECT_TEXT = new RegExp(
    "^\\s*(" +
      [
        "reject( all)?( cookies)?",
        "decline( all)?( cookies)?",
        "deny( all)?",
        "refuse( all)?",
        "(use |allow )?(only )?(strictly )?(necessary|essential)( cookies)?( only)?",
        "continue without (accepting|agreeing)",
        "do not (consent|accept)",
        "rechazar( todo| todas| todas las cookies| cookies)?",
        // «Rechazar cookies opcionales» (Facebook, Instagram, WhatsApp…) y parecidos.
        "(reject|decline|deny|refuse|rechazar|denegar|rexeitar|rebutjar|recusar|rejeitar|rifiuta) (all )?(the |las |les |os )?(cookies |galetes )?(optional|non-essential|additional|unnecessary|opcionales|no esenciales|no necesarias|adicionales|opcionais|facoltativi|opcionals)( cookies)?",
        "(refuser|ablehnen) (les )?(cookies )?(optionnels|facultatifs|non essentiels)?",
        "optionale cookies ablehnen",
        "denegar( todo| todas)?",
        "no aceptar",
        "(usar |aceptar |permitir )?(solo|sólo|únicamente) (las )?(cookies )?(necesarias|esenciales|técnicas)",
        "continuar sin aceptar",
        "rexeitar( todo| todas)?",
        "rebutjar( tot| totes)?",
        "(tout )?refuser( tout)?",
        "continuer sans accepter",
        "(alle )?ablehnen",
        "nur (notwendige|essenzielle)( cookies)?( akzeptieren| zulassen)?",
        "rifiuta( tutto| tutti)?",
        "(rejeitar|recusar)( tudo| todos)?",
      ].join("|") +
      ")\\s*$",
    "i"
  );

  // Texto que identifica un banner de consentimiento.
  const CONSENT_TEXT =
    /cookie|consent|consentimiento|gdpr|rgpd|privacidad|privacy|datenschutz|tracking|rastreo/i;

  // Sin la palabra "cookie" no se toca nada de forma genérica.
  const COOKIE_WORD = /cookie|galleta/i;

  const CONTAINER_HINT =
    /cookie|consent|gdpr|rgpd|\bcmp\b|onetrust|didomi|usercentrics|sourcepoint|quantcast/i;

  // Botones típicos de un aviso de cookies (aceptar, rechazar, configurar...).
  const BANNER_BUTTON =
    /^\s*(aceptar|acepto|accept|agree|allow|permitir|rechazar|reject|decline|deny|refuse|configurar|personalizar|ajustes|settings|preferences|preferencias|gestionar|manage|más opciones|more options|ok|vale|entendido|got it|de acuerdo|(tout )?accepter|(alle )?akzeptieren|(alle )?ablehnen|accetta|aceitar|solo|only|use necessary|continuar sin)/i;

  const EDITABLE = 'textarea, [contenteditable="true"], [contenteditable=""], input[type="text"], input[type="email"], input[type="search"], input[type="password"], input:not([type])';
  const MAX_BANNER_TEXT = 2500;

  // Avisos de "desactiva tu bloqueador de anuncios".
  const ADBLOCK_TEXT = new RegExp(
    [
      "\\bad ?-?block",
      "bloqueador(es)? de (anuncios|publicidad)",
      "bloqueo de (anuncios|publicidad)",
      "desactiva(r)? (tu |el |su )?bloqueador",
      "(disable|turn off|pause) (your )?ad ?-?block",
      "(añad\\w*|agreg\\w*|add|put) .{0,40}(whitelist|allowlist|lista blanca)",
      "werbeblocker|adblocker erkannt",
      "bloqueur de pub",
      "blocco (degli )?annunci",
    ].join("|"),
    "i"
  );
  const ADBLOCK_SELECTORS =
    ".fc-ab-root, #adblock-notice, .adblock-notice, #adblock-overlay, .adblock-overlay, " +
    ".adblocker-overlay, #adblock-modal, .adblock-modal, #detect-adblock, .anti-adblock, #anti-adblock";

  let disabled = false;
  let antiAdblock = true;
  let clicked = false;
  let removed = 0;
  let lastHide = 0;
  let scrollLockedByBanner = false;
  const handled = new WeakSet();

  // ---------- utilidades ----------

  // Shadow roots abiertos de la página: se buscan una sola vez por repaso (antes se recorría la página
  // entera por cada selector, y eso es lo que ralentizaba las webs grandes).
  let rootsCache = null;
  function shadowRoots() {
    if (rootsCache) return rootsCache;
    const out = [document];
    for (let i = 0; i < out.length; i++) {
      const walker = document.createTreeWalker(out[i], NodeFilter.SHOW_ELEMENT);
      let n, seen = 0;
      while ((n = walker.nextNode()) && seen++ < 30000) if (n.shadowRoot) out.push(n.shadowRoot);
    }
    return (rootsCache = out);
  }
  // querySelectorAll que también entra en shadow roots abiertos.
  function deepQueryAll(selector) {
    const out = [];
    for (const r of shadowRoots()) {
      try { out.push(...r.querySelectorAll(selector)); } catch (_) {}
    }
    return out;
  }
  // Todos los selectores conocidos en una sola búsqueda (si alguno no es válido, uno a uno).
  let rejectAll = null;
  function knownRejectButtons() {
    if (rejectAll === null) {
      rejectAll = REJECT_SELECTORS.join(", ");
      try { document.querySelector(rejectAll); } catch (_) { rejectAll = ""; }
    }
    if (rejectAll) return deepQueryAll(rejectAll);
    return REJECT_SELECTORS.flatMap((sel) => deepQueryAll(sel));
  }

  function isVisible(el) {
    if (!el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none";
  }

  function hostOf(el) {
    // Si el elemento vive en un shadow root, devuelve el host.
    let root = el.getRootNode();
    while (root instanceof ShadowRoot) {
      el = root.host;
      root = el.getRootNode();
    }
    return el;
  }

  // Ancestro "overlay" (fixed/sticky o role=dialog) que contiene el elemento.
  function overlayAncestor(el) {
    let cur = hostOf(el);
    while (cur && cur !== document.body && cur !== ROOT) {
      const s = getComputedStyle(cur);
      if (
        s.position === "fixed" ||
        s.position === "sticky" ||
        cur.getAttribute("role") === "dialog" ||
        cur.getAttribute("aria-modal") === "true"
      ) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  // Un aviso de cookies: texto corto que menciona cookies, sin campos de escritura
  // (así se descartan Gmail, chats, buscadores, formularios...).
  function looksLikeConsent(el) {
    if (el.querySelector(EDITABLE)) return false;
    const text = el.innerText || el.textContent || "";
    if (text.length > MAX_BANNER_TEXT) return false;
    const attrs = (el.id || "") + " " + (el.className?.toString?.() || "");
    return COOKIE_WORD.test(text) || (CONTAINER_HINT.test(attrs) && CONSENT_TEXT.test(text));
  }

  function hasBannerButton(el) {
    for (const b of el.querySelectorAll('button, [role="button"], a, input[type="button"], input[type="submit"]')) {
      const label = (b.innerText || b.value || b.getAttribute("aria-label") || "").trim();
      if (label && label.length <= 40 && BANNER_BUTTON.test(label)) return true;
    }
    return false;
  }

  function nextToHidden(el) {
    return [el.previousElementSibling, el.nextElementSibling, el.parentElement].some(
      (s) => s && s.hasAttribute("data-cbk-hidden")
    );
  }

  function report() {
    try {
      api.runtime.sendMessage({ type: "cbk-count", count: removed, top: IS_TOP }).catch(() => {});
    } catch (_) {}
  }

  // ---------- 1) pulsar "rechazar" ----------

  function tryClick(btn) {
    if (handled.has(btn)) return false;
    handled.add(btn);
    try {
      btn.click();
      clicked = true;
      removed++;
      report();
      return true;
    } catch (_) {
      return false;
    }
  }

  function clickKnownReject() {
    for (const btn of knownRejectButtons()) {
      if (tryClick(btn)) return true;
    }
    return false;
  }

  function clickGenericReject() {
    const candidates = deepQueryAll(
      'button, a[role="button"], [role="button"], input[type="button"], input[type="submit"]'
    );
    for (const btn of candidates) {
      if (handled.has(btn)) continue;
      const label = (btn.innerText || btn.value || btn.getAttribute("aria-label") || "").trim();
      if (!label || label.length > 60 || !REJECT_TEXT.test(label)) continue;
      const box = overlayAncestor(btn);
      if (!box || !looksLikeConsent(box)) continue;
      if (tryClick(btn)) return true;
    }
    return false;
  }

  // ---------- 2) ocultar banners sin botón de rechazo ----------

  function hide(el) {
    if (handled.has(el)) return;
    handled.add(el);
    el.style.setProperty("display", "none", "important");
    el.setAttribute("data-cbk-hidden", "");
    lastHide = Date.now();
    removed++;
    report();
  }

  function hideGenericBanners() {
    const all = document.body ? document.body.querySelectorAll("*") : [];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const t0 = performance.now();

    for (let i = 0; i < all.length; i++) {
      // Presupuesto de tiempo: en páginas enormes, mejor dejarlo a medias que trabar la web.
      if ((i & 255) === 0 && performance.now() - t0 > 12) break;
      const el = all[i];
      if (handled.has(el) || el.hasAttribute("data-cbk-hidden")) continue;
      const s = getComputedStyle(el);
      if (s.position !== "fixed" && s.position !== "sticky") continue;
      if (s.display === "none" || s.visibility === "hidden") continue;
      const r = el.getBoundingClientRect();
      if (r.width < 150 || r.height < 30) continue;

      const text = (el.innerText || "").trim();
      const isBackdrop =
        text.length === 0 &&
        r.width >= vw * 0.9 &&
        r.height >= vh * 0.9 &&
        parseFloat(s.opacity) > 0 &&
        s.backgroundColor !== "rgba(0, 0, 0, 0)";

      if (isBackdrop) {
        // Fondo oscuro: solo el que va pegado a un aviso que hemos ocultado
        // o que se identifica a sí mismo como de consentimiento.
        const attrs = (el.id || "") + " " + (el.className?.toString?.() || "");
        if (nextToHidden(el) || CONTAINER_HINT.test(attrs)) hide(el);
        continue;
      }

      if (text.length < 40 || text.length > MAX_BANNER_TEXT) continue;
      if (el.matches("header, nav, [role=navigation], [role=banner]")) continue;
      // Tiene que hablar de cookies y tener botones de aceptar/rechazar/configurar.
      if (!COOKIE_WORD.test(text)) continue;
      if (!looksLikeConsent(el) || !hasBannerButton(el)) continue;

      hide(el);
    }
  }

  // ---------- 2b) avisos de "desactiva tu bloqueador" ----------

  function hideAdblockWalls() {
    if (!document.body) return;
    let found = false;

    // Selectores conocidos (Google Funding Choices y nombres habituales).
    for (const el of document.querySelectorAll(ADBLOCK_SELECTORS)) {
      if (!handled.has(el)) { hide(el); found = true; }
    }

    // Genérico: ventana superpuesta (fixed o absolute con z-index alto) que habla de bloqueadores.
    const list = document.body.querySelectorAll("div, section, aside, dialog");
    const t0 = performance.now();
    for (let i = 0; i < list.length; i++) {
      if ((i & 255) === 0 && performance.now() - t0 > 8) break;
      const el = list[i];
      if (handled.has(el) || el.hasAttribute("data-cbk-hidden")) continue;
      const s = getComputedStyle(el);
      const z = parseInt(s.zIndex, 10) || 0;
      const overlay = s.position === "fixed" || (s.position === "absolute" && z >= 1000);
      if (!overlay || s.display === "none" || s.visibility === "hidden") continue;
      const r = el.getBoundingClientRect();
      if (r.width < 200 || r.height < 80) continue;
      const text = (el.innerText || "").trim();
      if (text.length < 20 || text.length > MAX_BANNER_TEXT) continue;
      if (!ADBLOCK_TEXT.test(text)) continue;
      if (el.querySelector(EDITABLE)) continue;
      hide(el);
      found = true;
    }

    if (!found) return;

    // Fondos oscuros que tapan toda la página.
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    for (const el of document.body.querySelectorAll("div")) {
      if (handled.has(el)) continue;
      const s = getComputedStyle(el);
      if (s.position !== "fixed" || s.display === "none") continue;
      const r = el.getBoundingClientRect();
      if (r.width < vw * 0.9 || r.height < vh * 0.9) continue;
      if ((el.innerText || "").trim().length === 0 && s.backgroundColor !== "rgba(0, 0, 0, 0)") hide(el);
    }

    // Contenido difuminado o bloqueado detrás del aviso.
    for (const el of [document.body, ...document.body.children]) {
      const s = getComputedStyle(el);
      if (s.filter && s.filter.includes("blur")) el.style.setProperty("filter", "none", "important");
      if (s.pointerEvents === "none") el.style.setProperty("pointer-events", "auto", "important");
      if (s.userSelect === "none") el.style.setProperty("user-select", "auto", "important");
    }
  }

  // ---------- 3) restaurar scroll ----------

  function restoreScroll() {
    // Solo justo después de quitar un aviso: luego el scroll es cosa de la web (menús, galerías, su login…).
    if (removed === 0 || Date.now() - lastHide > 4000) return;
    for (const el of [ROOT, document.body]) {
      if (!el) continue;
      const s = getComputedStyle(el);
      if (s.overflow === "hidden" || s.overflowY === "hidden") {
        scrollLockedByBanner = true;
        el.style.setProperty("overflow", "auto", "important");
        el.style.setProperty("overflow-y", "auto", "important");
      }
      if (el === document.body && s.position === "fixed" && scrollLockedByBanner) {
        el.style.setProperty("position", "static", "important");
      }
    }
  }

  // ---------- bucle principal ----------

  function run() {
    if (disabled || !document.body) return;
    rootsCache = null;
    if (!clicked) {
      clickKnownReject() || clickGenericReject();
    }
    hideGenericBanners();
    if (antiAdblock) hideAdblockWalls();
    restoreScroll();
  }

  // Los avisos salen en los primeros segundos: al principio se mira cada 0,5 s como mucho, luego cada 4 s,
  // nunca con la pestaña en segundo plano, y en los marcos (anuncios, vídeos…) se deja de mirar a los 15 s.
  const started = Date.now();
  let pending = null, lastRun = 0, obs = null;
  function schedule() {
    if (pending || document.hidden) return;
    const age = Date.now() - started;
    if (!IS_TOP && age > 15000) { obs?.disconnect(); return; }
    const gap = age < 20000 ? 500 : 4000;
    pending = setTimeout(() => {
      pending = null;
      lastRun = Date.now();
      run();
    }, Math.max(250, gap - (Date.now() - lastRun)));
  }

  function start() {
    lastRun = Date.now();
    run();
    obs = new MutationObserver(schedule);
    obs.observe(ROOT, { childList: true, subtree: true });
    document.addEventListener("visibilitychange", schedule);
  }

  // ---------- arranque ----------

  const host = location.hostname;
  api.storage.local
    .get({ disabledSites: [], enabled: true, antiAdblock: true })
    .then((cfg) => {
      const { disabledSites, enabled } = cfg;
      antiAdblock = cfg.antiAdblock;
      if (!antiAdblock) ROOT.setAttribute("data-cbk-noab", "");
      disabled = !enabled || disabledSites.includes(host);
      if (disabled) {
        ROOT.setAttribute("data-cbk-off", "");
        return;
      }
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", start, { once: true });
      } else {
        start();
      }
    });

  api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "cbk-get-count" && IS_TOP) {
      sendResponse({ count: removed });
    }
  });
})();
