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
