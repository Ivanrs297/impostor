# El Impostor

Juego de fiesta para 3 o más personas: https://ivanrs297.github.io/impostor/

Se juega de dos formas:

- **Con salas:** el organizador crea una partida y los demás entran escaneando un QR, cada quien desde su celular.
- **Con un solo celular** que se van pasando.

## Cómo se juega

1. Reúne a los jugadores y elige las categorías.
2. Cada quien ve su palabra en secreto. El impostor **no tiene palabra** (puede ver la categoría si la opción está activada).
3. Por turnos, cada jugador dice algo relacionado con la palabra secreta. La app propone una pregunta guía en cada turno.
4. El impostor escucha, finge y miente para no ser descubierto.
5. Debatan (hay un temporizador opcional) y voten en secreto.
6. Si atrapan al impostor, tiene una última oportunidad: si adivina la palabra, gana igual.

**Puntos:** si atrapan al impostor, los demás jugadores ganan 1 punto cada uno; el impostor gana 2 si escapa o adivina la palabra.

## Estructura

- `index.html`, `style.css`, `app.js`: la página y el modo de un solo celular.
- `online.js`: las salas, del lado del celular.
- `words.js`: palabras y preguntas. Las usan la página y el servidor.
- `server/`: el servidor de salas (Cloudflare Workers y Durable Objects).

## Probar en local

```bash
cd server && npm install && npm run dev
```

En otra terminal, desde la raíz del proyecto:

```bash
python3 -m http.server 8000
```

Entra a http://localhost:8000. Las pruebas corren con `npm test` y, con el servidor abierto, `node test/red.mjs`.

## Publicar

La página se publica sola al subir cambios a `main`. El servidor se publica aparte, también después de cambiar `words.js`:

```bash
cd server && npm run deploy
```

## Límites

El servidor está pensado para no salir del plan gratis de Cloudflare. Los topes y la caducidad de las salas están en `server/src/limits.js`, y los límites por dirección IP en `server/wrangler.jsonc`. Para probarlos sin esperar:

```bash
cd server && npx wrangler dev --port 8788 --var ACELERAR:200
```

Y en otra terminal, dentro de `server/`: `node test/caduca.mjs`.

## Publicar

El juego está en https://finge.pages.dev y también en https://ivanrs297.github.io/impostor/ (GitHub Pages, se actualiza con cada push a `main`). Dentro de `server/`:

```bash
npm run deploy   # servidor de salas
npm run pagina   # página en finge.pages.dev
```

La imagen para compartir y los íconos se regeneran con `sh arte/generar.sh`.

Las mascotas están en `mascots.js`. Debe haber al menos una por jugador.
