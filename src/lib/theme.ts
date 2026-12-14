export type ThemeChoice = "light" | "dark" | "auto";
export const THEME_KEY = "isoteams-theme";

/**
 * Script exécuté avant l'affichage (dans <head>) : pose la classe .dark sans éclair blanc.
 * Lit le choix mémorisé sur l'appareil ; en mode automatique, suit le réglage du système et ses changements.
 */
export const themeBootScript = `(function(){try{var k=${JSON.stringify(THEME_KEY)};var m=window.matchMedia("(prefers-color-scheme: dark)");var a=function(){var t=localStorage.getItem(k)||"auto";document.documentElement.classList.toggle("dark",t==="dark"||(t!=="light"&&m.matches));};a();m.addEventListener("change",a);window.addEventListener("storage",function(e){if(e.key===k)a();});}catch(e){}})();`;

export function normalizeTheme(v: unknown): ThemeChoice {
  return v === "light" || v === "dark" ? v : "auto";
}
