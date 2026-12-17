(async () => {
  const { api } = globalThis.MIGA;
  const $ = (s) => document.querySelector(s);
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });

  let host = "";
  try {
    const u = new URL(tab.url);
    if (/^https?:$/.test(u.protocol)) host = u.hostname;
  } catch (_) {}

  const cfg = await globalThis.MIGA.get();
  const showReload = () => ($("#reload").hidden = false);
  const send = (msg) => api.tabs.sendMessage(tab.id, msg, { frameId: 0 }).catch(() => null);

  // ---------- interruptores simples (data-key = clave de ajustes) ----------
  // Los de YouTube y el anti-bloqueador se aplican solos; los demás piden recargar.
  const LIVE = new Set(["ytShorts", "ytHome", "ytEndscreen", "ytSidebar", "ytComments"]);
  for (const input of document.querySelectorAll("input[data-key]")) {
    const k = input.dataset.key;
    input.checked = !!cfg[k];
    input.addEventListener("change", async () => {
      await api.storage.local.set({ [k]: input.checked });
      if (!LIVE.has(k)) showReload();
    });
  }

  // ---------- web actual ----------
  for (const el of document.querySelectorAll("#host, .host")) el.textContent = host || "esta página";

  const site = $("#site");
  site.checked = !cfg.disabledSites.includes(host);
  site.disabled = !host;
  site.addEventListener("change", async () => {
    const { disabledSites } = await globalThis.MIGA.get();
    const set = new Set(disabledSites);
    site.checked ? set.delete(host) : set.add(host);
    await api.storage.local.set({ disabledSites: [...set] });
    showReload();
  });

  const copy = $("#copyfree");
  copy.checked = cfg.copyFreeSites.includes(host);
  copy.disabled = !host;
  copy.addEventListener("change", async () => {
    const { copyFreeSites } = await globalThis.MIGA.get();
    const set = new Set(copyFreeSites);
    copy.checked ? set.add(host) : set.delete(host);
    await api.storage.local.set({ copyFreeSites: [...set] });
    if (!copy.checked) showReload(); // activarlo es inmediato; quitarlo pide recargar
  });

  $("#reload").addEventListener("click", () => {
    api.tabs.reload(tab.id);
    window.close();
  });

  // ---------- modo lectura ----------
  $("#reader").disabled = !host;
  $("#reader").addEventListener("click", async () => {
    await send({ type: "miga-reader-toggle" });
    window.close();
  });

  // ---------- contador de avisos ----------
  const res = await send({ type: "cbk-get-count" });
  if (res) $("#count").textContent = `Avisos quitados en esta página: ${res.count}`;

  // ---------- Amazon ----------
  const info = await send({ type: "miga-amazon-info" });
  if (info?.asin) {
    const fmt = (n) => new Intl.NumberFormat(info.lang, { style: "currency", currency: info.cur }).format(n);
    const prices = info.hist.map((h) => h.p);
    const lines = [`Ahora: ${fmt(info.price)}`];
    if (info.list) lines.push(`«Antes» según Amazon: ${fmt(info.list)}`);
    if (prices.length > 1) lines.push(`Mínimo visto: ${fmt(Math.min(...prices))} · Máximo: ${fmt(Math.max(...prices))}`);
    $("#amz-summary").replaceChildren(
      ...lines.map((t, i) => {
        const d = document.createElement("div");
        d.textContent = t;
        if (i === 0) d.style.fontWeight = "600";
        return d;
      })
    );
    if (info.links.chart) {
      $("#amz-chart").src = info.links.chart;
      $("#amz-chart-link").href = info.links.camel;
    } else {
      $("#amz-chart-link").remove();
    }
    $("#amz-info").hidden = false;
  }
})();
