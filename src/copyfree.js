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

  // Campos de formulario de una línea (nombre, apellidos, correo, contraseña…).
  function isPlainInput(t) {
    return t instanceof HTMLInputElement && !t.readOnly && !t.disabled &&
      /^(text|email|search|tel|url|password|number)$/.test(t.type || "text");
  }

  // Si tras pegar el texto no está en el campo (la web lo borró o canceló), se escribe
  // como si se tecleara: así la web (React, Angular…) se entera del valor nuevo.
  function ensurePasted(t, text) {
    if (!text) return;
    setTimeout(() => {
      if (document.activeElement === t && !t.value.includes(text)) document.execCommand("insertText", false, text);
    }, 0);
  }

  const shield = (e) => {
    if (e.type === "drop") {
      // Soltar texto solo en campos de formulario: en el resto hay zonas de subir archivos, etc.
      if ((auto || forced) && isPlainInput(e.target)) e.stopImmediatePropagation();
      return;
    }
    if (forced) {
      e.stopImmediatePropagation();
      if (e.type === "paste" && isPlainInput(e.target)) ensurePasted(e.target, e.clipboardData && e.clipboardData.getData("text/plain"));
      return;
    }
    if (!auto) return;
    if (e.type === "paste") {
      // Campos que no dejan pegar («repite tu correo», contraseñas…). Solo <input>:
      // los editores grandes (textarea, contenteditable) necesitan su propio pegado.
      const t = e.target;
      if (isPlainInput(t)) {
        e.stopImmediatePropagation();
        ensurePasted(t, e.clipboardData && e.clipboardData.getData("text/plain"));
      }
      return;
    }
    if (isPlainInput(e.target) && (e.type === "contextmenu" || e.type === "copy" || e.type === "cut")) {
      return e.stopImmediatePropagation(); // arrastrar, clic derecho y copiar en campos del formulario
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
    if (auto && /^[cvxa]$/i.test(e.key) && isPlainInput(e.target)) return e.stopImmediatePropagation();
    if (auto && /^c$/i.test(e.key) && onReadableContent(e.target) && String(getSelection() || "").length > 0) {
      e.stopImmediatePropagation();
    }
  };

  for (const ev of ["copy", "cut", "paste", "contextmenu", "selectstart", "dragstart", "drop"]) {
    window.addEventListener(ev, shield, true);
  }
  // «beforeinput» de pegar o soltar: algunas webs lo cancelan para que no entre el texto.
  window.addEventListener("beforeinput", (e) => {
    if ((auto || forced) && isPlainInput(e.target) && /FromPaste|FromDrop/.test(e.inputType)) e.stopImmediatePropagation();
  }, true);
  window.addEventListener("keydown", keyShield, true);

  // ---------- Alt + clic: copiar el texto de cualquier cosa ----------
  // Etiquetas y pistas de los campos («Primer apellido»), botones, menús… cosas que no se pueden seleccionar.

  function labelOf(input) {
    const byId = (input.getAttribute("aria-labelledby") || "").split(/\s+/).map((id) => document.getElementById(id)?.innerText || "").join(" ").trim();
    return (input.labels && input.labels[0]?.innerText?.trim()) || byId || input.getAttribute("aria-label") || input.placeholder || input.title || "";
  }

  function textAt(el) {
    if (!(el instanceof Element)) return "";
    if (el.matches("input, textarea, select")) return labelOf(el);
    if (el.matches("img")) return el.alt || el.title || "";
    for (let cur = el; cur && cur !== document.body; cur = cur.parentElement) {
      const t = (cur.innerText || "").trim() || cur.getAttribute("aria-label") || cur.title || "";
      if (t) return t.length > 2000 ? "" : t;
      const field = cur.querySelector && cur.querySelector("input, textarea, select");
      if (field) return labelOf(field);
    }
    return "";
  }

  function toast(msg) {
    const host = document.createElement("div");
    host.style.cssText = "all:initial;position:fixed;z-index:2147483647;left:50%;bottom:28px;transform:translateX(-50%)";
    const box = document.createElement("div");
    box.style.cssText = "display:flex;align-items:center;gap:9px;font:500 13px/1.3 system-ui,-apple-system,'Segoe UI',sans-serif;color:#fff;background:rgba(24,24,27,.86);-webkit-backdrop-filter:blur(14px) saturate(1.4);backdrop-filter:blur(14px) saturate(1.4);padding:9px 16px 9px 11px;border-radius:999px;box-shadow:0 12px 32px -10px rgba(0,0,0,.45),inset 0 0 0 1px rgba(255,255,255,.08);max-width:70vw";
    const dot = document.createElement("span");
    dot.style.cssText = "flex:none;width:9px;height:9px;border-radius:50%;background:linear-gradient(135deg,#7c6cff,#b44dff);box-shadow:0 0 0 3px rgba(124,108,255,.25)";
    const text = document.createElement("span");
    text.style.cssText = "white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
    text.textContent = msg;
    box.append(dot, text);
    host.attachShadow({ mode: "open" }).appendChild(box);
    (document.documentElement || document.body).appendChild(host);
    const ease = { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" };
    box.animate?.([{ opacity: 0, transform: "translateY(10px) scale(.97)" }, { opacity: 1, transform: "none" }], ease);
    setTimeout(() => {
      const out = box.animate?.([{ opacity: 1 }, { opacity: 0, transform: "translateY(6px)" }], ease);
      out ? (out.onfinish = () => host.remove()) : host.remove();
    }, 1700);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;left:-9999px;top:0";
      document.documentElement.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
  }

  const isAltClick = (e) => e.isTrusted && e.button === 0 && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (auto || forced);
  window.addEventListener("mousedown", (e) => {
    if (isAltClick(e)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  window.addEventListener("click", (e) => {
    if (!isAltClick(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const text = textAt(e.target).replace(/\s+\n/g, "\n").trim();
    if (!text) return;
    copyText(text).then(() => toast("Copiado: " + text.split("\n")[0].slice(0, 80)));
  }, true);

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
