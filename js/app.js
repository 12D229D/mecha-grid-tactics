/* =========================================================================
 * app.js — Mecha Grid Tactics
 * Gestor de estados de misión y turnos de combate:
 *  - Campaña de 8 misiones (eliminación, captura y escolta).
 *  - Turnos alternos jugador/IA con puntos de acción y gestión térmica.
 *  - Ejecutores animados de movimiento y ataque (compartidos con la IA).
 *  - Persistencia en localStorage (progreso, apodos, acento, silencio).
 *  - Cableado completo de la interfaz HUD (roster, barra de acciones,
 *    registro de combate, modales y banners de turno).
 * ========================================================================= */
'use strict';
window.MGT = window.MGT || {};

(function () {

  /* ------------------------------------------------------------------ */
  /* Utilidades DOM                                                      */
  /* ------------------------------------------------------------------ */
  const $ = (id) => document.getElementById(id);
  /* escapado HTML con escapes \u0026 para que las entidades no se colapsen */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&': return '\u0026amp;';
      case '<': return '\u0026lt;';
      case '>': return '\u0026gt;';
      case '"': return '\u0026quot;';
      default: return '\u0026#39;';
    }
  });

  /* ------------------------------------------------------------------ */
  /* Esquemas de color del escuadrón                                      */
  /* ------------------------------------------------------------------ */
  const ACCENTS = [
    { name: 'Verde Ciber', hue: 150 },
    { name: 'Ámbar Táctico', hue: 38 },
    { name: 'Cian Espectral', hue: 192 }
  ];

  /* ------------------------------------------------------------------ */
  /* Campaña — 8 misiones                                                */
  /* ------------------------------------------------------------------ */
  const CAMPAIGN = [
    {
      name: 'Operación Centinela', type: 'elim', limit: 20, need: 0,
      brief: 'Los hostiles han tomado el puesto avanzado de Novya Sloboda. Despeja el sector con fuego y movimiento: usa la meseta elevada para ganar ventaja de altura y la chatarra como cobertura.',
      enemies: [['assault', 'CHACAL'], ['assault', 'CUERVO'], ['recon', 'VÍBORA']],
      map: [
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
      ]
    },
    {
      name: 'Ruido en el Suelo', type: 'elim', limit: 18, need: 0,
      brief: 'Una célula de asalto hostil opera entre los bloques del distrito industrial. Cuidado con su artillería: sus misiles vuelan por encima de los muros.',
      enemies: [['assault', 'BASILISCO'], ['assault', 'GÁRGOLA'], ['recon', 'VÍBORA'], ['artillery', 'TÁNTALO']],
      map: [
        '..............',
        '....E....E....',
        '..E...1...E...',
        '.....111......',
        '....11111.....',
        '......c.......',
        '.##.......##..',
        '..............',
        '...c...##...c.',
        '..A...####.A..',
        '..............',
        '..A.......A...'
      ]
    },
    {
      name: 'Lanza Punta', type: 'capture', limit: 14, need: 2,
      brief: 'La torre de comunicaciones del recinto está en manos enemigas. Brecha el perímetro amurallado y mantén la antena bajo control para restablecer el enlace con el mando.',
      enemies: [['assault', 'HIDRA-1'], ['assault', 'HIDRA-2'], ['assault', 'KRAKEN'], ['recon', 'ESCORPIO']],
      map: [
        '..............',
        '.E..........E.',
        '..............',
        '....######....',
        '....#....#....',
        '....#.X..#....',
        '....#....#....',
        '....##..##....',
        '..............',
        '.E.........E..',
        '..............',
        '...A..A..A..A.'
      ]
    },
    {
      name: 'Caravana Blindada', type: 'escort', limit: 16, need: 0,
      brief: 'El convoy ATLAS-V transporta núcleos de fusión para la línea del frente. Ábrele paso hasta la zona de extracción norte. Si el convoy cae, perdemos la guerra logística.',
      enemies: [['assault', 'MOLOCH'], ['assault', 'KRAKEN'], ['assault', 'BASILISCO'], ['recon', 'ESCORPIO'], ['artillery', 'TÁNTALO']],
      map: [
        '......X.......',
        '..............',
        '..##......##..',
        '..............',
        '...E..........',
        '.E..........E.',
        '....1....1....',
        '..E........E..',
        '..............',
        '....##..##....',
        '..............',
        '..c........c..',
        '..............',
        '.A.V..A..A..A.'
      ]
    },
    {
      name: 'Alto el Fuego', type: 'elim', limit: 20, need: 0,
      brief: 'Alto el fuego roto en el desierto de Scorch. Sus francotiradores se camuflan entre las dunas y su artillería castiga desde la retaguardia. Muévete de cobertura en cobertura.',
      enemies: [['assault', 'DUNA'], ['assault', 'SIROCCO'], ['recon', 'MIRAJ'], ['recon', 'FATA MORGANA'], ['artillery', 'SIMOUN']],
      map: [
        ',,,,,,,,,,,,,,',
        ',,,,,E,,,,,,,,',
        ',,c,,,,,,c,,,,',
        ',,,,,,,,,,,,,,',
        ',E,,,,11,,,,E,',
        ',,,,,1111,,,,,',
        ',,,c,,,,,,c,,,',
        ',,,,,,,,,,,,,,',
        ',,E,,,,,,E,,,,',
        ',,,,,,,,,,,,,,',
        ',,c,,,,,,c,,,,',
        ',,,A,,A,,A,,A,'
      ]
    },
    {
      name: 'Núcleo Fundido', type: 'capture', limit: 14, need: 3,
      brief: 'La fundición Núcleo Fundido sigue produciendo componentes para el enemigo. Apodérate de la sala central y mantén el control para decapitar su cadena de suministro.',
      enemies: [['assault', 'FORJA-1'], ['assault', 'FORJA-2'], ['assault', 'YUNQUE'], ['recon', 'CINCEL'], ['artillery', 'MARTILLO'], ['artillery', 'PALANCA']],
      map: [
        '..............',
        '..E........E..',
        '..1........1..',
        '...11....11...',
        '....#....#....',
        '.E....XX....E.',
        '....#....#....',
        '...11....11...',
        '..1........1..',
        '..E........E..',
        '..............',
        '..A..A..A..A..'
      ]
    },
    {
      name: 'Última Milla', type: 'escort', limit: 18, need: 0,
      brief: 'Última milla del corredor blindado. Una emboscada en toda regla: artillería en las alturas y asaltos en los flancos. Lleva el convoy a casa cueste lo que cueste.',
      enemies: [['assault', 'VALLA'], ['assault', 'ÁMBITO'], ['assault', 'FILO'], ['assault', 'MURALLA'], ['recon', 'SOMBRA'], ['artillery', 'TRUENO NEGRO']],
      map: [
        '.....X........',
        '..##......##..',
        '..............',
        '.E....11....E.',
        '.....1111.....',
        '....c....c....',
        '.E..........E.',
        '....##..##....',
        '..............',
        '..E........E..',
        '....c....c....',
        '..##......##..',
        '.A.V..A..A..A.',
        '..............'
      ]
    },
    {
      name: 'Fortaleza Cerberus', type: 'elim', limit: 24, need: 0,
      brief: 'Fortaleza Cerberus: el nido del comandante enemigo. Su unidad pesada de élite va escoltada por una lanza completa — incluido un técnico que la repara en combate. Caza al jefe.',
      enemies: [['brute', 'CERBERUS PRIME'], ['assault', 'COLMILLO'], ['assault', 'GARRA'], ['artillery', 'OJO'], ['assault', 'MANDÍBULA'], ['medic', 'PARÁSITO']],
      map: [
        '......E.......',
        '..##......##..',
        '..............',
        '.E...1..1...E.',
        '.....1..1.....',
        '....c....c....',
        '.E..........E.',
        '....c....c....',
        '....E.........',
        '..............',
        '..............',
        '...A..A..A..A.'
      ]
    }
  ];

  /* ------------------------------------------------------------------ */
  /* Guardado (localStorage)                                             */
  /* ------------------------------------------------------------------ */
  const SAVE_KEY = 'mgt-save-v1';

  function defaultSave() {
    return {
      completed: [],          /* índices de misiones completadas */
      best: {},               /* idx -> mejores turnos */
      callsigns: MGT.DEFAULT_CALLSIGNS.slice(),
      accent: 0,
      muted: false
    };
  }

  let save = defaultSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      save = Object.assign(defaultSave(), data);
      if (!Array.isArray(save.callsigns) || save.callsigns.length !== 4) {
        save.callsigns = MGT.DEFAULT_CALLSIGNS.slice();
      }
    }
  } catch (e) { /* guardado corrupto: empezar de cero */ }

  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* sin storage */ }
  }

  /* ------------------------------------------------------------------ */
  /* Estado global de partida                                             */
  /* ------------------------------------------------------------------ */
  const game = MGT.game = {
    active: false,
    over: false,
    phase: 'idle',        /* 'player' | 'enemy' | 'over' */
    mode: 'idle',        /* 'idle' | 'move' | 'attack' | 'heal' */
    map: null,
    mission: null,
    missionIdx: -1,
    units: [],
    effects: [],
    turn: 1,
    selected: null,
    weapon: null,
    moveSet: null,
    rangeSet: null,
    targetSet: null,
    pathPreview: null,
    hoverTile: null,
    capture: { progress: 0, need: 2 },
    animLock: false,
    shakeT: 0,
    shakeMag: 0,
    accentHue: 150,
    missionType: null,
    stats: { kills: 0, lost: 0, dealt: 0 },
    _visited: null,
    _danger: null,
    _autoEndTimer: null
  };

  let renderer = null;

  const aliveOf = f => game.units.filter(u => u.alive && u.faction === f);
  const enemiesAlive = () => aliveOf('enemy');
  const playersAlive = () => aliveOf('player');

  function shake(mag) {
    game.shakeT = 0.4;
    game.shakeMag = mag;
  }

  /* ------------------------------------------------------------------ */
  /* Registro y banners                                                   */
  /* ------------------------------------------------------------------ */
  function log(html, cls) {
    const box = $('battle-log');
    if (!box) return;
    const div = document.createElement('div');
    div.className = 'log-entry' + (cls ? ' ' + cls : '');
    div.innerHTML = html;
    box.prepend(div);
    while (box.children.length > 42) box.removeChild(box.lastChild);
  }

  let bannerTimer = null;
  function banner(text, cls) {
    const b = $('turn-banner');
    if (!b) return;
    b.textContent = text;
    b.className = 'show ' + (cls || '');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { b.className = ''; }, 1400);
  }

  /* ------------------------------------------------------------------ */
  /* Despliegue de misión                                                */
  /* ------------------------------------------------------------------ */
  function spawnUnit(u, pos) {
    u.map = game.map;
    u.x = pos.x; u.y = pos.y;
    u.visX = pos.x; u.visY = pos.y; u.visH = MGT.tileAt(game.map, pos.x, pos.y).h;
    MGT.tileAt(game.map, pos.x, pos.y).unit = u;
    game.units.push(u);
  }

  function startMission(idx) {
    const def = CAMPAIGN[idx];
    game.mission = def;
    game.missionIdx = idx;
    game.map = MGT.parseMap(def.map);
    game.units = [];
    game.effects = [];
    game.turn = 1;
    game.phase = 'idle';
    game.mode = 'idle';
    game.selected = null;
    game.weapon = null;
    game.moveSet = null; game.rangeSet = null; game.targetSet = null;
    game.pathPreview = null; game.hoverTile = null;
    game.capture = { progress: 0, need: def.need || 3 };
    game.over = false;
    game.animLock = false;
    game.stats = { kills: 0, lost: 0, dealt: 0 };
    game.missionType = def.type;
    game.accentHue = ACCENTS[save.accent] ? ACCENTS[save.accent].hue : 150;

    /* escuadrón del jugador */
    MGT.createSquad(save.callsigns).forEach((u, i) => {
      spawnUnit(u, game.map.spawns.player[i]);
    });
    /* hostiles (en orden de aparición de la plantilla) */
    def.enemies.forEach((e, i) => {
      const u = new MGT.Unit(e[0], 'enemy', e[1]);
      spawnUnit(u, game.map.spawns.enemy[i]);
    });
    /* convoy en misiones de escolta */
    if (def.type === 'escort' && game.map.spawns.convoy) {
      spawnUnit(new MGT.Unit('convoy', 'player', 'ATLAS-V'), game.map.spawns.convoy);
    }

    showScreen('battle');
    renderer.resize();
    renderer.fitCamera();

    $('battle-log').innerHTML = '';
    $('mission-chip').textContent = 'M' + (idx + 1);
    $('mission-name-hud').textContent = def.name;
    log(`Enlace establecido. Desplegados en <b>${esc(def.name)}</b>.`, 'ok');
    log(`Escuadrón Lobo de Hierro al completo. ${enemiesAlive().length} contactos hostiles detectados.`);

    showBriefing(def);
    updateHUD(); updateRoster(); updateActionBar(); updateHint();
  }

  function deploy() {
    hideModals();
    game.active = true;
    MGT.Audio.unlock();
    MGT.Audio.startAmbient();
    startPlayerTurn(true);
  }

  /* ------------------------------------------------------------------ */
  /* Turnos                                                               */
  /* ------------------------------------------------------------------ */
  function refreshFaction(f) {
    for (const u of game.units) {
      if (u.faction !== f || !u.alive) continue;
      u.coolDown();
      if (u.stunned) {
        u.stunned = false;
        u.ap = 0;
        if (f === 'player') log(`${esc(u.callsign)} reinicia sistemas: pierde el turno.`, 'warn');
      } else {
        u.ap = u.maxAp;
      }
    }
  }

  function startPlayerTurn(first) {
    if (game.over) return;
    if (!first) game.turn++;
    if (game.turn > game.mission.limit) {
      defeat('Límite de turnos agotado. El mando ordena la retirada.');
      return;
    }
    game.phase = 'player';
    refreshFaction('player');
    game.selected = null;
    resetModes();
    banner(first ? 'DESPLEGADOS — TURNO 1' : 'TU TURNO — TURNO ' + game.turn, 'ally');
    MGT.Audio.play('turn');
    updateRoster(); updateHUD(); updateActionBar(); updateHint();
  }

  function endPlayerTurn() {
    if (game.phase !== 'player' || game.animLock || game.over) return;
    cancelSelection();
    game.phase = 'enemy';
    game.pathPreview = null;

    /* progreso de captura al final del turno del jugador */
    if (game.missionType === 'capture') {
      const holding = game.units.some(u =>
        u.faction === 'player' && u.alive &&
        MGT.tileAt(game.map, u.x, u.y) && MGT.tileAt(game.map, u.x, u.y).zone
      );
      if (holding) {
        game.capture.progress++;
        log(`Zona bajo control del escuadrón (${game.capture.progress}/${game.capture.need}).`, 'ok');
        if (game.capture.progress >= game.capture.need) { victory('Zona asegurada'); return; }
      }
    }
    checkObjectives();
    if (game.over) return;

    banner('TURNO HOSTIL', 'enemy');
    MGT.Audio.play('turn');
    refreshFaction('enemy');
    updateRoster(); updateHUD(); updateHint();
    runEnemyTurn();
  }

  async function runEnemyTurn() {
    await MGT.AI.takeTurn(game);
    if (game.over) return;

    /* la IA disputa la zona de captura */
    if (game.missionType === 'capture') {
      const enemyHolds = game.units.some(u =>
        u.faction === 'enemy' && u.alive &&
        MGT.tileAt(game.map, u.x, u.y) && MGT.tileAt(game.map, u.x, u.y).zone
      );
      if (enemyHolds && game.capture.progress > 0) {
        game.capture.progress--;
        log('Los hostiles disputan la zona: progreso de captura reducido.', 'warn');
      }
    }
    checkObjectives();
    if (game.over) return;
    startPlayerTurn(false);
  }

  /* ------------------------------------------------------------------ */
  /* Objetivos y fin de partida                                           */
  /* ------------------------------------------------------------------ */
  function checkObjectives() {
    if (game.over) return;
    const players = playersAlive();
    const enemies = enemiesAlive();

    if (game.missionType === 'elim' || !players.length) {
      if (!enemies.length) { victory('Sector despejado'); return; }
      if (!players.length) { defeat('Escuadrón aniquilado. Transmisión perdida.'); return; }
    }
    if (game.missionType === 'escort') {
      const convoy = game.units.find(u => u.typeKey === 'convoy');
      if (convoy && !convoy.alive) { defeat('El convoy ATLAS-V ha sido destruido.'); return; }
      if (!enemies.length) { victory('Emboscada destruida: corredor despejado'); return; }
    }
    if (game.missionType === 'capture' && !enemies.length) {
      victory('Guarnición eliminada'); return;
    }
  }

  function victory(reason) {
    if (game.over) return;
    game.over = true;
    game.phase = 'over';
    game.active = false;
    MGT.Audio.stopAmbient();
    MGT.Audio.play('victory');
    banner('¡MISIÓN CUMPLIDA!', 'ally');
    log(`<b>¡VICTORIA!</b> ${esc(reason)}.`, 'ok');

    const idx = game.missionIdx;
    if (!save.completed.includes(idx)) save.completed.push(idx);
    if (!save.best[idx] || game.turn < save.best[idx]) save.best[idx] = game.turn;
    persist();

    setTimeout(() => showResult(true, reason), 1200);
  }

  function defeat(reason) {
    if (game.over) return;
    game.over = true;
    game.phase = 'over';
    game.active = false;
    MGT.Audio.stopAmbient();
    MGT.Audio.play('defeat');
    banner('MISIÓN FALLIDA', 'enemy');
    log(`<b>DERROTA.</b> ${esc(reason)}.`, 'bad');
    setTimeout(() => showResult(false, reason), 1200);
  }

  /* ------------------------------------------------------------------ */
  /* Acciones compartidas (jugador e IA)                                  */
  /* ------------------------------------------------------------------ */
  function execMove(unit, path) {
    return new Promise(resolve => {
      if (!path || !path.length || !unit.alive || unit.ap <= 0) { resolve(false); return; }
      game.animLock = true;
      game.pathPreview = null;

      const steps = path.slice();
      let i = 0;

      const finish = () => {
        game.animLock = false;
        updateRoster(); updateHUD();
        if (game.phase === 'player' && game.selected === unit) recomputeMove();
        if (game.missionType === 'escort' && unit.typeKey === 'convoy') checkObjectives();
        autoEndCheck();
        resolve(true);
      };
      const step = () => {
        if (game.over || !unit.alive) { finish(); return; }
        const next = steps[i];
        const from = MGT.tileOf(unit);
        const tile = MGT.tileAt(game.map, next.x, next.y);
        const cost = MGT.moveCostEnter(tile, from.h);
        if (cost === Infinity || cost > unit.ap) { finish(); return; }
        from.unit = null;
        unit.x = next.x; unit.y = next.y;
        tile.unit = unit;
        if (next.x !== from.x || next.y !== from.y) {
          unit.facing = { x: next.x - from.x, y: next.y - from.y };
        }
        unit.ap -= cost;
        MGT.Audio.play('step');
        i++;
        if (i < steps.length) setTimeout(step, 215); else setTimeout(finish, 140);
      };
      step();
    });
  }

  function execAttack(attacker, weapon, target) {
    return new Promise(resolve => {
      if (!attacker.canUse(weapon) || !target || !target.alive) { resolve(false); return; }
      const dist = MGT.manhattan(attacker.x, attacker.y, target.x, target.y);
      if (dist < weapon.min || dist > weapon.max) { resolve(false); return; }
      if (!weapon.ballistic && !MGT.losClear(game.map, attacker.x, attacker.y, target.x, target.y)) { resolve(false); return; }

      game.animLock = true;
      attacker.spendAp(weapon.ap);
      attacker.ammo[weapon.key]--;
      const dx = target.x - attacker.x, dy = target.y - attacker.y;
      attacker.facing = { x: Math.sign(dx), y: Math.sign(dy) || (dx ? 0 : 1) };

      const at = { x: attacker.x, y: attacker.y, h: MGT.tileH(attacker) };
      const tt = { x: target.x, y: target.y, h: MGT.tileH(target) };
      MGT.Audio.play(weapon.sound);

      if (weapon.heal) {
        let amt = weapon.dmg;
        if (attacker.type.triage && target.hp < target.maxHp / 2) amt += 1;
        target.hp = Math.min(target.maxHp, target.hp + amt);
        renderer.addFx({ type: 'beam', from: at, to: tt, ttl: 0.5 });
        renderer.addFx({ type: 'text', at: tt, text: '+' + amt, color: 'hsl(150 90% 65%)', ttl: 1 });
        log(`${esc(attacker.callsign)} despliega nanobots sobre <b>${esc(target.callsign)}</b>: +${amt} PW.`, 'ok');
        game.animLock = false;
        updateRoster(); updateHUD();
        setTimeout(() => resolve(true), 320);
        return;
      }

      const hue = attacker.faction === 'player' ? game.accentHue : 25;
      renderer.addFx({
        type: 'tracer', from: at, to: tt, ttl: weapon.ballistic ? 0.5 : 0.2,
        hue, width: weapon.key === 'sniper' ? 1.8 : 2.8
      });

      setTimeout(() => {
        renderer.addFx({ type: 'flash', at: tt, ttl: 0.25, hue: 30 });
        renderer.addFx({ type: 'boom', at: tt, ttl: 0.45 });

        const fromTile = MGT.tileOf(attacker);
        const res = MGT.resolveDamage(weapon, attacker, fromTile, target, true);
        applyDamage(target, res.dmg, res.notes, attacker);

        /* racimo de la artillería: daño colateral adyacente al impacto */
        if (weapon.splash) {
          for (const u of game.units.slice()) {
            if (!u.alive || u === target) continue;
            if (MGT.manhattan(u.x, u.y, target.x, target.y) === 1) {
              applyDamage(u, weapon.splash, ['RACIMO'], attacker);
            }
          }
        }

        MGT.Audio.play(res.dmg >= 5 || weapon.key === 'missiles' ? 'explosion' : 'hit');
        if (weapon.key === 'missiles' || res.dmg >= 6) shake(7);

        const notaTxt = res.notes.length ? ' <span class="tag">[' + res.notes.join(' ') + ']</span>' : '';
        log(`${esc(attacker.callsign)} dispara <b>${esc(weapon.short)}</b> contra ${esc(target.callsign)}: <b>−${res.dmg} PW</b>.${notaTxt}`,
          attacker.faction === 'player' ? 'ok' : 'bad');

        /* calor y sobrecalentamiento */
        const over = attacker.addHeat(weapon.heat);
        if (over) {
          renderer.addFx({ type: 'steam', at: at, ttl: 0.9 });
          renderer.addFx({ type: 'text', at: at, text: '¡SOBRECARGA!', color: 'hsl(20 100% 60%)', size: 13 });
          MGT.Audio.play('overheat');
          log(`<b>${esc(attacker.callsign)} SOBRECARGA TÉRMICA:</b> sistemas fuera de línea un turno. Daño estructural.`, 'warn');
          shake(6);
          if (attacker.hp <= 0) killUnit(attacker, attacker);
        }

        game.animLock = false;
        updateRoster(); updateHUD();
        checkObjectives();
        if (game.phase === 'player' && !game.over) {
          if (game.selected === attacker && attacker.alive) recomputeMove();
          autoEndCheck();
        }
        setTimeout(() => resolve(true), 220);
      }, weapon.ballistic ? 420 : 220);
    });
  }

  function applyDamage(target, dmg, notes, attacker) {
    if (!target.alive) return;
    target.hp -= dmg;
    if (attacker && attacker.faction === 'player') game.stats.dealt += dmg;
    const tt = { x: target.x, y: target.y, h: MGT.tileH(target) };
    renderer.addFx({ type: 'text', at: tt, text: '−' + dmg, color: 'hsl(8 100% 65%)', size: 15 });
    if (target.hp <= 0) killUnit(target, attacker);
  }

  function killUnit(u, killer) {
    if (!u.alive) return;
    u.alive = false;
    u.hp = 0;
    const t = MGT.tileOf(u);
    if (t) { t.unit = null; t.scorch = true; }
    const at = { x: u.x, y: u.y, h: MGT.tileH(u) || 0 };
    renderer.addFx({ type: 'boom', at, ttl: 0.6 });
    renderer.addFx({ type: 'text', at, text: 'DESTRUIDO', color: 'hsl(35 100% 60%)', size: 13 });
    MGT.Audio.play('explosion');
    shake(8);
    if (killer && killer.faction === 'player' && killer !== u) game.stats.kills++;
    if (u.faction === 'player') game.stats.lost++;
    log(`<b>${esc(u.callsign)}</b> (${esc(u.type.label)}) ha sido destruido.`, u.faction === 'player' ? 'bad' : 'ok');
    if (game.selected === u) cancelSelection();
    updateRoster();
  }

  /* ------------------------------------------------------------------ */
  /* Selección y modos tácticos                                           */
  /* ------------------------------------------------------------------ */
  function resetModes() {
    game.mode = 'idle';
    game.weapon = null;
    game.moveSet = null;
    game.rangeSet = null;
    game.targetSet = null;
    game.pathPreview = null;
  }

  function cancelSelection() {
    game.selected = null;
    resetModes();
    updateRoster(); updateActionBar(); updateHint();
  }

  function cancelMode() {
    if (!game.selected) return;
    if (game.mode === 'move') cancelSelection();
    else { setMode('move'); }
  }

  function recomputeMove() {
    if (game.selected && game.mode === 'move') {
      const visited = MGT.dijkstra(game.map, game.selected, game.selected.ap);
      game._visited = visited;
      const ms = new Set();
      for (const k of visited.keys()) if (k !== MGT.key(game.selected.x, game.selected.y)) ms.add(k);
      game.moveSet = ms;
    }
  }

  function selectUnit(u) {
    if (!game.active || game.phase !== 'player' || !u.alive || u.faction !== 'player') return;
    game.selected = u;
    MGT.Audio.play('click');
    setMode('move');
    updateRoster(); updateActionBar(); updateHint();
  }

  function setMode(mode, weapon) {
    const u = game.selected;
    if (!u) return;
    game.mode = mode;
    game.weapon = weapon || null;
    game.pathPreview = null;
    game.rangeSet = null;
    game.targetSet = null;
    game.moveSet = null;

    if (mode === 'move') {
      recomputeMove();
    } else if (mode === 'attack' || mode === 'heal') {
      const w = game.weapon;
      const targets = new Set();
      const range = new Set();
      for (const tile of MGT.tilesInRange(game.map, u.x, u.y, w.min, w.max)) {
        range.add(MGT.key(tile.x, tile.y));
        const t = tile.unit;
        if (!t || !t.alive || t === u) continue;
        if (mode === 'attack' && t.faction === 'enemy') {
          if (w.ballistic || MGT.losClear(game.map, u.x, u.y, t.x, t.y)) targets.add(MGT.key(t.x, t.y));
        } else if (mode === 'heal' && t.faction === 'player' && t.hp < t.maxHp) {
          targets.add(MGT.key(t.x, t.y));
        }
      }
      game.rangeSet = range;
      game.targetSet = targets;
    }
    updateActionBar(); updateHint();
  }

  /* ------------------------------------------------------------------ */
  /* Interacción con el tablero                                          */
  /* ------------------------------------------------------------------ */
  function handleTileClick(tile) {
    if (!game.active || game.over || game.phase !== 'player' || game.animLock || !tile) return;
    const u = tile.unit;

    if (game.mode === 'move' && game.selected) {
      const k = MGT.key(tile.x, tile.y);
      if (game.moveSet && game.moveSet.has(k) && !u) {
        const path = MGT.pathTo(game._visited, tile.x, tile.y);
        if (path.length) execMove(game.selected, path);
        return;
      }
      /* clic en otra unidad propia: cambia de selección */
      if (u && u.faction === 'player' && u !== game.selected) { selectUnit(u); return; }
      /* clic en enemigo con unidad seleccionada: información de contacto */
      if (u && u.faction === 'enemy') {
        log(`Contacto <b>${esc(u.callsign)}</b> — ${esc(u.type.role)} · ${u.hp}/${u.maxHp} PW.`);
        return;
      }
      if (u === game.selected) { cancelMode(); return; }
      return;
    }

    if ((game.mode === 'attack' || game.mode === 'heal') && game.selected && game.weapon) {
      const k = MGT.key(tile.x, tile.y);
      if (u && game.targetSet && game.targetSet.has(k)) {
        execAttack(game.selected, game.weapon, u);
      } else if (u && u.faction === 'player' && u !== game.selected) {
        selectUnit(u);
      } else if (u && u.faction === 'enemy') {
        /* Feedback: explica por qué el hostil no puede ser señalado */
        const why = targetBlockReason(u);
        if (why) log(`⚠ ${esc(u.callsign)}: ${why}.`);
      }
      return;
    }

    /* modo inactivo: seleccionar unidad propia */
    if (u && u.faction === 'player') selectUnit(u);
    else if (u && u.faction === 'enemy') {
      log(`Contacto <b>${esc(u.callsign)}</b> — ${esc(u.type.role)} · ${u.hp}/${u.maxHp} PW.`);
    }
  }

  function hoverTile(tile) {
    game.hoverTile = tile ? { x: tile.x, y: tile.y } : null;
    /* previsualización de ruta en modo movimiento */
    if (tile && game.mode === 'move' && game.selected && game.moveSet &&
        game.moveSet.has(MGT.key(tile.x, tile.y))) {
      game.pathPreview = MGT.pathTo(game._visited, tile.x, tile.y);
    } else {
      game.pathPreview = null;
    }
    updateTooltip(tile);
  }

  /* ------------------------------------------------------------------ */
  /* Ejecutores expuestos: la IA (ai.js) comparte la misma tubería        */
  /* animada de movimiento y ataque que las acciones del jugador.         */
  /* ------------------------------------------------------------------ */
  game.execMove = execMove;
  game.execAttack = execAttack;

  /* ------------------------------------------------------------------ */
  /* Fin de turno automático                                             */
  /* ------------------------------------------------------------------ */
  function autoEndCheck() {
    if (game.phase !== 'player' || game.over || game.animLock) return;
    const canAct = game.units.some(u => u.faction === 'player' && u.alive && u.ap > 0);
    if (canAct || game._autoEndTimer) return;
    game._autoEndTimer = setTimeout(() => {
      game._autoEndTimer = null;
      const still = game.units.some(u => u.faction === 'player' && u.alive && u.ap > 0);
      if (!still && game.phase === 'player' && !game.over) endPlayerTurn();
    }, 700);
  }

  /* ------------------------------------------------------------------ */
  /* Interfaz: pantallas y menú                                          */
  /* ------------------------------------------------------------------ */
  function showScreen(name) {
    $('screen-menu').classList.toggle('hidden', name !== 'menu');
    $('screen-battle').classList.toggle('hidden', name !== 'battle');
  }

  const TYPE_ICONS = {
    assault: '🛡', artillery: '🚀', recon: '📡', medic: '⚕', convoy: '🚚', brute: '☢'
  };

  function buildMissionCards() {
    const box = $('mission-cards');
    box.innerHTML = '';
    const doneCount = save.completed.length;
    CAMPAIGN.forEach((m, i) => {
      const done = save.completed.includes(i);
      const open = done || i === doneCount;
      const typeLabel = m.type === 'elim' ? 'Eliminación' : m.type === 'capture' ? 'Captura' : 'Escolta';
      const card = document.createElement('button');
      card.type = 'button';
      card.id = 'mission-card-' + (i + 1);
      card.className = 'mission-card' + (done ? ' done' : '') + (open ? ' open' : ' locked');
      card.disabled = !open;
      card.innerHTML =
        `<span class="mc-num">${String(i + 1).padStart(2, '0')}</span>` +
        `<span class="mc-body">` +
        `<span class="mc-name">${esc(m.name)}</span>` +
        `<span class="mc-type">${typeLabel} · límite ${m.limit} turnos${done ? ' · mejor: ' + save.best[i] + ' turnos' : ''}</span>` +
        `</span>` +
        `<span class="mc-state">${done ? '✔ COMPLETADA' : open ? '▶ DISPONIBLE' : '🔒'}</span>`;
      if (open) card.addEventListener('click', () => { MGT.Audio.play('click'); startMission(i); });
      box.appendChild(card);
    });

    const nextIdx = save.completed.length < CAMPAIGN.length ? save.completed.length : -1;
    $('btn-continue').disabled = nextIdx === -1;
    $('btn-continue').textContent = nextIdx === -1
      ? '✔ CAMPAÑA COMPLETADA'
      : '▶ CONTINUAR CAMPAÑA — M' + (nextIdx + 1);

    $('menu-progress').textContent =
      `Progreso: ${save.completed.length}/${CAMPAIGN.length} misiones`;
  }

  function buildSquadPanel() {
    const box = $('squad-rows');
    box.innerHTML = '';
    MGT.SQUAD_KEYS.forEach((k, i) => {
      const T = MGT.UNIT_TYPES[k];
      const row = document.createElement('div');
      row.className = 'squad-row';
      row.innerHTML =
        `<span class="sq-icon">${TYPE_ICONS[k]}</span>` +
        `<span class="sq-info"><b>${esc(T.label)}</b><small>${esc(T.role)}</small></span>` +
        `<span class="sq-stats">PV ${T.hp} · PA ${T.ap}</span>`;
      const input = document.createElement('input');
      input.type = 'text';
      input.id = 'callsign-input-' + (i + 1);
      input.className = 'sq-input';
      input.maxLength = 12;
      input.value = save.callsigns[i];
      input.placeholder = MGT.DEFAULT_CALLSIGNS[i];
      input.setAttribute('aria-label', 'Indicativo del piloto de ' + T.label);
      input.addEventListener('change', () => {
        const v = input.value.trim().slice(0, 12);
        save.callsigns[i] = v || MGT.DEFAULT_CALLSIGNS[i];
        persist();
        logSquadHint();
      });
      row.appendChild(input);
      box.appendChild(row);
    });

    const sw = $('accent-swatches');
    sw.innerHTML = '';
    ACCENTS.forEach((a, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = 'accent-swatch-' + (i + 1);
      b.className = 'accent-swatch' + (save.accent === i ? ' active' : '');
      b.style.setProperty('--swatch-hue', a.hue);
      b.title = a.name;
      b.setAttribute('aria-label', 'Esquema de pintura ' + a.name);
      b.addEventListener('click', () => {
        save.accent = i;
        persist();
        buildSquadPanel();
        MGT.Audio.play('click');
      });
      sw.appendChild(b);
    });
  }

  function logSquadHint() { /* los apodos se guardan silenciosamente */ }

  /* ------------------------------------------------------------------ */
  /* Interfaz: HUD de batalla                                            */
  /* ------------------------------------------------------------------ */
  function updateRoster() {
    const box = $('roster-list');
    box.innerHTML = '';
    for (const u of game.units) {
      if (u.faction !== 'player') continue;
      const row = document.createElement('button');
      row.type = 'button';
      row.id = 'roster-unit-' + u.id;
      row.className = 'roster-unit' +
        (game.selected === u ? ' selected' : '') +
        (!u.alive ? ' dead' : '') +
        (u.typeKey === 'convoy' ? ' convoy' : '');
      row.disabled = !u.alive || game.phase !== 'player';
      const hpPct = Math.max(0, u.hp / u.maxHp * 100);
      const heatPct = Math.max(0, u.heat / u.heatCap * 100);
      row.innerHTML =
        `<span class="ru-icon">${TYPE_ICONS[u.typeKey]}</span>` +
        `<span class="ru-main">` +
        `<span class="ru-name">${esc(u.callsign)}${u.stunned ? ' <em class="ru-stun">OFFLINE</em>' : ''}</span>` +
        `<span class="ru-type">${esc(u.type.label)} · ${esc(u.type.role)}</span>` +
        `<span class="ru-bars">` +
        `<span class="bar hp"><i style="width:${hpPct}%"></i></span>` +
        `<span class="bar heat"><i style="width:${heatPct}%"></i></span>` +
        `</span>` +
        `<span class="ru-nums">PV ${u.hp}/${u.maxHp} · CALOR ${Math.round(u.heat)}%</span>` +
        `</span>` +
        `<span class="ru-ap">${apPips(u)}</span>`;
      row.addEventListener('click', () => selectUnit(u));
      box.appendChild(row);
    }
  }

  function apPips(u) {
    let s = '';
    for (let i = 0; i < u.maxAp; i++) {
      s += `<i class="pip${i < u.ap ? ' on' : ''}"></i>`;
    }
    return `<span class="pips">${s}</span>`;
  }

  function updateActionBar() {
    const info = $('selected-info');
    const weapons = $('weapon-buttons');
    const u = game.selected;

    if (!u) {
      info.innerHTML = '<span class="hint-idle">Selecciona una unidad del escuadrón</span>';
      weapons.innerHTML = '';
      $('btn-cancel').disabled = true;
      $('btn-wait').disabled = true;
      return;
    }
    $('btn-cancel').disabled = false;
    $('btn-wait').disabled = !u.alive;

    info.innerHTML =
      `<span class="si-icon">${TYPE_ICONS[u.typeKey]}</span>` +
      `<span class="si-main">` +
      `<b>${esc(u.callsign)}</b> <small>${esc(u.type.label)}</small>` +
      `<span class="si-stats">PV ${u.hp}/${u.maxHp} · CALOR ${Math.round(u.heat)}% · PA ${u.ap}</span>` +
      `<span class="si-passive">${esc(u.type.passive)}</span>` +
      `</span>`;

    weapons.innerHTML = '';
    for (const w of u.weapons) {
      const usable = u.canUse(w);
      const ammoTxt = (u.ammo[w.key] === Infinity) ? '∞' : u.ammo[w.key];
      const b = document.createElement('button');
      b.type = 'button';
      b.id = 'weapon-btn-' + w.key;
      b.className = 'weapon-btn' +
        (game.weapon === w && game.mode !== 'move' ? ' active' : '') +
        (usable ? '' : ' disabled');
      b.disabled = !usable;
      b.innerHTML =
        `<b>${esc(w.short)}</b>` +
        `<span class="wb-stats">${w.heal ? 'REPARA' : 'DAÑO'} ${w.dmg} · ALC ${w.min}-${w.max} · PA ${w.ap} · CALOR +${w.heat} · USR ${ammoTxt}</span>`;
      b.addEventListener('click', () => {
        if (!u.canUse(w)) return;
        MGT.Audio.play('click');
        if (game.weapon === w && game.mode !== 'move') setMode('move');
        else setMode(w.heal ? 'heal' : 'attack', w);
      });
      weapons.appendChild(b);
    }
  }

  function updateHUD() {
    const m = game.mission;
    if (!m) return;
    $('turn-counter').textContent = 'TURNO ' + game.turn + ' / ' + m.limit;
    const enemies = enemiesAlive().length;

    let objText, capHtml = '';
    if (m.type === 'elim') {
      objText = `OBJETIVO: eliminar todas las unidades hostiles · quedan ${enemies}`;
    } else if (m.type === 'capture') {
      objText = `OBJETIVO: mantener la zona de captura`;
      const pct = game.capture.need ? game.capture.progress / game.capture.need * 100 : 0;
      capHtml = `<span class="cap-bar"><i style="width:${pct}%"></i></span><span class="cap-nums">${game.capture.progress}/${game.capture.need}</span>`;
    } else {
      const convoy = game.units.find(x => x.typeKey === 'convoy');
      const chp = convoy ? `${convoy.hp}/${convoy.maxHp}` : '—';
      objText = `OBJETIVO: escoltar el convoy a la extracción · blindaje ATLAS-V: ${chp}`;
    }
    $('objective-hud').innerHTML = esc(objText).replace('OBJETIVO: ', '') + capHtml;
    $('objective-label').textContent = 'OBJETIVO';
  }

  function updateHint() {
    const hint = $('hint-bar');
    let txt;
    const u = game.selected;
    if (game.phase === 'enemy') txt = 'Turno hostil en curso…';
    else if (!u) txt = 'Selecciona una unidad del escuadrón (clic en el tablero o en el panel izquierdo).';
    else if (u.ap <= 0) txt = `${u.callsign} no tiene PA. Pulsa ESPERAR o FIN DE TURNO.`;
    else if (game.mode === 'move') txt = 'Verde = casillas al alcance. Haz clic para moverte. Elige un arma para atacar o reparar.';
    else if (game.mode === 'attack') txt = `Clic sobre un objetivo marcado en naranja para abrir fuego con ${game.weapon.short}.`;
    else txt = 'Clic sobre un aliado marcado para repararlo con nanobots.';
    if (u && u.heat > 70 && game.phase === 'player') txt += ' ⚠ CALOR CRÍTICO: un disparo más provocará sobrecarga.';
    hint.textContent = txt;
  }

  /* Motivo por el que la unidad seleccionada no puede señalar a `u`    */
  /* con el arma activa (null si ya es un objetivo válido).             */
  function targetBlockReason(u) {
    if (!game.selected || !game.weapon) return null;
    if (game.mode !== 'attack' && game.mode !== 'heal') return null;
    if (!u.alive || u === game.selected) return null;
    if (game.targetSet && game.targetSet.has(MGT.key(u.x, u.y))) return null;
    const w = game.weapon;
    const d = MGT.manhattan(game.selected.x, game.selected.y, u.x, u.y);
    if (game.mode === 'heal') {
      if (u.faction !== 'player') return 'no es una unidad aliada';
      if (u.hp >= u.maxHp) return 'blindaje completo, no necesita reparación';
      return 'fuera de alcance de NANOBOTS';
    }
    if (u.faction !== 'enemy') return null;
    if (d > w.max) return `fuera de alcance del ${w.short} (${w.max} casillas)`;
    if (d < w.min) return `demasiado cerca para el ${w.short} (mínimo ${w.min})`;
    return 'sin línea de visión: el muro o la elevación bloquean el disparo directo';
  }

  function updateTooltip(tile) {
    const tip = $('tile-tooltip');
    if (!tile) { tip.textContent = ''; return; }
    let txt = `CASILLA (${tile.x},${tile.y}) · ALTURA ${tile.h}`;
    if (tile.terrain === 'wall') txt += ' · MURO';
    else if (tile.cover > 0) txt += ' · CUBIERTA (−25% daño)';
    if (tile.zone) txt += game.missionType === 'escort' ? ' · EXTRACCIÓN' : ' · ZONA DE CAPTURA';
    if (tile.unit && tile.unit.alive) {
      const u = tile.unit;
      txt += ` · ${u.callsign} (${u.type.label}) ${u.hp}/${u.maxHp} PV`;
      /* En modo ataque/cura: explica por qué NO se puede señalar */
      const why = targetBlockReason(u);
      if (why) txt += ` · ⚠ ${why.toUpperCase()}`;
    }
    tip.textContent = txt;
  }

  /* ------------------------------------------------------------------ */
  /* Modales                                                             */
  /* ------------------------------------------------------------------ */
  function showModal(id) {
    $('modal-backdrop').classList.remove('hidden');
    ['modal-briefing', 'modal-result', 'modal-help', 'modal-confirm'].forEach(mid => {
      $(mid).classList.toggle('hidden', mid !== id);
    });
  }

  function hideModals() {
    $('modal-backdrop').classList.add('hidden');
  }

  function showBriefing(def) {
    const typeLabel = def.type === 'elim' ? 'Eliminación total' : def.type === 'capture' ? `Captura de zona (${def.need} turnos)` : 'Escolta de convoy';
    $('brief-title').textContent = 'M' + (game.missionIdx + 1) + ' — ' + def.name;
    $('brief-type').textContent = typeLabel + ' · límite de ' + def.limit + ' turnos';
    $('brief-body').textContent = def.brief;
    const enemiesHtml = def.enemies.map(e =>
      `<li><b>${esc(e[1])}</b> — ${esc(MGT.UNIT_TYPES[e[0]].role)} (PV ${MGT.UNIT_TYPES[e[0]].hp})</li>`
    ).join('');
    $('brief-objectives').innerHTML =
      `<li>${def.type === 'elim' ? 'Destruye todas las unidades hostiles' :
          def.type === 'capture' ? 'Mantén unidad(es) sobre la zona marcada durante ' + def.need + ' turnos de cierre' :
          'Lleva el convoy ATLAS-V a la zona de extracción'} .</li>` +
      `<li>Hostiles detectados: <ul class="brief-enemies">${enemiesHtml}</ul></li>`;
    showModal('modal-briefing');
  }

  function showResult(win, reason) {
    $('result-title').textContent = win ? '✔ MISIÓN CUMPLIDA' : '✖ MISIÓN FALLIDA';
    $('result-title').className = win ? 'win' : 'lose';
    $('result-sub').textContent = reason || '';
    $('result-stats').innerHTML =
      `<div><span>Turnos empleados</span><b>${game.turn}</b></div>` +
      `<div><span>Hostiles destruidos</span><b>${game.stats.kills}</b></div>` +
      `<div><span>Bajas propias</span><b>${game.stats.lost}</b></div>` +
      `<div><span>Daño infligido</span><b>${game.stats.dealt} PW</b></div>`;

    const next = win && game.missionIdx + 1 < CAMPAIGN.length;
    $('btn-next-mission').classList.toggle('hidden', !next);
    if (next) $('btn-next-mission').textContent = '▶ M' + (game.missionIdx + 2) + ' — ' + CAMPAIGN[game.missionIdx + 1].name;
    showModal('modal-result');
  }

  /* ------------------------------------------------------------------ */
  /* Salida al menú / reinicio                                            */
  /* ------------------------------------------------------------------ */
  function exitToMenu() {
    game.active = false;
    game.over = true;
    MGT.Audio.stopAmbient();
    hideModals();
    buildMissionCards();
    showScreen('menu');
  }

  /* ------------------------------------------------------------------ */
  /* Arranque y cableado global                                           */
  /* ------------------------------------------------------------------ */
  function boot() {
    renderer = new MGT.Renderer($('game-canvas'));
    renderer.onClick = (tile) => handleTileClick(tile);
    renderer.onHover = (tile) => hoverTile(tile);
    renderer.onCancel = () => cancelMode();
    renderer.start();
    /* Referencia expuesta para depuración desde consola y pruebas */
    MGT.game.renderer = renderer;

    MGT.Audio.setMuted(!!save.muted);
    $('btn-mute').textContent = save.muted ? '🔇' : '🔊';

    /* Menú */
    buildMissionCards();
    buildSquadPanel();
    $('btn-continue').addEventListener('click', () => {
      const nextIdx = save.completed.length < CAMPAIGN.length ? save.completed.length : -1;
      if (nextIdx !== -1) { MGT.Audio.play('click'); startMission(nextIdx); }
    });
    $('btn-reset').addEventListener('click', () => {
      $('confirm-text').textContent = '¿Borrar todo el progreso de la campaña, apodos y esquema de pintura?';
      showModal('modal-confirm');
    });
    $('btn-confirm-yes').addEventListener('click', () => {
      save = defaultSave();
      persist();
      buildMissionCards();
      buildSquadPanel();
      hideModals();
    });
    $('btn-confirm-no').addEventListener('click', hideModals);

    /* Cabecera de batalla */
    $('btn-exit').addEventListener('click', exitToMenu);
    $('btn-mute').addEventListener('click', () => {
      save.muted = !save.muted;
      MGT.Audio.setMuted(save.muted);
      $('btn-mute').textContent = save.muted ? '🔇' : '🔊';
      persist();
    });
    $('btn-help').addEventListener('click', () => showModal('modal-help'));
    $('btn-help-close').addEventListener('click', hideModals);

    /* Barra de acciones */
    $('btn-endturn').addEventListener('click', () => { MGT.Audio.play('click'); endPlayerTurn(); });
    $('btn-cancel').addEventListener('click', cancelMode);
    $('btn-wait').addEventListener('click', () => {
      const u = game.selected;
      if (u && u.alive && game.phase === 'player') {
        u.ap = 0;
        MGT.Audio.play('click');
        cancelSelection();
        autoEndCheck();
      }
    });

    /* Modales de partida */
    $('btn-deploy').addEventListener('click', deploy);
    $('btn-to-menu').addEventListener('click', exitToMenu);
    $('btn-retry').addEventListener('click', () => {
      hideModals();
      startMission(game.missionIdx);
    });
    $('btn-next-mission').addEventListener('click', () => {
      hideModals();
      startMission(game.missionIdx + 1);
    });

    /* Teclado */
    document.addEventListener('keydown', (e) => {
      if (!game.active || game.phase !== 'player' || game.animLock) return;
      if (e.key === 'Escape') { cancelMode(); }
      else if (e.key === 'Tab') {
        e.preventDefault();
        const ready = game.units.filter(u => u.faction === 'player' && u.alive && u.ap > 0);
        if (!ready.length) return;
        const idx = ready.indexOf(game.selected);
        selectUnit(ready[(idx + 1) % ready.length]);
      }
    });

    /* Redimensionado */
    window.addEventListener('resize', () => renderer.resize());

    showScreen('menu');
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
