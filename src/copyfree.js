/* MIGA · Copiar y pegar libre.
 *
 * Modo automático (todas las webs): desbloquea seleccionar, copiar, clic derecho
 * y pegar en campos de formulario, pero solo sobre el contenido para leer. En
 * zonas de «app» (editores, hojas de cálculo, lienzos, listas de Gmail o Drive…)
 * no se toca nada, porque ahí la web usa esos eventos para cosas legítimas.
 *
 * Modo forzado (webs que actives con el botón 📋 del icono): lo desbloquea todo,
 * también arrastrar y los atajos de teclado, esté donde esté el cursor.
 *
 * Cómo funciona: el script se ejecuta antes que la web, así que su escucha en
 * fase de captura en `window` es la primera de todas. Al cortar la propagación,
 * los bloqueos de la web nunca llegan a ejecutarse y el navegador hace lo normal.
 */
(() => {
  "use strict";
  const { api } = globalThis.MIGA;
  const host = location.hostname;
  let auto = false; // modo automático
  let forced = false; // web activada a mano
  let styled = false;

  const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]';
  // Zonas de app: ahí la web tiene sus propios menús, copiar, arrastrar…
  const APP_ZONE =
    'canvas, svg, video, audio, iframe, [draggable="true"], ' +
    "[role=application], [role=grid], [role=treegrid], [role=tree], [role=row], [role=gridcell], " +
    "[role=menu], [role=menubar], [role=listbox], [role=toolbar], [role=tablist], [role=slider], " +
    ".monaco-editor, .CodeMirror, .cm-editor, .ace_editor, .ProseMirror, .ql-editor, .kix-appview-editor";

  function isEditable(el) {
    return !!(el && el.closest && el.closest(EDITABLE));
  }

  // ¿El evento cae sobre contenido para leer (texto, imágenes, enlaces)?
  function onReadableContent(target) {
    if (document.designMode === "on") return false;
    const el = target instanceof Element ? target : target?.parentElement;
    if (!el || el === document.documentElement) return true;
    if (isEditable(el)) return false;
    return !el.closest(APP_ZONE);
  }

  // Pulsar sobre texto normal (no enlaces ni botones): ahí es donde se empieza a seleccionar.
  function onPlainText(target) {
    const el = target instanceof Element ? target : target?.parentElement;
    return onReadableContent(target) && !(el && el.closest("a, button, label, summary, [role=button], [role=link], [onclick]"));
  }

  // Webs que impiden seleccionar cancelando el clic del ratón (document.onmousedown = () => false).
  // En modo forzado se corta siempre sobre texto; en automático, en cuanto se ve que la web lo hace.
  let blocksMouse = false;
  let antiCopy = false; // la web bloquea copiar/seleccionar a propósito

  // Clic derecho cancelado sin que aparezca ningún menú propio debajo del ratón: es un bloqueo.
  // Se mira qué hay bajo el ratón antes de que actúe la web (captura) y 300 ms después.
  let ctxBefore = null;
  window.addEventListener("contextmenu", (e) => {
    ctxBefore = document.elementFromPoint(e.clientX + 4, e.clientY + 4);
  }, true);
  window.addEventListener("contextmenu", (e) => {
    if (!auto || antiCopy || !e.isTrusted || !e.defaultPrevented || !onReadableContent(e.target)) return;
    const x = e.clientX + 4, y = e.clientY + 4;
    const before = ctxBefore;
    setTimeout(() => { if (document.elementFromPoint(x, y) === before) antiCopy = true; }, 300);
  }, false);
  window.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || !onPlainText(e.target)) return;
    if (forced || (auto && blocksMouse)) e.stopImmediatePropagation();
  }, true);
  window.addEventListener("mousedown", (e) => {
    // Escucha de burbuja en window: es la última, así que aquí ya se sabe si la web canceló el clic.
    if (auto && !blocksMouse && e.isTrusted && e.button === 0 && e.defaultPrevented && onPlainText(e.target)) blocksMouse = antiCopy = true;
  }, false);

  const shield = (e) => {
    if (forced) return e.stopImmediatePropagation();
    if (!auto) return;
    if (e.type === "paste") {
      // Campos que no dejan pegar («repite tu correo», contraseñas…). Solo <input>:
      // los editores grandes (textarea, contenteditable) necesitan su propio pegado.
      const t = e.target;
      if (t instanceof HTMLInputElement && !t.readOnly) e.stopImmediatePropagation();
      return;
    }
    if (e.type === "dragstart") return; // arrastrar solo en modo forzado: muchas apps lo usan
    // Clic derecho: muchas webs (Discord, YouTube…) ponen su propio menú. Solo se desbloquea
    // en las webs que se ve que lo bloquean sin más (ver abajo).
    if (e.type === "contextmenu" && !antiCopy) return;
    if (onReadableContent(e.target)) e.stopImmediatePropagation();
  };

  // Ctrl/Cmd + C (y en modo forzado también V, X, A): algunas webs los bloquean en keydown.
  const keyShield = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (forced && /^[cvxa]$/i.test(e.key)) return e.stopImmediatePropagation();
    if (auto && /^c$/i.test(e.key) && onReadableContent(e.target) && String(getSelection() || "").length > 0) {
      e.stopImmediatePropagation();
    }
  };

  for (const ev of ["copy", "cut", "paste", "contextmenu", "selectstart", "dragstart"]) {
    window.addEventListener(ev, shield, true);
  }
  window.addEventListener("keydown", keyShield, true);

  function addStyle(css) {
    const style = document.createElement("style");
    style.className = "miga-copyfree";
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  // Selectores con mucho peso (los #id de :not) para ganar a los «body * { user-select: none !important }» de la web.
  const HEAVY = ":not(#miga-a):not(#miga-b)";
  const SELECTABLE = `
    -webkit-user-select: text !important;
    user-select: text !important;
  `;

  function forceSelectable() {
    if (styled) return;
    styled = true;
    addStyle(`html${HEAVY} *${HEAVY}, html${HEAVY} *${HEAVY}::before, html${HEAVY} *${HEAVY}::after, body${HEAVY} { ${SELECTABLE} } ::selection { background: #3b82f6 !important; color: #fff !important; }`);
  }

  // Modo automático: solo si la web ha quitado la selección al texto de verdad.
  function autoSelectable() {
    if (styled || forced || !document.body) return;
    const blocked = (el) => el && getComputedStyle(el).userSelect === "none";
    let texts = [...document.querySelectorAll("p, article, main, h1, h2, h3, li, td, blockquote, pre")]
      .filter((el) => (el.textContent || "").trim().length > 20 && !el.closest(APP_ZONE) && !isEditable(el))
      .slice(0, 60);
    const none = texts.filter(blocked).length;
    if (blocked(document.body) || blocked(document.documentElement) || (texts.length >= 3 && none / texts.length >= 0.5)) {
      styled = true;
      antiCopy = blocksMouse = true; // quien quita la selección suele bloquear también el ratón
      addStyle(
        `body${HEAVY}, body${HEAVY} :not(button):not([role=button]):not(${APP_ZONE.replace(/, /g, "):not(")}) { ${SELECTABLE} }` +
          ` ::selection { background: #3b82f6 !important; color: #fff !important; }`
      );
    }
  }

  function apply(cfg) {
    forced = cfg.copyFreeSites.includes(host);
    auto = cfg.copyFreeAuto && !cfg.disabledSites.includes(host);
    if (forced) forceSelectable();
    else if (auto) {
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", autoSelectable, { once: true });
      else autoSelectable();
      setTimeout(autoSelectable, 2500); // webs que cargan el texto tarde
    }
  }

  globalThis.MIGA.get().then(apply);

  // Activarlo desde el popup funciona al momento; desactivarlo pide recargar.
  api.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.copyFreeSites || changes.copyFreeAuto || changes.disabledSites)) {
      globalThis.MIGA.get().then(apply);
    }
  });
})();
