#!/usr/bin/env bash
# Publica la versión de manifests/common.json en todas partes:
#   1. Compila Firefox y Chrome (build.sh).
#   2. Empaqueta el .crx de Chrome/Chromium firmado con ~/.config/miga/chrome-key.pem.
#   3. Firma el .xpi de Firefox en Mozilla con la API (claves en ~/.config/miga/amo.env).
#   4. Actualiza el repositorio público (updates.json, updates.xml, README) y crea su release.
#   5. Etiqueta y crea la release en este repositorio privado.
# Firefox se publica siempre. Chrome solo con --chrome (en las versiones grandes): sin esa opción,
# Chrome sigue en su última versión y la release lleva otra vez sus archivos para que
# «descargar la última versión» funcione en los dos navegadores.
#   tools/release.sh            → solo Firefox
#   tools/release.sh --chrome   → Firefox y Chrome
# Las extensiones instaladas leen updates.json / updates.xml y se actualizan solas.
set -euo pipefail
cd "$(dirname "$0")/.."

CHROME=0
[ "${1:-}" = "--chrome" ] && CHROME=1
PUBLIC_REPO="Nicogr2011-dev/MIGA-releases"
PUBLIC_DIR="${MIGA_PUBLIC_DIR:-$HOME/MIGA-releases}"
KEY="$HOME/.config/miga/chrome-key.pem"
V=$(python3 -c "import json;print(json.load(open('manifests/common.json'))['version'])")
DL="https://github.com/$PUBLIC_REPO/releases/download/v$V"

[ -f "$KEY" ] || { echo "Falta la clave de Chrome: $KEY"; exit 1; }
[ -d "$PUBLIC_DIR/.git" ] || git clone -q "https://github.com/$PUBLIC_REPO.git" "$PUBLIC_DIR"
if git -C "$PUBLIC_DIR" ls-remote --tags origin "v$V" | grep -q .; then echo "La v$V ya está publicada"; exit 1; fi

echo "== 1/5 Compilando $V"
./build.sh

echo "== 2/5 Chrome"
if [ "$CHROME" = 1 ]; then
tmp=$(mktemp -d)
cp -r dist/chrome "$tmp/miga"
chromium --headless=new --no-sandbox --user-data-dir="$tmp/prof" \
  --pack-extension="$tmp/miga" --pack-extension-key="$KEY" >/dev/null 2>&1 || true
[ -f "$tmp/miga.crx" ] || { echo "No se pudo crear el .crx"; exit 1; }
mv "$tmp/miga.crx" "dist/miga-$V-chrome.crx"
rm -rf "$tmp"
else
  echo "(sin cambios: sigue la última versión de Chrome; usa --chrome para publicarla)"
fi
APPID=$(openssl pkey -in "$KEY" -pubout -outform DER 2>/dev/null | sha256sum | cut -c1-32 | tr '0-9a-f' 'a-p')

echo "== 3/5 Firmando Firefox en Mozilla"
mv "dist/miga-$V-firefox.xpi" "dist/miga-$V-firefox-unsigned.xpi"
python3 tools/amo_sign.py "dist/miga-$V-firefox-unsigned.xpi" "dist/miga-$V-firefox.xpi"

echo "== 4/5 Repositorio público"
git -C "$PUBLIC_DIR" pull -q --rebase 2>/dev/null || true
XPI_HASH=$(sha256sum "dist/miga-$V-firefox.xpi" | cut -d' ' -f1)
python3 tools/update_manifests.py "$PUBLIC_DIR" "$V" "$DL" "$XPI_HASH" "$APPID" "$CHROME"
git -C "$PUBLIC_DIR" add -A
git -C "$PUBLIC_DIR" commit -qm "Versión $V"
git -C "$PUBLIC_DIR" push -q origin HEAD:main
# Cada archivo dos veces: con versión (para las actualizaciones) y con nombre fijo (para «última versión»).
assets=()
cp "dist/miga-$V-firefox.xpi" dist/miga-firefox.xpi
assets+=("dist/miga-$V-firefox.xpi" dist/miga-firefox.xpi)
if [ "$CHROME" = 1 ]; then
  for f in chrome.crx chrome.zip; do
    cp "dist/miga-$V-$f" "dist/miga-$f"
    assets+=("dist/miga-$V-$f" "dist/miga-$f")
  done
else
  # Los de Chrome de la última release, con su nombre fijo.
  rm -f dist/miga-chrome.crx dist/miga-chrome.zip
  gh release download --repo "$PUBLIC_REPO" --pattern "miga-chrome.*" --dir dist --clobber
  assets+=(dist/miga-chrome.crx dist/miga-chrome.zip)
fi
NOTES=$(git log -1 --format=%B | sed '/^Co-Authored-By/d')
gh release create "v$V" "${assets[@]}" --repo "$PUBLIC_REPO" --title "MIGA $V" --notes "$NOTES" --latest

echo "== 5/5 Repositorio privado"
git tag "v$V" && git push -q origin main "v$V"
priv=("dist/miga-$V-firefox.xpi")
[ "$CHROME" = 1 ] && priv+=("dist/miga-$V-chrome.crx" "dist/miga-$V-chrome.zip")
gh release create "v$V" "${priv[@]}" --title "MIGA $V" --notes "$NOTES"

echo "Publicada la $V: https://github.com/$PUBLIC_REPO/releases/tag/v$V"
