// Light "day chart" or dark "night chart"; follows the system until the user picks.
export type Theme = "light" | "dark";

export function currentTheme(): Theme {
  const set = document.documentElement.dataset.theme;
  if (set === "light" || set === "dark") return set;
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

let fadeDone = 0;

export function loadTheme(): void {
  try {
    const saved = localStorage.getItem("kyc:theme");
    if (saved === "light" || saved === "dark") document.documentElement.dataset.theme = saved;
  } catch {
    /* storage blocked */
  }
}

export function toggleTheme(): Theme {
  const next: Theme = currentTheme() === "dark" ? "light" : "dark";
  // While this class is on, the colour variables themselves transition (see styles.css).
  const root = document.documentElement;
  root.classList.add("theming");
  clearTimeout(fadeDone);
  fadeDone = window.setTimeout(() => root.classList.remove("theming"), 800);
  void root.offsetWidth; // start the transition from the current colours
  root.dataset.theme = next;
  try {
    localStorage.setItem("kyc:theme", next);
  } catch {
    /* storage blocked: lasts for this visit */
  }
  return next;
}
