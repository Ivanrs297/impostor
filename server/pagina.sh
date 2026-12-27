#!/bin/sh
# Publica la página en https://finge.pages.dev. Copia solo los archivos del juego, nunca la carpeta completa.
set -e
cd "$(dirname "$0")"
rm -rf .wrangler/pagina
mkdir -p .wrangler/pagina
(cd .. && cp -R index.html style.css app.js words.js mascots.js online.js fonts vendor server/.wrangler/pagina/)
npx wrangler pages deploy .wrangler/pagina --project-name finge --branch main --commit-dirty=true
