#!/usr/bin/env python3
"""Escribe en el repositorio público los archivos que leen los navegadores para actualizarse.

Uso: tools/update_manifests.py <dir_público> <versión> <url_descargas> <sha256_xpi> <id_chrome>
  updates.json → Firefox (browser_specific_settings.gecko.update_url)
  updates.xml  → Chrome/Chromium (update_url)
  README.md    → página pública con los enlaces de descarga
"""
import json, sys
from pathlib import Path

GECKO_ID = "cookie-banner-killer@local"
REPO = "Nicogr2011-dev/MIGA-releases"

out, version, dl, xpi_hash, appid = sys.argv[1:6]
out = Path(out)

# Firefox: se guardan todas las versiones (Firefox elige la más alta que le sirva).
uj = out / "updates.json"
data = json.loads(uj.read_text()) if uj.exists() else {"addons": {GECKO_ID: {"updates": []}}}
updates = [u for u in data["addons"][GECKO_ID]["updates"] if u["version"] != version]
updates.append({
    "version": version,
    "update_link": f"{dl}/miga-{version}-firefox.xpi",
    "update_hash": f"sha256:{xpi_hash}",
    "applications": {"gecko": {"strict_min_version": "121.0"}},
})
data["addons"][GECKO_ID]["updates"] = updates
uj.write_text(json.dumps(data, indent=2) + "\n")

# Chrome/Chromium: solo la última.
(out / "updates.xml").write_text(f"""<?xml version='1.0' encoding='UTF-8'?>
<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>
  <app appid='{appid}'>
    <updatecheck codebase='{dl}/miga-{version}-chrome.crx' version='{version}' />
  </app>
</gupdate>
""")

latest = f"https://github.com/{REPO}/releases/latest/download"
(out / "README.md").write_text(f"""# Make Internet Great Again (MIGA)

Extensión para Firefox y Chrome/Chromium que quita las molestias de internet: avisos de cookies,
muros de «regístrate» y de «desactiva tu bloqueador», notificaciones, vídeos que se reproducen solos,
rastreo en los enlaces, cuentas atrás, y mucho más. Incluye YouTube sin distracciones, copiar y pegar
libre, modo lectura y comparador de precios de Amazon.

**Última versión: {version}** · [Todas las versiones](https://github.com/{REPO}/releases)

## Descargar

| Navegador | Descarga | Se actualiza sola |
|---|---|---|
| Firefox | [miga-firefox.xpi]({latest}/miga-firefox.xpi) | Sí |
| Chrome / Chromium / Brave… (Linux) | [miga-chrome.crx]({latest}/miga-chrome.crx) | Sí |
| Chrome (cualquier sistema, sin actualizaciones) | [miga-chrome.zip]({latest}/miga-chrome.zip) | No |

## Instalar

**Firefox:** abre el enlace de `miga-firefox.xpi` y pulsa «Añadir». Está firmada por Mozilla.

**Chrome / Chromium en Linux:** descarga `miga-chrome.crx`, abre `chrome://extensions`, activa el
«Modo de desarrollador» (arriba a la derecha) y arrastra el archivo a la página.

**Chrome en Windows o Mac:** Google no deja instalar extensiones de fuera de su tienda con el
`.crx`. Descomprime `miga-chrome.zip`, abre `chrome://extensions`, activa el «Modo de desarrollador»
y pulsa «Cargar descomprimida». Así no se actualiza sola: repite el paso con cada versión nueva.

## Actualizaciones

Firefox y Chrome/Chromium comprueban cada pocas horas si hay versión nueva (`updates.json` y
`updates.xml` de este repositorio) y la instalan solas. Para comprobarlo al momento:
- Firefox: `about:addons` → rueda dentada → «Buscar actualizaciones».
- Chrome/Chromium: `chrome://extensions` → «Modo de desarrollador» → «Actualizar».
""")
print("updates.json, updates.xml y README.md listos")
