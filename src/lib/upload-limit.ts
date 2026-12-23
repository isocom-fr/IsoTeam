import "server-only";
import { NextResponse } from "next/server";

/** Taille maximale d'un fichier envoyé (Mo), réglée par MAX_UPLOAD_MB. */
export const maxUploadMb = () => Number(process.env.MAX_UPLOAD_MB ?? 25);

/**
 * Refuse une requête trop lourde AVANT de la lire (audit du 23/12/2026) : req.formData() charge tout le corps
 * en mémoire. On lit l'en-tête Content-Length annoncé par le navigateur ; la taille de chaque fichier est revérifiée ensuite.
 * Plusieurs fichiers : au plus 4 fois la taille d'un fichier par envoi.
 */
export function bodyTooLarge(req: Request, maxMb: number, files = 1): NextResponse | null {
  const limit = (files > 1 ? maxMb * 4 : maxMb) * 1024 * 1024 + 512 * 1024; // marge pour les champs du formulaire
  const announced = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(announced) && announced > limit)
    return NextResponse.json({ error: files > 1 ? `Envoi trop lourd : ${Math.round(limit / 1048576)} Mo au plus en une fois.` : `Fichier de ${maxMb} Mo au plus.` }, { status: 413 });
  return null;
}
