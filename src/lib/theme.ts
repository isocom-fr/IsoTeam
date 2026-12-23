export type ThemeChoice = "light" | "dark" | "auto" | "contrast";
export const THEME_KEY = "isoteams-theme";
export const DENSITY_KEY = "isoteams-density";

/**
 * Contraste élevé (lot C4) : classe .contrast, toujours sur fond clair (noir sur blanc, liens soulignés,
 * bordures visibles, focus marqué).
 * Script exécuté avant l'affichage (dans <head>) : pose la classe .dark sans éclair blanc.
 * Lit le choix mémorisé sur l'appareil ; en mode automatique, suit le réglage du système et ses changements.
 */
export const themeBootScript = `(function(){try{var k=${JSON.stringify(THEME_KEY)};var m=window.matchMedia("(prefers-color-scheme: dark)");var a=function(){var t=localStorage.getItem(k)||"auto";var h=document.documentElement;h.classList.toggle("contrast",t==="contrast");h.classList.toggle("dark",t==="dark"||(t==="auto"&&m.matches));h.classList.toggle("compact",localStorage.getItem(${JSON.stringify("isoteams-density")})==="compact");};a();if(localStorage.getItem("isoteams:panneau-replie:taches")==="1")document.documentElement.classList.add("panel-collapsed-taches");m.addEventListener("change",a);window.addEventListener("storage",function(e){if(e.key===k)a();});}catch(e){}})();`;

export function normalizeTheme(v: unknown): ThemeChoice {
  return v === "light" || v === "dark" || v === "contrast" ? v : "auto";
}
