// Approximate sunrise and sunset using NOAA's fractional-year equations.
// Amsterdam's sunrise and sunset both occur on the same UTC date as the local day.
function amsterdamSun(now) {
  const zone = "Europe/Amsterdam";
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(now);
  const midnight = Date.parse(date + "T00:00:00Z");
  const year = new Date(midnight).getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const angle =
    (2 * Math.PI * (midnight - start)) / (Date.UTC(year + 1, 0, 1) - start);
  const { sin, cos, tan, acos, PI } = Math;
  const rad = PI / 180;
  const lat = 52.3676 * rad;
  const equation =
    229.18 *
    (0.000075 +
      0.001868 * cos(angle) -
      0.032077 * sin(angle) -
      0.014615 * cos(2 * angle) -
      0.040849 * sin(2 * angle));
  const decl =
    0.006918 -
    0.399912 * cos(angle) +
    0.070257 * sin(angle) -
    0.006758 * cos(2 * angle) +
    0.000907 * sin(2 * angle) -
    0.002697 * cos(3 * angle) +
    0.00148 * sin(3 * angle);
  const halfDay =
    (4 *
      acos(cos(90.833 * rad) / (cos(lat) * cos(decl)) - tan(lat) * tan(decl))) /
    rad;
  const noon = 720 - 4 * 4.9041 - equation;
  return [noon - halfDay, noon + halfDay].map(
    (minutes) => midnight + Math.round(minutes) * 60000,
  );
}
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const mode = localStorage.getItem("theme") || "auto";
  const now = new Date();
  const [rise, set] = amsterdamSun(now);
  const dark =
    mode === "auto"
      ? now < rise || now >= set
      : mode === "system"
        ? systemTheme.matches
        : mode === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const select = document.querySelector("#theme");
  if (!select) return;
  select.value = mode;
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Amsterdam",
    hour: "2-digit",
    minute: "2-digit",
  });
  select.title =
    "Amsterdam · Sunrise " +
    clock.format(rise) +
    " · Sunset " +
    clock.format(set);
}
applyTheme();
document.addEventListener("DOMContentLoaded", () => {
  document.querySelector("#theme").onchange = (e) => {
    localStorage.setItem("theme", e.target.value);
    applyTheme();
  };
  applyTheme();
});
systemTheme.addEventListener("change", applyTheme);
document.addEventListener("visibilitychange", applyTheme);
window.addEventListener("storage", applyTheme);
setInterval(applyTheme, 30000);
