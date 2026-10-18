/* =========================================================================
 * audio.js — Mecha Grid Tactics
 * Síntesis de efectos con Web Audio API: pasos de Mecha, cañón balístico,
 * misiles, railgun, nanobots, alarmas de sobrecalentamiento y explosiones.
 * No requiere archivos de audio: todo se genera proceduralmente.
 * ========================================================================= */
'use strict';
window.MGT = window.MGT || {};

MGT.Audio = (function () {
  let ctx = null;
  let master = null;
  let muted = false;
  let ambient = null;   /* { osc, gain, lfo, lfoGain } */

  /* El AudioContext se crea en el primer gesto del usuario (política
   * de autoplay de los navegadores). Hasta entonces, todo es no-op. */
  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ----------------- primitivas de síntesis ----------------- */
  function osc(type, freq0, freq1, dur, vol, when) {
    const t = ctx.currentTime + (when || 0);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq0, t);
    if (freq1 && freq1 !== freq0) o.frequency.exponentialRampToValueAtTime(Math.max(1, freq1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function noiseBurst(dur, vol, filterFreq0, filterFreq1, type, when) {
    const t = ctx.currentTime + (when || 0);
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type || 'lowpass';
    f.frequency.setValueAtTime(filterFreq0, t);
    if (filterFreq1 && filterFreq1 !== filterFreq0) {
      f.frequency.exponentialRampToValueAtTime(Math.max(20, filterFreq1), t + dur);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  /* ----------------- efectos del juego ----------------- */
  const fx = {
    /* Paso pesado de Mecha: golpe sub-grave + chasquido metálico */
    step() {
      osc('sine', 70, 40, 0.14, 0.22);
      noiseBurst(0.05, 0.10, 900, 300);
    },
    /* Cañón balístico: estallido de presión + boom grave */
    cannon() {
      noiseBurst(0.22, 0.4, 1400, 180);
      osc('sine', 110, 45, 0.3, 0.5);
      osc('square', 220, 60, 0.08, 0.12);
    },
    /* Lanzamiento de misiles: barrido descendente + siseo */
    missile() {
      osc('sawtooth', 900, 160, 0.45, 0.16);
      noiseBurst(0.5, 0.22, 3000, 500, 'bandpass');
      osc('sine', 80, 60, 0.4, 0.28);
    },
    /* Railgun: pulso electromagnético agudo y seco */
    sniper() {
      osc('square', 1500, 220, 0.14, 0.18);
      noiseBurst(0.08, 0.12, 5000, 800, 'highpass');
      osc('sine', 120, 70, 0.18, 0.2);
    },
    /* Láser ligero */
    laser() {
      osc('sawtooth', 1200, 300, 0.1, 0.14);
      noiseBurst(0.04, 0.08, 4000, 1000, 'bandpass');
    },
    /* Reparación: campana suave ascendente + chispas */
    heal() {
      osc('sine', 520, 880, 0.28, 0.16);
      osc('sine', 660, 1100, 0.32, 0.10, 0.08);
    },
    /* Impacto / explosión */
    explosion() {
      noiseBurst(0.55, 0.55, 2200, 100);
      osc('sine', 90, 30, 0.6, 0.5);
      noiseBurst(0.2, 0.25, 400, 60, 'lowpass', 0.05);
    },
    /* Impacto menor (sin destrucción) */
    hit() {
      noiseBurst(0.16, 0.3, 1600, 220);
      osc('triangle', 160, 70, 0.16, 0.24);
    },
    /* Alarma de sobrecalentamiento: tres pitidos dos tonos */
    overheat() {
      for (let i = 0; i < 3; i++) {
        osc('square', 880, 880, 0.09, 0.12, i * 0.18);
        osc('square', 620, 620, 0.09, 0.12, i * 0.18 + 0.09);
      }
    },
    /* Clic de interfaz */
    click() {
      osc('square', 1800, 1400, 0.035, 0.06);
    },
    /* Chirrido de radio al cambiar de turno */
    turn() {
      noiseBurst(0.05, 0.07, 2000, 2000, 'highpass');
      osc('sine', 980, 980, 0.05, 0.08, 0.06);
      osc('sine', 1240, 1240, 0.05, 0.08, 0.12);
    },
    /* Fanfarria de victoria */
    victory() {
      const seq = [523, 659, 784, 1047];
      seq.forEach((f, i) => osc('triangle', f, f, 0.22, 0.18, i * 0.14));
      noiseBurst(0.3, 0.1, 800, 200, 'lowpass', 0.56);
    },
    /* Derrota: tonos descendentes */
    defeat() {
      const seq = [392, 311, 233, 174];
      seq.forEach((f, i) => osc('sawtooth', f, f * 0.97, 0.34, 0.14, i * 0.24));
    }
  };

  /* ----------------- hum ambiental del hangar ----------------- */
  function startAmbient() {
    if (!ctx || ambient) return;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 48;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 160;
    const g = ctx.createGain();
    g.gain.value = 0.035;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lg = ctx.createGain();
    lg.gain.value = 40;
    lfo.connect(lg).connect(f.frequency);
    o.connect(f).connect(g).connect(master);
    o.start(); lfo.start();
    ambient = { osc: o, gain: g, lfo, lfoGain: lg };
  }

  function stopAmbient() {
    if (!ambient) return;
    try { ambient.osc.stop(); ambient.lfo.stop(); } catch (e) { /* ya detenido */ }
    ambient = null;
  }

  /* ----------------- API pública ----------------- */
  return {
    unlock() { ensure(); },
    play(name) {
      if (muted || !ensure()) return;
      const fn = fx[name];
      if (fn) { try { fn(); } catch (e) { /* síntesis fallida: ignorar */ } }
    },
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.5;
    },
    isMuted() { return muted; },
    startAmbient() { if (!muted && ensure()) startAmbient(); },
    stopAmbient() { stopAmbient(); }
  };
})();
