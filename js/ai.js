/* =========================================================================
 * ai.js — Mecha Grid Tactics
 * Inteligencia artificial enemiga táctica:
 *  - Evalúa cada casilla alcanzable (Dijkstra) contra cada objetivo y arma,
 *    usando la MISMA matemática de daño que el juego (altura, flanco,
 *    cobertura, pasivas) para estimar el resultado.
 *  - Prioriza remates de unidades debilitadas, unidades de apoyo y convoy.
 *  - Prefiere casillas con cobertura y altura; evita zonas de peligro.
 *  - Controla su nivel de calor: no se sobrecalienta salvo para rematar.
 *  - En misiones de captura, disputa la zona de objetivo.
 * ========================================================================= */
'use strict';
window.MGT = window.MGT || {};

MGT.AI = (function () {

  function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

  function dangerAt(game, tile) {
    return game._danger ? (game._danger.get(MGT.key(tile.x, tile.y)) || 0) : 0;
  }

  /* Mapa aproximado de amenaza: nº de unidades del jugador que pueden
   * alcanzar cada casilla con algún arma (ignora LOS: heurística). */
  function buildDangerMap(game) {
    const danger = new Map();
    for (const p of game.units) {
      if (p.faction !== 'player' || !p.alive) continue;
      const maxR = p.weapons.reduce((m, w) => Math.max(m, w.max), 0);
      if (!maxR) continue;
      for (const tile of MGT.tilesInRange(game.map, p.x, p.y, 1, maxR)) {
        const k = MGT.key(tile.x, tile.y);
        danger.set(k, (danger.get(k) || 0) + 1);
      }
    }
    return danger;
  }

  /* Valor estratégico de un objetivo del jugador */
  function targetPriority(t) {
    if (t.typeKey === 'convoy') return 6;
    if (t.typeKey === 'medic') return 3;
    if (t.typeKey === 'artillery') return 2;
    return 0;
  }

  /* ---------------------------------------------------------------- */
  /* Mejor plan: mover + disparar / reparar                            */
  /* ---------------------------------------------------------------- */
  function planBest(game, unit) {
    const visited = MGT.dijkstra(game.map, unit, unit.ap);
    const targets = game.units.filter(u => u.faction === 'player' && u.alive && u !== unit);
    const allies = game.units.filter(u => u.faction === 'enemy' && u.alive && u !== unit);

    let best = null;
    let bestScore = 0.5;   /* umbral: no hace jugadas inútiles */

    for (const node of visited.values()) {
      const tile = MGT.tileAt(game.map, node.x, node.y);
      const remainAp = unit.ap - node.cost;
      const path = node.prev ? MGT.pathTo(visited, node.x, node.y) : [];
      const danger = dangerAt(game, tile);

      for (const w of unit.weapons) {
        if (w.ap > remainAp) continue;
        if ((unit.ammo[w.key] || 0) <= 0) continue;

        if (w.heal) {
          /* La IA repara a sus aliados heridos */
          for (const a of allies) {
            if (a.hp >= a.maxHp) continue;
            const d = MGT.manhattan(tile.x, tile.y, a.x, a.y);
            if (d < w.min || d > w.max) continue;
            const healAmt = Math.min(a.maxHp - a.hp, w.dmg + (unit.type.triage && a.hp < a.maxHp / 2 ? 1 : 0));
            const score = healAmt * 1.8 - node.cost * 0.1 - danger * 0.8;
            if (score > bestScore) {
              bestScore = score;
              best = { weapon: w, target: a, path };
            }
          }
        } else {
          for (const t of targets) {
            const d = MGT.manhattan(tile.x, tile.y, t.x, t.y);
            if (d < w.min || d > w.max) continue;
            if (!w.ballistic && !MGT.losClear(game.map, tile.x, tile.y, t.x, t.y)) continue;

            const est = MGT.resolveDamage(w, unit, tile, t, false);
            let score = est.dmg * 2 - node.cost * 0.15 - danger * 1.2;
            if (est.dmg >= t.hp) score += 14;         /* remate */
            score += targetPriority(t);
            if (tile.cover > 0) score += 1.5;         /* cobertura */
            /* disciplina térmica: no se funde salvo que sea un remate */
            if (unit.heat + w.heat >= 100 && est.dmg < t.hp) score -= 16;

            if (score > bestScore) {
              bestScore = score;
              best = { weapon: w, target: t, path };
            }
          }
        }
      }
    }
    return best;
  }

  /* ---------------------------------------------------------------- */
  /* Avance: acercarse al objetivo o disputar la zona de captura       */
  /* ---------------------------------------------------------------- */
  function planAdvance(game, unit) {
    const visited = MGT.dijkstra(game.map, unit, unit.ap);
    const players = game.units.filter(u => u.faction === 'player' && u.alive);
    if (!players.length) return null;

    /* En captura: si nadie hostil controla la zona, ve a por ella */
    let tx = null, ty = null;
    if (game.mission && game.mission.type === 'capture' && game.map.zones.length) {
      const holds = game.units.some(u =>
        u.faction === 'enemy' && u.alive &&
        MGT.tileAt(game.map, u.x, u.y) && MGT.tileAt(game.map, u.x, u.y).zone
      );
      if (!holds) { const z = game.map.zones[0]; tx = z.x; ty = z.y; }
    }
    if (tx == null) {
      let bd = Infinity;
      for (const p of players) {
        const d = MGT.manhattan(unit.x, unit.y, p.x, p.y);
        if (d < bd) { bd = d; tx = p.x; ty = p.y; }
      }
    }

    const w = unit.weapons.find(x => !x.heal);
    const ideal = w ? Math.max(w.min + 0.5, (w.min + w.max) / 2) : 1.5;

    let bestNode = null, bestScore = -Infinity;
    for (const node of visited.values()) {
      const tile = MGT.tileAt(game.map, node.x, node.y);
      const d = MGT.manhattan(tile.x, tile.y, tx, ty);
      let score = -Math.abs(d - ideal) - node.cost * 0.05;
      if (tile.cover > 0) score += 0.8;
      score += tile.h * 0.35;
      score -= dangerAt(game, tile) * 0.6;
      if (score > bestScore) { bestScore = score; bestNode = node; }
    }
    if (!bestNode || (bestNode.x === unit.x && bestNode.y === unit.y)) return null;
    return MGT.pathTo(visited, bestNode.x, bestNode.y);
  }

  /* ---------------------------------------------------------------- */
  /* Ejecución del turno enemigo completo                              */
  /* ---------------------------------------------------------------- */
  async function actUnit(game, unit) {
    if (unit.stunned || unit.ap <= 0) return;
    let guard = 0;

    while (unit.alive && !game.over && !unit.stunned && unit.ap > 0 && guard++ < 3) {
      const plan = planBest(game, unit);

      if (plan && plan.weapon) {
        if (plan.path && plan.path.length) {
          const moved = await game.execMove(unit, plan.path);
          if (!moved) break;
        }
        if (game.over || !plan.target || !plan.target.alive) break;
        const ok = await game.execAttack(unit, plan.weapon, plan.target);
        if (!ok) break;
        await delay(280);
      } else {
        const adv = planAdvance(game, unit);
        if (adv && adv.length) await game.execMove(unit, adv);
        break;   /* ya ha usado todo su turno */
      }
    }
  }

  async function takeTurn(game) {
    game._danger = buildDangerMap(game);
    const enemies = game.units.filter(u => u.faction === 'enemy' && u.alive);

    for (const unit of enemies) {
      if (game.over) return;
      if (!unit.alive || unit.stunned || unit.ap <= 0) continue;
      await delay(340);
      if (game.over) return;
      await actUnit(game, unit);
      if (game.over) return;
    }
  }

  return { takeTurn };
})();
