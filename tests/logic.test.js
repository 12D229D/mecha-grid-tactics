/* =========================================================================
 * tests/logic.test.js — Mecha Grid Tactics
 * -------------------------------------------------------------------------
 * Pruebas lógicas sin dependencias (Node puro, `node tests/logic.test.js`).
 *
 * Verifica el CÓDIGO REAL del juego: carga js/grid.js y js/units.js en el
 * namespace window.MGT y extrae, mediante llaves balanceadas, los métodos
 * worldToScreen/screenToTile de js/isoRender.js y la función
 * targetBlockReason de js/app.js, de modo que cualquier cambio en la
 * lógica de picking, línea de visión, feedback de objetivos o matemática
 * de combate se pruebe contra el fuente que se sirve al navegador.
 *
 * El escenario es la MISIÓN 1 real («Operación Centinela»): muro de 2×3 en
 * el centro-izquierda, meseta elevada (h=1) en la columna 8 y la VÍBORA
 * enemiga pegada tras el muro — el caso del informe de «no puedo señalar
 * al enemigo junto al muro con ataque directo».
 * ========================================================================= */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

/* El juego usa scripts clásicos con namespace window.MGT */
global.window = global;
require(path.join(ROOT, 'js', 'grid.js'));
require(path.join(ROOT, 'js', 'units.js'));
const MGT = global.MGT;
MGT._uid = MGT._uid || 0;

/* Constantes de proyección definidas en js/isoRender.js: se leen del
 * fuente real para que el harness siga al juego si cambian. */
{
  const src = fs.readFileSync(path.join(ROOT, 'js', 'isoRender.js'), 'utf8');
  let found = 0;
  for (const m of src.matchAll(/MGT\.(TW2|TH2|HSTEP)\s*=\s*([\d.]+)/g)) {
    MGT[m[1]] = parseFloat(m[2]);
    found++;
  }
  assert(found === 3, 'constantes de proyección TW2/TH2/HSTEP no encontradas');
}

/* ------------------------------------------------------------------ */
/* Utilidad: extrae un bloque de código fuente real por llaves         */
/* balanceadas, para probar la función que se sirve, no una copia.     */
/* ------------------------------------------------------------------ */
function extractBlock(file, signature) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const start = src.indexOf(signature);
  assert(start !== -1, 'Firma no encontrada: ' + signature + ' en ' + file);
  let i = start, depth = 0, began = false, end = -1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '{') { depth++; began = true; }
    else if (ch === '}') { depth--; if (began && depth === 0) { end = i; break; } }
    i++;
  }
  assert(end !== -1, 'Bloque sin cerrar: ' + signature + ' en ' + file);
  return src.slice(start, end + 1);
}

/* ------------------------------------------------------------------ */
/* Mapa de la Misión 1 (idéntico a CAMPAIGN[0].map en js/app.js)       */
/* ------------------------------------------------------------------ */
const MAP1 = [
  '............',
  '............',
  '..E......E..',
  '.....E......',
  '....##..1...',
  '...c##..1...',
  '....##..1...',
  '..A...c.A...',
  '............',
  '..A.....A...'
];
const map = MGT.parseMap(MAP1);

/* Coloca unidades como hace el despliegue de la misión */
function mkUnit(typeKey, faction, callsign, x, y) {
  const u = new MGT.Unit(typeKey, faction, callsign);
  u.x = x; u.y = y;
  u.visX = x; u.visY = y;
  u.map = map;
  u.visH = MGT.tileAt(map, x, y).drawH;
  map.tiles[y][x].unit = u;
  return u;
}
const bufalo   = mkUnit('assault',   'player', 'BÚFALO',  2, 7);
const espectro = mkUnit('recon',     'player', 'ESPECTRO', 8, 7);
const trueno   = mkUnit('artillery', 'player', 'TRUENO',  2, 9);
const aura     = mkUnit('medic',     'player', 'AURA',    8, 9);
const chacal   = mkUnit('assault',   'enemy',  'CHACAL',  2, 2);
const cuervo   = mkUnit('assault',   'enemy',  'CUERVO',  9, 2);
const vibora   = mkUnit('recon',     'enemy',  'VÍBORA',  5, 3);
const allUnits = [bufalo, espectro, trueno, aura, chacal, cuervo, vibora];

/* ------------------------------------------------------------------ */
/* Renderer bajo prueba: los métodos REALES extraídos de isoRender.js  */
/* ------------------------------------------------------------------ */
const renderer = {
  cam: { ox: 480, oy: 260, scale: 1.25 },
  game: { map, units: allUnits }
};
const w2sSrc = extractBlock('js/isoRender.js', 'worldToScreen(x, y, h) {');
renderer.worldToScreen = new Function('MGT',
  'return (' + w2sSrc.replace('worldToScreen', 'function') + ')')(MGT);
const pickSrc = extractBlock('js/isoRender.js', 'screenToTile(px, py) {');
renderer.screenToTile = new Function('MGT',
  'return (' + pickSrc.replace('screenToTile', 'function') + ')')(MGT);

/* targetBlockReason REAL extraído de js/app.js, con el estado de juego
 * inyectado por parámetro (mismo contrato que el cierre de app.js). */
const gameStub = { selected: null, weapon: null, mode: null, targetSet: null };
const tbrSrc = extractBlock('js/app.js', 'function targetBlockReason(u) {');
const targetBlockReason = new Function('game', 'MGT',
  'return (' + tbrSrc + ')')(gameStub, MGT);

/* Réplica del cálculo de objetivos de setMode (app.js) con los helpers
 * reales de rango y LOS, para que el stub refleje producción. */
function computeTargets(unit, weapon, mode) {
  const targets = new Set();
  for (const tile of MGT.tilesInRange(map, unit.x, unit.y, weapon.min, weapon.max)) {
    const t = tile.unit;
    if (!t || !t.alive || t === unit) continue;
    if (mode === 'attack' && t.faction === 'enemy') {
      if (weapon.ballistic || MGT.losClear(map, unit.x, unit.y, t.x, t.y)) {
        targets.add(MGT.key(t.x, t.y));
      }
    } else if (mode === 'heal' && t.faction === 'player' && t.hp < t.maxHp) {
      targets.add(MGT.key(t.x, t.y));
    }
  }
  return targets;
}
function setScenario(unit, weapon, mode) {
  gameStub.selected = unit;
  gameStub.weapon = weapon;
  gameStub.mode = mode;
  gameStub.targetSet = computeTargets(unit, weapon, mode);
}

/* Contador y ayudantes de reporte */
let passed = 0;
function ok(cond, msg) { assert.ok(cond, msg); passed++; }
const tile = (x, y) => MGT.tileAt(map, x, y);

/* ================================================================== */
/* G1 — parseMap: semántica del terreno de la M1                       */
/* ================================================================== */
{
  const w = tile(4, 5);
  ok(w.terrain === 'wall' && w.h === 3 && w.drawH === 2 && w.blocksLOS && !w.walkable,
    'muro: h=3 lógico, drawH=2 visual, bloquea LOS e infranqueable');
  for (const [x, y] of [[8, 4], [8, 5], [8, 6]]) {
    const p = tile(x, y);
    ok(p.h === 1 && p.drawH === 1 && p.walkable, `meseta (${x},${y}): h=1 y transitable`);
  }
  ok(tile(3, 5).cover === 0.25 && tile(3, 5).walkable, 'chatarra (3,5): cobertura 25%');
  ok(tile(6, 7).cover === 0.25, 'chatarra (6,7): cobertura 25%');
  ok(map.spawns.player.length === 4 && map.spawns.enemy.length === 3,
    '4 zonas de despliegue aliado y 3 hostiles');
  console.log('G1 parseMap ✔');
}

/* ================================================================== */
/* G2 — losClear: el muro y la meseta bloquean el disparo directo       */
/* ================================================================== */
{
  ok(MGT.losClear(map, 2, 7, 2, 2), 'columna limpia: BÚFALO ve a CHACAL');
  ok(!MGT.losClear(map, 3, 6, 5, 3), 'muro central cruza la línea hacia VÍBORA');
  ok(!MGT.losClear(map, 8, 7, 9, 2), 'meseta h=1 bloquea el railgun a nivel de suelo');
  ok(MGT.losClear(map, 8, 6, 9, 2), 'desde la meseta se ve por encima hasta CUERVO');
  ok(!MGT.losClear(map, 3, 6, 5, 4), 'diagonal pendiente-1 atraviesa el centro del muro');
  ok(MGT.losClear(map, 8, 6, 8, 4), 'a igual altura sobre la meseta hay visión');
  console.log('G2 losClear ✔');
}

/* ================================================================== */
/* G3 — Picking: la silueta tiene prioridad sobre el rombo del muro    */
/* (corrección del informe «no puedo señalar al enemigo junto al muro») */
/* ================================================================== */
{
  const hw = MGT.TW2 * renderer.cam.scale;   /* 40 px */
  const hh = MGT.TH2 * renderer.cam.scale;   /* 20 px */
  const insideDiamond = (t, px, py) => {
    const c = renderer.worldToScreen(t.x, t.y, t.drawH);
    return Math.abs((px - c.sx) / hw) + Math.abs((py - c.sy) / hh) <= 1;
  };

  /* La cabeza de cada unidad señala a SU casilla, no a la de detrás */
  for (const u of allUnits) {
    const c = renderer.worldToScreen(u.x, u.y, u.visH);
    const s = renderer.cam.scale * (u.type.scale || 1);
    for (const [lx, ly, label] of [[0, -20, 'cabeza'], [0, -15, 'torso'], [0, -4, 'piernas']]) {
      const t = renderer.screenToTile(c.sx + lx, c.sy + ly * s);
      ok(t && t.x === u.x && t.y === u.y,
        `picking ${label} de ${u.callsign} → (${u.x},${u.y})`);
    }
  }

  /* Documentación del bug: un punto de la cabeza de VÍBORA cae DENTRO
   * del rombo superior del muro (5,4); el pase antiguo se lo quedaba,
   * el pase nuevo devuelve a VÍBORA. */
  {
    const c = renderer.worldToScreen(vibora.x, vibora.y, vibora.visH);
    const px = c.sx, py = c.sy - 20 * renderer.cam.scale;
    ok(insideDiamond(tile(5, 4), px, py),
      'el punto de la cabeza solapa el rombo del muro (reproduce el bug antiguo)');
    const t = renderer.screenToTile(px, py);
    ok(t && t.x === 5 && t.y === 3, 'esa cabeza ahora señala a VÍBORA (5,3)');
  }

  /* Regresión: el tablero sigue siendo clicable donde no hay siluetas */
  for (const [x, y] of [[6, 8], [4, 5], [8, 5]]) {
    const c = renderer.worldToScreen(x, y, tile(x, y).drawH);
    const t = renderer.screenToTile(c.sx, c.sy);
    ok(t && t.x === x && t.y === y, `regresión: centro de (${x},${y}) se autoseñala`);
  }

  /* El centro del rombo del muro no es robado por la silueta cercana */
  {
    const c = renderer.worldToScreen(5, 4, tile(5, 4).drawH);
    const t = renderer.screenToTile(c.sx, c.sy);
    ok(t && t.x === 5 && t.y === 4, 'centro del muro (5,4) sigue señalando al muro');
  }

  /* Un caído no captura clics: su cabeza deja de tener prioridad */
  {
    chacal.alive = false;
    const c = renderer.worldToScreen(chacal.x, chacal.y, chacal.visH);
    const t = renderer.screenToTile(c.sx, c.sy - 20 * renderer.cam.scale);
    ok(!(t && t.x === 2 && t.y === 2), 'unidad caída no captura clics');
    chacal.alive = true;
  }
  console.log('G3 picking ✔');
}

/* ================================================================== */
/* G4 — Feedback: targetBlockReason explica por qué no se puede señalar */
/* ================================================================== */
{
  /* Escenario 1: BÚFALO con cañón — CHACAL válido, CUERVO y VÍBORA
   * fuera de alcance */
  setScenario(bufalo, MGT.WEAPONS.cannon, 'attack');
  ok(gameStub.targetSet.has('2,2'), 'BÚFALO+cañón: CHACAL entra en objetivos');
  ok(targetBlockReason(chacal) === null, 'CHACAL es objetivo válido (null)');
  ok(targetBlockReason(cuervo) === 'fuera de alcance del CAÑÓN (5 casillas)',
    'CUERVO a 12 casillas: mensaje de alcance');
  ok(targetBlockReason(vibora) === 'fuera de alcance del CAÑÓN (5 casillas)',
    'VÍBORA a 7 casillas: mensaje de alcance');

  /* Escenario 2 (el del informe): ESPECTRO con railgun frente a la
   * meseta — CUERVO dentro del alcance pero sin LOS */
  setScenario(espectro, MGT.WEAPONS.sniper, 'attack');
  ok(!gameStub.targetSet.has('9,2'), 'ESPECTRO a nivel de suelo: CUERVO queda fuera de objetivos');
  ok(targetBlockReason(cuervo) ===
    'sin línea de visión: el muro o la elevación bloquean el disparo directo',
    'CUERVO en alcance pero bloqueado: mensaje de línea de visión');

  /* Escenario 3: TRUENO avanza un paso y lanza misiles balísticos —
   * vuelan por encima del muro hacia VÍBORA (distancia 8) */
  trueno.x = 3; trueno.y = 9;
  setScenario(trueno, MGT.WEAPONS.missiles, 'attack');
  ok(!MGT.losClear(map, 3, 9, 5, 3), 'la línea directa a VÍBORA sigue bloqueada por el muro');
  ok(gameStub.targetSet.has('5,3'), 'misiles balísticos señalan a VÍBORA tras el muro');
  ok(targetBlockReason(vibora) === null, 'VÍBORA es objetivo balístico válido');
  trueno.x = 2; trueno.y = 9;

  /* Escenario 4: AURA en modo reparación */
  setScenario(aura, MGT.WEAPONS.repair, 'heal');
  ok(targetBlockReason(chacal) === 'no es una unidad aliada',
    'cura sobre hostil: mensaje de facción');
  ok(targetBlockReason(espectro) === 'blindaje completo, no necesita reparación',
    'aliado intacto: mensaje de blindaje completo');
  espectro.hp = 4;
  ok(targetBlockReason(espectro) === 'fuera de alcance de NANOBOTS',
    'aliado dañado lejos: mensaje de alcance de cura');
  const pincho = mkUnit('assault', 'player', 'PINCHO', 8, 8);
  pincho.hp = 5;
  setScenario(aura, MGT.WEAPONS.repair, 'heal');
  ok(gameStub.targetSet.has('8,8'), 'aliado dañado contiguo entra en objetivos');
  ok(targetBlockReason(pincho) === null, 'aliado dañado contiguo: objetivo válido (null)');
  console.log('G4 feedback ✔');
}

/* ================================================================== */
/* G5 — Combate: flanco, altura, cobertura, blindaje y sobrecarga      */
/* ================================================================== */
{
  /* flankInfo según el frente del objetivo (facing (0,1) = hacia abajo) */
  const f = (fx, fy) => MGT.flankInfo({ x: 2, y: 2, facing: { x: 0, y: 1 } }, fx, fy);
  ok(f(2, 0).mult === 1.5 && f(2, 0).label === '¡ESPALDA!', 'ataque por la espalda ×1.5');
  ok(f(4, 2).mult === 1.25 && f(4, 2).label === 'FLANCO', 'ataque de flanco ×1.25');
  ok(f(2, 4).mult === 1.0 && f(2, 4).label === 'FRONTAL', 'ataque frontal ×1');

  /* Ventaja de altura +25% por nivel; la desventaja no penaliza */
  ok(MGT.heightBonus(1, 0) === 1.25, 'altura +1: ×1.25');
  ok(MGT.heightBonus(2, 0) === 1.5, 'altura +2: ×1.5');
  ok(MGT.heightBonus(0, 1) === 1, 'disparo cuesta arriba sin bonus');

  /* Cobertura −25% */
  ok(MGT.coverBonus(tile(3, 5)) === 0.75, 'cobertura ×0.75');
  ok(MGT.coverBonus(tile(2, 2)) === 1, 'suelo limpio ×1');

  /* Daño determinista (roll=false) */
  const w = MGT.WEAPONS;
  const frontal = MGT.resolveDamage(w.cannon, bufalo, tile(2, 7), chacal, false);
  ok(frontal.dmg === 3 && frontal.notes.length === 0,
    'cañón frontal sobre asalto: 4 − 1 de blindaje = 3');

  /* Desde la meseta, contra un objetivo que da la espalda al ataque */
  cuervo.facing = { x: 0, y: -1 };
  const desdeMeseta = MGT.resolveDamage(w.sniper, espectro, tile(8, 6), cuervo, false);
  cuervo.facing = { x: 0, y: 1 };
  ok(desdeMeseta.mults.hMult === 1.25 && desdeMeseta.mults.fMult === 1.5,
    'desde la meseta por la espalda: altura ×1.25 y espalda ×1.5');
  ok(desdeMeseta.dmg === 5, 'railgun: 3 × 1.25 × 1.5 − 1 blindaje = 5 (redondeo)');
  ok(desdeMeseta.notes.includes('VENTAJA DE ALTURA') && desdeMeseta.notes.includes('¡ESPALDA!'),
    'notas de la jugada presentes');

  /* Pasiva del recon: el flanco golpea como emboscada (×1.5) */
  const emboscada = MGT.resolveDamage(w.sniper, espectro, tile(7, 3), vibora, false);
  ok(emboscada.mults.fMult === 1.5 && emboscada.notes.includes('FLANCO'),
    'ESPECTRO flanker: FLANCO promociona a ×1.5');
  ok(emboscada.dmg === 5, 'railgun de flanco (emboscada): 3 × 1.5 = 5 (redondeo)');

  /* Cobertura en la resolución completa */
  const cerdo = mkUnit('assault', 'enemy', 'CERDO', 3, 5);
  const cubierto = MGT.resolveDamage(w.cannon, bufalo, tile(3, 7), cerdo, false);
  ok(cubierto.dmg === 2 && cubierto.notes.includes('CUBIERTA'),
    'cañón sobre cobertura: 4 × 0.75 − 1 = 2');

  /* Sobrecarga térmica al superar el tope de calor */
  trueno.heat = 95;
  ok(trueno.addHeat(32) === true, 'misiles con calor 95: sobrecalienta');
  ok(trueno.heat === 100 && trueno.stunned === true && trueno.ap === 0 && trueno.hp === 7,
    'sobrecarga: calor 100, aturdido, sin PA y −3 PV');
  bufalo.heat = 0;
  ok(bufalo.addHeat(18) === false && bufalo.heat === 18,
    'disparo sin sobrecarga acumula calor 18');
  console.log('G5 combate ✔');
}

console.log(`\n✔ ${passed} pruebas superadas — lógica de juego verificada`);
