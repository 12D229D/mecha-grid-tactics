/* =========================================================================
 * grid.js — Mecha Grid Tactics
 * Cuadrícula de terreno, alturas, cobertura, línea de visión (LOS)
 * y cálculo de rutas con coste en Puntos de Acción (Dijkstra).
 * Namespace global: window.MGT (scripts clásicos, compatibles con file://).
 * ========================================================================= */
'use strict';
window.MGT = window.MGT || {};

/* ------------------------------------------------------------------ */
/* Definición de terrenos                                              */
/* ------------------------------------------------------------------ */
/* cover = fracción de daño reducido al permanecer en la casilla.      */
/* wall : infranqueable, bloquea LOS; su altura lógica (3) supera      */
/*        cualquier plataforma, por lo que nunca se ve por encima.    */
/* void : fuera del mapa (bordes irregulares).                        */
MGT.TERRAIN = {
  floor: { walkable: true,  blocksLOS: false, cover: 0    },
  sand:  { walkable: true,  blocksLOS: false, cover: 0    },
  cover: { walkable: true,  blocksLOS: false, cover: 0.25 },
  wall:  { walkable: false, blocksLOS: true,  cover: 0    },
  void:  { walkable: false, blocksLOS: true,  cover: 0    }
};

/* Caracteres de plantilla -> terreno base (los dígitos indican altura) */
MGT.CHAR_TERRAIN = {
  '.': 'floor',
  ',': 'sand',
  'c': 'cover',
  '#': 'wall',
  '1': 'floor',
  '2': 'floor'
};

/* ------------------------------------------------------------------ */
/* Análisis de plantillas de mapa                                      */
/* ------------------------------------------------------------------ */
/* Caracteres especiales (todos sobre suelo h=0 salvo los indicados):  */
/*   A = aparición de unidad del jugador   E = aparición hostil        */
/*   V = convoy (misiones de escolta)      X = zona de objetivo        */
/*   espacio = vacío fuera de mapa        1/2 = plataformas elevadas   */
MGT.parseMap = function (rows) {
  const map = {
    cols: 0,
    rows: rows.length,
    tiles: [],
    spawns: { player: [], enemy: [], convoy: null },
    zones: []
  };
  map.cols = rows.reduce((m, r) => Math.max(m, r.length), 0);

  for (let y = 0; y < rows.length; y++) {
    const row = [];
    for (let x = 0; x < map.cols; x++) {
      const ch = rows[y][x] || ' ';
      let terrain = 'void';
      let h = 0;
      let drawH = 0;

      if (MGT.CHAR_TERRAIN[ch]) {
        terrain = MGT.CHAR_TERRAIN[ch];
        if (ch === '1') h = 1;
        if (ch === '2') h = 2;
        drawH = h;
      } else if (ch === 'A') { terrain = 'floor'; map.spawns.player.push({ x, y }); }
      else if (ch === 'E') { terrain = 'floor'; map.spawns.enemy.push({ x, y }); }
      else if (ch === 'V') { terrain = 'floor'; map.spawns.convoy = { x, y }; }
      else if (ch === 'X') { terrain = 'floor'; map.zones.push({ x, y }); }

      /* Los muros usan altura lógica 3 (bloquea toda LOS) y altura
       * visual 2 para dibujarse como bloques imponentes. */
      if (terrain === 'wall') { h = 3; drawH = 2; }

      const base = MGT.TERRAIN[terrain];
      row.push({
        x, y, h, drawH,
        terrain,
        walkable: base.walkable,
        blocksLOS: base.blocksLOS,
        cover: base.cover,
        unit: null,
        zone: false,
        scorch: false
      });
    }
    map.tiles.push(row);
  }

  /* Marca las casillas de zona de objetivo */
  for (const z of map.zones) {
    const t = map.tiles[z.y][z.x];
    if (t) t.zone = true;
  }
  return map;
};

/* ------------------------------------------------------------------ */
/* Accesos básicos                                                     */
/* ------------------------------------------------------------------ */
MGT.tileAt = function (map, x, y) {
  if (x < 0 || y < 0 || y >= map.rows || x >= map.cols) return null;
  return map.tiles[y][x] || null;
};

MGT.unitAt = function (map, x, y) {
  const t = MGT.tileAt(map, x, y);
  return t ? t.unit : null;
};

MGT.manhattan = function (x0, y0, x1, y1) {
  return Math.abs(x1 - x0) + Math.abs(y1 - y0);
};

/* Casilla y altura de una unidad (requiere unit.map, asignado al
 * desplegar la unidad en el tablero). */
MGT.tileOf = function (unit) {
  return (unit && unit.map) ? MGT.tileAt(unit.map, unit.x, unit.y) : null;
};

MGT.tileH = function (unit) {
  const t = MGT.tileOf(unit);
  return t ? t.h : 0;
};

MGT.key = function (x, y) { return x + ',' + y; };

/* Todas las casillas a distancia Manhattan [min, max] de (x,y) */
MGT.tilesInRange = function (map, x, y, min, max) {
  const out = [];
  for (let dy = -max; dy <= max; dy++) {
    for (let dx = -max; dx <= max; dx++) {
      const d = Math.abs(dx) + Math.abs(dy);
      if (d < min || d > max) continue;
      const t = MGT.tileAt(map, x + dx, y + dy);
      if (t && t.terrain !== 'void') out.push(t);
    }
  }
  return out;
};

/* ------------------------------------------------------------------ */
/* Movimiento                                                          */
/* ------------------------------------------------------------------ */
/* Coste de AP para entrar en una casilla desde otra a altura fromH.   */
/* Regla de escalado: cada nivel de subida cuesta +1 AP y solo se      */
/* permite trepar un nivel por paso; descender es gratis (jets).       */
/* Devuelve Infinity si la casilla es intransitable u ocupada.        */
MGT.moveCostEnter = function (tile, fromH) {
  if (!tile || !tile.walkable || tile.unit) return Infinity;
  const climb = tile.h - fromH;
  if (climb > 1) return Infinity;
  return 1 + Math.max(0, climb);
};

/* Dijkstra limitado por presupuesto de AP.                           */
/* Devuelve Map clave "x,y" -> {x, y, cost, prev}. La casilla de       */
/* origen (posición actual) siempre está incluida con cost 0.         */
MGT.dijkstra = function (map, unit, apBudget) {
  const startKey = MGT.key(unit.x, unit.y);
  const visited = new Map();
  visited.set(startKey, { x: unit.x, y: unit.y, cost: 0, prev: null });

  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  while (frontier.length) {
    /* Extracción del nodo de menor coste (grid pequeña: lineal ok) */
    let bi = 0;
    for (let i = 1; i < frontier.length; i++) if (frontier[i].cost < frontier[bi].cost) bi = i;
    const cur = frontier.splice(bi, 1)[0];
    const curKey = MGT.key(cur.x, cur.y);
    if (visited.get(curKey).cost < cur.cost) continue;
    const fromH = MGT.tileAt(map, cur.x, cur.y).h;

    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx, ny = cur.y + dy;
      const tile = MGT.tileAt(map, nx, ny);
      const step = MGT.moveCostEnter(tile, fromH);
      if (step === Infinity) continue;
      const nc = cur.cost + step;
      if (nc > apBudget) continue;
      const nk = MGT.key(nx, ny);
      const prevBest = visited.get(nk);
      if (!prevBest || prevBest.cost > nc) {
        visited.set(nk, { x: nx, y: ny, cost: nc, prev: curKey });
        frontier.push({ x: nx, y: ny, cost: nc });
      }
    }
  }
  return visited;
};

/* Reconstruye el camino (sin incluir el origen) hasta (x,y). */
MGT.pathTo = function (visited, x, y) {
  const path = [];
  let k = MGT.key(x, y);
  while (visited.has(k)) {
    const node = visited.get(k);
    if (!node.prev) break;
    path.unshift({ x: node.x, y: node.y });
    k = node.prev;
  }
  return path;
};

/* ------------------------------------------------------------------ */
/* Línea de visión                                                     */
/* ------------------------------------------------------------------ */
/* Bresenham entre casillas. Bloquean la LOS los muros/vacíos y las    */
/* casillas más altas que AMBOS extremos (disparar desde altura 2     */
/* permite ver por encima de plataformas de altura 1).                */
MGT.losClear = function (map, x0, y0, x1, y1) {
  const t0 = MGT.tileAt(map, x0, y0);
  const t1 = MGT.tileAt(map, x1, y1);
  if (!t0 || !t1) return false;
  const hMax = Math.max(t0.h, t1.h);

  let dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0, y = y0;

  while (true) {
    if (x === x1 && y === y1) return true;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx)  { err += dx; y += sy; }
    if (x === x1 && y === y1) return true;
    const t = MGT.tileAt(map, x, y);
    if (!t || t.blocksLOS || t.h > hMax) return false;
  }
};
