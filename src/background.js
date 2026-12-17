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
  const tabId = sender.tab.id;
  queue = queue
    .then(async () => {
      const k = key(tabId);
      const data = (await store.get(k)) || {};
      const delta = msg.count - (data[sender.frameId] || 0);
      data[sender.frameId] = msg.count;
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
