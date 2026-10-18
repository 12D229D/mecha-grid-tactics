/* =========================================================================
 * isoRender.js — Mecha Grid Tactics
 * Renderizador isométrico sobre Canvas 2D:
 *  - Proyección cartesianas -> isométricas y picking de casillas.
 *  - Algoritmo del pintor (profundidad x+y) con caras de elevación.
 *  - Mechas dibujados proceduralmente por clase y orientación.
 *  - Resaltes tácticos (movimiento, alcance, objetivos, ruta).
 *  - Efectos animados (trazadoras, impactos, textos flotantes, vapor).
 *  - Entrada unificada ratón/táctil: clic, arrastre para pan, zoom,
 *    pellizco, doble clic para recentrar, clic derecho para cancelar.
 * ========================================================================= */
'use strict';
window.MGT = window.MGT || {};

/* Polyfill mínimo de roundRect (navegadores antiguos) */
if (window.CanvasRenderingContext2D && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    const rr = Math.min(r || 0, w / 2, h / 2);
    this.moveTo(x + rr, y);
    this.arcTo(x + w, y, x + w, y + h, rr);
    this.arcTo(x + w, y + h, x, y + h, rr);
    this.arcTo(x, y + h, x, y, rr);
    this.arcTo(x, y, x + w, y, rr);
    this.closePath();
    return this;
  };
}

/* Métricas iso (medio-ancho y medio-alto del rombo, paso de altura) */
MGT.TW2 = 32;   /* half width  */
MGT.TH2 = 16;   /* half height */
MGT.HSTEP = 18; /* px por nivel de altura */

MGT.Renderer = class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = { scale: 1, ox: 0, oy: 0 };
    this.dpr = Math.max(1, window.devicePixelRatio || 1);
    this.pointers = new Map();
    this.pinchDist = 0;
    this.lastTime = 0;
    this.running = false;

    /* Callbacks que conectan con la lógica del juego */
    this.onClick = null;     /* (tile {x,y} | null, ev) */
    this.onHover = null;     /* (tile | null) */
    this.onCancel = null;    /* clic derecho / cancelar modo */

    this._bind();
    this.resize();
  }

  /* ---------------------------------------------------------------- */
  /* Estado del juego (inyectado por app.js)                            */
  /* ---------------------------------------------------------------- */
  get game() { return MGT.game; }

  /* ---------------------------------------------------------------- */
  /* Proyección                                                        */
  /* ---------------------------------------------------------------- */
  worldToScreen(x, y, h) {
    const wx = (x - y) * MGT.TW2;
    const wy = (x + y) * MGT.TH2 - (h || 0) * MGT.HSTEP;
    return { sx: this.cam.ox + wx * this.cam.scale, sy: this.cam.oy + wy * this.cam.scale };
  }

  tileCenter(t) { return this.worldToScreen(t.x, t.y, t.drawH); }

  /* Picking: recorre las caras superiores y elige la más "frontal" */
  screenToTile(px, py) {
    const g = this.game;
    if (!g || !g.map) return null;
    /* Prioridad 1: siluetas de unidades. El sprite sobresale por      */
    /* encima del rombo de su casilla (y por encima de muros elevados   */
    /* que la tapan), de modo que se pueda señalar a un enemigo         */
    /* asomando tras un muro o clicar la cabeza de una unidad alta.     */
    const alive = g.units.filter(u => u.alive);
    alive.sort((a, b) => (b.visX + b.visY) - (a.visX + a.visY));
    for (const u of alive) {
      const c = this.worldToScreen(u.visX, u.visY, u.visH);
      const s = this.cam.scale * (u.type.scale || 1);
      if (px >= c.sx - 20 * s && px <= c.sx + 20 * s &&
          py >= c.sy - 26 * s && py <= c.sy + 8 * s) {
        const t = MGT.tileAt(g.map, u.x, u.y);
        if (t) return t;
      }
    }
    let best = null, bestDepth = -Infinity;
    for (let y = 0; y < g.map.rows; y++) {
      for (let x = 0; x < g.map.cols; x++) {
        const t = g.map.tiles[y][x];
        if (!t || t.terrain === 'void') continue;
        const c = this.worldToScreen(t.x, t.y, t.drawH);
        const hw = MGT.TW2 * this.cam.scale;
        const hh = MGT.TH2 * this.cam.scale;
        const dx = (px - c.sx) / hw, dy = (py - c.sy) / hh;
        if (Math.abs(dx) + Math.abs(dy) <= 1) {
          const depth = (t.x + t.y) * 100 + t.drawH;
          if (depth > bestDepth) { bestDepth = depth; best = t; }
        }
      }
    }
    if (best) return best;
    /* Tolerancia: si el clic cae justo en el borde, amplía el rombo */
    let bestNear = null, bestNearDist = Infinity;
    for (let y = 0; y < g.map.rows; y++) {
      for (let x = 0; x < g.map.cols; x++) {
        const t = g.map.tiles[y][x];
        if (!t || t.terrain === 'void') continue;
        const c = this.worldToScreen(t.x, t.y, t.drawH);
        const d = Math.hypot(px - c.sx, py - c.sy);
        if (d < bestNearDist && d < MGT.TW2 * this.cam.scale) {
          bestNearDist = d; bestNear = t;
        }
      }
    }
    return bestNear;
  }

  /* ---------------------------------------------------------------- */
  /* Cámara                                                             */
  /* ---------------------------------------------------------------- */
  fitCamera() {
    const g = this.game;
    if (!g || !g.map) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let y = 0; y < g.map.rows; y++) {
      for (let x = 0; x < g.map.cols; x++) {
        const t = g.map.tiles[y][x];
        if (!t || t.terrain === 'void') continue;
        const wx = (t.x - t.y) * MGT.TW2;
        const wy = (t.x + t.y) * MGT.TH2;
        minX = Math.min(minX, wx - MGT.TW2);
        maxX = Math.max(maxX, wx + MGT.TW2);
        minY = Math.min(minY, wy - MGT.TH2 - t.drawH * MGT.HSTEP);
        maxY = Math.max(maxY, wy + MGT.TH2 + t.drawH * MGT.HSTEP);
      }
    }
    const w = this.canvas.width / this.dpr, h = this.canvas.height / this.dpr;
    const pad = 46;
    const spanX = (maxX - minX) || 1, spanY = (maxY - minY) || 1;
    const scale = Math.min(
      (w - pad * 2) / spanX,
      (h - pad * 2) / spanY
    );
    this.cam.scale = Math.max(0.35, Math.min(1.4, scale));
    this.cam.ox = w / 2 - (minX + spanX / 2) * this.cam.scale;
    this.cam.oy = h / 2 - (minY + spanY / 2) * this.cam.scale;
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = Math.max(200, parent.clientWidth);
    const h = Math.max(200, parent.clientHeight);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    if (this.game && this.game.map) this.fitCamera();
  }

  /* ---------------------------------------------------------------- */
  /* Bucle principal                                                    */
  /* ---------------------------------------------------------------- */
  start() {
    if (this.running) return;
    this.running = true;
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.lastTime) / 1000 || 0.016);
      this.lastTime = now;
      const g = this.game;
      if (g && g.active && g.map) this.draw(now / 1000, dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /* ---------------------------------------------------------------- */
  /* Entrada                                                           */
  /* ---------------------------------------------------------------- */
  _bind() {
    const cv = this.canvas;

    cv.addEventListener('pointerdown', (e) => {
      MGT.Audio.unlock();
      try { cv.setPointerCapture && cv.setPointerCapture(e.pointerId); } catch (err) { /* pointerId inactivo (puntero ya liberado o sintético) */ }
      this.pointers.set(e.pointerId, {
        x: e.offsetX, y: e.offsetY,
        sx: e.offsetX, sy: e.offsetY,
        moved: false
      });
      if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
      e.preventDefault();
    });

    cv.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) {
        /* hover libre (sin botones pulsados) */
        if (e.pointerType === 'mouse' && !e.buttons && this.onHover) {
          this.onHover(this.screenToTile(e.offsetX, e.offsetY));
        }
        return;
      }
      const nx = e.offsetX, ny = e.offsetY;
      if (this.pointers.size === 2) {
        p.x = nx; p.y = ny;
        const pts = [...this.pointers.values()];
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.pinchDist > 0 && d > 0) {
          this._zoomAt((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2, d / this.pinchDist);
        }
        this.pinchDist = d;
        return;
      }
      const dx = nx - p.x, dy = ny - p.y;
      p.x = nx; p.y = ny;
      if (Math.hypot(nx - p.sx, ny - p.sy) > 7) p.moved = true;
      if (p.moved) {
        this.cam.ox += dx;
        this.cam.oy += dy;
      }
      e.preventDefault();
    });

    const finish = (e) => {
      const p = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      if (!p) return;
      if (this.pointers.size === 0 && !p.moved && this.onClick) {
        this.onClick(this.screenToTile(p.x, p.y), e);
      }
    };
    cv.addEventListener('pointerup', finish);
    cv.addEventListener('pointercancel', finish);

    cv.addEventListener('wheel', (e) => {
      this._zoomAt(e.offsetX, e.offsetY, Math.pow(1.15, -e.deltaY / 100));
      e.preventDefault();
    }, { passive: false });

    cv.addEventListener('dblclick', (e) => { this.fitCamera(); e.preventDefault(); });
    cv.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.onCancel) this.onCancel();
    });
  }

  _zoomAt(px, py, factor) {
    const s0 = this.cam.scale;
    const s1 = Math.max(0.35, Math.min(2.4, s0 * factor));
    this.cam.ox = px - (px - this.cam.ox) * (s1 / s0);
    this.cam.oy = py - (py - this.cam.oy) * (s1 / s0);
    this.cam.scale = s1;
  }

  /* ---------------------------------------------------------------- */
  /* Dibujo                                                             */
  /* ---------------------------------------------------------------- */
  draw(t, dt) {
    const g = this.game;
    const ctx = this.ctx;
    const w = this.canvas.width / this.dpr, h = this.canvas.height / this.dpr;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._drawBackground(w, h);

    /* sacudida de cámara */
    let shx = 0, shy = 0;
    if (g.shakeT > 0) {
      g.shakeT -= dt;
      const m = g.shakeMag * Math.max(0, g.shakeT / 0.4);
      shx = (Math.random() * 2 - 1) * m;
      shy = (Math.random() * 2 - 1) * m;
    }
    ctx.translate(shx, shy);

    /* interpolación visual de unidades */
    for (const u of g.units) {
      if (!u.alive) continue;
      const k = Math.min(1, dt * 10);
      u.visX += (u.x - u.visX) * k;
      u.visY += (u.y - u.visY) * k;
      const th = MGT.tileH(u) || 0;
      u.visH += (th - u.visH) * k;
    }

    /* Algoritmo del pintor: casillas y unidades por profundidad x+y */
    for (let d = 0; d <= g.map.cols + g.map.rows - 2; d++) {
      for (let y = 0; y < g.map.rows; y++) {
        const x = d - y;
        if (x < 0 || x >= g.map.cols) continue;
        const tile = g.map.tiles[y][x];
        if (!tile || tile.terrain === 'void') continue;
        this._drawTile(tile, t);
        if (tile.unit && tile.unit.alive) this._drawUnit(tile.unit, t);
      }
    }

    this._drawPathPreview();
    this._drawEffects(t, dt);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._drawUnitTags();
  }

  _drawBackground(w, h) {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'hsl(226 32% 9%)');
    grad.addColorStop(1, 'hsl(228 30% 4%)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    /* resplandor de tablero */
    const rad = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h) * 0.6);
    rad.addColorStop(0, 'hsla(150 55% 45% / 0.06)');
    rad.addColorStop(1, 'transparent');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }

  _tileColors(t) {
    switch (t.terrain) {
      case 'sand':  return 'hsl(42 26% 38%)';
      case 'wall':  return 'hsl(222 14% 17%)';
      default:
        if (t.h > 0) return `hsl(215 16% ${26 + t.h * 3}%)`;
        return (t.x + t.y) % 2 === 0 ? 'hsl(214 15% 24%)' : 'hsl(214 15% 22%)';
    }
  }

  _drawTile(t, time) {
    const ctx = this.ctx;
    const g = this.game;
    const c = this.worldToScreen(t.x, t.y, t.drawH);
    const hw = MGT.TW2 * this.cam.scale, hh = MGT.TH2 * this.cam.scale;
    const hpx = t.drawH * MGT.HSTEP * this.cam.scale;

    /* caras laterales si hay elevación visual */
    if (hpx > 0) {
      const base = this._tileColors(t);
      ctx.fillStyle = this._shade(base, 0.55);
      ctx.beginPath();
      ctx.moveTo(c.sx - hw, c.sy);
      ctx.lineTo(c.sx, c.sy + hh);
      ctx.lineTo(c.sx, c.sy + hh + hpx);
      ctx.lineTo(c.sx - hw, c.sy + hpx);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = this._shade(base, 0.4);
      ctx.beginPath();
      ctx.moveTo(c.sx + hw, c.sy);
      ctx.lineTo(c.sx, c.sy + hh);
      ctx.lineTo(c.sx, c.sy + hh + hpx);
      ctx.lineTo(c.sx + hw, c.sy + hpx);
      ctx.closePath();
      ctx.fill();
    }

    /* cara superior */
    ctx.fillStyle = t.scorch ? this._shade(this._tileColors(t), 0.6) : this._tileColors(t);
    this._diamond(c.sx, c.sy, hw, hh);
    ctx.fill();

    /* contorno sutil de cuadrícula */
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 1;
    this._diamond(c.sx, c.sy, hw, hh);
    ctx.stroke();

    /* prop decorativo de cobertura (caja de aprovisionamiento) */
    if (t.terrain === 'cover') {
      ctx.save();
      ctx.translate(c.sx, c.sy);
      ctx.scale(this.cam.scale, this.cam.scale);
      ctx.fillStyle = 'hsl(85 22% 32%)';
      ctx.beginPath();
      ctx.moveTo(-11, 0); ctx.lineTo(0, -6); ctx.lineTo(11, 0); ctx.lineTo(0, 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'hsl(85 25% 45%)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-11, 0); ctx.lineTo(11, 0);
      ctx.stroke();
      ctx.restore();
    }

    /* franja de peligro en muros */
    if (t.terrain === 'wall') {
      ctx.save();
      ctx.translate(c.sx, c.sy);
      ctx.scale(this.cam.scale, this.cam.scale);
      ctx.strokeStyle = 'hsla(25 80% 55% / 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-hw / this.cam.scale + 6, 2);
      ctx.lineTo(-hw / this.cam.scale + 18, 8);
      ctx.stroke();
      ctx.restore();
    }

    /* zona de objetivo / extracción */
    if (t.zone) {
      const isEscort = g.mission && g.mission.type === 'escort';
      const hue = isEscort ? 150 : 25;
      const pulse = 0.5 + 0.5 * Math.sin(time * 3.2);
      ctx.strokeStyle = `hsla(${hue} 90% 60% / ${0.45 + 0.35 * pulse})`;
      ctx.lineWidth = 2.4 * this.cam.scale;
      this._diamond(c.sx, c.sy - 1, hw * 0.72, hh * 0.72);
      ctx.stroke();
      ctx.fillStyle = `hsla(${hue} 90% 60% / ${0.10 + 0.12 * pulse})`;
      this._diamond(c.sx, c.sy, hw * 0.72, hh * 0.72);
      ctx.fill();
      ctx.fillStyle = `hsla(${hue} 90% 70% / 0.9)`;
      ctx.beginPath();
      ctx.arc(c.sx, c.sy, 2.6 * this.cam.scale, 0, Math.PI * 2);
      ctx.fill();
    }

    /* resaltes tácticos */
    const k = MGT.key(t.x, t.y);
    const pulse2 = 0.5 + 0.5 * Math.sin(time * 5);

    if (g.rangeSet && g.rangeSet.has(k) && !(g.targetSet && g.targetSet.has(k))) {
      ctx.fillStyle = g.mode === 'heal' ? 'hsla(160 80% 55% / 0.08)' : 'hsla(25 100% 55% / 0.08)';
      this._diamond(c.sx, c.sy, hw, hh);
      ctx.fill();
    }
    if (g.targetSet && g.targetSet.has(k)) {
      const hue = g.mode === 'heal' ? 160 : 25;
      ctx.fillStyle = `hsla(${hue} 95% 55% / ${0.14 + 0.12 * pulse2})`;
      this._diamond(c.sx, c.sy, hw, hh);
      ctx.fill();
      ctx.strokeStyle = `hsla(${hue} 95% 62% / 0.85)`;
      ctx.lineWidth = 2 * this.cam.scale;
      this._diamond(c.sx, c.sy, hw * 0.9, hh * 0.9);
      ctx.stroke();
    }
    if (g.mode === 'move' && g.moveSet && g.moveSet.has(k) && !(t.unit && t.unit !== g.selected)) {
      ctx.fillStyle = 'hsla(150 75% 50% / 0.20)';
      this._diamond(c.sx, c.sy, hw, hh);
      ctx.fill();
      ctx.strokeStyle = 'hsla(150 75% 55% / 0.35)';
      ctx.lineWidth = 1.2 * this.cam.scale;
      this._diamond(c.sx, c.sy, hw, hh);
      ctx.stroke();
    }
    if (g.hoverTile && g.hoverTile.x === t.x && g.hoverTile.y === t.y) {
      ctx.strokeStyle = 'hsla(180 60% 70% / 0.8)';
      ctx.lineWidth = 2 * this.cam.scale;
      this._diamond(c.sx, c.sy, hw, hh);
      ctx.stroke();
    }
  }

  _diamond(cx, cy, hw, hh) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(cx, cy - hh);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
  }

  /* Oscurece un color hsl(...) por factor (0-1) */
  _shade(hslStr, f) {
    const m = hslStr.match(/hsl\((\d+)\s+(\d+)%\s+(\d+)%\)/);
    if (!m) return hslStr;
    return `hsl(${m[1]} ${m[2]}% ${Math.round(+m[3] * f)}%)`;
  }

  /* ---------------------------------------------------------------- */
  /* Ruta prevista                                                      */
  /* ---------------------------------------------------------------- */
  _drawPathPreview() {
    const g = this.game;
    if (!g.pathPreview || !g.pathPreview.length || !g.selected) return;
    const ctx = this.ctx;
    const pts = [
      this.worldToScreen(g.selected.visX, g.selected.visY, g.selected.visH),
      ...g.pathPreview.map(p => this.worldToScreen(p.x, p.y, MGT.tileAt(g.map, p.x, p.y).h))
    ];
    ctx.save();
    ctx.strokeStyle = 'hsla(150 85% 60% / 0.9)';
    ctx.lineWidth = 3 * this.cam.scale;
    ctx.setLineDash([8 * this.cam.scale, 6 * this.cam.scale]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].sx, pts[0].sy - 6);
    for (const p of pts) ctx.lineTo(p.sx, p.sy - 2);
    ctx.stroke();
    ctx.restore();

    const last = pts[pts.length - 1];
    ctx.strokeStyle = 'hsla(150 85% 65% / 0.95)';
    ctx.lineWidth = 2.5 * this.cam.scale;
    this._diamond(last.sx, last.sy, MGT.TW2 * this.cam.scale * 0.55, MGT.TH2 * this.cam.scale * 0.55);
    ctx.stroke();
  }

  /* ---------------------------------------------------------------- */
  /* Unidades                                                           */
  /* ---------------------------------------------------------------- */
  factionColors(u) {
    const g = this.game;
    if (u.faction === 'player') {
      const hue = g.accentHue != null ? g.accentHue : 150;
      return { body: `hsl(${hue} 22% 28%)`, trim: `hsl(${hue} 68% 56%)`, glow: `hsl(${hue} 90% 65%)` };
    }
    return { body: 'hsl(18 24% 24%)', trim: 'hsl(25 88% 58%)', glow: 'hsl(25 95% 65%)' };
  }

  _drawUnit(u, time) {
    const ctx = this.ctx;
    const g = this.game;
    const moving = Math.abs(u.visX - u.x) + Math.abs(u.visY - u.y) > 0.06;
    const bob = moving ? Math.sin(time * 22) * 1.6 : 0;
    const c = this.worldToScreen(u.visX, u.visY, u.visH);
    const col = this.factionColors(u);
    const s = this.cam.scale * (u.type.scale || 1);

    /* sombra */
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(c.sx, c.sy, 20 * s, 8 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    /* anillo de selección */
    if (g.selected === u) {
      ctx.save();
      ctx.strokeStyle = col.trim;
      ctx.lineWidth = 2 * s;
      ctx.setLineDash([7 * s, 5 * s]);
      ctx.lineDashOffset = -time * 30;
      ctx.beginPath();
      ctx.ellipse(c.sx, c.sy, 26 * s, 12 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(c.sx, c.sy + bob);
    ctx.scale(s, s);

    /* vector de orientación en pantalla */
    const fx = u.facing.x, fy = u.facing.y;
    let dx = (fx - fy) * MGT.TW2, dy = (fx + fy) * MGT.TH2;
    const dl = Math.hypot(dx, dy) || 1;
    dx /= dl; dy /= dl;
    const px = -dy, py = dx;   /* perpendicular */

    const dark = 'hsl(220 12% 12%)';

    if (u.typeKey === 'convoy') {
      this._drawConvoy(dx, dy, px, py, col, dark);
    } else {
      /* piernas */
      ctx.fillStyle = dark;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.roundRect(px * side * 4.5 - 2, -9 + (side === 1 ? 0 : 1), 4, 9, 1.5);
        ctx.fill();
      }
      /* casco central */
      ctx.fillStyle = col.body;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-8, -21, 16, 13, 3);
      ctx.fill();
      ctx.stroke();
      /* hombreras + acento de escuadrón */
      ctx.fillStyle = col.trim;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.roundRect(px * side * 8 - 3.5, -22, 7, 6, 2);
        ctx.fill();
      }
      /* cabina luminosa orientada */
      ctx.fillStyle = col.glow;
      ctx.beginPath();
      ctx.roundRect(dx * 2.5 - 2.5 + px * 0, -20, 5, 4, 1.5);
      ctx.fill();

      /* armamento por clase */
      switch (u.typeKey) {
        case 'assault':
          ctx.strokeStyle = dark;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(dx * 8, -18);
          ctx.lineTo(dx * 20, -18 + dy * 4);
          ctx.stroke();
          ctx.fillStyle = col.trim;
          ctx.beginPath();
          ctx.arc(dx * 20, -18 + dy * 4, 2.4, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'artillery':
          ctx.fillStyle = dark;
          ctx.save();
          ctx.translate(0, -25);
          ctx.rotate(Math.atan2(dy, dx));
          ctx.beginPath();
          ctx.roundRect(-5, -4, 10, 8, 2);
          ctx.fill();
          ctx.fillStyle = col.trim;
          ctx.beginPath();
          ctx.roundRect(5, -3, 7, 2, 1);
          ctx.fill();
          ctx.beginPath();
          ctx.roundRect(5, 1, 7, 2, 1);
          ctx.fill();
          ctx.restore();
          break;
        case 'recon':
          ctx.strokeStyle = dark;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(dx * 8, -17);
          ctx.lineTo(dx * 22, -17 + dy * 5);
          ctx.stroke();
          ctx.strokeStyle = col.trim;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(-2, -21);
          ctx.lineTo(-2, -31);
          ctx.stroke();
          break;
        case 'medic':
          ctx.strokeStyle = dark;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(dx * 8, -17);
          ctx.lineTo(dx * 15, -17);
          ctx.stroke();
          ctx.fillStyle = 'hsl(150 80% 70%)';
          ctx.fillRect(dx * 13 - 1.5, -20, 3, 3);
          break;
        case 'brute':
          ctx.strokeStyle = dark;
          ctx.lineWidth = 5;
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(px * side * 8, -19);
            ctx.lineTo(px * side * 8 + dx * 18, -19 + dy * 5);
            ctx.stroke();
          }
          /* púas */
          ctx.fillStyle = col.trim;
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(px * side * 5 - 3, -24);
            ctx.lineTo(px * side * 5, -30);
            ctx.lineTo(px * side * 5 + 3, -24);
            ctx.closePath();
            ctx.fill();
          }
          break;
      }

      /* rejillas de calor al rojo vivo */
      if (u.heat > 60) {
        const hot = Math.min(1, (u.heat - 60) / 40);
        ctx.fillStyle = `hsla(18 100% 55% / ${0.25 + 0.45 * hot})`;
        ctx.fillRect(-5, -16, 10, 2.5);
      }
    }

    /* marca de aturdido */
    if (u.stunned) {
      ctx.strokeStyle = 'hsl(48 100% 60%)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-3, -30);
      ctx.lineTo(2, -24);
      ctx.lineTo(-2, -24);
      ctx.lineTo(3, -18);
      ctx.stroke();
    }

    ctx.restore();

    /* barras de estado (espacio de pantalla) */
    const bw = 30 * this.cam.scale;
    const bx = c.sx - bw / 2;
    const by = c.sy - 34 * s - (u.typeKey === 'convoy' ? 6 : 0);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, 5 * this.cam.scale + (u.heat > 0 ? 3 : 0) + 2);
    const hpPct = u.hp / u.maxHp;
    ctx.fillStyle = hpPct > 0.5 ? 'hsl(150 70% 45%)' : hpPct > 0.25 ? 'hsl(48 90% 50%)' : 'hsl(8 85% 55%)';
    ctx.fillRect(bx, by, bw * hpPct, 3 * this.cam.scale);
    if (u.heat > 0) {
      ctx.fillStyle = 'hsl(20 95% 55%)';
      ctx.fillRect(bx, by + 4 * this.cam.scale, bw * (u.heat / u.heatCap), 2 * this.cam.scale);
    }
  }

  _drawConvoy(dx, dy, px, py, col, dark) {
    const ctx = this.ctx;
    /* remolque */
    ctx.fillStyle = col.body;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-9, -16, 18, 11, 2);
    ctx.fill();
    ctx.stroke();
    /* cabina orientada */
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.roundRect(dx * 9 - 4.5, -15, 9, 9, 2);
    ctx.fill();
    ctx.fillStyle = col.glow;
    ctx.fillRect(dx * 12 - 2 - (dx < 0 ? 2 : 0), -13, 3, 3);
    /* franjas de escolta */
    ctx.fillStyle = col.trim;
    ctx.fillRect(-7, -11, 14, 2);
    /* ruedas */
    ctx.fillStyle = 'hsl(0 0% 8%)';
    for (const side of [-1, 1]) {
      ctx.fillRect(px * side * 6 - 4, -4, 8, 3);
    }
  }

  /* Etiquetas de nombres (espacio de pantalla, al final) */
  _drawUnitTags() {
    const g = this.game;
    const ctx = this.ctx;
    for (const u of g.units) {
      if (!u.alive) continue;
      const show = g.selected === u || (g.hoverTile && g.hoverTile.x === u.x && g.hoverTile.y === u.y) || u.stunned;
      if (!show) continue;
      const c = this.worldToScreen(u.visX, u.visY, u.visH);
      const s = this.cam.scale * (u.type.scale || 1);
      const label = u.stunned ? u.callsign + ' — OFFLINE' : u.callsign;
      ctx.font = '700 11px "Outfit", sans-serif';
      const tw = ctx.measureText(label).width;
      const bx = c.sx - tw / 2 - 6;
      const by = c.sy - 46 * s;
      ctx.fillStyle = 'rgba(4,10,8,0.78)';
      ctx.strokeStyle = this.factionColors(u).trim;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw + 12, 16, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = u.stunned ? 'hsl(48 100% 62%)' : this.factionColors(u).trim;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + 6, by + 8);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Efectos                                                            */
  /* ---------------------------------------------------------------- */
  addFx(e) {
    e.life = 0;
    this.game.effects.push(e);
  }

  _drawEffects(t, dt) {
    const g = this.game;
    const ctx = this.ctx;
    const keep = [];
    for (const e of g.effects) {
      e.life += dt;
      if (e.life >= e.ttl) continue;
      keep.push(e);
      const p = e.life / e.ttl;
      const alpha = 1 - p;
      const at = e.at ? this.worldToScreen(e.at.x, e.at.y, e.at.h || 0) : null;

      switch (e.type) {
        case 'tracer': {
          const from = this.worldToScreen(e.from.x, e.from.y, e.from.h || 0);
          const to = this.worldToScreen(e.to.x, e.to.y, e.to.h || 0);
          /* la bala avanza durante la vida del efecto */
          const q = Math.min(1, p * 1.8);
          const x1 = from.sx + (to.sx - from.sx) * q;
          const y1 = from.sy + (to.sy - from.sy) * q - 8;
          ctx.strokeStyle = `hsla(${e.hue || 25} 95% 65% / ${alpha})`;
          ctx.lineWidth = (e.width || 2.4) * this.cam.scale;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(from.sx, from.sy - 14 * this.cam.scale);
          ctx.lineTo(x1, y1);
          ctx.stroke();
          break;
        }
        case 'flash': {
          const r = (6 + 22 * p) * this.cam.scale;
          ctx.fillStyle = `hsla(${e.hue || 25} 95% 70% / ${alpha * 0.9})`;
          ctx.beginPath();
          ctx.arc(at.sx, at.sy - 14 * this.cam.scale, r, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'boom': {
          const r = (8 + 42 * p) * this.cam.scale;
          ctx.strokeStyle = `hsla(25 95% 60% / ${alpha * 0.85})`;
          ctx.lineWidth = 3 * this.cam.scale;
          ctx.beginPath();
          ctx.arc(at.sx, at.sy - 8 * this.cam.scale, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = `hsla(25 100% 55% / ${alpha * 0.25})`;
          ctx.beginPath();
          ctx.arc(at.sx, at.sy - 8 * this.cam.scale, r * 0.7, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'text': {
          const y = at.sy - 34 - p * 34;
          ctx.font = `800 ${e.size || 14}px "Outfit", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = 3;
          ctx.strokeStyle = `rgba(0,0,0,${alpha * 0.85})`;
          ctx.strokeText(e.text, at.sx, y);
          ctx.fillStyle = e.color || '#fff';
          ctx.globalAlpha = alpha;
          ctx.fillText(e.text, at.sx, y);
          ctx.globalAlpha = 1;
          break;
        }
        case 'beam': {
          const from = this.worldToScreen(e.from.x, e.from.y, e.from.h || 0);
          const to = this.worldToScreen(e.to.x, e.to.y, e.to.h || 0);
          ctx.strokeStyle = `hsla(150 90% 60% / ${alpha})`;
          ctx.lineWidth = 4 * this.cam.scale;
          ctx.setLineDash([6 * this.cam.scale, 4 * this.cam.scale]);
          ctx.lineDashOffset = -t * 60;
          ctx.beginPath();
          ctx.moveTo(from.sx, from.sy - 14 * this.cam.scale);
          ctx.lineTo(to.sx, to.sy - 14 * this.cam.scale);
          ctx.stroke();
          ctx.setLineDash([]);
          break;
        }
        case 'steam': {
          for (let i = 0; i < 4; i++) {
            const ph = (p + i * 0.25) % 1;
            ctx.fillStyle = `hsla(180 20% 85% / ${(1 - ph) * 0.5})`;
            ctx.beginPath();
            ctx.arc(at.sx + Math.sin(i * 2.1 + t) * 8, at.sy - 14 - ph * 34, (3 + ph * 7) * this.cam.scale, 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }
      }
    }
    g.effects.length = 0;
    g.effects.push(...keep);
  }
};
