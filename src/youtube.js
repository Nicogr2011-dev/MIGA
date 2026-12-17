/* MIGA · YouTube sin distracciones.
 * Pone en <html> los atributos que activan youtube.css y redirige los Shorts
 * al reproductor normal. Los cambios del popup se aplican al momento. */
(() => {
  "use strict";
  const { api } = globalThis.MIGA;
  const ROOT = document.documentElement;

  const FLAGS = {
    ytShorts: "data-miga-yt-shorts",
    ytHome: "data-miga-yt-home",
    ytEndscreen: "data-miga-yt-endscreen",
    ytSidebar: "data-miga-yt-sidebar",
    ytComments: "data-miga-yt-comments",
  };

  let cfg = { ...globalThis.MIGA.DEFAULTS };

  function apply() {
    const off = cfg.disabledSites.includes(location.hostname);
    for (const [key, attr] of Object.entries(FLAGS)) {
      ROOT.toggleAttribute(attr, !off && !!cfg[key]);
    }
    if (off) return;
    redirectShorts();
  }

  // /shorts/ID  ->  /watch?v=ID  (mismo vídeo, reproductor normal, sin scroll infinito)
  function redirectShorts() {
    if (!cfg.ytShorts) return;
    const m = location.pathname.match(/^\/shorts\/([\w-]{6,})/);
    if (m) location.replace(`/watch?v=${m[1]}`);
  }

  globalThis.MIGA.get().then((c) => {
    cfg = c;
    apply();
  });

  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    let touched = false;
    for (const key of [...Object.keys(FLAGS), "disabledSites"]) {
      if (key in changes) {
        cfg[key] = changes[key].newValue;
        touched = true;
      }
    }
    if (touched) apply();
  });

  // YouTube es una web de una sola página: escuchamos sus navegaciones internas.
  document.addEventListener("yt-navigate-start", redirectShorts);
  document.addEventListener("yt-navigate-finish", redirectShorts);
  window.addEventListener("popstate", redirectShorts);
})();
