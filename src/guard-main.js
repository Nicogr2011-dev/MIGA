/* MIGA · (solo Chrome) bloqueo de «¿Permitir notificaciones?» en el mundo de la página.
 * guard.js pone data-miga-nonotif en <html> cuando el bloqueo está activo.
 * En Firefox esto lo hace guard.js directamente con exportFunction.
 */
(() => {
  const blocked = () => document.documentElement.hasAttribute("data-miga-nonotif");
  const N = window.Notification;
  if (N) {
    const desc = Object.getOwnPropertyDescriptor(N, "permission");
    const real = () => (desc && desc.get ? desc.get.call(N) : "default");
    const origReq = N.requestPermission;
    N.requestPermission = function (cb) {
      if (blocked() && real() === "default") {
        if (typeof cb === "function") cb("denied");
        return Promise.resolve("denied");
      }
      return origReq.apply(N, arguments);
    };
    if (desc && desc.get) {
      Object.defineProperty(N, "permission", {
        configurable: true,
        enumerable: true,
        get() {
          const p = real();
          return blocked() && p === "default" ? "denied" : p;
        },
      });
    }
  }
  const PM = window.PushManager && window.PushManager.prototype;
  if (PM && PM.subscribe) {
    const origSub = PM.subscribe;
    PM.subscribe = function () {
      if (blocked() && window.Notification && Notification.permission !== "granted") {
        return Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
      }
      return origSub.apply(this, arguments);
    };
  }
})();

/* MIGA · (solo Chrome) trucos de tricks.js en el mundo de la página, según los atributos de <html>:
 * data-miga-visible (pestaña siempre visible), data-miga-devtools (herramientas de desarrollador libres),
 * data-miga-fast (cuenta atrás detectada: temporizadores de ~1 s acelerados).
 */
(() => {
  const R = document.documentElement;
  const flag = (n) => R.hasAttribute(n);
  const DP = Document.prototype;
  const wrapGetter = (obj, prop, fn) => {
    const d = Object.getOwnPropertyDescriptor(obj, prop);
    if (!d || !d.get) return;
    Object.defineProperty(obj, prop, { configurable: true, enumerable: d.enumerable, get() { return fn(() => d.get.call(this)); } });
  };
  wrapGetter(DP, "hidden", (real) => (flag("data-miga-visible") ? false : real()));
  wrapGetter(DP, "visibilityState", (real) => (flag("data-miga-visible") ? "visible" : real()));
  wrapGetter(DP, "webkitHidden", (real) => (flag("data-miga-visible") ? false : real()));
  const hasFocus = DP.hasFocus;
  DP.hasFocus = function () { return flag("data-miga-visible") ? true : hasFocus.call(this); };

  for (const [prop, inner, extra] of [["outerWidth", "innerWidth", 16], ["outerHeight", "innerHeight", 90]]) {
    const d = Object.getOwnPropertyDescriptor(window, prop);
    if (!d || !d.get) continue;
    Object.defineProperty(window, prop, {
      configurable: true, enumerable: d.enumerable,
      get() { const v = d.get.call(window), i = window[inner]; return flag("data-miga-devtools") && v - i > extra + 100 ? i + extra : v; },
    });
  }
  const clear = console.clear;
  console.clear = function () { if (!flag("data-miga-devtools")) clear.call(console); };

  const SI = window.setInterval, CI = window.clearInterval, ST = window.setTimeout;
  const ticking = new Map();
  const isTick = (d) => d >= 800 && d <= 1200;
  window.setInterval = function (cb, delay, ...args) {
    const d = Number(delay) || 0;
    if (typeof cb !== "function" || !isTick(d)) return SI.call(window, cb, delay, ...args);
    const id = SI.call(window, cb, flag("data-miga-fast") ? 50 : d, ...args);
    ticking.set(id, { cb, args, real: id });
    return id;
  };
  window.clearInterval = function (id) {
    const t = ticking.get(id);
    ticking.delete(id);
    return CI.call(window, t ? t.real : id);
  };
  window.setTimeout = function (cb, delay, ...args) {
    return ST.call(window, cb, flag("data-miga-fast") && isTick(Number(delay) || 0) ? 50 : delay, ...args);
  };
  new MutationObserver(() => {
    if (!flag("data-miga-fast")) return;
    for (const t of ticking.values()) { CI.call(window, t.real); t.real = SI.call(window, t.cb, 50, ...t.args); }
  }).observe(R, { attributes: true, attributeFilter: ["data-miga-fast"] });
})();

/* MIGA · (solo Chrome) pestañas que se abren solas, con data-miga-popups en <html>.
 * Misma regla que extras.js: tras un clic, la web no puede abrir otra web en una ventana nueva
 * si no has pulsado un botón o un enlace, ni abrir varias, ni abrir otra cosa distinta del enlace.
 */
(() => {
  const R = document.documentElement;
  const enabled = () => R.hasAttribute("data-miga-popups");
  const base = (h) => h.replace(/^www\./, "").split(".").slice(-2).join(".");
  const host = location.hostname;
  const isHttp = (u) => u.protocol === "http:" || u.protocol === "https:";
  const CLICKABLE = "a[href], button, input, select, textarea, label, summary, [role=button], [role=link], [role=menuitem], [role=tab], [onclick]";
  let g = { t: -1e9, target: null, opened: 0 };
  for (const t of ["pointerdown", "mousedown", "touchstart"]) addEventListener(t, (e) => { if (e.isTrusted) g = { t: performance.now(), target: e.target, opened: 0 }; }, true);
  for (const t of ["mouseup", "pointerup", "click", "touchend", "auxclick"]) addEventListener(t, (e) => { if (e.isTrusted) { g.t = performance.now(); g.target = e.target; } }, true);
  const realLink = (a) => {
    const raw = (a.getAttribute("href") || "").trim();
    if (!raw || raw.startsWith("#") || /^javascript:/i.test(raw)) return null;
    try { const u = new URL(a.href); return isHttp(u) && u.href.split("#")[0] !== location.href.split("#")[0] ? u : null; } catch (_) { return null; }
  };
  // Ventanas de inicio de sesión, pago y permisos (Google, Apple, Microsoft, Facebook, PayPal…): nunca se bloquean.
  const AUTH_HOST = /^(accounts|login|logon|auth|oauth|id|sso|signin|secure|identity|connect)[.-]|(^|\.)(appleid\.apple\.com|login\.microsoftonline\.com|login\.live\.com|b2clogin\.com|auth0\.com|okta\.com|onelogin\.com|paypal\.com|stripe\.com|klarna\.com|redsys\.es|bizum\.es|clerk\.\w+|firebaseapp\.com|web\.app)$/i;
  const AUTH_PATH = /(^|[\/._-])(oauth2?|authori[sz]e|auth|login|log-?in|signin|sign-?in|sso|openid|connect|consent|dialog|checkout|pay|payment|share|sharer|intent)([\/._?=-]|$)/i;
  const isAuth = (u) => u.protocol === "about:" || u.protocol === "blob:" || AUTH_HOST.test(u.hostname) || AUTH_PATH.test(u.pathname);
  const shouldBlock = (raw) => {
    if (!enabled() || performance.now() - g.t > 1500) return false;
    let dest;
    try { dest = new URL(raw == null || raw === "" ? "about:blank" : String(raw), location.href); } catch (_) { return false; }
    if (isHttp(dest) && base(dest.hostname) === base(host)) return false;
    if (isAuth(dest)) return false;
    if (++g.opened > 1) return true;
    const t = g.target instanceof Element ? g.target : null;
    const clicked = t && t.closest(CLICKABLE);
    if (!clicked && !(t && getComputedStyle(t).cursor === "pointer")) return true;
    const link = clicked && clicked.tagName === "A" ? realLink(clicked) : null;
    return !!link && base(link.hostname) !== base(host) && base(link.hostname) !== base(dest.hostname);
  };
  const say = () => document.dispatchEvent(new Event("miga-popup-blocked"));
  const patched = new WeakSet();
  const patch = (win) => {
    if (!win || patched.has(win)) return;
    const open = win.open;
    patched.add(win);
    win.open = function (url, ...rest) { if (shouldBlock(url)) { say(); return null; } return open.call(win, url, ...rest); };
  };
  patch(window);
  const cw = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow");
  Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
    configurable: true, enumerable: cw.enumerable,
    get() { const w = cw.get.call(this); try { patch(w); } catch (_) {} return w; },
  });
  const away = (a) => { if (a.isConnected) return false; const u = realLink(a); return !!u && base(u.hostname) !== base(host) && shouldBlock(u.href); };
  const click = HTMLElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (away(this)) return say(); return click.call(this); };
  const dispatch = EventTarget.prototype.dispatchEvent;
  EventTarget.prototype.dispatchEvent = function (ev) {
    if (ev && ev.type === "click" && this instanceof HTMLAnchorElement && away(this)) { say(); return false; }
    return dispatch.call(this, ev);
  };
})();
