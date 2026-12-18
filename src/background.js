/* MIGA · proceso de fondo: contador del icono y atajo del modo lectura. */
const api = globalThis.browser ?? globalThis.chrome;
const action = api.action ?? api.browserAction; // MV3 (Chrome) / MV2 (Firefox)

// ---------- contador de avisos quitados por pestaña ----------
// En Chrome el proceso de fondo se duerme, así que se guarda en storage.session si existe.
const mem = new Map();
const store = api.storage.session
  ? {
      get: async (k) => (await api.storage.session.get(k))[k],
      set: (k, v) => api.storage.session.set({ [k]: v }),
      del: (k) => api.storage.session.remove(k),
    }
  : { get: async (k) => mem.get(k), set: async (k, v) => mem.set(k, v), del: async (k) => mem.delete(k) };

const key = (tabId) => `tab-${tabId}`;
let queue = Promise.resolve(); // serializa escrituras de varios iframes

api.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== "cbk-count" || !sender.tab) return;
  const slot = `${sender.frameId}:${msg.src || "cookies"}`;
  const tabId = sender.tab.id;
  queue = queue
    .then(async () => {
      const k = key(tabId);
      const data = (await store.get(k)) || {};
      const delta = msg.count - (data[slot] || 0);
      data[slot] = msg.count;
      if (delta > 0) {
        const { statsTotal = 0 } = await api.storage.local.get({ statsTotal: 0 });
        await api.storage.local.set({ statsTotal: statsTotal + delta });
      }
      await store.set(k, data);
      const total = Object.values(data).reduce((a, b) => a + b, 0);
      await action.setBadgeText({ tabId, text: total ? String(total) : "" });
      await action.setBadgeBackgroundColor({ tabId, color: "#2e7d32" });
    })
    .catch(() => {});
});

// Solo el popup y el panel (páginas de la extensión), nunca una web.
const fromExtension = (s) => !!s.url && s.url.startsWith(api.runtime.getURL(""));

// Total de avisos quitados en una pestaña (para el popup).
api.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== "miga-tab-count" || !fromExtension(sender)) return;
  return store.get(key(msg.tabId)).then((data) => ({
    count: Object.values(data || {}).reduce((a, b) => a + b, 0),
  }));
});

// ---------- Alt + clic derecho: abrir la imagen original en otra pestaña ----------
api.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== "miga-open-image" || !sender.tab) return;
  let u;
  try { u = new URL(msg.url); } catch (_) { return; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return;
  api.tabs.create({ url: u.href, index: sender.tab.index + 1, openerTabId: sender.tab.id });
});

// ---------- Olvidar esta web: borrar sus cookies ----------
const MULTI_TLD = /\.(co|com|org|net|gob|gov|ac|edu)\.[a-z]{2}$/;
function baseDomain(host) {
  const parts = host.replace(/^www\./, "").split(".");
  const n = MULTI_TLD.test(host) ? 3 : 2;
  return parts.slice(-n).join(".");
}

async function forgetCookies(host) {
  const base = baseDomain(host);
  const seen = new Map();
  const queries = [
    { domain: base, partitionKey: {} }, // Firefox: también las particionadas
    { domain: base },
    { partitionKey: { topLevelSite: `https://${base}` } }, // terceros guardados bajo esta web
  ];
  for (const q of queries) {
    try {
      for (const c of await api.cookies.getAll(q)) {
        seen.set(JSON.stringify([c.domain, c.path, c.name, c.storeId, c.partitionKey ?? null, c.firstPartyDomain ?? null]), c);
      }
    } catch (_) {}
  }
  let n = 0;
  for (const c of seen.values()) {
    const details = {
      url: `${c.secure ? "https" : "http"}://${c.domain.replace(/^\./, "")}${c.path}`,
      name: c.name,
      storeId: c.storeId,
    };
    if (c.partitionKey) details.partitionKey = c.partitionKey;
    if (c.firstPartyDomain) details.firstPartyDomain = c.firstPartyDomain;
    try {
      if (await api.cookies.remove(details)) n++;
    } catch (_) {}
  }
  return { base, cookies: n };
}

api.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== "miga-forget" || !fromExtension(sender)) return;
  return forgetCookies(msg.host);
});

api.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === "loading") store.del(key(tabId));
});
api.tabs.onRemoved.addListener((tabId) => store.del(key(tabId)));

// ---------- Alt+Shift+R: modo lectura ----------
api.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-reader") return;
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (tab) api.tabs.sendMessage(tab.id, { type: "miga-reader-toggle" }, { frameId: 0 }).catch(() => {});
});

// ---------- Muros de pago blandos: bloquear los scripts que los montan ----------
// Solo sirve cuando el periódico ya envía el texto y lo tapa después con estos servicios.
const PAYWALL_HOSTS = [
  "tinypass.com", "piano.io", "poool.fr", "poool.tech", "zephr.com", "laterpay.net",
  "pelcro.com", "evolok.net", "qiota.com", "paywall.ninja", "steadyhq.com",
];
const hostOf = (u) => { try { return new URL(u).hostname; } catch (_) { return ""; } };
const matchesHost = (h, list) => list.some((d) => h === d || h.endsWith("." + d));

let bgCfg = null;
const loadCfg = async () => { bgCfg = await api.storage.local.get({ softPaywalls: true, disabledSites: [], meterSites: [] }); syncChromeRules(); };
loadCfg();
api.storage.onChanged.addListener((ch, area) => {
  if (area === "local" && (ch.softPaywalls || ch.disabledSites || ch.meterSites)) loadCfg();
});

// Web desde la que se pide (para respetar «apagado en esta web»).
const pageHost = (d) => hostOf(d.documentUrl || d.originUrl || d.initiator || "");

if (api.webRequest && api.webRequest.onBeforeRequest && !api.declarativeNetRequest) {
  // Firefox (MV2): webRequest con bloqueo.
  api.webRequest.onBeforeRequest.addListener(
    (d) => {
      if (!bgCfg || !bgCfg.softPaywalls) return;
      if (bgCfg.disabledSites.includes(pageHost(d))) return;
      return { cancel: true };
    },
    { urls: PAYWALL_HOSTS.flatMap((h) => [`*://${h}/*`, `*://*.${h}/*`]), types: ["script", "xmlhttprequest", "sub_frame", "stylesheet"] },
    ["blocking"]
  );

  // Contador de artículos: a estos periódicos no se les mandan ni se les guardan cookies.
  const meterUrls = ["http://*/*", "https://*/*"];
  api.webRequest.onBeforeSendHeaders.addListener(
    (d) => {
      if (!bgCfg || !matchesHost(hostOf(d.url), bgCfg.meterSites)) return;
      return { requestHeaders: d.requestHeaders.filter((h) => h.name.toLowerCase() !== "cookie") };
    },
    { urls: meterUrls },
    ["blocking", "requestHeaders"]
  );
  api.webRequest.onHeadersReceived.addListener(
    (d) => {
      if (!bgCfg || !matchesHost(hostOf(d.url), bgCfg.meterSites)) return;
      return { responseHeaders: d.responseHeaders.filter((h) => h.name.toLowerCase() !== "set-cookie") };
    },
    { urls: meterUrls },
    ["blocking", "responseHeaders"]
  );
}

// Chrome (MV3): reglas dinámicas equivalentes.
async function syncChromeRules() {
  const dnr = api.declarativeNetRequest;
  if (!dnr || !bgCfg) return;
  const rules = [];
  if (bgCfg.softPaywalls) {
    rules.push({
      id: 1, priority: 1, action: { type: "block" },
      condition: { requestDomains: PAYWALL_HOSTS, resourceTypes: ["script", "xmlhttprequest", "sub_frame", "stylesheet"], excludedInitiatorDomains: bgCfg.disabledSites.length ? bgCfg.disabledSites : undefined },
    });
  }
  if (bgCfg.meterSites.length) {
    rules.push({
      id: 2, priority: 1,
      action: { type: "modifyHeaders", requestHeaders: [{ header: "cookie", operation: "remove" }], responseHeaders: [{ header: "set-cookie", operation: "remove" }] },
      condition: { requestDomains: bgCfg.meterSites },
    });
  }
  for (const r of rules) if (r.condition.excludedInitiatorDomains === undefined) delete r.condition.excludedInitiatorDomains;
  const old = (await dnr.getDynamicRules()).map((r) => r.id);
  await dnr.updateDynamicRules({ removeRuleIds: old, addRules: rules }).catch(() => {});
}

// Al entrar en un periódico con contador, se borran también las cookies que pusiera por JavaScript.
api.tabs.onUpdated.addListener((_tabId, info, tab) => {
  const url = info.url || tab?.url;
  if (info.status !== "loading" || !url || !bgCfg) return;
  const h = hostOf(url);
  if (matchesHost(h, bgCfg.meterSites)) forgetCookies(h);
});

// ---------- Aviso de versión nueva (solo Chrome cargada «descomprimida», que no se actualiza sola) ----------
const UPDATES_XML = "https://raw.githubusercontent.com/Nicogr2011-dev/MIGA-releases/main/updates.xml";
function isNewer(a, b) {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}
async function checkUpdate() {
  try {
    const self = await api.management.getSelf();
    if (self.installType !== "development") return api.storage.local.remove("updateAvailable"); // .crx: se actualiza sola
    const xml = await (await fetch(UPDATES_XML, { cache: "no-store" })).text();
    const latest = (xml.match(/<updatecheck[^>]*\sversion='([^']+)'/) || [])[1];
    if (latest && isNewer(latest, api.runtime.getManifest().version)) {
      await api.storage.local.set({ updateAvailable: latest });
      action.setBadgeText({ text: "↑" });
      action.setBadgeBackgroundColor({ color: "#f59e0b" });
      action.setTitle({ title: `Make Internet Great Again · versión ${latest} disponible` });
    } else {
      await api.storage.local.remove("updateAvailable");
    }
  } catch (_) {}
}
if (typeof api.runtime.getBrowserInfo !== "function" && api.management) { // Chrome (Firefox se actualiza solo)
  checkUpdate();
  api.runtime.onStartup.addListener(checkUpdate);
  if (api.alarms) {
    api.alarms.create("miga-update", { periodInMinutes: 360 });
    api.alarms.onAlarm.addListener((a) => { if (a.name === "miga-update") checkUpdate(); });
  }
}
