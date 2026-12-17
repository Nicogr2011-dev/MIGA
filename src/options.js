(async () => {
  const { api, DEFAULTS } = globalThis.MIGA;
  const $ = (s) => document.querySelector(s);
  const nf = new Intl.NumberFormat("es-ES");

  const toast = (msg) => {
    const t = $("#toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (t.hidden = true), 2200);
  };

  // ---------- pestañas ----------
  function showTab() {
    const id = (location.hash || "#general").slice(1);
    for (const s of document.querySelectorAll(".tab")) s.classList.toggle("active", s.id === id);
    for (const a of document.querySelectorAll("nav a")) a.classList.toggle("active", a.dataset.tab === id);
  }
  window.addEventListener("hashchange", showTab);
  showTab();

  $("#version").textContent = api.runtime.getManifest().version;

  // ---------- ajustes simples (data-key) ----------
  let cfg = await globalThis.MIGA.get();
  for (const el of document.querySelectorAll("[data-key]")) {
    const k = el.dataset.key;
    if (el.type === "checkbox") el.checked = !!cfg[k];
    else el.value = cfg[k];
    el.addEventListener(el.type === "range" ? "input" : "change", async () => {
      const v = el.type === "checkbox" ? el.checked : el.type === "range" ? +el.value : el.value;
      await api.storage.local.set({ [k]: v });
      if (k === "readerFont") $("#font-out").textContent = v + " px";
    });
  }
  $("#font-out").textContent = cfg.readerFont + " px";

  // ---------- contador total ----------
  const paintTotal = async () => {
    const { statsTotal = 0 } = await api.storage.local.get({ statsTotal: 0 });
    $("#total").textContent = nf.format(statsTotal);
  };
  paintTotal();

  // ---------- listas de webs ----------
  function renderList(ul, key) {
    ul.replaceChildren();
    const items = [...cfg[key]].sort();
    if (!items.length) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "Ninguna todavía.";
      ul.append(li);
      return;
    }
    for (const host of items) {
      const li = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = host;
      const del = document.createElement("button");
      del.title = "Quitar";
      del.append(icon("trash"));
      del.addEventListener("click", async () => {
        cfg[key] = cfg[key].filter((h) => h !== host);
        await api.storage.local.set({ [key]: cfg[key] });
        renderList(ul, key);
        toast(`${host} quitada`);
      });
      li.append(name, del);
      ul.append(li);
    }
  }

  function icon(name) {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    const use = document.createElementNS(svgNS, "use");
    use.setAttribute("href", "#i-" + name);
    svg.append(use);
    return svg;
  }

  renderList($("#list-disabled"), "disabledSites");
  renderList($("#list-copy"), "copyFreeSites");
  renderList($("#list-meter"), "meterSites");

  // ---------- historial de Amazon ----------
  const CUR = { "amazon.com": "USD", "amazon.co.uk": "GBP", "amazon.ca": "CAD", "amazon.com.mx": "MXN" };
  async function renderPrices() {
    const all = await api.storage.local.get(null);
    const rows = Object.entries(all)
      .filter(([k]) => k.startsWith("amz:"))
      .map(([k, hist]) => {
        const [, domain, asin] = k.split(":");
        const prices = hist.map((h) => h.p);
        return {
          k, domain, asin, hist,
          title: all[`amzt:${domain}:${asin}`] || asin,
          now: prices[prices.length - 1], min: Math.min(...prices), max: Math.max(...prices),
          last: hist[hist.length - 1].t,
        };
      })
      .sort((a, b) => b.last - a.last);

    const tbody = $("#prices");
    tbody.replaceChildren();
    $("#prices-empty").hidden = rows.length > 0;
    $(".prices").hidden = rows.length === 0;

    for (const r of rows) {
      const fmt = (n) => new Intl.NumberFormat("es-ES", { style: "currency", currency: CUR[r.domain] || "EUR" }).format(n);
      const tr = document.createElement("tr");

      const tdName = document.createElement("td");
      const a = document.createElement("a");
      a.href = `https://www.${r.domain}/dp/${r.asin}`;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = r.title;
      a.title = r.title;
      const sub = document.createElement("small");
      sub.textContent = `${r.domain} · ${new Date(r.last).toLocaleDateString("es-ES")}`;
      tdName.append(a, sub);

      const td = (txt, cls) => {
        const c = document.createElement("td");
        c.textContent = txt;
        if (cls) c.className = cls;
        return c;
      };
      const del = document.createElement("button");
      del.title = "Borrar historial de este producto";
      del.append(icon("trash"));
      del.addEventListener("click", async () => {
        await api.storage.local.remove([r.k, `amzt:${r.domain}:${r.asin}`]);
        renderPrices();
      });
      const tdDel = document.createElement("td");
      tdDel.append(del);

      tr.append(
        tdName,
        td(fmt(r.now), r.now <= r.min && r.hist.length > 1 ? "low" : ""),
        td(fmt(r.min)),
        td(fmt(r.max)),
        td(nf.format(r.hist.length)),
        tdDel
      );
      tbody.append(tr);
    }
  }
  renderPrices();

  // ---------- copia de seguridad ----------
  $("#export").addEventListener("click", async () => {
    const data = await api.storage.local.get(null);
    const blob = new Blob([JSON.stringify({ miga: api.runtime.getManifest().version, data }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `miga-ajustes-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });

  $("#import").addEventListener("click", () => $("#import-file").click());
  $("#import-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const data = parsed.data || parsed;
      // Solo claves conocidas: ajustes, historial de precios y contador.
      const clean = {};
      for (const [k, v] of Object.entries(data)) {
        if (k in DEFAULTS && typeof v === typeof DEFAULTS[k]) clean[k] = v;
        else if (/^amz[t]?:/.test(k)) clean[k] = v;
        else if (k === "statsTotal" && typeof v === "number") clean[k] = v;
      }
      await api.storage.local.set(clean);
      toast("Ajustes importados");
      setTimeout(() => location.reload(), 800);
    } catch (_) {
      toast("Ese archivo no es una copia de MIGA");
    }
  });

  // ---------- restablecer ----------
  $("#reset").addEventListener("click", async () => {
    if (!confirm("¿Restablecer Make Internet Great Again? Se borrarán tus webs y el historial de precios.")) return;
    await api.storage.local.clear();
    toast("Ajustes restablecidos");
    setTimeout(() => location.reload(), 800);
  });

  // Mantener el panel al día si cambias algo desde el popup.
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if ("statsTotal" in changes) paintTotal();
    const LISTS = { disabledSites: "#list-disabled", copyFreeSites: "#list-copy", meterSites: "#list-meter" };
    for (const key of Object.keys(LISTS)) {
      if (key in changes) {
        cfg[key] = changes[key].newValue || [];
        renderList($(LISTS[key]), key);
      }
    }
  });
})();
