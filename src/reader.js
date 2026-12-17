/* MIGA · Modo lectura forzado.
 * Se abre desde el popup o con Alt+Shift+R. Busca el bloque con más texto de la
 * página, lo limpia y lo muestra en una capa propia (Shadow DOM) que los estilos
 * de la web no pueden tocar. Esc o el botón ✕ lo cierran.
 */
(() => {
  "use strict";
  const { api } = globalThis.MIGA;
  let host = null; // elemento que contiene la capa de lectura

  // ---------- extracción del artículo ----------

  const JUNK =
    "script, style, noscript, iframe:not([src*='youtube']), form, button, input, select, textarea, " +
    "nav, aside, footer, header:not(article header), svg, canvas, object, embed, dialog, " +
    "[role=navigation], [role=complementary], [role=banner], [aria-hidden=true], [hidden]";

  const JUNK_NAME =
    /share|social|related|recommend|comment|newsletter|subscribe|promo|sponsor|advert|\bads?\b|\bad-|banner|popup|modal|cookie|sidebar|breadcrumb|footer|menu|outbrain|taboola|paywall-prompt/i;

  const KEEP_TAGS = new Set([
    "P", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "CODE",
    "IMG", "FIGURE", "FIGCAPTION", "PICTURE", "A", "STRONG", "B", "EM", "I", "U", "S", "SUB", "SUP",
    "BR", "HR", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD", "DL", "DT", "DD", "SPAN", "DIV",
    "SECTION", "ARTICLE", "MARK", "SMALL", "TIME", "IFRAME",
  ]);

  function textLen(el) {
    return (el.textContent || "").replace(/\s+/g, " ").trim().length;
  }

  // Puntuación tipo Readability: cada párrafo largo suma a su padre y la mitad a su abuelo.
  function findMainContent() {
    const direct = document.querySelector(
      "[itemprop=articleBody], article .article-body, article .entry-content, .post-content, .entry-content, .article-content, .article__body"
    );
    if (direct && textLen(direct) > 500) return direct;

    const scores = new Map();
    for (const p of document.querySelectorAll("p, pre, blockquote, li")) {
      const len = textLen(p);
      if (len < 60) continue;
      if (p.closest("nav, aside, footer, [role=navigation]")) continue;
      const score = 1 + Math.min(len / 100, 5) + (p.textContent.match(/[,.;:]/g) || []).length * 0.2;
      const parent = p.parentElement;
      const grand = parent?.parentElement;
      if (parent) scores.set(parent, (scores.get(parent) || 0) + score);
      if (grand) scores.set(grand, (scores.get(grand) || 0) + score / 2);
    }

    let best = null;
    let bestScore = 0;
    for (const [el, s] of scores) {
      const name = (el.id || "") + " " + (el.className?.toString?.() || "");
      const adj = s * (JUNK_NAME.test(name) ? 0.3 : 1) * (el.matches("article, main, [role=main]") ? 1.5 : 1);
      if (adj > bestScore) {
        bestScore = adj;
        best = el;
      }
    }
    // Si el mejor es un fragmento pequeño dentro de un <article>, usamos el artículo entero.
    const article = best?.closest("article");
    if (article && textLen(article) < textLen(best) * 2.5) return article;
    return best || document.querySelector("article, main, [role=main]") || document.body;
  }

  function absolutize(url) {
    try {
      return new URL(url, location.href).href;
    } catch (_) {
      return "";
    }
  }

  // Imágenes con carga diferida: el src real suele estar en data-src o srcset.
  function realImageSrc(img) {
    const cand =
      img.getAttribute("data-src") ||
      img.getAttribute("data-lazy-src") ||
      img.getAttribute("data-original") ||
      img.currentSrc ||
      img.getAttribute("src") ||
      (img.getAttribute("srcset") || img.getAttribute("data-srcset") || "").split(",").pop().trim().split(" ")[0];
    return cand && !cand.startsWith("data:image/gif") ? absolutize(cand) : "";
  }

  function clean(src) {
    const root = src.cloneNode(true);
    root.querySelectorAll(JUNK).forEach((n) => n.remove());

    // Quitar bloques con nombre de "basura" y poco texto propio.
    root.querySelectorAll("[class], [id]").forEach((n) => {
      const name = (n.id || "") + " " + (n.className?.toString?.() || "");
      if (JUNK_NAME.test(name) && textLen(n) < 600) n.remove();
    });

    // Imágenes: src real, y fuera los píxeles de seguimiento.
    root.querySelectorAll("img").forEach((img) => {
      const s = realImageSrc(img);
      const w = parseInt(img.getAttribute("width") || "0", 10);
      if (!s || (w && w < 40)) return img.remove();
      img.setAttribute("src", s);
    });
    root.querySelectorAll("picture source").forEach((n) => n.remove());

    // Elementos desconocidos -> se sustituyen por su contenido. Atributos fuera.
    const walker = [...root.querySelectorAll("*")].reverse();
    for (const n of walker) {
      if (!KEEP_TAGS.has(n.tagName)) {
        n.replaceWith(...n.childNodes);
        continue;
      }
      for (const a of [...n.attributes]) {
        const keep =
          (n.tagName === "A" && a.name === "href") ||
          (n.tagName === "IMG" && (a.name === "src" || a.name === "alt")) ||
          (n.tagName === "IFRAME" && a.name === "src") ||
          ((n.tagName === "TD" || n.tagName === "TH") && (a.name === "colspan" || a.name === "rowspan"));
        if (!keep) n.removeAttribute(a.name);
      }
      if (n.tagName === "A") {
        n.setAttribute("href", absolutize(n.getAttribute("href") || ""));
        n.setAttribute("target", "_blank");
        n.setAttribute("rel", "noopener noreferrer");
      }
    }

    // Contenedores vacíos fuera.
    root.querySelectorAll("div, span, section, p, li").forEach((n) => {
      if (!n.textContent.trim() && !n.querySelector("img, iframe")) n.remove();
    });
    return root;
  }

  function meta(name) {
    return (
      document.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute("content") || ""
    ).trim();
  }

  function extract() {
    const main = findMainContent();
    const title =
      meta("og:title") || document.querySelector("h1")?.textContent.trim() || document.title;
    const byline = meta("author") || meta("article:author") || "";
    const site = meta("og:site_name") || location.hostname.replace(/^www\./, "");
    const body = clean(main);
    // Si el contenido ya empieza por el mismo título, no lo repetimos.
    const firstH1 = body.querySelector("h1");
    if (firstH1 && firstH1.textContent.trim() === title.trim()) firstH1.remove();
    const words = textLen(body) / 5.5;
    return { title, byline, site, body, minutes: Math.max(1, Math.round(words / 220)) };
  }

  // ---------- vista ----------

  const CSS = `
    :host { all: initial; }
    .wrap {
      position: fixed; inset: 0; z-index: 2147483647; overflow-y: auto;
      background: var(--bg); color: var(--fg);
      font-family: Charter, "Iowan Old Style", Georgia, "Times New Roman", serif;
    }
    .wrap.light { --bg: #fafafa; --fg: #1f2328; --muted: #6b7280; --link: #1d4ed8; --rule: #e5e7eb; }
    .wrap.sepia { --bg: #f4ecd8; --fg: #3b2f1e; --muted: #7c6a4f; --link: #8a4b0f; --rule: #e0d3b5; }
    .wrap.dark  { --bg: #16181d; --fg: #d9dde3; --muted: #8b93a1; --link: #7aa7ff; --rule: #2a2e36; }
    .bar {
      position: sticky; top: 0; display: flex; gap: 6px; justify-content: flex-end; align-items: center;
      padding: 10px 16px; background: var(--bg); border-bottom: 1px solid var(--rule);
      font: 14px system-ui, sans-serif;
    }
    .bar .brand { margin-right: auto; color: var(--muted); }
    .bar button {
      font: inherit; cursor: pointer; border: 1px solid var(--rule); background: transparent;
      color: var(--fg); border-radius: 6px; padding: 4px 10px; min-width: 34px;
    }
    .bar button:hover { border-color: var(--muted); }
    article { max-width: 42em; margin: 0 auto; padding: 32px 24px 120px; font-size: var(--size); line-height: 1.65; }
    .site { color: var(--muted); font: 14px system-ui, sans-serif; text-transform: uppercase; letter-spacing: .05em; }
    h1.title { font-size: 1.9em; line-height: 1.2; margin: .3em 0 .4em; }
    .info { color: var(--muted); font: 14px system-ui, sans-serif; padding-bottom: 1.2em; border-bottom: 1px solid var(--rule); margin-bottom: 1.5em; }
    .content h1, .content h2, .content h3, .content h4 { line-height: 1.3; margin: 1.6em 0 .5em; }
    .content p { margin: 0 0 1.1em; }
    .content img, .content iframe { max-width: 100%; height: auto; border-radius: 6px; display: block; margin: 1.2em auto; }
    .content figcaption { color: var(--muted); font-size: .8em; text-align: center; }
    .content a { color: var(--link); }
    .content blockquote { margin: 1.2em 0; padding-left: 1em; border-left: 3px solid var(--rule); color: var(--muted); }
    .content pre { background: rgba(127,127,127,.12); padding: 12px; border-radius: 6px; overflow-x: auto; font-size: .8em; }
    .content code { font-family: ui-monospace, monospace; font-size: .9em; }
    .content table { border-collapse: collapse; width: 100%; font-size: .85em; }
    .content td, .content th { border: 1px solid var(--rule); padding: 6px 8px; }
  `;

  let saved = { overflow: "", font: 20, theme: "light" };

  async function open() {
    if (host) return;
    const cfg = await globalThis.MIGA.get();
    const data = extract();

    host = document.createElement("miga-reader");
    const shadow = host.attachShadow({ mode: "closed" });
    // Construcción con DOM (sin innerHTML) para que el validador de Mozilla no se queje.
    const h = (tag, props = {}, ...kids) => {
      const el = document.createElement(tag);
      for (const [k, v] of Object.entries(props)) {
        if (k === "data") Object.assign(el.dataset, v);
        else if (k === "style") el.style.cssText = v;
        else el[k] = v;
      }
      el.append(...kids);
      return el;
    };
    const btn = (a, title, label) => h("button", { title, data: { a } }, label);
    const content = h("div", { className: "content" });
    const bar = h(
      "div",
      { className: "bar" },
      h("span", { className: "brand" }, "🌎 Make Internet Great Again · Modo lectura"),
      btn("smaller", "Letra más pequeña", "A−"),
      btn("bigger", "Letra más grande", "A+"),
      btn("theme", "Cambiar colores", "Colores"),
      btn("close", "Cerrar (Esc)", "✕")
    );
    const wrap = h(
      "div",
      { className: `wrap ${cfg.readerTheme}`, style: `--size:${cfg.readerFont}px` },
      bar,
      h(
        "article",
        {},
        h("div", { className: "site" }, data.site),
        h("h1", { className: "title" }, data.title),
        h("div", { className: "info" }, (data.byline ? data.byline + " · " : "") + `${data.minutes} min de lectura`),
        content
      )
    );
    shadow.append(h("style", {}, CSS), wrap);
    content.append(...data.body.childNodes);

    saved = { overflow: document.documentElement.style.overflow, font: cfg.readerFont, theme: cfg.readerTheme };
    const themes = ["light", "sepia", "dark"];

    bar.addEventListener("click", (e) => {
      const a = e.target.closest("button")?.dataset.a;
      if (a === "close") return close();
      if (a === "smaller" || a === "bigger") {
        saved.font = Math.min(32, Math.max(14, saved.font + (a === "bigger" ? 2 : -2)));
        wrap.style.setProperty("--size", saved.font + "px");
        api.storage.local.set({ readerFont: saved.font });
      }
      if (a === "theme") {
        wrap.classList.remove(saved.theme);
        saved.theme = themes[(themes.indexOf(saved.theme) + 1) % themes.length];
        wrap.classList.add(saved.theme);
        api.storage.local.set({ readerTheme: saved.theme });
      }
    });

    document.documentElement.appendChild(host);
    document.documentElement.style.setProperty("overflow", "hidden", "important");
    document.addEventListener("keydown", onKey, true);
    wrap.focus?.();
  }

  function close() {
    if (!host) return;
    host.remove();
    host = null;
    document.documentElement.style.overflow = saved.overflow;
    document.removeEventListener("keydown", onKey, true);
  }

  function onKey(e) {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  }

  api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "miga-reader-toggle") {
      host ? close() : open();
      sendResponse({ ok: true });
    }
  });
})();
