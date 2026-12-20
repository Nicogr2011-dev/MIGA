/* MIGA · Vídeos, imágenes, pestañas emergentes y campos (todo se apaga en el panel de control):
 * - Vídeos: < y > cambian la velocidad de cualquier vídeo, Alt+J / Alt+L saltan 10 s, Alt+P imagen
 *   dentro de imagen; las webs ya no pueden desactivar la imagen dentro de imagen.
 * - Imágenes: Alt + clic derecho abre la imagen original aunque la web la tape con una capa.
 * - Pestañas emergentes: las que se abren solas al hacer clic (anuncios de webs de descargas,
 *   fútbol…) se bloquean, igual que las capas invisibles que las provocan.
 * - Campos: el límite de caracteres se quita cuando te corta, y las contraseñas tienen botón 👁.
 * Se carga en document_start para adelantarse a los scripts de la web.
 */
(() => {
  "use strict";
  if (globalThis.__migaExtras) return;
  globalThis.__migaExtras = true;

  const api = globalThis.browser ?? globalThis.chrome;
  const ROOT = document.documentElement;
  const host = location.hostname;
  const IS_YT = /(^|\.)youtube\.com$/.test(host);

  // Hasta leer los ajustes se asume lo de fábrica.
  const on = { video: true, pip: true, images: true, popups: true, maxlen: true, eye: true };
  const syncFlags = () => ROOT.toggleAttribute("data-miga-popups", on.popups); // Chrome: guard-main.js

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

  const isEditable = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  const baseOf = (h) => h.replace(/^www\./, "").split(".").slice(-2).join(".");
  const sameSite = (a, b) => baseOf(a) === baseOf(b);

  // ======================= Vídeos =======================
  function visibleArea(el) {
    const r = el.getBoundingClientRect();
    return Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
  }
  function pickVideo() {
    const vids = [...document.querySelectorAll("video")].filter((v) => v.readyState > 0 || v.currentSrc);
    const playing = vids.filter((v) => !v.paused && !v.ended);
    const pool = playing.length ? playing : vids;
    let best = null, area = -1;
    for (const v of pool) {
      const a = visibleArea(v);
      if (a > area) { area = a; best = v; }
    }
    return best;
  }

  const wanted = new WeakMap(); // vídeo -> velocidad que has elegido (algunas webs la devuelven a 1×)
  const STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
  function stepRate(v, dir) {
    const cur = v.playbackRate;
    const next = dir > 0 ? STEPS.find((s) => s > cur + 0.01) ?? 4 : [...STEPS].reverse().find((s) => s < cur - 0.01) ?? 0.25;
    v.playbackRate = next;
    wanted.set(v, next);
    toast(`Velocidad: ${next}×`);
  }
  const unblockPip = (v) => { if (on.pip && v && v.hasAttribute("disablepictureinpicture")) v.removeAttribute("disablepictureinpicture"); };

  for (const t of ["loadedmetadata", "play"]) {
    document.addEventListener(t, (e) => {
      const v = e.target;
      if (!(v instanceof HTMLVideoElement)) return;
      unblockPip(v);
      const r = wanted.get(v);
      if (on.video && r && v.playbackRate !== r) v.playbackRate = r;
    }, true);
  }
  // Si la web vuelve a poner el atributo, se quita otra vez.
  new MutationObserver((muts) => { for (const m of muts) unblockPip(m.target); })
    .observe(ROOT, { attributes: true, subtree: true, attributeFilter: ["disablepictureinpicture"] });

  async function togglePip(v) {
    unblockPip(v);
    if (document.pictureInPictureEnabled && v.requestPictureInPicture) {
      try {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else await v.requestPictureInPicture();
      } catch (_) { toast("Esta web no deja usar imagen dentro de imagen"); }
    } else {
      // Firefox no deja abrirla desde una extensión: tiene su propio atajo y su botón sobre el vídeo.
      toast("Imagen dentro de imagen: Ctrl + Mayús + ] (o el botón que sale sobre el vídeo)");
    }
  }

  window.addEventListener("keydown", (e) => {
    if (!e.isTrusted || e.ctrlKey || e.metaKey || isEditable(e.composedPath()[0]) || isEditable(document.activeElement)) return;
    let act = null;
    if (on.video && !e.altKey && !IS_YT && (e.key === ">" || e.key === "<")) act = (v) => stepRate(v, e.key === ">" ? 1 : -1);
    else if (on.video && e.altKey && !e.shiftKey && (e.code === "KeyJ" || e.code === "KeyL")) {
      act = (v) => {
        const d = e.code === "KeyL" ? 10 : -10;
        v.currentTime = Math.max(0, Math.min(v.duration || Infinity, v.currentTime + d));
        toast(d > 0 ? "+10 s" : "−10 s");
      };
    } else if (on.pip && e.altKey && !e.shiftKey && e.code === "KeyP") act = togglePip;
    if (!act) return;
    const v = pickVideo();
    if (!v) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    act(v);
  }, true);

  // ======================= Imágenes protegidas: Alt + clic derecho =======================
  function bestSrc(img) {
    let best = img.currentSrc || img.src, bw = 0;
    for (const part of (img.srcset || "").split(",")) {
      const [url, size] = part.trim().split(/\s+/);
      const w = parseFloat(size) || 0;
      if (url && w > bw) { bw = w; best = new URL(url, location.href).href; }
    }
    return best;
  }
  function bgUrl(el) {
    const m = getComputedStyle(el).backgroundImage.match(/url\(["']?(.*?)["']?\)/);
    return m && !/^data:image\/svg/.test(m[1]) ? new URL(m[1], location.href).href : null;
  }
  function imageAt(x, y) {
    const inside = (el) => { const r = el.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && r.width > 20 && r.height > 20; };
    for (const el of document.elementsFromPoint(x, y)) {
      if (el.tagName === "IMG" && (el.currentSrc || el.src)) return bestSrc(el);
      const pic = el.tagName === "PICTURE" ? el.querySelector("img") : null;
      if (pic) return bestSrc(pic);
      if (el.tagName === "VIDEO" && el.poster) return el.poster;
      if (el !== document.body && el !== ROOT) { const u = bgUrl(el); if (u) return u; }
    }
    // Imágenes que no reciben el ratón (pointer-events: none) y no salen arriba.
    const hits = [...document.images].filter((i) => (i.currentSrc || i.src) && inside(i));
    if (hits.length) return bestSrc(hits.sort((a, b) => visibleArea(b) - visibleArea(a))[0]);
    return null;
  }
  window.addEventListener("contextmenu", (e) => {
    if (!on.images || !e.isTrusted || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const url = imageAt(e.clientX, e.clientY);
    if (!url) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!/^https?:/.test(url)) return toast("Esta imagen no se puede abrir aparte");
    api.runtime.sendMessage({ type: "miga-open-image", url });
    toast("Imagen abierta en otra pestaña");
  }, true);

  // ======================= Pestañas que se abren solas =======================
  // El último gesto de verdad (clic, toque…) y cuántas ventanas ha intentado abrir la web con él.
  let gesture = { t: -1e9, target: null, opened: 0 };
  for (const t of ["pointerdown", "mousedown", "touchstart"]) {
    window.addEventListener(t, (e) => { if (e.isTrusted) gesture = { t: performance.now(), target: e.target, opened: 0 }; }, true);
  }
  for (const t of ["mouseup", "pointerup", "click", "touchend", "auxclick"]) {
    window.addEventListener(t, (e) => { if (e.isTrusted) { gesture.t = performance.now(); gesture.target = e.target; } }, true);
  }
  const CLICKABLE = "a[href], button, input, select, textarea, label, summary, [role=button], [role=link], [role=menuitem], [role=tab], [onclick]";
  const isHttp = (u) => u.protocol === "http:" || u.protocol === "https:";
  function realLink(a) {
    const raw = (a.getAttribute("href") || "").trim();
    if (!raw || raw.startsWith("#") || /^javascript:/i.test(raw)) return null;
    try {
      const u = new URL(a.href);
      return isHttp(u) && u.href.split("#")[0] !== location.href.split("#")[0] ? u : null;
    } catch (_) { return null; }
  }
  // Ventanas de inicio de sesión, pago y permisos (Google, Apple, Microsoft, Facebook, PayPal…): nunca se bloquean.
  const AUTH_HOST = /^(accounts|login|logon|auth|oauth|id|sso|signin|secure|identity|connect)[.-]|(^|\.)(appleid\.apple\.com|login\.microsoftonline\.com|login\.live\.com|b2clogin\.com|auth0\.com|okta\.com|onelogin\.com|paypal\.com|stripe\.com|klarna\.com|redsys\.es|bizum\.es|clerk\.\w+|firebaseapp\.com|web\.app)$/i;
  const AUTH_PATH = /(^|[\/._-])(oauth2?|authori[sz]e|auth|login|log-?in|signin|sign-?in|sso|openid|connect|consent|dialog|checkout|pay|payment|share|sharer|intent)([\/._?=-]|$)/i;
  const isAuth = (u) => u.protocol === "about:" || u.protocol === "blob:" || AUTH_HOST.test(u.hostname) || AUTH_PATH.test(u.pathname);
  // ¿Es una ventana que la web abre a tu costa? (decisión común de window.open y de los enlaces).
  // Ante la duda, se deja abrir: es peor romper un inicio de sesión que dejar pasar un anuncio.
  function shouldBlock(rawUrl) {
    if (!on.popups) return false;
    if (performance.now() - gesture.t > 1500) return false; // sin clic: decide el bloqueador del navegador
    let dest;
    try { dest = new URL(rawUrl == null || rawUrl === "" ? "about:blank" : String(rawUrl), location.href); } catch (_) { return false; }
    if (isHttp(dest) && sameSite(dest.hostname, host)) return false; // abre algo de la propia web
    if (isAuth(dest)) return false; // inicio de sesión, pago, compartir…
    gesture.opened++;
    if (gesture.opened > 1) return true; // varias ventanas con un solo clic
    const t = gesture.target instanceof Element ? gesture.target : null;
    const clicked = t && t.closest(CLICKABLE);
    if (!clicked && !(t && getComputedStyle(t).cursor === "pointer")) return true; // clic en algo que no es un botón
    // Enlace a OTRA web que además abre un anuncio en otra pestaña (los enlaces de la propia web, como
    // «/auth/google», sí pueden abrir su ventana).
    const link = clicked && clicked.tagName === "A" ? realLink(clicked) : null;
    return !!link && !sameSite(link.hostname, host) && !sameSite(link.hostname, dest.hostname);
  }
  const blocked = () => toast("Pestaña emergente bloqueada");

  // Firefox: window.open y los clics falsos en enlaces se parchean en la página (en Chrome, guard-main.js).
  const w = window.wrappedJSObject;
  if (w && typeof exportFunction === "function") {
    try {
      const patched = new WeakSet();
      const patchWindow = (win) => {
        if (patched.has(win)) return;
        const origOpen = win.open;
        if (!origOpen) return;
        patched.add(win);
        exportFunction(function (url, target, features) {
          if (shouldBlock(url)) { blocked(); return null; }
          return origOpen.call(win, url, target, features);
        }, win, { defineAs: "open" });
      };
      patchWindow(w);
      // Truco habitual: pedir window.open a un iframe recién creado, que aún no tiene el parche.
      const IP = w.HTMLIFrameElement.prototype;
      const cw = Object.getOwnPropertyDescriptor(IP, "contentWindow");
      if (cw && cw.get) {
        Object.defineProperty(IP, "contentWindow", {
          configurable: true, enumerable: cw.enumerable,
          get: exportFunction(function () {
            const win = cw.get.call(this);
            try { if (win && on.popups) patchWindow(win); } catch (_) {}
            return win;
          }, w),
        });
      }
      // Enlaces creados al vuelo y «clicados» por la web sin estar en la página.
      const opensElsewhere = (a) => {
        if (!a || a.isConnected) return false; // los que están en la página los vigila el clic de abajo
        const u = realLink(a);
        return !!u && !sameSite(u.hostname, host) && shouldBlock(u.href);
      };
      const AP = w.HTMLAnchorElement.prototype;
      const origClick = w.HTMLElement.prototype.click;
      exportFunction(function () {
        if (opensElsewhere(this)) return blocked();
        return origClick.call(this);
      }, AP, { defineAs: "click" });
      const ETP = w.EventTarget.prototype;
      const origDispatch = ETP.dispatchEvent;
      exportFunction(function (ev) {
        try { if (ev && ev.type === "click" && this.tagName === "A" && opensElsewhere(this)) { blocked(); return false; } } catch (_) {}
        return origDispatch.call(this, ev);
      }, ETP, { defineAs: "dispatchEvent" });
    } catch (_) {}
  }
  // Chrome: guard-main.js avisa cuando bloquea algo.
  document.addEventListener("miga-popup-blocked", blocked);

  // Clics que no ha hecho nadie sobre enlaces de la página, y capas invisibles que tapan el contenido.
  window.addEventListener("click", (e) => {
    if (!on.popups) return;
    const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
    if (!a) return;
    const u = realLink(a);
    if (!u || sameSite(u.hostname, host)) return;
    if (!e.isTrusted) {
      if (a.target && a.target !== "_self" && shouldBlock(u.href)) { e.preventDefault(); e.stopImmediatePropagation(); blocked(); }
      return;
    }
    // Capa: enlace a otra web, grande, sin texto ni imágenes (está ahí solo para robar el clic).
    const r = a.getBoundingClientRect();
    const big = r.width * r.height > innerWidth * innerHeight * 0.3;
    const empty = !(a.innerText || "").trim() && !a.querySelector("img, video, svg, canvas, picture");
    if (big && empty) {
      e.preventDefault();
      e.stopImmediatePropagation();
      a.style.setProperty("display", "none", "important");
      toast("Capa de anuncio quitada: vuelve a hacer clic");
    }
  }, true);

  // ======================= Límite de caracteres =======================
  const LIMITED = /^(text|search|url|tel|email|password)$/;
  function freeLimit(el, extra) {
    if (!on.maxlen || !el || el.readOnly) return;
    const isField = el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && LIMITED.test(el.type));
    const max = isField ? el.maxLength : -1;
    if (max <= 8) return; // códigos, PIN, CVV, cajitas de un dígito: ahí el límite es de verdad
    const sel = Math.abs((el.selectionEnd ?? 0) - (el.selectionStart ?? 0));
    if (el.value.length - sel + extra <= max) return;
    el.setAttribute("data-miga-maxlength", String(max));
    el.removeAttribute("maxlength");
    toast(`Límite de ${max} caracteres quitado`);
  }
  window.addEventListener("keydown", (e) => {
    if (e.isTrusted && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1 && !e.isComposing) freeLimit(e.target, 1);
  }, true);
  window.addEventListener("paste", (e) => {
    if (e.isTrusted) freeLimit(e.target, (e.clipboardData?.getData("text") || "").length);
  }, true);

  // ======================= Ver la contraseña =======================
  const TOGGLE = /mostrar|ocultar|show|hide|\bver\b|reveal|eye|ojo|visib|toggle/i;
  function hasOwnToggle(input) {
    let box = input.parentElement;
    for (let i = 0; i < 2 && box && box !== document.body && box !== ROOT; i++, box = box.parentElement) {
      for (const b of box.querySelectorAll("button, [role=button], span, i, a")) {
        if (b === input || b.contains(input)) continue;
        const label = [b.getAttribute("aria-label"), b.title, b.className?.baseVal ?? b.className, b.innerText, b.getAttribute("data-testid")].join(" ");
        if (TOGGLE.test(label)) return true;
      }
    }
    return false;
  }
  const EYE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 5.1A9.8 9.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  let eye = null; // { host, btn, input, raf }
  function placeEye() {
    if (!eye) return;
    const r = eye.input.getBoundingClientRect();
    if (!eye.input.isConnected || r.width === 0) return hideEye();
    eye.host.style.left = `${r.right - 32}px`;
    eye.host.style.top = `${r.top + (r.height - 28) / 2}px`;
    eye.raf = requestAnimationFrame(placeEye);
  }
  function hideEye() {
    if (!eye) return;
    cancelAnimationFrame(eye.raf);
    eye.host.remove();
    eye = null;
  }
  function showEye(input) {
    hideEye();
    const h = document.createElement("div");
    h.setAttribute("data-miga-eye", "");
    h.style.cssText = "all:initial;position:fixed;z-index:2147483647;width:28px;height:28px";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.title = "Mostrar u ocultar la contraseña (MIGA)";
    btn.style.cssText = "all:initial;cursor:pointer;width:28px;height:28px;display:flex;align-items:center;justify-content:center;color:#52525b;background:rgba(255,255,255,.92);border-radius:8px;box-shadow:0 1px 3px rgba(0,0,0,.18)";
    const paint = () => { btn.innerHTML = input.type === "password" ? EYE : EYE_OFF; };
    paint();
    btn.addEventListener("mousedown", (e) => e.preventDefault()); // que el campo no pierda el foco
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      input.toggleAttribute("data-miga-revealed", show);
      paint();
    });
    h.attachShadow({ mode: "open" }).appendChild(btn);
    ROOT.appendChild(h);
    eye = { host: h, btn, input, raf: 0 };
    placeEye();
  }
  function maybeEye(t) {
    if (!on.eye || !(t instanceof HTMLInputElement) || (eye && eye.input === t)) return;
    if (t.type !== "password" && !t.hasAttribute("data-miga-revealed")) return;
    if (!t.hasAttribute("data-miga-revealed") && hasOwnToggle(t)) return;
    showEye(t);
  }
  window.addEventListener("focusin", (e) => maybeEye(e.target), true);
  window.addEventListener("click", (e) => { if (e.isTrusted) maybeEye(e.target); }, true);
  window.addEventListener("focusout", (e) => {
    if (eye && e.target === eye.input) setTimeout(() => { if (eye && document.activeElement !== eye.input) hideEye(); }, 150);
  }, true);
  // Al enviar, vuelven a ser contraseñas (para que el navegador ofrezca guardarlas).
  window.addEventListener("submit", () => {
    for (const el of document.querySelectorAll("input[data-miga-revealed]")) { el.type = "password"; el.removeAttribute("data-miga-revealed"); }
  }, true);

  // ======================= Ajustes =======================
  function apply(cfg) {
    const off = cfg.disabledSites.includes(host);
    on.video = !off && cfg.videoKeys;
    on.pip = !off && cfg.pipFree;
    on.images = !off && cfg.saveImages;
    on.popups = !off && cfg.blockPopups;
    on.maxlen = !off && cfg.noMaxLength;
    on.eye = !off && cfg.showPassword;
    if (!on.eye) hideEye();
    syncFlags();
    if (on.pip) document.querySelectorAll("video[disablepictureinpicture]").forEach(unblockPip);
  }
  syncFlags();
  globalThis.MIGA.get().then(apply);
  api.storage.onChanged.addListener((_c, area) => { if (area === "local") globalThis.MIGA.get().then(apply); });
})();
