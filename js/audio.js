/* ==========================================================================
   Synthesized Web Audio Sound Effects (Zero external audio files needed)
   ========================================================================== */
window.BridgeLab = window.BridgeLab || {};

(function (BL) {
  let ctx = null;
  let enabled = true;

  function ensureContext() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, duration, type = 'sine', gainVal = 0.12, freqEnd = null) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  function playNoise(duration, gainVal = 0.15, filterFreq = 800) {
    const c = ensureContext();
    if (!c) return;
    const bufferSize = Math.floor(c.sampleRate * duration);
    const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.5);
    }
    const noise = c.createBufferSource();
    noise.buffer = buffer;

    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;

    const gain = c.createGain();
    gain.gain.setValueAtTime(gainVal, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    noise.start();
  }

  BL.Audio = {
    isEnabled() {
      return enabled;
    },
    toggle() {
      enabled = !enabled;
      return enabled;
    },
    playPlace(materialId) {
      if (materialId === 'wood') {
        playTone(320, 0.08, 'triangle', 0.16, 190);
      } else if (materialId === 'steel') {
        playTone(620, 0.12, 'square', 0.07, 420);
        playTone(930, 0.1, 'sine', 0.08, 860);
      } else if (materialId === 'cable') {
        playTone(460, 0.16, 'sine', 0.1, 640);
      } else {
        playTone(210, 0.09, 'triangle', 0.18, 140);
      }
    },
    playErase() {
      playTone(300, 0.08, 'sine', 0.1, 150);
    },
    playClick() {
      playTone(520, 0.05, 'sine', 0.07, 480);
    },
    playSnap(materialId) {
      if (materialId === 'steel' || materialId === 'cable') {
        playNoise(0.22, 0.22, 1600);
        playTone(520, 0.18, 'sawtooth', 0.1, 120);
      } else {
        playNoise(0.18, 0.24, 650);
        playTone(180, 0.14, 'square', 0.1, 70);
      }
    },
    playSplash() {
      playNoise(0.45, 0.25, 420);
      playTone(220, 0.25, 'sine', 0.12, 95);
    },
    playStart() {
      playTone(260, 0.08, 'triangle', 0.1, 340);
      setTimeout(() => playTone(390, 0.12, 'triangle', 0.1, 440), 70);
    },
    playWin() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => {
        setTimeout(() => playTone(n, 0.25, 'triangle', 0.13), i * 110);
      });
    },
    playFail() {
      playTone(320, 0.22, 'sawtooth', 0.08, 240);
      setTimeout(() => playTone(230, 0.35, 'sawtooth', 0.08, 150), 200);
    },
  };
})(window.BridgeLab);
