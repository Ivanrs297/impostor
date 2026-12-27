# 🕵️ El Impostor

Juego de fiesta para 3 o más personas en un solo celular que se van pasando.

## Cómo se juega

1. Agrega a los jugadores y elige las categorías.
2. Pásense el celular: cada quien ve su palabra en secreto. El impostor **no tiene palabra** (puede ver la categoría si la opción está activada).
3. Por turnos, cada jugador dice algo relacionado con la palabra secreta. La app propone una pregunta guía en cada turno.
4. El impostor escucha, finge y miente para no ser descubierto.
5. Debatan (hay un temporizador opcional) y voten en secreto.
6. Si atrapan al impostor, tiene una última oportunidad: si adivina la palabra, gana igual.

**Puntos:** cada civil gana 1 punto si atrapan al impostor; el impostor gana 2 si escapa o adivina la palabra.

## Ejecutar

No necesita instalar nada: abre `index.html` en el navegador o sírvelo con:

```bash
python3 -m http.server 8000
```

y entra a http://localhost:8000.

## Personalizar palabras

Edita `words.js` para agregar categorías o palabras.
