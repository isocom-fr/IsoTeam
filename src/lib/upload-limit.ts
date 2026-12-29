import "server-only";
import { NextResponse } from "next/server";
import { MAX_BATCH_MB } from "@/lib/upload-size";

/** Nom d'un fichier reçu : 200 caractères au plus, sans couper un émoji en deux (la base refusait le nom, l'envoi échouait). */
export const uploadName = (name: string) => (Array.from(name.toWellFormed().replace(/\u0000/g, "")).slice(0, 200).join("").slice(0, 200).replace(/[\uD800-\uDBFF]$/, "") || "fichier");

/** Taille maximale d'un fichier envoyé (Mo), réglée par MAX_UPLOAD_MB. Valeur illisible : 25 Mo (et non « sans limite »). */
export const maxUploadMb = () => {
  const n = Number(process.env.MAX_UPLOAD_MB);
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_BATCH_MB) : 25;
};

/**
 * Refuse une requête trop lourde AVANT de la lire (audit du 23/12/2026) : req.formData() charge tout le corps
 * en mémoire. On lit l'en-tête Content-Length annoncé par le navigateur ; la taille de chaque fichier est revérifiée ensuite.
 */
export function bodyTooLarge(req: Request, maxMb: number, files = 1): NextResponse | null {
  const mb = files > 1 ? MAX_BATCH_MB : maxMb;
  const limit = mb * 1024 * 1024 + 512 * 1024; // marge pour les champs du formulaire
  const announced = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(announced) && announced > limit)
    return NextResponse.json({ error: files > 1 ? `Envoi trop lourd : ${mb} Mo au plus en une fois.` : `Fichier de ${maxMb} Mo au plus.` }, { status: 413 });
  return null;
}
