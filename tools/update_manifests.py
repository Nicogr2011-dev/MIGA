#!/usr/bin/env python3
"""Escribe en el repositorio público los archivos que leen los navegadores para actualizarse.

Uso: tools/update_manifests.py <dir_público> <versión> <url_descargas> <sha256_xpi> <id_chrome> <chrome: 1|0>
  updates.json → Firefox (browser_specific_settings.gecko.update_url)
  updates.xml  → Chrome/Chromium (update_url)
  README.md    → página pública con los enlaces de descarga
"""
import json, re, sys
from pathlib import Path

GECKO_ID = "cookie-banner-killer@local"
REPO = "Nicogr2011-dev/MIGA-releases"

out, version, dl, xpi_hash, appid = sys.argv[1:6]
mode = sys.argv[6] if len(sys.argv) > 6 else "0"  # 1: también Chrome · only: solo Chrome
with_chrome = mode in ("1", "only")
out = Path(out)

# Firefox: se guardan todas las versiones (Firefox elige la más alta que le sirva).
uj = out / "updates.json"
data = json.loads(uj.read_text()) if uj.exists() else {"addons": {GECKO_ID: {"updates": []}}}
firefox_version = max((u["version"] for u in data["addons"][GECKO_ID]["updates"]), key=lambda v: [int(x) for x in v.split(".")], default=version)
if mode != "only":
    updates = [u for u in data["addons"][GECKO_ID]["updates"] if u["version"] != version]
    updates.append({
        "version": version,
        "update_link": f"{dl}/miga-{version}-firefox.xpi",
        "update_hash": f"sha256:{xpi_hash}",
        "applications": {"gecko": {"strict_min_version": "121.0"}},
    })
    data["addons"][GECKO_ID]["updates"] = updates
    uj.write_text(json.dumps(data, indent=2) + "\n")
    firefox_version = version

# Chrome/Chromium: solo la última, y solo en las versiones que la incluyen.
ux = out / "updates.xml"
if with_chrome or not ux.exists():
  ux.write_text(f"""<?xml version='1.0' encoding='UTF-8'?>
<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>
  <app appid='{appid}'>
    <updatecheck codebase='{dl}/miga-{version}-chrome.crx' version='{version}' />
  </app>
</gupdate>
""")

chrome_version = re.search(r"<updatecheck[^>]*\sversion='([^']+)'", ux.read_text()).group(1)
latest = f"https://github.com/{REPO}/releases/latest/download"
(out / "README.md").write_text(f"""<p align="center">
  <img src="logo.png" width="112" height="112" alt="">
</p>

<h1 align="center">MIGA</h1>
<p align="center"><b>Make Internet Great Again</b><br>
Quita las molestias de internet en Firefox y Chrome.</p>

<p align="center">
  <a href="{latest}/miga-firefox.xpi"><img alt="Firefox {firefox_version}" src="https://img.shields.io/badge/Firefox-{firefox_version}-7c6cff?style=for-the-badge&logo=firefoxbrowser&logoColor=white"></a>
  <a href="{latest}/miga-chrome.crx"><img alt="Chrome {chrome_version}" src="https://img.shields.io/badge/Chrome-{chrome_version}-b44dff?style=for-the-badge&logo=googlechrome&logoColor=white"></a>
</p>

<p align="center"><a href="https://github.com/{REPO}/releases">Todas las versiones</a></p>

---

### Qué hace

- **Sin molestias:** avisos de cookies, muros de «regístrate» y de «desactiva tu bloqueador», «¿Permitir notificaciones?», «¿Seguro que quieres salir?» y vídeos que se reproducen solos.
- **Sin rastreo:** enlaces limpios y un botón para que una web te olvide.
- **Más control:** copiar y pegar libre, modo lectura, atajos para cualquier vídeo, ver la contraseña y YouTube sin distracciones.
- **Zona gris:** cuentas atrás rápidas, muros de pago blandos, pestañas emergentes bloqueadas y datos falsos para formularios.
- **Compras:** historial de precios de Amazon.

### Descargar

| Navegador | Descarga | Se actualiza sola |
|---|---|:---:|
| **Firefox** | [miga-firefox.xpi]({latest}/miga-firefox.xpi) | ✅ |
| **Chrome / Chromium / Brave** en Linux | [miga-chrome.crx]({latest}/miga-chrome.crx) | ✅ |
| **Chrome / Edge / Brave** en Windows o Mac | [miga-chrome.zip]({latest}/miga-chrome.zip) | Avisa |

### Instalar

<details open>
<summary><b>Firefox</b></summary>

Abre el enlace de `miga-firefox.xpi` y pulsa «Añadir». Está firmada por Mozilla.
</details>

<details>
<summary><b>Chrome / Chromium en Linux</b></summary>

Descarga `miga-chrome.crx`, abre `chrome://extensions`, activa el «Modo de desarrollador» (arriba a la derecha) y arrastra el archivo a la página.
</details>

<details>
<summary><b>Chrome, Edge o Brave en Windows o Mac</b></summary>

Google no deja instalar extensiones de fuera de su tienda con el `.crx`. Descomprime `miga-chrome.zip` en una carpeta que no vayas a borrar, abre `chrome://extensions` (o `edge://extensions`), activa el «Modo de desarrollador» y pulsa «Cargar descomprimida». No se actualiza sola, pero el icono de MIGA te avisa cuando hay una versión nueva.
</details>

### Actualizaciones

Firefox recibe todas las versiones; Chrome/Chromium, solo las grandes. Los navegadores comprueban cada pocas horas si hay versión nueva (`updates.json` y `updates.xml` de este repositorio). Para comprobarlo al momento:
- **Firefox:** `about:addons` → rueda dentada → «Buscar actualizaciones».
- **Chrome/Chromium:** `chrome://extensions` → «Modo de desarrollador» → «Actualizar».
""")

print("updates.json, updates.xml y README.md listos")
