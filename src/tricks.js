/* MIGA · Trucos de zona gris (todos se apagan en el panel de control):
 * - Pestaña siempre visible: la web cree que la estás mirando (no pausa, no pregunta «¿sigues ahí?»,
 *   no salta el «¡No te vayas!» al sacar el ratón).
 * - Herramientas de desarrollador libres: F12, Ctrl+Mayús+I, Ctrl+U… y sin trucos para detectarlas.
 * - Cuentas atrás rápidas: los «espera 10 segundos» pasan en un momento.
 * - Contador de artículos gratis: en los periódicos que elijas, la web nunca recuerda cuántos llevas.
 * - Datos falsos: rellena el formulario con datos inventados (desde el popup).
 * Se carga en document_start para adelantarse a los scripts de la web.
 */
(() => {
  "use strict";
  if (globalThis.__migaTricks) return;
  globalThis.__migaTricks = true;

  const api = globalThis.browser ?? globalThis.chrome;
  const ROOT = document.documentElement;
  const IS_TOP = window === window.top;
  const host = location.hostname;

  // Hasta leer los ajustes se asume lo de fábrica.
  const on = { visible: true, devtools: true, countdown: true, fast: false };

  // Chrome: los parches de la página los hace guard-main.js leyendo estos atributos.
  const syncFlags = () => {
    ROOT.toggleAttribute("data-miga-visible", on.visible);
    ROOT.toggleAttribute("data-miga-devtools", on.devtools);
    ROOT.toggleAttribute("data-miga-fast", on.fast);
  };

  // ======================= Parches de la página (Firefox) =======================
  const w = window.wrappedJSObject;
  let speedUpRunning = () => {};
  const canPatch = !!w && typeof exportFunction === "function";

  function getter(obj, prop, fn) {
    const desc = Object.getOwnPropertyDescriptor(obj, prop);
    if (!desc || !desc.get) return;
    const real = desc.get;
    Object.defineProperty(obj, prop, {
      configurable: true,
      enumerable: desc.enumerable,
      get: exportFunction(function () { return fn.call(this, () => real.call(this)); }, w),
    });
  }

  if (canPatch) {
    try {
      // --- pestaña siempre visible ---
      const DP = w.Document.prototype;
      getter(DP, "hidden", (real) => (on.visible ? false : real()));
      getter(DP, "visibilityState", (real) => (on.visible ? "visible" : real()));
      if ("webkitHidden" in DP) getter(DP, "webkitHidden", (real) => (on.visible ? false : real()));
      const origHasFocus = DP.hasFocus;
      exportFunction(function () { return on.visible ? true : origHasFocus.call(this); }, DP, { defineAs: "hasFocus" });

      // --- herramientas de desarrollador: medidas de la ventana sin el panel ---
      const WP = w.Window ? w.Window.prototype : null;
      const outer = (prop, inner, extra) => {
        for (const target of [w, WP]) {
          const desc = target && Object.getOwnPropertyDescriptor(target, prop);
          if (!desc || !desc.get) continue;
          const real = desc.get;
          Object.defineProperty(target, prop, {
            configurable: true,
            enumerable: desc.enumerable,
            get: exportFunction(function () {
              const v = real.call(w);
              const i = w[inner];
              return on.devtools && v - i > extra + 100 ? i + extra : v; // panel abierto: se esconde
            }, w),
          });
          break;
        }
      };
      outer("outerWidth", "innerWidth", 16);
      outer("outerHeight", "innerHeight", 90);
      // console.clear en bucle para que no veas nada en la consola.
      if (w.console && w.console.clear) {
        const origClear = w.console.clear;
        exportFunction(function () { if (!on.devtools) origClear.call(w.console); }, w.console, { defineAs: "clear" });
      }

      // --- cuentas atrás: temporizadores de ~1 s, acelerados cuando hay una cuenta atrás en pantalla ---
      const origSI = w.setInterval, origCI = w.clearInterval, origST = w.setTimeout;
      const ticking = new Map(); // id que conoce la web -> { cb, delay, a, b, real }
      const isTick = (d) => d >= 800 && d <= 1200;
      exportFunction(function (cb, delay, a, b) {
        const d = Number(delay) || 0;
        if (typeof cb !== "function" || !isTick(d)) return origSI.call(w, cb, delay, a, b);
        const id = origSI.call(w, cb, on.fast ? 50 : d, a, b);
        ticking.set(id, { cb, delay: d, a, b, real: id });
        return id;
      }, w, { defineAs: "setInterval" });
      exportFunction(function (id) {
        const t = ticking.get(id);
        ticking.delete(id);
        return origCI.call(w, t ? t.real : id);
      }, w, { defineAs: "clearInterval" });
      exportFunction(function (cb, delay, a, b) {
        const d = Number(delay) || 0;
        return origST.call(w, cb, on.fast && isTick(d) ? 50 : delay, a, b);
      }, w, { defineAs: "setTimeout" });
      // Al detectar la cuenta atrás, los intervalos que ya estaban en marcha también se aceleran.
      speedUpRunning = () => {
        for (const t of ticking.values()) {
          origCI.call(w, t.real);
          t.real = origSI.call(w, t.cb, 50, t.a, t.b);
        }
      };
    } catch (_) {}
  }

  // ======================= Eventos que delatan que no miras =======================
  // visibilitychange / blur de la ventana / sacar el ratón por arriba («¡No te vayas!»).
  for (const t of ["visibilitychange", "webkitvisibilitychange"]) {
    window.addEventListener(t, (e) => { if (on.visible) e.stopImmediatePropagation(); }, true);
  }
  window.addEventListener("blur", (e) => { if (on.visible && e.target === window) e.stopImmediatePropagation(); }, true);
  for (const t of ["mouseleave", "mouseout"]) {
    document.addEventListener(t, (e) => {
      if (on.visible && !e.relatedTarget && (e.target === document || e.target === ROOT || e.target === document.body)) {
        e.stopImmediatePropagation();
      }
    }, true);
  }

  // ======================= Atajos de las herramientas de desarrollador =======================
  window.addEventListener("keydown", (e) => {
    if (!on.devtools) return;
    const k = (e.key || "").toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    if (k === "f12" || (mod && e.shiftKey && /^[ijck]$/.test(k)) || (mod && e.altKey && /^[ijc]$/.test(k)) || (mod && !e.shiftKey && k === "u")) {
      e.stopImmediatePropagation();
    }
  }, true);

  // ======================= Detectar una cuenta atrás de verdad =======================
  // Frase de espera + número, y el número tiene que bajar en un segundo (no basta con que ponga «10 s»).
  const COUNTDOWN = /(espera|esperar|aguarde|wait|please wait|attendez|bitte warten|redirig|redirect|aparecer[aá]|disponible|will appear|available|skip|saltar|descarga|download|enlace|link|continu|en|in)\D{0,40}?(\d{1,3})\s*(s\b|seg|sec|segundos|seconds|secondes|sekunden)?/i;
  function countdownNumbers() {
    const out = [];
    const walker = document.createTreeWalker(document.body || ROOT, NodeFilter.SHOW_TEXT);
    let n, seen = 0;
    while ((n = walker.nextNode()) && seen++ < 3000) {
      if (!/\d/.test(n.data)) continue; // sin número no hay cuenta atrás (y así no se mide cada texto)
      const el = n.parentElement;
      const text = (el?.innerText || "").trim();
      if (!text || text.length > 160) continue;
      if (!/(espera|aguarde|wait|attendez|warten|redirig|redirect|aparecer|appear|disponible|available|skip|saltar|segundo|second|sekunde)/i.test(text)) continue;
      const m = text.match(COUNTDOWN);
      if (m) out.push([el, Number(m[2])]);
    }
    return out;
  }
  let watching = false;
  function lookForCountdown() {
    if (!on.countdown || on.fast || watching || !document.body) return;
    const first = countdownNumbers();
    if (!first.length) return;
    watching = true;
    setTimeout(() => {
      watching = false;
      const now = new Map(countdownNumbers());
      const ticking = first.some(([el, v]) => now.has(el) && now.get(el) < v && v - now.get(el) <= 3);
      if (ticking && !on.fast) {
        on.fast = true;
        syncFlags();
        speedUpRunning();
      }
    }, 1300);
  }

  // ======================= Contador de artículos gratis =======================
  function wipeStorage() {
    try { localStorage.clear(); } catch (_) {}
    try { sessionStorage.clear(); } catch (_) {}
    try {
      if (indexedDB.databases) indexedDB.databases().then((dbs) => dbs.forEach((d) => d.name && indexedDB.deleteDatabase(d.name)));
    } catch (_) {}
  }

  // ======================= Datos falsos =======================
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const rnd = (n) => Math.random().toString(36).slice(2, 2 + n);
  function fakeIdentity() {
    const name = pick(["Lucía", "Martín", "Paula", "Hugo", "Carmen", "Pablo", "Elena", "Daniel", "Sara", "Javier"]);
    const s1 = pick(["García", "Fernández", "López", "Martínez", "Sánchez", "Pérez", "Gómez", "Ruiz", "Díaz", "Moreno"]);
    const s2 = pick(["Romero", "Navarro", "Torres", "Domínguez", "Vázquez", "Ramos", "Gil", "Serrano", "Blanco", "Molina"]);
    const user = (name + s1).normalize("NFD").replace(/[^a-zA-Z]/g, "").toLowerCase() + rnd(4);
    return {
      name, s1, s2, user,
      email: `${user}@yopmail.com`,
      phone: "612345678",
      password: "Miga-" + rnd(6) + "-" + rnd(4) + "9!",
      company: "Particular",
      city: "Madrid",
      zip: "28001",
      address: "Calle Mayor 1",
      job: "Estudiante",
    };
  }

  function describe(el) {
    const label = (el.labels && el.labels[0]?.innerText) || "";
    const by = (el.getAttribute("aria-labelledby") || "").split(/\s+/).map((id) => document.getElementById(id)?.innerText || "").join(" ");
    return [el.type, el.name, el.id, el.autocomplete, el.placeholder, el.getAttribute("aria-label"), label, by].join(" ").toLowerCase();
  }

  function valueFor(el, id) {
    const d = describe(el);
    const t = (el.type || "text").toLowerCase();
    if (t === "email" || /e-?mail|correo/.test(d)) return id.email;
    if (t === "password" || /contrase|password|clave/.test(d)) return id.password;
    if (t === "tel" || /tel[eé]f|phone|m[oó]vil|mobile|celular/.test(d)) return id.phone;
    if (/segundo apellido|second.?surname|apellido ?2|surname2|lastname2/.test(d)) return id.s2;
    if (/family-name|apellido|surname|last.?name|lname/.test(d)) return id.s1;
    if (/given-name|first.?name|fname|^\s*nombre\b|\bnombre\b(?!.*(empresa|usuario|compa))/.test(d) && !/full|completo/.test(d)) return id.name;
    if (/\bname\b|nombre completo|full.?name|tu nombre/.test(d) && !/user|usuario|empresa|company/.test(d)) return `${id.name} ${id.s1} ${id.s2}`;
    if (/user|usuario|nick|alias/.test(d)) return id.user;
    if (/postal|zip|c[oó]digo postal|\bcp\b/.test(d)) return id.zip;
    if (/city|ciudad|localidad|municipio|poblaci/.test(d)) return id.city;
    if (/address|direcci[oó]n|street|calle/.test(d)) return id.address;
    if (/company|empresa|organi[sz]a|compa[nñ]/.test(d)) return id.company;
    if (/job|cargo|puesto|profes|ocupaci/.test(d)) return id.job;
    return null;
  }

  function setValue(el, value) {
    el.focus();
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.blur();
  }

  function fillFake() {
    const id = fakeIdentity();
    let filled = 0;
    let usedPassword = false;
    for (const el of document.querySelectorAll("input, textarea")) {
      if (el.disabled || el.readOnly || el.value) continue;
      const t = (el.type || "text").toLowerCase();
      if (!/^(text|email|tel|password|search|url)$/.test(t) && el.tagName !== "TEXTAREA") continue;
      if (t === "search") continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const v = valueFor(el, id);
      if (v == null) continue;
      setValue(el, v);
      filled++;
      if (v === id.password) usedPassword = true;
    }
    return { filled, email: id.email, user: id.user, password: usedPassword ? id.password : null };
  }

  api.runtime.onMessage.addListener((msg, _s, sendResponse) => {
    if (msg?.type === "miga-fake-fill") {
      const res = fillFake();
      // Solo responde el marco que ha rellenado algo (o el principal si nadie lo hace).
      if (res.filled || IS_TOP) sendResponse(res);
    }
  });

  // ======================= Ajustes =======================
  let observer = null;
  function apply(cfg) {
    const off = cfg.disabledSites.includes(host);
    on.visible = !off && cfg.alwaysVisible;
    on.devtools = !off && cfg.devtoolsFree;
    on.countdown = !off && cfg.skipCountdowns;
    if (!on.countdown) on.fast = false;
    syncFlags();
    if (on.countdown && !observer) {
      // Se mira como mucho cada 1,5 s, y solo un rato: los primeros 40 s y los 20 s después de cada clic
      // (las cuentas atrás salen al cargar o al pulsar «Descargar»). El resto del tiempo, nada.
      let pend = null, until = Date.now() + 40000;
      const check = () => {
        if (pend || document.hidden) return;
        if (Date.now() > until) { observer.disconnect(); return; }
        pend = setTimeout(() => { pend = null; lookForCountdown(); }, 1500);
      };
      observer = new MutationObserver(check);
      const watch = () => {
        until = Math.max(until, Date.now() + 20000);
        observer.observe(document.body || ROOT, { childList: true, subtree: true, characterData: true });
        check();
      };
      window.addEventListener("click", (e) => { if (e.isTrusted && on.countdown && !on.fast) watch(); }, true);
      document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", watch, { once: true }) : watch();
    }
    if (IS_TOP && !off && cfg.meterSites.some((s) => host === s || host.endsWith("." + s))) {
      wipeStorage();
      window.addEventListener("pagehide", wipeStorage);
    }
  }
  syncFlags();
  globalThis.MIGA.get().then(apply);
  api.storage.onChanged.addListener((changes, area) => {
    if (area === "local") globalThis.MIGA.get().then(apply);
  });
})();
