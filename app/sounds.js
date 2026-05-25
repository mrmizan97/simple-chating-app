"use client";

// Generates all sounds via Web Audio API — no mp3 assets needed.
// Exports: playMessage, startOutgoingRing, startIncomingRing, stopRing,
//          playConnect, playHangup, unlock

let ctx = null;
let ringTimer = null;
let ringNodes = [];
let unlocked = false;

function getCtx() {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  return ctx;
}

// Browsers block audio until a user gesture. Call once after login / on mount.
export function unlock() {
  const c = getCtx();
  if (!c || unlocked) return;
  if (c.state === "suspended") c.resume();
  unlocked = true;
}

function beep({ freq = 440, duration = 0.15, volume = 0.25, type = "sine", delay = 0 }) {
  const c = getCtx();
  if (!c) return null;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.linearRampToValueAtTime(0, t0 + duration);
  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
  return { osc, gain };
}

// Short "ding" when a new message arrives
export function playMessage() {
  beep({ freq: 880, duration: 0.1, volume: 0.2, type: "sine" });
  beep({ freq: 1320, duration: 0.12, volume: 0.18, type: "sine", delay: 0.08 });
}

// Soft "tring tring" — caller hears this while waiting
export function startOutgoingRing() {
  stopRing();
  const loop = () => {
    const n1 = beep({ freq: 420, duration: 0.4, volume: 0.15, type: "sine" });
    const n2 = beep({ freq: 480, duration: 0.4, volume: 0.15, type: "sine", delay: 0.5 });
    if (n1) ringNodes.push(n1);
    if (n2) ringNodes.push(n2);
  };
  loop();
  ringTimer = setInterval(loop, 2500);
}

// Louder phone-style ring — receiver hears this on incoming call
export function startIncomingRing() {
  stopRing();
  const loop = () => {
    for (let i = 0; i < 2; i++) {
      const base = i * 0.4;
      const n1 = beep({ freq: 800, duration: 0.18, volume: 0.3, type: "square", delay: base });
      const n2 = beep({ freq: 1000, duration: 0.18, volume: 0.3, type: "square", delay: base + 0.22 });
      if (n1) ringNodes.push(n1);
      if (n2) ringNodes.push(n2);
    }
  };
  loop();
  ringTimer = setInterval(loop, 2000);
}

export function stopRing() {
  if (ringTimer) {
    clearInterval(ringTimer);
    ringTimer = null;
  }
  const c = getCtx();
  if (c) {
    for (const n of ringNodes) {
      try { n.osc.stop(); } catch {}
      try { n.gain.disconnect(); } catch {}
    }
  }
  ringNodes = [];
}

// Rising tone when the call connects
export function playConnect() {
  beep({ freq: 600, duration: 0.12, volume: 0.25, type: "sine" });
  beep({ freq: 900, duration: 0.18, volume: 0.25, type: "sine", delay: 0.1 });
}

// Falling tone when the call ends or is rejected
export function playHangup() {
  beep({ freq: 500, duration: 0.12, volume: 0.25, type: "sine" });
  beep({ freq: 300, duration: 0.25, volume: 0.25, type: "sine", delay: 0.1 });
}
