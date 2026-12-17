/* MIGA · ajustes compartidos por todos los módulos, el popup y el fondo. */
globalThis.MIGA = globalThis.MIGA || {
  api: globalThis.browser ?? globalThis.chrome,
  DEFAULTS: {
    // Cookies y avisos anti-bloqueador
    enabled: true, // módulo de cookies activado
    disabledSites: [], // webs donde no se tocan cookies ni avisos
    antiAdblock: true,
    // YouTube
    ytShorts: true,
    ytHome: true,
    ytEndscreen: true,
    ytSidebar: false,
    ytComments: false,
    // Copiar y pegar libre (por web)
    copyFreeSites: [],
    // Amazon
    amazon: true,
    // Modo lectura
    readerFont: 20,
    readerTheme: "light", // light | sepia | dark
  },
  get() {
    return this.api.storage.local.get(this.DEFAULTS);
  },
};
