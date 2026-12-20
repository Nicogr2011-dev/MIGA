/* MIGA · Muros de «regístrate para seguir» y de «no uses el modo incógnito».
 * Busca ventanas superpuestas que tapan la página pidiendo cuenta o que salgas
 * del modo privado, las oculta junto a su fondo oscuro y devuelve el scroll y
 * la nitidez al contenido que había debajo. También quita las barras fijas de
 * «regístrate» / «abre la app» pegadas al borde de la pantalla.
 * Si el usuario acaba de pulsar algo (p. ej. «Iniciar sesión»), la ventana que
 * aparece se respeta: es suya, no un muro.
 */
(() => {
  "use strict";
  if (window !== window.top) return;
  const api = globalThis.browser ?? globalThis.chrome;
  const ROOT = document.documentElement;

  const LOGIN_TEXT = new RegExp(
    [
      "reg[ií]str(ate|arte|ese)",
      "inicia(r)? sesi[oó]n",
      "crea(r)? (una |tu )?cuenta",
      "[uú]nete",
      "sign ?up",
      "sign ?in",
      "log ?in",
      "create (an |a free |your )?account",
      "join (now|free|for free|today)",
      "open (in |the )?app",
      "(get|use|descarga|abre|abrir en) (the |la )?app",
      "anmelden|registrieren",
      "connecte[zr]|inscri(vez|re)",
    ].join("|"),
    "i"
  );

  // Frases de «para seguir…»: distinguen un muro de una simple barra con «Iniciar sesión».
  const CONTINUE_TEXT = new RegExp(
    [
      "(to|and) (continue|keep) (reading|watching|browsing|viewing|scrolling|exploring|using)",
      "para (seguir|continuar) (leyendo|viendo|navegando|explorando|usando)",
      "(see|view|read|explore) (more|the rest|all|everything)",
      "ver (m[aá]s|todo|el resto)",
      "seguir (leyendo|viendo)",
      "unlock|desbloquea",
      "weiterlesen|continuer (à|a) lire",
    ].join("|"),
    "i"
  );

  // Barras de «abre la app»: las únicas que se quitan también arriba (arriba suele estar la cabecera de la web).
  const APP_TEXT = /open (in |the )?app|(get|use|download|descarga|abre|abrir en|usar|ver en) (the |la )?app|app (öffnen|herunterladen)|ouvrir (dans )?l'app/i;

  const INCOGNITO_TEXT = new RegExp(
    [
      "modo inc[oó]gnito",
      "navegaci[oó]n privada",
      "ventana (de navegaci[oó]n )?privada",
      "private (browsing|mode|window)",
      "incognito( mode| window)?",
      "privates? (surfen|fenster|modus)",
      "navigation priv[ée]e",
      "navigazione (in incognito|privata)",
    ].join("|"),
    "i"
  );

  // Páginas que son de cuenta de verdad: ahí no se toca nada.
  const ACCOUNT_PAGE = /(^|[\/._-])(log-?in|sign-?in|sign-?up|signup|register|registro|account|cuenta|auth|oauth|sso)([\/._?-]|$)/i;
  const ACCOUNT_HOST = /^(accounts|login|auth|signin|id|sso)\./i;

  let cfg = null;
  let removed = 0;
  let lastGesture = 0;
  const handled = new WeakSet();
  const respected = new WeakSet();

  // «Lo ha abierto el usuario»: pulsar algo de cuenta («Iniciar sesión», «Entrar», «Mi cuenta», el icono
  // del perfil…). Hacer scroll no cuenta: Facebook e Instagram sacan su muro justo al bajar.
  // Una vez abierto por el usuario, se deja en paz todo lo de cuenta durante un rato (pasos 2, 3… del login).
  const ACCOUNT_BUTTON = /log.?in|sign.?(in|up)|registr|iniciar|inicia |entrar|acceder|acceso|identif|cuenta|account|perfil|profile|user|usuario|avatar|suscri|subscri|join|únete|unete|crear/i;
  let userLoginUntil = 0;
  function noteGesture(e) {
    if (!e.isTrusted) return;
    if (e.type === "keydown" && e.key !== "Enter") return;
    const t = e.target instanceof Element ? e.target.closest("a, button, [role=button], [role=link], [role=menuitem], input[type=submit], summary") : null;
    if (!t) return;
    lastGesture = Date.now(); // cualquier botón o enlace que pulses: lo que salga justo después es tuyo
    const label = [t.innerText || t.value || "", t.getAttribute("aria-label"), t.title, t.getAttribute("href"),
      t.getAttribute("data-testid"), t.id, t.className?.baseVal ?? t.className].join(" ");
    if (LOGIN_TEXT.test(label) || ACCOUNT_BUTTON.test(label)) {
      userLoginUntil = Date.now() + 120000;
    }
  }
  for (const t of ["pointerdown", "keydown"]) window.addEventListener(t, noteGesture, true);
  // Escribir en un campo también: si estás rellenando un formulario de acceso, es tuyo.
  window.addEventListener("input", (e) => { if (e.isTrusted) userLoginUntil = Math.max(userLoginUntil, Date.now() + 120000); }, true);

  function report() {
    try {
      api.runtime.sendMessage({ type: "cbk-count", src: "walls", count: removed }).catch(() => {});
    } catch (_) {}
  }

  function hide(el) {
    handled.add(el);
    el.style.setProperty("display", "none", "important");
    el.setAttribute("data-miga-wall", "");
  }

  function isOverlay(s) {
    const z = parseInt(s.zIndex, 10) || 0;
    return s.position === "fixed" || s.position === "sticky" || (s.position === "absolute" && z >= 100);
  }

  // Ventanas candidatas: superpuestas, visibles, de tamaño razonable y con poco texto.
  function candidates() {
    const out = [];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    for (const el of document.body.querySelectorAll("div, section, aside, dialog, form")) {
      if (handled.has(el) || respected.has(el)) continue;
      const s = getComputedStyle(el);
      const modal = el.getAttribute("role") === "dialog" || el.getAttribute("aria-modal") === "true" || el.tagName === "DIALOG";
      if ((!modal && !isOverlay(s)) || s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 220 || r.height < 40) continue;
      if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
      if (el.matches("header, nav, [role=navigation], [role=banner], [role=menu], [role=listbox]")) continue;
      const text = (el.innerText || "").trim();
      if (text.length < 10 || text.length > 1500) continue;
      if (el.querySelectorAll("a[href]").length > 8) continue; // un menú o un pie de página, no un aviso
      out.push({ el, s, r, text });
    }
    return out;
  }

  // Barras y pestañas pegadas al borde de la pantalla («Inicia sesión en Instagram», «No te pierdas lo que
  // está pasando», «Abrir en la app»…). Abajo basta con que pidan cuenta o app; arriba solo si es de app.
  function isNagBar(c) {
    if (c.s.position !== "fixed" && c.s.position !== "sticky") return false;
    const vh = window.innerHeight;
    if (c.r.height > vh * 0.45 || c.text.length > 600) return false;
    if (c.r.bottom >= vh - 12 && c.r.top > vh * 0.4) return true;
    return c.r.top <= 12 && c.r.height <= 160 && APP_TEXT.test(c.text);
  }

  // ¿Es un muro? Pide cuenta y además dice «para seguir…», o es una ventana grande que tapa la página.
  function isLoginWall(c) {
    if (isNagBar(c)) return true;
    if (c.r.height < 60) return false;
    if (CONTINUE_TEXT.test(c.text)) return true;
    const area = (c.r.width * c.r.height) / (window.innerWidth * window.innerHeight);
    if (area >= 0.3) return true;
    const modal = c.el.getAttribute("aria-modal") === "true" || c.el.getAttribute("role") === "dialog" || c.el.tagName === "DIALOG";
    return modal && area >= 0.1;
  }

  function cleanupAround(el) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Fondos oscuros vacíos que tapan la página.
    for (const d of document.body.querySelectorAll("div")) {
      if (handled.has(d)) continue;
      const s = getComputedStyle(d);
      if (s.position !== "fixed" || s.display === "none") continue;
      const r = d.getBoundingClientRect();
      if (r.width < vw * 0.9 || r.height < vh * 0.9) continue;
      if ((d.innerText || "").trim().length === 0 && s.backgroundColor !== "rgba(0, 0, 0, 0)") hide(d);
    }
    // Scroll.
    for (const n of [ROOT, document.body]) {
      const s = getComputedStyle(n);
      if (s.overflow === "hidden" || s.overflowY === "hidden") {
        n.style.setProperty("overflow", "auto", "important");
        n.style.setProperty("overflow-y", "auto", "important");
      }
      if (n === document.body && s.position === "fixed") n.style.setProperty("position", "static", "important");
    }
    // Contenido difuminado o bloqueado (Quora, Pinterest…).
    let checked = 0;
    for (const n of document.body.querySelectorAll("*")) {
      if (++checked > 4000) break;
      if (n === el || el.contains(n)) continue;
      const s = getComputedStyle(n);
      if (s.filter && s.filter.includes("blur")) n.style.setProperty("filter", "none", "important");
      if (s.pointerEvents === "none" && n.parentElement === document.body) n.style.setProperty("pointer-events", "auto", "important");
      if (s.maskImage && s.maskImage !== "none") n.style.setProperty("mask-image", "none", "important");
    }
  }

  function scan() {
    if (!document.body) return;
    if (Date.now() < userLoginUntil) return; // estás iniciando sesión tú
    const recentGesture = Date.now() - lastGesture < 6000;
    let hit = null;
    for (const c of candidates()) {
      const incognito = cfg.incognitoWalls && INCOGNITO_TEXT.test(c.text);
      const login = cfg.loginWalls && LOGIN_TEXT.test(c.text) && !accountPage;
      if (!incognito && !login) continue;
      if (login && !incognito && recentGesture) {
        respected.add(c.el); // lo ha abierto el usuario
        continue;
      }
      if (!incognito && !isLoginWall(c)) continue;
      // Nunca una ventana en la que estás escribiendo.
      if (c.el.contains(document.activeElement) && document.activeElement !== document.body) { respected.add(c.el); continue; }
      // Quedarse con el contenedor más externo que también encaja.
      if (hit && hit.contains(c.el)) continue;
      // Subir por las envolturas que no añaden nada (ahí suele estar el fondo oscuro del muro).
      let target = c.el;
      for (let p = target.parentElement; p && p !== document.body && (p.innerText || "").trim() === c.text; p = p.parentElement) target = p;
      hide(target);
      removed++;
      hit = target;
    }
    if (hit) {
      cleanupAround(hit);
      report();
    }
  }

  // Como mucho un repaso cada 1,5 s, y nunca con la pestaña en segundo plano.
  let pending = null, lastScan = 0;
  const schedule = () => {
    if (pending || document.hidden) return;
    const wait = Math.max(400, 1500 - (Date.now() - lastScan));
    pending = setTimeout(() => { pending = null; lastScan = Date.now(); scan(); }, wait);
  };

  const accountPage = ACCOUNT_PAGE.test(location.pathname) || ACCOUNT_HOST.test(location.hostname);

  globalThis.MIGA.get().then((c) => {
    cfg = c;
    if ((!cfg.loginWalls && !cfg.incognitoWalls) || cfg.disabledSites.includes(location.hostname)) return;
    scan();
    new MutationObserver(schedule).observe(ROOT, { childList: true, subtree: true });
    window.addEventListener("scroll", schedule, { passive: true });
    document.addEventListener("visibilitychange", schedule);
  });
})();
