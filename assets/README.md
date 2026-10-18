# assets/ — Recursos del proyecto

Mecha Grid Tactics no distribuye ningún recurso binario (imágenes, sprites ni audio grabado).

Todo el arte visual y sonoro se genera proceduralmente en tiempo de ejecución:

- **Mecha y terreno:** dibujados con la API 2D de Canvas en `js/isoRender.js`
  (proyección isométrica con algoritmo del pintor, sombreado por caras,
  barras de vida/calor en espacio de pantalla, efectos de disparo y explosiones).
- **Cubiertas y muros de chatarra:** props vectoriales dibujados a mano
  (cajas apiladas con franjas de peligro, muros con textura de bloque).
- **Sonido:** sintetizado con Web Audio API en `js/audio.js`
  (osciladores + ruido filtrado con envolventes; hum ambiental de hangar,
  disparos, explosiones, beeps de sobrecarga y arpegios de victoria/derrota).

Por ello esta carpeta no contiene archivos: cualquier imagen de este
repositorio (favicon incluido) es SVG en línea dentro de `index.html`.
