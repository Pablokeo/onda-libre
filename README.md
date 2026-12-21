# Emisiones Pablokeo

Radio en directo por internet: busca emisoras, guárdalas en favoritas, mira las últimas que escuchaste y programa el apagado.

Las emisoras salen del directorio público y gratuito [Radio Browser](https://www.radio-browser.info/). La app no guarda audio ni datos tuyos fuera de tu dispositivo: las favoritas y las recientes se quedan en tu navegador.

## Mis emisoras

Arriba del todo salen siempre tus emisoras fijas (ahora: Onda Cero Madrid y Canal Fiesta Radio). Para cambiarlas, edita la lista `MY_STATIONS` en `lib.js`.

Algunas emisoras (como Onda Cero) emiten en formato HLS (`.m3u8`). Safari lo reproduce solo; en Chrome y otros navegadores la app carga automáticamente un pequeño reproductor (hls.js) la primera vez que haga falta.

## Solo emisoras en español

La app muestra solo emisoras en español: las marcadas en el directorio como español (en cualquiera de sus variantes) y las que no indican idioma pero son de España o de un país hispanohablante. Las marcadas en otros idiomas (catalán, inglés, euskera, gallego…) no aparecen. La regla está en `isSpanishStation`, en `lib.js`.

## Ocultar emisoras

Cada emisora tiene un botón 🚫 para ocultarla: deja de salir en búsquedas, categorías, Mis emisoras, Favoritas y Recientes. Abajo del todo, en "Emisoras ocultas", puedes volver a mostrarlas. Se guardan en tu dispositivo.

## Probarla en tu ordenador

Hace falta un pequeño servidor local; abrir `index.html` con doble clic no basta, porque el navegador bloquea parte de la app.

1. Instala [Node.js](https://nodejs.org/) si no lo tienes.
2. Abre una terminal en esta carpeta y ejecuta:
   ```
   npx serve .
   ```
3. Abre en el navegador la dirección que aparece (normalmente `http://localhost:3000`).

## Tenerla en el móvil como una app (gratis, con GitHub Pages)

1. Crea una cuenta en [github.com](https://github.com) si no tienes.
2. Crea un repositorio nuevo, por ejemplo `onda-libre`, y sube todos los archivos de esta carpeta (botón **Add file → Upload files**).
3. En el repositorio, ve a **Settings → Pages**, elige la rama `main` y la carpeta `/ (root)`, y guarda.
4. En un minuto tendrás un enlace como `https://TU-USUARIO.github.io/onda-libre/`.
5. Ábrelo en el móvil:
   - **Android (Chrome):** menú ⋮ → **Instalar aplicación** o **Añadir a pantalla de inicio**.
   - **iPhone (Safari):** botón Compartir → **Añadir a pantalla de inicio**.

## Cosas a tener en cuenta

- Solo aparecen emisoras que emiten por conexión segura (https); las que solo usan http no pueden sonar en navegadores modernos.
- Si una emisora está caída, la app lo indica y puedes elegir otra.
- Las favoritas no pasan solas de un dispositivo a otro.

## Para desarrolladores

- `npm test`: pruebas de la lógica (`lib.js`, `player.js`).
- `node tests/e2e.mjs`: prueba completa en navegador con emisoras simuladas (necesita Playwright).
