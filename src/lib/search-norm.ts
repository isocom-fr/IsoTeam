/**
 * Normalisation de recherche : minuscules, sans accents. Identique à la fonction SQL isoteams_norm
 * (migration 20261215180000_historique_recherche), qui remplit les colonnes searchText.
 * Les deux utilisent la même table de correspondance : une recherche « reunion » trouve « Réunion ».
 */
const FROM = "àáâãäåçèéêëìíîïñòóôõöùúûüýÿāăąćĉċčďēĕėęěĝğġģĥĩīĭįĵķĺļľńņňōŏőŕŗřśŝşšţťũūŭůűųŵŷźżžơưǎǐǒǔǖǘǚǜǟǡǧǩǫǭǰǵǹǻȁȃȅȇȉȋȍȏȑȓȕȗșțȟȧȩȫȭȯȱȳøłđħıŧ";
const TO = "aaaaaaceeeeiiiinooooouuuuyyaaaccccdeeeeegggghiiiijklllnnnooorrrssssttuuuuuuwyzzzouaiouuuuuaagkoojgnaaaeeiioorruusthaeooooyoldhit";
const MAP = new Map([...FROM].map((c, i) => [c, TO[i]]));

export function normSearch(s: string) {
  return [...s.toLowerCase()].map((c) => MAP.get(c) ?? c).join("");
}

/** Mots d'une recherche (tous doivent être présents, dans n'importe quel ordre). Les jokers SQL % et _ sont retirés. */
export function searchWords(q: string) {
  return [...new Set(normSearch(q).replace(/[%_\\]/g, " ").split(/\s+/).filter((w) => w.length > 0))].slice(0, 8);
}
