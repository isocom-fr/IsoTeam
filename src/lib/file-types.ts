/** Fragment Prisma du filtre par type de fichier (Administration > Fichiers). */
export function typeWhere(type: string) {
  switch (type) {
    case "image":
      return { mimeType: { startsWith: "image/" } };
    case "pdf":
      return { mimeType: "application/pdf" };
    case "sheet":
      return { OR: [{ name: { endsWith: ".csv" } }, { name: { endsWith: ".xlsx" } }, { mimeType: { contains: "spreadsheet" } }] };
    case "doc":
      return { OR: [{ mimeType: { startsWith: "text/" } }, { name: { endsWith: ".docx" } }, { name: { endsWith: ".md" } }] };
    default:
      return {};
  }
}
