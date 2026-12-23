// Sounds of strings hit with a hammer, computed once per key and then reused. No imports, so a worker can run it too.
const seeded = seed => () => (seed = seed * 48271 % 2147483647) / 2147483647;

/**
 * A grand piano note struck hard, in stereo. Softer strikes are made from it by taking away brightness and hammer
 * (see Piano.play), because that is what a soft strike is. What makes it a piano rather than a plucked string:
 *  - stiff strings, whose overtones run progressively sharp
 *  - a burst of high overtones at the strike that is gone within a tenth of a second or two
 *  - two or three strings a hair out of tune: loud together at first, then drifting apart into a long, quiet tail
 */
export function renderPiano(sr, hz) {
  const m = 69 + 12 * Math.log2(hz / 440), sec = Math.min(7, Math.max(1.1, 7 - (m - 36) * .085)), n = Math.floor(sr * sec), L = new Float32Array(n), R = new Float32Array(n), rnd = seeded(Math.round(m * 991) + 7);
  const B = 6e-5 * Math.pow(2, Math.max(0, m - 40) / 7.5) + (m < 40 ? 6e-5 * (40 - m) / 12 : 0), top = Math.min(sr * .45, 14000), strings = m < 36 ? [0] : m < 48 ? [-.4, .5] : [-.7, 0, .8], rise = Math.max(.0007, .0028 - (m - 36) * .00004);
  for (let k = 1; k <= 64; k++) {
    const f = hz * k * Math.sqrt((1 + B * k * k) / (1 + B)); if (f > top) break;
    const spot = Math.abs(Math.sin(Math.PI * k / 8.3)), weak = m < 48 && k === 1 ? .45 + .55 * Math.max(0, (m - 24) / 24) : 1;            // a soundboard is too small to carry the lowest fundamentals
    const a = (.12 + .88 * spot) * Math.pow(k, -.62) * Math.exp(-f / 4300) * weak * (.75 + .5 * rnd()), t60 = 1 + .16 * (k - 1) + f / 2600, fast = 1.05 * Math.pow(262 / hz, .45) / t60, slow = fast * (4.2 + rnd()), side = .5 + (rnd() - .5) * .7;
    strings.forEach((c, i) => {
      const w = 2 * Math.PI * f * Math.pow(2, (c + (rnd() - .5) * .3) / 1200) / sr, C = 2 * Math.cos(w), e1 = Math.exp(-1 / (sr * fast)), e2 = Math.exp(-1 / (sr * slow)), l = Math.sqrt(1 - side), r = Math.sqrt(side); let y1 = Math.sin(-w), y2 = Math.sin(-2 * w), g1 = a * .86 / strings.length, g2 = a * .14 / strings.length * (i === 1 ? 1.4 : .8);
      for (let j = 0; j < n; j++) { const y = C * y1 - y2; y2 = y1; y1 = y; const v = y * (g1 + g2); L[j] += v * l; R[j] += v * r; g1 *= e1; g2 *= e2; if (g1 + g2 < 2e-5) break; }
    });
  }
  let peak = 0; for (let j = 0; j < n; j++) { const e = Math.min(1, j / (sr * rise)) * Math.min(1, (n - j) / (sr * .3)); L[j] *= e; R[j] *= e; peak = Math.max(peak, Math.abs(L[j]), Math.abs(R[j])); } for (let j = 0; j < n; j++) { L[j] /= peak; R[j] /= peak; }
  return [L, R];
}
/** The hammer itself: felt meeting steel, the key hitting its bed, and the wooden soundboard answering. */
export function renderHammer(sr, seed = 5) {
  const n = Math.floor(sr * .32), rnd = seeded(seed), out = [new Float32Array(n), new Float32Array(n)];
  const modes = [[58, 1, .075], [92, 1, .07], [131, .9, .06], [178, .8, .05], [236, .7, .045], [312, .6, .04], [405, .5, .032]]; for (let i = 0; i < 40; i++) { const f = 480 * Math.pow(6, i / 40 + rnd() * .02); modes.push([f, .3 * Math.pow(480 / f, .5) * (.4 + rnd()), 9 / f + .004]); }
  out.forEach((d, c) => {
    for (const [f, g, dec] of modes) { const w = 2 * Math.PI * f * (1 + (c ? .004 : -.004)) / sr, k = Math.exp(-1 / (sr * dec)); let e = g; for (let j = 0; j < n && e > 1e-5; j++) { d[j] += e * Math.sin(w * j); e *= k; } }
    let lp = 0, hp = 0; for (let j = 0; j < sr * .03; j++) { lp += .42 * (rnd() * 2 - 1 - lp); hp += .1 * (lp - hp); d[j] += (lp - hp) * 3.2 * Math.exp(-j / (sr * .0035)); }                // the click of felt on steel
    let p = 0; for (const x of d) p = Math.max(p, Math.abs(x)); for (let j = 0; j < n; j++) d[j] *= Math.min(1, j / (sr * .0006)) / p;
  });
  return out;
}
/**
 * A hammered dulcimer: small hard mallets on courses of thin strings. Each note has two or three strings a hair out of tune with each
 * other, whose stiff steel pushes the overtones progressively sharp. The strings first sing together and die
 * quickly, then drift apart and linger.
 */
export function renderDulcimer(sr, hz) {
  const m = 69 + 12 * Math.log2(hz / 440), sec = Math.min(6, Math.max(1.6, 5.5 - (m - 40) * .06)), n = Math.floor(sr * sec), d = new Float32Array(n);
  const B = 7.5e-5 * Math.pow(2, (m - 48) / 9), top = Math.min(sr * .42, 9000), strings = m < 45 ? [-.35, .35] : [-.55, 0, .6];
  for (let k = 1; k <= 40; k++) {
    const f = hz * k * Math.sqrt((1 + B * k * k) / (1 + B)); if (f > top) break;
    // the felt hammer lands about an eighth of the way along, which silences every eighth overtone, and is too soft to excite high ones
    const a = Math.abs(Math.sin(Math.PI * k * .122)) / Math.pow(k, .85) * Math.exp(-f / 2600), fast = (.55 + 1.1 * Math.pow(220 / hz, .5)) / (1 + .22 * k + f / 3500), slow = fast * 4.5;
    strings.forEach((c, s) => {
      const w = 2 * Math.PI * f * Math.pow(2, c / 1200) / sr, C = 2 * Math.cos(w), e1 = Math.exp(-1 / (sr * fast)), e2 = Math.exp(-1 / (sr * slow)); let y1 = Math.sin(-w), y2 = Math.sin(-2 * w), g1 = a * .8 / strings.length, g2 = a * .2 / strings.length * (1 + .3 * s);
      for (let i = 0; i < n; i++) { const y = C * y1 - y2; y2 = y1; y1 = y; d[i] += y * (g1 + g2); g1 *= e1; g2 *= e2; }
    });
  }
  let lp = 0, seed = 9; for (let i = 0; i < sr * .05; i++) { seed = seed * 48271 % 2147483647; lp += .06 * (seed / 1073741823 - 1 - lp); d[i] += lp * .5 * Math.exp(-i / (sr * .009)); }     // the knock of the key and hammer
  let peak = 0; for (let i = 0; i < n; i++) { d[i] *= Math.min(1, i / (sr * .0015)) * Math.min(1, (n - i) / (sr * .2)); peak = Math.max(peak, Math.abs(d[i])); } for (let i = 0; i < n; i++) d[i] /= peak;
  return [d];
}
