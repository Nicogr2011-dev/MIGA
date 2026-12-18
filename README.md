# MIGA – Make Internet Great Again

Extensión para Firefox y Chrome que quita lo que molesta de la web.

| Módulo | Qué hace | Dónde se configura |
|---|---|---|
| 🍪 Cookies y avisos | Rechaza u oculta avisos de cookies y los de «desactiva tu bloqueador» | Popup (global y por web) |
| ▶️ YouTube | Oculta Shorts, recomendaciones de portada, pantalla final, relacionados y comentarios. Los enlaces a Shorts se abren en el reproductor normal | Popup (se aplica al momento) |
| ⏩ Cuentas atrás | Los «espera 10 segundos» pasan en un momento | Panel de control |
| 👁️ Pestaña siempre visible | La web cree que la miras: no pausa, no pregunta «¿sigues ahí?», sin «¡No te vayas!» | Panel de control |
| 🛠️ Herramientas de desarrollador | F12, Ctrl+Mayús+I y Ctrl+U libres y sin detección | Panel de control |
| 📰 Muros de pago blandos | Bloquea Piano, Poool, Zephr… (si el periódico ya envía el texto) | Panel de control |
| 🔢 Contador de artículos | En los periódicos que elijas no se guardan cookies ni datos | Popup, web a web |
| 🎭 Datos falsos | Rellena formularios con datos inventados y un correo temporal | Popup |
| 🚫 Pestañas emergentes | Bloquea las pestañas de anuncios que se abren solas al hacer clic y las capas invisibles que las provocan | Automática |
| ⏩ Atajos de vídeo | `<` `>` velocidad, Alt+J / Alt+L saltos de 10 s en cualquier vídeo | Automática |
| 🖼️ Imagen dentro de imagen | Las webs ya no pueden desactivarla (Alt+P en Chrome) | Automática |
| 🖼️ Imágenes protegidas | Alt + clic derecho abre la imagen original aunque esté tapada | Automática |
| ✂️ Sin límite de caracteres | Quita el `maxlength` cuando un campo te corta el texto | Automática |
| 👁️ Ver contraseña | Botón con un ojo en los campos de contraseña que no lo tienen | Automática |
| 🗄️ Archivo | Abre la página en archive.today (Mayús: Wayback Machine) | Popup |
| 📋 Copiar y pegar libre | Desbloquea seleccionar, copiar, pegar y clic derecho en todas las webs (sobre el texto; editores y apps no se tocan). Alt + clic copia el texto de cualquier cosa, como la etiqueta de un campo o un botón. El botón del icono lo fuerza del todo en una web | Panel de control y popup |
| 📖 Modo lectura | Muestra solo el artículo, con tamaño de letra y colores ajustables | Popup o `Alt+Shift+R` (`Esc` para salir) |
| 🧱 Muros | Quita los muros de «regístrate para seguir viendo» (Pinterest, Quora, Instagram…), las barras fijas de «regístrate» o «abre la app» (Instagram, X, Facebook, Reddit…) y los de «no uses el modo incógnito». Si la ventana de login la abres tú, se respeta | Panel de control |
| 🔕 Molestias | Nunca más «¿Permitir notificaciones?» ni «¿Seguro que quieres salir?»; los vídeos que se reproducen solos se paran hasta que pulses play | Panel de control |
| 🔗 Enlaces limpios | Quita utm_, fbclid, gclid… y salta las redirecciones de Google, Facebook, Instagram, YouTube, Reddit… | Panel de control |
| 🧽 Olvidar esta web | Borra cookies y datos de la web actual (y con ello los contadores de «artículos gratis») | Botón del popup (dos pulsaciones) |
| 🛒 Amazon | Guarda en tu navegador el precio de cada producto que visitas, compara el «antes» de Amazon y enlaza a CamelCamelCamel y Keepa | Popup |

## Interfaz

- **Icono (popup):** botón de encendido para apagar MIGA en la web actual, contador de avisos quitados (en la página y en total), botones rápidos (modo lectura, copiar y pegar libre, cookies, anti-bloqueador, olvidar esta web, recargar) y tarjetas para YouTube y Amazon cuando estás en esas webs.
- **Panel de control** (rueda dentada del icono): ajustes generales, YouTube, tus listas de webs, historial de precios de Amazon, copia de seguridad y restablecer.

## Estructura

```
src/          código común a los dos navegadores
manifests/    common.json + firefox.json (MV2) / chrome.json (MV3)
build.sh      genera dist/firefox, dist/chrome y los paquetes
dist/         resultado (miga-X.Y.Z-firefox.xpi, miga-X.Y.Z-chrome.zip)
```

## Publicar una versión nueva

1. Cambia `version` en `manifests/common.json`.
2. Ejecuta `./build.sh`.
3. Firefox: sube `dist/miga-X.Y.Z-firefox.xpi` en addons.mozilla.org → Mis complementos → Subir nueva versión («Por mi cuenta»).
4. Chrome: en `chrome://extensions`, «Cargar descomprimida» con la carpeta `dist/chrome` (o pulsa recargar si ya está cargada).

## Privacidad

Nada sale de tu navegador. La única petición externa es la imagen de la gráfica de
CamelCamelCamel, que se pide al abrir el popup en una ficha de Amazon.

## Publicar una versión

1. Sube `version` en `manifests/common.json` y haz commit (su mensaje se usa como notas de la versión).
2. Ejecuta `tools/release.sh`: compila, empaqueta el `.crx`, firma Firefox en Mozilla, actualiza
   [MIGA-releases](https://github.com/Nicogr2011-dev/MIGA-releases) (descargas públicas y archivos de
   actualización) y crea las releases.

Necesita, fuera del repositorio, `~/.config/miga/chrome-key.pem` (clave de firma de Chrome: guarda
una copia) y `~/.config/miga/amo.env` (claves de la API de Mozilla).
