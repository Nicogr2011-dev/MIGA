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
