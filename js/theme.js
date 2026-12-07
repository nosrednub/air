// Canvas colours, read from the CSS variables in css/app.css so the page and the instruments share one palette.
// Use T.accent for a colour, or `rgba(${T.accentRGB},.3)` for a translucent one.

const FALLBACK = {
  bg: "#121215", ink: "#e7e2d9", inkRGB: "231,226,217", muted: "#8f8b95",
  accent: "#d4b483", accentRGB: "212,180,131", accentInk: "#1d1912",
  blue: "#8fa9bf", blueRGB: "143,169,191", rose: "#c79a9a", roseRGB: "199,154,154",
  danger: "#c97a74", dangerRGB: "201,122,116", steel: "#c9ccd1", bronze: "#b89a6c",
};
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
  return o;
}
/** The palette. Values are read from CSS once it has loaded. */
export const T = new Proxy({}, { get: (_, k) => ((cache ||= read()) || FALLBACK)[k] });
export const rgba = (rgb, a) => `rgba(${rgb},${a})`;
