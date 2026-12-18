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
    copyFreeAuto: true, // desbloquear copiar/clic derecho en todas las webs (solo en el texto)
    copyFreeSites: [], // webs con todo forzado
    // Amazon
    amazon: true,
    // Modo lectura
    readerFont: 20,
    readerTheme: "light", // light | sepia | dark
    // Muros y molestias
    loginWalls: true, // «regístrate para seguir viendo»
    incognitoWalls: true, // «no uses el modo incógnito»
    blockNotifications: true, // «¿Permitir notificaciones?»
    blockLeaveDialogs: true, // «¿Seguro que quieres salir?»
    stopAutoplay: true, // vídeos que se reproducen solos
    cleanLinks: true, // utm_, fbclid y redirecciones
    // Zona gris
    skipCountdowns: true, // «espera 10 segundos»
    alwaysVisible: true, // la web cree que siempre la miras
    devtoolsFree: true, // F12 y compañía, sin detección
    softPaywalls: true, // bloquear los scripts de muros de pago (Piano, Poool…)
    meterSites: [], // periódicos donde el contador de artículos gratis no avanza
    blockPopups: true, // pestañas que se abren solas al hacer clic
    // Vídeos, imágenes y formularios
    videoKeys: true, // < > velocidad, Alt+J / Alt+L saltos de 10 s
    pipFree: true, // imagen dentro de imagen en cualquier vídeo (Alt+P)
    saveImages: true, // Alt + clic derecho abre la imagen original
    noMaxLength: true, // quitar el límite de caracteres cuando te corta
    showPassword: true, // botón para ver la contraseña
  },
  get() {
    return this.api.storage.local.get(this.DEFAULTS);
  },
};
