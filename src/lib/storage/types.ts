/**
 * Small interface in front of file storage so the app runs locally with no
 * account (LocalDiskStorage) and can switch to a hosted bucket in production.
 */
export interface StorageProvider {
  readonly name: string;
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  /** Lecture en flux pour les téléchargements (audit du 23/12/2026) : le fichier n'est plus chargé en entier en mémoire. */
  open(key: string): Promise<{ stream: ReadableStream<Uint8Array>; size: number | null } | null>;
  delete(key: string): Promise<void>;
}
