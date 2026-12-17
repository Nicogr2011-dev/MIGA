#!/usr/bin/env bash
# Genera dist/firefox, dist/chrome y sus paquetes a partir de src/ y manifests/.
set -euo pipefail
cd "$(dirname "$0")"
VERSION=$(python3 -c "import json;print(json.load(open('manifests/common.json'))['version'])")
rm -rf dist && mkdir -p dist

for target in firefox chrome; do
  out="dist/$target"
  mkdir -p "$out/icons"
  cp src/*.js src/*.css src/*.html "$out/"
  for s in 16 32 48 128; do rsvg-convert -w $s -h $s src/icons/icon.svg -o "$out/icons/icon$s.png"; done
  python3 - "$target" "$out/manifest.json" <<'PY'
import json, sys
target, dest = sys.argv[1], sys.argv[2]
m = json.load(open("manifests/common.json"))
m.update(json.load(open(f"manifests/{target}.json")))
m["content_scripts"] = m["content_scripts"] + m.pop("extra_content_scripts", [])
# manifest_version primero, por legibilidad
m = {"manifest_version": m.pop("manifest_version"), **m}
json.dump(m, open(dest, "w"), indent=2, ensure_ascii=False)
PY
done

(cd dist/firefox && zip -qr "../miga-$VERSION-firefox.xpi" .)
(cd dist/chrome && zip -qr "../miga-$VERSION-chrome.zip" .)
echo "Listo: dist/miga-$VERSION-firefox.xpi y dist/miga-$VERSION-chrome.zip"
