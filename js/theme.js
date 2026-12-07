// Canvas colours, read from the CSS variables in css/app.css so the page and the instruments share one palette.
// Use T.accent for a colour, or `rgba(${T.accentRGB},.3)` for a translucent one.

const FALLBACK = { hues: null,
  bg: "#121215", ink: "#e7e2d9", inkRGB: "231,226,217", muted: "#8f8b95",
  accent: "#d4b483", accentRGB: "212,180,131", accentInk: "#1d1912",
  blue: "#8fa9bf", blueRGB: "143,169,191", rose: "#c79a9a", roseRGB: "199,154,154",
  danger: "#c97a74", dangerRGB: "201,122,116", steel: "#e6e8ec", bronze: "#dcb27c",
};
const HUE_FALLBACK = ["#e8957a", "#e2bb6b", "#6cc2b4", "#7fb2e8", "#ad9cf0", "#e48fb0", "#f0a96b", "#79d0d8"];
const VARS = {
  bg: "--bg", ink: "--ink", inkRGB: "--ink-rgb", muted: "--muted", accent: "--accent", accentRGB: "--accent-rgb",
  accentInk: "--accent-ink", blue: "--blue", blueRGB: "--blue-rgb", rose: "--rose", roseRGB: "--rose-rgb",
  danger: "--danger", dangerRGB: "--danger-rgb", steel: "--steel", bronze: "--bronze",
};
let cache = null;
function read() {
  const cs = getComputedStyle(document.documentElement);
  if (!cs.getPropertyValue("--accent").trim()) return null;        // stylesheet not applied yet
  const o = {};
  for (const [k, v] of Object.entries(VARS)) o[k] = cs.getPropertyValue(v).trim() || FALLBACK[k];
  o.hues = HUE_FALLBACK.map((f, i) => cs.getPropertyValue(`--c${i + 1}`).trim() || f);
  return o;
}
/** The palette. Values are read from CSS once it has loaded. */
export const T = new Proxy({}, { get: (_, k) => ((cache ||= read()) || FALLBACK)[k] });
export const rgba = (rgb, a) => `rgba(${rgb},${a})`;
/** "#rrggbb" → "r,g,b" for use in rgba(). */
export const rgbOf = hex => { const n = parseInt(hex.slice(1), 16); return `${n >> 16},${(n >> 8) & 255},${n & 255}`; };
/** One of the soft hues (T.hues), cycling. */
export const hue = i => (T.hues || HUE_FALLBACK)[((i % 8) + 8) % 8];
