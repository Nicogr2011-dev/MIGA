/* MIGA · Copiar y pegar libre.
 * Solo actúa en las webs que actives desde el popup, porque algunas apps web
 * (editores, mapas, hojas de cálculo) usan estos eventos para cosas legítimas.
 *
 * Cómo funciona: el script se ejecuta antes que la web, así que su escucha en
 * fase de captura en `window` es la primera de todas. Al cortar la propagación,
 * los bloqueos de la web nunca llegan a ejecutarse y el navegador hace lo normal.
 */
(() => {
  "use strict";
  const { api } = globalThis.MIGA;
  const host = location.hostname;
  let active = false;

  const EVENTS = ["copy", "cut", "paste", "contextmenu", "selectstart", "dragstart"];

  // Las escuchas se registran YA (antes que la web) y solo actúan si la web está activada.
  const shield = (e) => {
    if (active) e.stopImmediatePropagation();
  };

  // Ctrl/Cmd + C, V, X, A: algunas webs los bloquean en keydown.
  const keyShield = (e) => {
    if (active && (e.ctrlKey || e.metaKey) && !e.altKey && /^[cvxa]$/i.test(e.key)) {
      e.stopImmediatePropagation();
    }
  };

  function activate() {
    if (active) return;
    active = true;

    const style = document.createElement("style");
    style.id = "miga-copyfree";
    style.textContent = `
      *, *::before, *::after {
        -webkit-user-select: text !important;
        user-select: text !important;
      }
      ::selection { background: #3b82f6 !important; color: #fff !important; }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  for (const ev of EVENTS) window.addEventListener(ev, shield, true);
  window.addEventListener("keydown", keyShield, true);

  globalThis.MIGA.get().then((cfg) => {
    if (cfg.copyFreeSites.includes(host)) activate();
  });

  // Activarlo desde el popup funciona al momento; desactivarlo pide recargar.
  api.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.copyFreeSites?.newValue?.includes(host)) activate();
  });
})();
