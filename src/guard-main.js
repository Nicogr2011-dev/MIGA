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
