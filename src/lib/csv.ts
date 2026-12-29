/** Aperçu d'un fichier CSV : séparateur deviné (« ; » d'Excel en français, « , » ou tabulation), guillemets respectés. */
export function parseCsv(text: string, maxRows: number): string[][] {
  const src = text.replace(/^\uFEFF/, "").trim();
  const first = src.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, "");
  const count = (c: string) => first.split(c).length - 1;
  const sep = [";", "\t", ","].reduce((best, c) => (count(c) > count(best) ? c : best), ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
      if (rows.length >= maxRows) return rows;
    } else cell += c;
  }
  rows.push([...row, cell.replace(/\r$/, "")]);
  return rows;
}
