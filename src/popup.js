(async () => {
  const { api } = globalThis.MIGA;
  const $ = (s) => document.querySelector(s);
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });

  let host = "";
  let url = null;
  try {
    url = new URL(tab.url);
    if (/^https?:$/.test(url.protocol)) host = url.hostname;
  } catch (_) {}

  // Dominio base: el que comparten www.elmundo.es, e00-elmundo.uecdn… (heurística sencilla).
  const parts = host.replace(/^www\./, "").split(".");
  const base = parts.slice(/\.(co|com|org|net|gob|gov|ac|edu)\.[a-z]{2}$/.test(host) ? -3 : -2).join(".");

  let cfg = await globalThis.MIGA.get();
  const send = (msg) => api.tabs.sendMessage(tab.id, msg, { frameId: 0 }).catch(() => null);
  const save = async (patch) => {
    await api.storage.local.set(patch);
    cfg = { ...cfg, ...patch };
  };
  const nf = new Intl.NumberFormat("es-ES");

  $("#version").textContent = "v" + api.runtime.getManifest().version;

  // ---------- versión nueva (Chrome descomprimida) ----------
  const { updateAvailable } = await api.storage.local.get("updateAvailable");
  if (updateAvailable) {
    const u = $("#update");
    const title = document.createElement("b");
    title.textContent = `Versión ${updateAvailable} disponible: pulsa para descargarla`;
    const how = document.createElement("span");
    how.textContent = "Descomprímela encima de la carpeta de MIGA y pulsa ↻ en chrome://extensions";
    u.append(title, how);
    u.hidden = false;
  }

  // ---------- pistas al pasar el ratón (como la línea de ayuda de uBlock) ----------
  const hint = $("#hint");
  for (const el of document.querySelectorAll("[data-hint]")) {
    el.title = el.dataset.hint;
    // Si hay un resultado que leer (p. ej. el correo de los datos falsos), no se tapa.
    el.addEventListener("mouseenter", () => { if (!hint.classList.contains("sticky")) hint.textContent = el.dataset.hint; });
    el.addEventListener("mouseleave", () => { if (!hint.classList.contains("sticky")) hint.textContent = "\u00a0"; });
  }

  // ---------- recargar ----------
  const reload = $("#t-reload");
  const markDirty = () => {
    reload.classList.add("pulse");
    reload.dataset.hint = "Recarga la página para aplicar los cambios";
    hint.textContent = reload.dataset.hint;
  };
  reload.addEventListener("click", () => {
    api.tabs.reload(tab.id);
    window.close();
  });

  // ---------- estado general ----------
  function paint() {
    const siteOff = !!host && cfg.disabledSites.includes(host);
    document.body.classList.toggle("off", !host || siteOff);
    $("#host").textContent = host || (url ? url.protocol.replace(":", "") + " · página especial" : "—");
    $("#state").textContent = !host
      ? "No funciona en esta página"
      : siteOff
        ? "Apagado en esta web"
        : "Activo en esta web";
    $("#t-cookies").classList.toggle("on", !!cfg.enabled);
    $("#t-adblock").classList.toggle("on", !!cfg.antiAdblock);
    $("#t-autoplay").classList.toggle("on", !!cfg.stopAutoplay);
    $("#t-copy").classList.toggle("on", !!host && cfg.copyFreeSites.includes(host));
    $("#t-meter").classList.toggle("on", !!host && cfg.meterSites.includes(base));
  }
  paint();

  for (const id of ["#power", "#t-reader", "#t-copy", "#t-forget", "#t-fake", "#t-meter", "#t-archive"]) $(id).disabled = !host;

  // Datos falsos: rellena los campos vacíos y enseña el correo temporal.
  $("#t-fake").addEventListener("click", async () => {
    const res = await api.tabs.sendMessage(tab.id, { type: "miga-fake-fill" }).catch(() => null);
    if (!res || !res.filled) {
      hint.textContent = "No he encontrado campos que rellenar en esta página";
      return;
    }
    const inbox = `https://yopmail.com/es/?login=${encodeURIComponent(res.email.split("@")[0])}`;
    hint.textContent = "";
    const t = document.createElement("span");
    t.textContent = `${res.filled} campos · ${res.email}${res.password ? " · clave " + res.password : ""} · `;
    const a = document.createElement("a");
    a.href = inbox;
    a.target = "_blank";
    a.textContent = "ver correo";
    hint.append(t, a);
    hint.classList.add("sticky");
  });

  // Contador de artículos gratis: se apunta el dominio base (elmundo.es, no www.elmundo.es).
  $("#t-meter").addEventListener("click", async () => {
    const set = new Set(cfg.meterSites);
    set.has(base) ? set.delete(base) : set.add(base);
    await save({ meterSites: [...set] });
    paint();
    markDirty();
  });

  // Ver archivado.
  $("#t-archive").addEventListener("click", (e) => {
    const target = e.shiftKey ? `https://web.archive.org/web/2/${tab.url}` : `https://archive.ph/newest/${tab.url}`;
    api.tabs.create({ url: target, index: tab.index + 1 });
    window.close();
  });

  // Olvidar esta web: dos pulsaciones (la primera avisa).
  const forget = $("#t-forget");
  forget.addEventListener("click", async () => {
    if (!forget.classList.contains("armed")) {
      forget.classList.add("armed");
      hint.textContent = "Pulsa otra vez para borrar las cookies y datos de " + host;
      setTimeout(() => forget.classList.remove("armed"), 4000);
      return;
    }
    forget.disabled = true;
    const page = await send({ type: "miga-forget-page" });
    const res = await api.runtime.sendMessage({ type: "miga-forget", host }).catch(() => null);
    hint.textContent = `Olvidada: ${res?.cookies ?? 0} cookies${page ? " y datos de la página" : ""}. Recargando…`;
    setTimeout(() => {
      api.tabs.reload(tab.id);
      window.close();
    }, 900);
  });

  $("#power").addEventListener("click", async () => {
    const set = new Set(cfg.disabledSites);
    set.has(host) ? set.delete(host) : set.add(host);
    await save({ disabledSites: [...set] });
    paint();
    markDirty();
  });

  $("#t-cookies").addEventListener("click", async () => {
    await save({ enabled: !cfg.enabled });
    paint();
    markDirty();
  });

  $("#t-adblock").addEventListener("click", async () => {
    await save({ antiAdblock: !cfg.antiAdblock });
    paint();
    markDirty();
  });

  $("#t-autoplay").addEventListener("click", async () => {
    await save({ stopAutoplay: !cfg.stopAutoplay });
    paint();
    markDirty();
  });

  $("#t-copy").addEventListener("click", async () => {
    const set = new Set(cfg.copyFreeSites);
    const turningOn = !set.has(host);
    turningOn ? set.add(host) : set.delete(host);
    await save({ copyFreeSites: [...set] });
    paint();
    if (!turningOn) markDirty(); // activarlo es inmediato; quitarlo pide recargar
  });

  $("#t-reader").addEventListener("click", async () => {
    await send({ type: "miga-reader-toggle" });
    window.close();
  });

  const openDashboard = (e) => {
    e?.preventDefault();
    api.runtime.openOptionsPage();
    window.close();
  };
  $("#dashboard").addEventListener("click", openDashboard);
  $("#open-dashboard").addEventListener("click", openDashboard);

  // ---------- estadísticas ----------
  const { statsTotal = 0 } = await api.storage.local.get({ statsTotal: 0 });
  $("#stat-total").textContent = nf.format(statsTotal);
  const res = await api.runtime.sendMessage({ type: "miga-tab-count", tabId: tab.id }).catch(() => null);
  $("#stat-page").textContent = nf.format(res?.count || 0);

  // ---------- tarjeta de YouTube ----------
  if (/(^|\.)youtube\.com$/.test(host)) {
    for (const input of document.querySelectorAll("#card-yt input[data-key]")) {
      input.checked = !!cfg[input.dataset.key];
      input.addEventListener("change", () => save({ [input.dataset.key]: input.checked }));
    }
    $("#card-yt").hidden = false;
  }

  // ---------- tarjeta de Amazon ----------
  const info = await send({ type: "miga-amazon-info" });
  if (info?.asin) {
    const fmt = (n) => new Intl.NumberFormat(info.lang, { style: "currency", currency: info.cur }).format(n);
    $("#amz-now").textContent = fmt(info.price);
    $("#amz-min").textContent = fmt(Math.min(...info.hist.map((h) => h.p)));
    $("#amz-list").textContent = info.list ? fmt(info.list) : "—";
    if (info.links.chart) {
      $("#amz-chart").src = info.links.chart;
      $("#amz-chart-link").href = info.links.camel;
    } else {
      $("#amz-chart-link").remove();
    }
    $("#card-amz").hidden = false;
  }
})();
