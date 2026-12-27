#!/bin/sh
# Regenera og.png y los íconos a partir de arte/og.html y favicon.svg (macOS con Google Chrome).
set -e
cd "$(dirname "$0")/.."
TMP=$(mktemp -d)
python3 -m http.server 8799 --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null; wait $SERVER 2>/dev/null || true; rm -rf "$TMP"' EXIT
sleep 1
foto() {
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --hide-scrollbars \
    --user-data-dir="$TMP/chrome" --virtual-time-budget=4000 --window-size="$2" --screenshot="$TMP/$3" "$1" >/dev/null 2>&1
}
# sips recorta desde el centro: por eso el contenido va centrado en capturas más altas.
foto http://127.0.0.1:8799/arte/og.html 1200,900 og.png
# El ícono de teléfono va sin esquinas redondas: cada sistema las recorta.
{ echo '<body style="margin:138px 0 0"><style>svg{display:block;width:1024px}</style>'; sed 's/ rx="14"//' favicon.svg; } > arte/icono.tmp.html
foto http://127.0.0.1:8799/arte/icono.tmp.html 1024,1300 icono.png
rm arte/icono.tmp.html
sips -c 630 1200 "$TMP/og.png" --out og.png >/dev/null
sips -c 1024 1024 "$TMP/icono.png" --out "$TMP/i.png" >/dev/null
for n in 48 180 192 512; do sips -z $n $n "$TMP/i.png" --out "icono-$n.png" >/dev/null; done
