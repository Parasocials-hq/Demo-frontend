// Voice gate for the demo call pages: is this 20 ms mic frame a human voice?
// The same maths as parasocials.co's pcm-capture-worklet.js. A frame counts as
// voice when it is loud enough above the room, repeats at a voice pitch
// (75-400 Hz), keeps most of its energy below ~1.2 kHz, and is not a low
// thump (most energy below ~160 Hz). Bangs, clicks, typing, rustling and
// clattering fail at least one of these, so they no longer cut the persona
// off while she is talking. The build script copies this to /voicegate.js
// and loads it on every conversation page; call.js falls back to loudness
// alone if it is missing.
(function () {
  'use strict';
  window.createVoiceGate = function () {
    let lp = 0, lp2 = 0, sb = 0, sb2 = 0;
    const dec = new Float32Array(320);     // previous + current frame of the low band at 8 kHz
    const x = new Float32Array(320);
    const recent = [];
    function pitchStrength() {
      let mean = 0;
      for (let i = 0; i < 320; i++) mean += dec[i];
      mean /= 320;
      for (let i = 0; i < 320; i++) x[i] = dec[i] - mean;
      let best = 0;
      for (let lag = 20; lag < 107; lag++) {
        let ab = 0, aa = 0, bb = 0;
        for (let i = 0; i < 320 - lag; i++) { const a = x[i], b = x[i + lag]; ab += a * b; aa += a * a; bb += b * b; }
        const c = ab / Math.sqrt(aa * bb + 1e-12);
        if (c > best) best = c;
      }
      return best;
    }
    // frame: 320 float samples at 16 kHz in [-1, 1]; bar: the loudness the
    // page already requires. Returns how many of the last 20 frames (400 ms)
    // were voice.
    return function frame(f, bar) {
      let all = 0, lo = 0, sub = 0;
      dec.copyWithin(0, 160);
      for (let i = 0; i < 320; i++) {
        const s = f[i];
        all += s * s;
        lp = 0.63 * s + 0.37 * lp; lp2 = 0.63 * lp + 0.37 * lp2;
        sb = 0.061 * s + 0.939 * sb; sb2 = 0.061 * sb + 0.939 * sb2;
        lo += lp2 * lp2; sub += sb2 * sb2;
        if ((i & 1) === 0) dec[160 + (i >> 1)] = lp2;
      }
      const rms = Math.sqrt(all / 320);
      all += 1e-12;
      const voice = rms > bar && pitchStrength() > 0.6 && lo / all > 0.55 && sub / all < 0.5;
      recent.push(voice); if (recent.length > 20) recent.shift();
      return recent.reduce((n, v) => n + v, 0);
    };
  };
})();
