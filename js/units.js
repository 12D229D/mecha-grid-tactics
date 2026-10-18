/* =========================================================================
 * units.js — Mecha Grid Tactics
 * Clases de Mecha (stats, AP, calor, munición), arsenal y matemáticas
 * de combate: ventaja por altura, flanqueo/espalda y cobertura.
 * ========================================================================= */
'use strict';
window.MGT = window.MGT || {};

MGT._uid = 0;

/* ------------------------------------------------------------------ */
/* Arsenal                                                             */
/* ------------------------------------------------------------------ */
/* ballistic: ignora línea de visión (tiro parabólico).                */
/* splash: daño colateral a unidades adyacentes al impacto.           */
/* heal: arma de reparación (daño = PW de curación).                   */
MGT.WEAPONS = {
  cannon: {
    key: 'cannon', name: 'Cañón Balístico', short: 'CAÑÓN',
    min: 1, max: 5, dmg: 4, ap: 2, heat: 18, ammo: Infinity, sound: 'cannon'
  },
  scatter: {
    key: 'scatter', name: 'Metralla Corta', short: 'METRALLA',
    min: 1, max: 2, dmg: 3, ap: 1, heat: 10, ammo: Infinity, sound: 'laser'
  },
  missiles: {
    key: 'missiles', name: 'Misiles Ojiva-P', short: 'MISILES',
    min: 3, max: 8, dmg: 6, ap: 3, heat: 32, ammo: 8,
    ballistic: true, splash: 2, sound: 'missile'
  },
  sniper: {
    key: 'sniper', name: 'Railgun de Precisión', short: 'RAILGUN',
    min: 2, max: 6, dmg: 3, ap: 2, heat: 14, ammo: Infinity, sound: 'sniper'
  },
  repair: {
    key: 'repair', name: 'Nanobots de Reparación', short: 'NANOBOTS',
    min: 1, max: 1, dmg: 4, ap: 2, heat: 8, ammo: 5, heal: true, sound: 'heal'
  },
  pistol: {
    key: 'pistol', name: 'Pistola Láser', short: 'LÁSER',
    min: 1, max: 3, dmg: 2, ap: 1, heat: 6, ammo: Infinity, sound: 'laser'
  },
  devastator: {
    key: 'devastator', name: 'Cañón Devastador', short: 'DEVASTADOR',
    min: 1, max: 4, dmg: 6, ap: 2, heat: 24, ammo: Infinity, sound: 'cannon'
  }
};

/* ------------------------------------------------------------------ */
/* Clases de Mecha                                                     */
/* ------------------------------------------------------------------ */
/* cool = calor disipado por turno. dmgRed = blindaje pasivo.          */
MGT.UNIT_TYPES = {
  assault: {
    key: 'assault', label: 'GOLIATH', role: 'Tanque de Asalto',
    hp: 14, ap: 5, cool: 20, weapons: ['cannon', 'scatter'], dmgRed: 1, scale: 1.0,
    passive: 'Coraza reforzada: −1 daño recibido por impacto.'
  },
  artillery: {
    key: 'artillery', label: 'TITAN', role: 'Artillería de Largo Alcance',
    hp: 10, ap: 4, cool: 16, weapons: ['missiles'], scale: 1.05,
    passive: 'Misiles balísticos: ignoran línea de visión y dañan a unidades adyacentes al impacto.'
  },
  recon: {
    key: 'recon', label: 'PHANTOM', role: 'Sigilo / Reconocimiento',
    hp: 8, ap: 7, cool: 26, weapons: ['sniper'], flanker: true, scale: 0.92,
    passive: 'Táctico: sus ataques de flanco causan daño de emboscada (+50%).'
  },
  medic: {
    key: 'medic', label: 'SERAPH', role: 'Unidad Médica',
    hp: 9, ap: 5, cool: 20, weapons: ['repair', 'pistol'], triage: true, scale: 0.95,
    passive: 'Triage: repara +1 PW extra si el objetivo está por debajo del 50% de blindaje.'
  },
  convoy: {
    key: 'convoy', label: 'ATLAS-V', role: 'Convoy Blindado',
    hp: 12, ap: 4, cool: 24, weapons: [], scale: 1.0,
    passive: 'Sin armamento. Debe alcanzar la zona de extracción.'
  },
  brute: {
    key: 'brute', label: 'CERBERUS', role: 'Unidad Pesada de Élite',
    hp: 20, ap: 5, cool: 18, weapons: ['devastator'], dmgRed: 1, scale: 1.22,
    passive: 'Blindaje angular: −1 daño recibido por impacto.'
  }
};

/* ------------------------------------------------------------------ */
/* Clase Unit                                                          */
/* ------------------------------------------------------------------ */
MGT.Unit = class Unit {
  constructor(typeKey, faction, callsign) {
    const T = MGT.UNIT_TYPES[typeKey];
    this.id = ++MGT._uid;
    this.typeKey = typeKey;
    this.type = T;
    this.faction = faction;                       /* 'player' | 'enemy' */
    this.callsign = callsign || T.label;
    this.maxHp = T.hp;
    this.hp = T.hp;
    this.maxAp = T.ap;
    this.ap = 0;
    this.heat = 0;
    this.heatCap = 100;
    this.stunned = false;
    this.alive = true;
    this.x = 0;
    this.y = 0;
    this.facing = { x: 0, y: 1 };
    this.ammo = {};
    for (const wk of T.weapons) this.ammo[wk] = MGT.WEAPONS[wk].ammo;
    /* Posición visual (interpolada por el renderizador) */
    this.visX = 0;
    this.visY = 0;
    this.visH = 0;
  }

  get weapons() {
    return this.type.weapons.map(k => MGT.WEAPONS[k]);
  }

  weaponByKey(k) {
    return this.weapons.find(w => w.key === k) || null;
  }

  canUse(weapon) {
    if (!this.alive || this.stunned) return false;
    if (weapon.ap > this.ap) return false;
    if ((this.ammo[weapon.key] || 0) <= 0) return false;
    return true;
  }

  spendAp(n) {
    this.ap = Math.max(0, this.ap - n);
  }

  /* Añade calor; si supera el límite el Mecha entra en apagado:      */
  /* aturdido un turno y 3 PW de daño estructural. Devuelve true.     */
  addHeat(n) {
    this.heat = Math.min(this.heatCap, this.heat + n);
    if (this.heat >= this.heatCap) {
      this.stunned = true;
      this.ap = 0;
      this.hp -= 3;
      if (this.hp <= 0) this.hp = 0;
      return true;
    }
    return false;
  }

  coolDown() {
    this.heat = Math.max(0, this.heat - (this.type.cool || 20));
  }
};

/* Escuadrón inicial del jugador (composición fija, apodos editables) */
MGT.SQUAD_KEYS = ['assault', 'recon', 'artillery', 'medic'];
MGT.DEFAULT_CALLSIGNS = ['BÚFALO', 'ESPECTRO', 'TRUENO', 'AURA'];

MGT.createSquad = function (callsigns) {
  return MGT.SQUAD_KEYS.map((k, i) =>
    new MGT.Unit(k, 'player', (callsigns && callsigns[i]) || MGT.DEFAULT_CALLSIGNS[i])
  );
};

/* ------------------------------------------------------------------ */
/* Matemáticas de combate                                              */
/* ------------------------------------------------------------------ */
/* Multiplicador por ángulo de ataque según el frente del objetivo.   */
/* dot < -0.5  -> ataque por la espalda (+50%)                         */
/* |dot| <= 0.5 -> flanco (+25%)                                       */
/* dot > 0.5   -> frontal (x1)                                         */
MGT.flankInfo = function (target, fromX, fromY) {
  const dx = fromX - target.x;
  const dy = fromY - target.y;
  const len = Math.hypot(dx, dy) || 1;
  const dot = (target.facing.x * dx + target.facing.y * dy) / len;
  if (dot < -0.5) return { mult: 1.5, label: '¡ESPALDA!' };
  if (Math.abs(dot) <= 0.5) return { mult: 1.25, label: 'FLANCO' };
  return { mult: 1.0, label: 'FRONTAL' };
};

/* Multiplicador por ventaja de altura (+25% por nivel del atacante). */
MGT.heightBonus = function (attackerH, targetH) {
  const adv = attackerH - targetH;
  return adv > 0 ? 1 + 0.25 * adv : 1;
};

/* Multiplicador por cobertura de la casilla del objetivo (-25%).     */
MGT.coverBonus = function (targetTile) {
  return targetTile && targetTile.cover > 0 ? 0.75 : 1;
};

/* Calcula el daño final de un disparo (sin aplicar la varianza si    */
/* roll=false, para que la IA estime sin azar). Devuelve objeto con   */
/* el daño y las notas de la jugada.                                   */
MGT.resolveDamage = function (weapon, attacker, fromTile, target, roll) {
  const notes = [];
  let dmg = weapon.dmg;

  const hMult = MGT.heightBonus(fromTile.h, MGT.tileH(target) || 0);
  if (hMult > 1) { dmg *= hMult; notes.push('VENTAJA DE ALTURA'); }

  const fl = MGT.flankInfo(target, fromTile.x, fromTile.y);
  let fMult = fl.mult;
  /* Pasiva del recon: el flanco golpea como emboscada */
  if (attacker.type.flanker && fMult === 1.25) fMult = 1.5;
  if (fMult > 1) { dmg *= fMult; notes.push(fl.label); }

  const cMult = MGT.coverBonus(MGT.tileOf(target));
  if (cMult < 1) notes.push('CUBIERTA');

  dmg *= cMult;
  dmg -= (target.type.dmgRed || 0);
  if (roll) dmg *= 0.9 + Math.random() * 0.2;   /* varianza ±10% */
  dmg = Math.max(1, Math.round(dmg));

  return { dmg, notes, flankLabel: fl.label, mults: { hMult, fMult, cMult } };
};
