/**
 * Small interface in front of file storage so the app runs locally with no
 * account (LocalDiskStorage) and can switch to a hosted bucket in production.
 */
export interface StorageProvider {
  readonly name: string;
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}
