import { Storage } from "@google-cloud/storage";
import { Readable } from "node:stream";
import type { ByteRange, StorageProvider } from "./types";

/**
 * Cloud Storage for Firebase / Google Cloud Storage.
 * Sur Firebase App Hosting, les identifiants du compte de service sont fournis
 * automatiquement (Application Default Credentials) : aucune clé à stocker.
 * Le bucket doit rester privé ; les téléchargements passent par /api/files/[id].
 */
export class GcsStorage implements StorageProvider {
  readonly name = "gcs";
  private readonly bucket;

  constructor(bucketName: string) {
    this.bucket = new Storage().bucket(bucketName);
  }

  async put(key: string, data: Buffer, contentType: string) {
    await this.bucket.file(key).save(data, { contentType, resumable: false });
  }

  async get(key: string) {
    try {
      const [buf] = await this.bucket.file(key).download();
      return buf;
    } catch (e) {
      if ((e as { code?: number }).code === 404) return null;
      throw e;
    }
  }

  async open(key: string, range?: ByteRange) {
    const f = this.bucket.file(key);
    try {
      const [meta] = await f.getMetadata();
      return { stream: Readable.toWeb(f.createReadStream(range)) as ReadableStream<Uint8Array>, size: meta.size === undefined ? null : Number(meta.size) };
    } catch (e) {
      if ((e as { code?: number }).code === 404) return null;
      throw e;
    }
  }

  async delete(key: string) {
    await this.bucket.file(key).delete({ ignoreNotFound: true });
  }
}
