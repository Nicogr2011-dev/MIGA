#!/usr/bin/env python3
"""Firma un .xpi en addons.mozilla.org (canal oculto, «On your own») y descarga el archivo firmado.

Uso: tools/amo_sign.py dist/miga-X.Y.Z-firefox.xpi dist/miga-X.Y.Z-firefox-signed.xpi

Las claves de la API se leen de ~/.config/miga/amo.env (nunca del repositorio):
    AMO_JWT_ISSUER=user:12345:67
    AMO_JWT_SECRET=...
Se generan en https://addons.mozilla.org/developers/addon/api/key/
"""
import base64, hashlib, hmac, json, os, secrets, sys, time, urllib.error, urllib.request, uuid
from pathlib import Path

API = "https://addons.mozilla.org/api/v5"
ADDON = "cookie-banner-killer@local"


def load_keys():
    env = Path.home() / ".config/miga/amo.env"
    vals = {}
    if env.exists():
        for line in env.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                vals[k.strip()] = v.strip().strip('"').strip("'")
    vals.update({k: v for k, v in os.environ.items() if k.startswith("AMO_JWT_")})
    if not vals.get("AMO_JWT_ISSUER") or not vals.get("AMO_JWT_SECRET"):
        sys.exit(f"Faltan las claves de la API de Mozilla en {env}")
    return vals["AMO_JWT_ISSUER"], vals["AMO_JWT_SECRET"]


def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=")


def token(issuer, secret):
    now = int(time.time())
    head = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    body = b64(json.dumps({"iss": issuer, "jti": secrets.token_hex(16), "iat": now, "exp": now + 60}).encode())
    sig = b64(hmac.new(secret.encode(), head + b"." + body, hashlib.sha256).digest())
    return (head + b"." + body + b"." + sig).decode()


def call(method, url, keys, data=None, ctype=None, raw=False):
    req = urllib.request.Request(url if url.startswith("http") else API + url, data=data, method=method)
    req.add_header("Authorization", "JWT " + token(*keys))
    req.add_header("User-Agent", "miga-release/1.0")
    if ctype:
        req.add_header("Content-Type", ctype)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            body = r.read()
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {url} → {e.code}: {e.read().decode(errors='replace')[:800]}")
    return body if raw else json.loads(body or b"{}")


def multipart(fields, file_field, path):
    boundary = uuid.uuid4().hex
    out = []
    for k, v in fields.items():
        out.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    out.append(
        f'--{boundary}\r\nContent-Disposition: form-data; name="{file_field}"; filename="{Path(path).name}"\r\n'
        f"Content-Type: application/x-xpinstall\r\n\r\n".encode()
    )
    out.append(Path(path).read_bytes())
    out.append(f"\r\n--{boundary}--\r\n".encode())
    return b"".join(out), f"multipart/form-data; boundary={boundary}"


def main(src, dest):
    keys = load_keys()
    version = json.loads(__import__("zipfile").ZipFile(src).read("manifest.json"))["version"]
    print(f"Subiendo {src} (versión {version})…")
    body, ctype = multipart({"channel": "unlisted"}, "upload", src)
    up = call("POST", "/addons/upload/", keys, body, ctype)
    for _ in range(60):
        if up.get("processed"):
            break
        time.sleep(5)
        up = call("GET", f"/addons/upload/{up['uuid']}/", keys)
    if not up.get("valid"):
        sys.exit("La validación ha fallado:\n" + json.dumps(up.get("validation"), indent=2)[:3000])
    print("Validada. Creando la versión…")
    ver = call("POST", f"/addons/addon/{ADDON}/versions/", keys, json.dumps({"upload": up["uuid"]}).encode(), "application/json")
    for _ in range(120):
        f = ver.get("file") or {}
        if f.get("status") == "public" and f.get("url"):
            break
        if f.get("status") == "disabled":
            sys.exit("Mozilla ha rechazado la firma.")
        time.sleep(5)
        ver = call("GET", f"/addons/addon/{ADDON}/versions/v{version}/", keys)
    else:
        sys.exit("La firma tarda demasiado; vuelve a ejecutar más tarde.")
    print("Firmada. Descargando…")
    Path(dest).write_bytes(call("GET", ver["file"]["url"], keys, raw=True))
    print(f"Listo: {dest}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
