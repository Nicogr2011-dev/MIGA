/* MIGA · Comparador de precios de Amazon.
 * En la ficha de un producto:
 *  - guarda en tu navegador el precio cada vez que la visitas (no se envía a nadie),
 *  - compara el «antes» que muestra Amazon con el mínimo que tú has visto,
 *  - enlaza al historial completo de CamelCamelCamel y Keepa.
 * La gráfica de CamelCamelCamel se ve en el popup de MIGA.
 */
(() => {
  "use strict";
  if (window !== window.top) return;
  const { api } = globalThis.MIGA;

  // Dominio de Amazon -> código de CamelCamelCamel y de Keepa.
  const SITES = {
    "amazon.es": { camel: "es", keepa: 9, lang: "es-ES", cur: "EUR" },
    "amazon.com": { camel: "us", keepa: 1, lang: "en-US", cur: "USD" },
    "amazon.co.uk": { camel: "uk", keepa: 2, lang: "en-GB", cur: "GBP" },
    "amazon.de": { camel: "de", keepa: 3, lang: "de-DE", cur: "EUR" },
    "amazon.fr": { camel: "fr", keepa: 4, lang: "fr-FR", cur: "EUR" },
    "amazon.it": { camel: "it", keepa: 8, lang: "it-IT", cur: "EUR" },
    "amazon.ca": { camel: "ca", keepa: 6, lang: "en-CA", cur: "CAD" },
    "amazon.com.mx": { camel: null, keepa: 11, lang: "es-MX", cur: "MXN" },
    "amazon.nl": { camel: null, keepa: null, lang: "nl-NL", cur: "EUR" },
  };
  const domain = location.hostname.replace(/^(www|smile)\./, "");
  const site = SITES[domain];
  if (!site) return;

  const PRICE_SEL = [
    "#corePrice_feature_div .priceToPay .a-offscreen",
    "#corePriceDisplay_desktop_feature_div .priceToPay .a-offscreen",
    "#corePriceDisplay_desktop_feature_div .a-price:not(.a-text-price) .a-offscreen",
    "#corePrice_desktop .a-price:not(.a-text-price) .a-offscreen",
    "#apex_desktop .a-price:not(.a-text-price) .a-offscreen",
    "#priceblock_dealprice",
    "#priceblock_ourprice",
    "#price_inside_buybox",
    "#newBuyBoxPrice",
  ];
  const LIST_SEL = [
    "#corePriceDisplay_desktop_feature_div .basisPrice .a-offscreen",
    "#corePriceDisplay_desktop_feature_div .a-text-price[data-a-strike] .a-offscreen",
    "#corePrice_desktop .a-text-price[data-a-strike] .a-offscreen",
    "#corePrice_desktop .a-text-price .a-offscreen",
    "#apex_desktop .a-text-price .a-offscreen",
    "#listPrice",
    "#priceblock_listprice",
  ];

  function getAsin() {
    const m = location.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d|product)\/([A-Z0-9]{10})(?:[/?]|$)/i);
    if (m) return m[1].toUpperCase();
    return document.querySelector("#ASIN, input[name='ASIN']")?.value?.toUpperCase() || null;
  }

  // "1.234,56 €", "$1,234.56", "1 234,56 €" -> 1234.56
  function parsePrice(txt) {
    if (!txt) return null;
    let s = txt.replace(/[^\d.,]/g, "");
    if (!s) return null;
    const lastComma = s.lastIndexOf(",");
    const lastDot = s.lastIndexOf(".");
    const decSep = lastComma > lastDot ? "," : ".";
    const decimals = s.length - Math.max(lastComma, lastDot) - 1;
    if (Math.max(lastComma, lastDot) === -1 || decimals === 3) {
      s = s.replace(/[.,]/g, ""); // sin decimales: "1.234" -> 1234
    } else {
      s = s.split(decSep === "," ? "." : ",").join("").replace(decSep, ".");
    }
    const n = parseFloat(s);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function readFirst(selectors) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const n = parsePrice(el?.textContent);
      if (n) return n;
    }
    return null;
  }

  const fmt = (n) => new Intl.NumberFormat(site.lang, { style: "currency", currency: site.cur }).format(n);
  const fmtDate = (t) => new Date(t).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });

  function links(asin) {
    return {
      camel: site.camel ? `https://${site.camel === "us" ? "" : site.camel + "."}camelcamelcamel.com/product/${asin}` : null,
      chart: site.camel
        ? `https://charts.camelcamelcamel.com/${site.camel}/${asin}/amazon.png?force=1&zero=0&w=600&h=340&desired=false&legend=1&ilt=1&tp=all&fo=0`
        : null,
      keepa: site.keepa ? `https://keepa.com/#!product/${site.keepa}-${asin}` : null,
    };
  }

  // ---------- historial local ----------

  const key = (asin) => `amz:${domain}:${asin}`;

  async function record(asin, price) {
    const k = key(asin);
    const hist = (await api.storage.local.get(k))[k] || [];
    const last = hist[hist.length - 1];
    const now = Date.now();
    // Un registro nuevo si cambia el precio o han pasado 12 h desde el último.
    if (!last || last.p !== price || now - last.t > 12 * 3600e3) {
      hist.push({ t: now, p: price });
      if (hist.length > 300) hist.splice(0, hist.length - 300);
      await api.storage.local.set({ [k]: hist });
    }
    return hist;
  }

  // ---------- caja en la página ----------

  let box = null;
  let state = null; // lo que se manda al popup

  function render() {
    const { asin, price, list, hist } = state;
    const prices = hist.map((h) => h.p);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const minEntry = hist.find((h) => h.p === min);
    const first = hist[0];
    const l = links(asin);

    let verdict = "";
    let color = "#475569";
    if (list && list > price) {
      const pct = Math.round((1 - price / list) * 100);
      if (hist.length >= 5 && max < list * 0.97) {
        verdict = `⚠️ Amazon dice «antes ${fmt(list)}» (−${pct} %), pero tú nunca lo has visto por encima de ${fmt(max)}.`;
        color = "#b45309";
      } else {
        verdict = `Amazon dice «antes ${fmt(list)}» (−${pct} %). Comprueba en el historial si es real.`;
      }
    }
    if (hist.length > 1) {
      if (price <= min) {
        verdict = `✅ Es el precio más bajo que has visto. ` + verdict;
        color = "#15803d";
      } else if (price > min) {
        verdict = `📈 Lo has visto más barato: ${fmt(min)} el ${fmtDate(minEntry.t)}. ` + verdict;
        if (color === "#475569") color = "#b91c1c";
      }
    } else if (!verdict) {
      verdict = "Primera visita: MIGA empieza a guardar el precio de este producto.";
    }

    if (!box) {
      box = document.createElement("div");
      box.id = "miga-amazon";
      const anchor =
        document.querySelector("#corePriceDisplay_desktop_feature_div") ||
        document.querySelector("#corePrice_feature_div") ||
        document.querySelector("#corePrice_desktop") ||
        document.querySelector("#apex_desktop") ||
        document.querySelector("#title_feature_div");
      if (!anchor) return;
      anchor.insertAdjacentElement("afterend", box);
    }
    box.style.cssText =
      "margin:8px 0 12px;padding:10px 12px;border:1px solid #cbd5e1;border-left:4px solid " +
      color +
      ";border-radius:8px;background:#f8fafc;font:13px/1.45 system-ui,Arial,sans-serif;color:#0f172a";
    box.replaceChildren();

    const head = document.createElement("div");
    head.style.cssText = "font-weight:600;margin-bottom:4px";
    head.textContent = `🌎 MIGA · ${fmt(price)} ahora`;
    box.append(head);

    const v = document.createElement("div");
    v.style.color = color;
    v.textContent = verdict;
    box.append(v);

    if (hist.length > 1) {
      const s = document.createElement("div");
      s.style.cssText = "color:#475569;margin-top:4px";
      s.textContent = `Tus visitas: mínimo ${fmt(min)} · máximo ${fmt(max)} · ${hist.length} registros desde el ${fmtDate(first.t)}`;
      box.append(s);
    }

    const ln = document.createElement("div");
    ln.style.marginTop = "6px";
    for (const [label, href] of [["Historial completo (CamelCamelCamel)", l.camel], ["Keepa", l.keepa]]) {
      if (!href) continue;
      const a = document.createElement("a");
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = label;
      a.style.marginRight = "12px";
      ln.append(a);
    }
    box.append(ln);
  }

  let lastSig = "";
  async function check() {
    const asin = getAsin();
    const price = readFirst(PRICE_SEL);
    if (!asin || !price) return;
    const list = readFirst(LIST_SEL);
    const sig = `${asin}|${price}|${list}`;
    if (sig === lastSig) return;
    lastSig = sig;
    const hist = await record(asin, price);
    state = { asin, price, list, hist, domain, links: links(asin), cur: site.cur, lang: site.lang };
    render();
  }

  globalThis.MIGA.get().then((cfg) => {
    if (!cfg.amazon) return;
    check();
    // Al cambiar de talla/color Amazon cambia el precio sin recargar: revisamos cada 2 s.
    setInterval(check, 2000);
  });

  api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "miga-amazon-info") sendResponse(state);
  });
})();
