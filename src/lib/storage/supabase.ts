import type { ByteRange, StorageProvider } from "./types";

/**
 * Supabase Storage over its REST API (no SDK dependency).
 * Requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and an existing private
 * bucket (SUPABASE_BUCKET). The service key stays on the server.
 */
export class SupabaseStorage implements StorageProvider {
  readonly name = "supabase";
  constructor(
    private readonly url: string,
    private readonly key: string,
    private readonly bucket: string,
  ) {}

  private endpoint(key: string) {
    return `${this.url.replace(/\/$/, "")}/storage/v1/object/${this.bucket}/${encodeURI(key)}`;
  }

  private headers(extra: Record<string, string> = {}) {
    return { Authorization: `Bearer ${this.key}`, apikey: this.key, ...extra };
  }

  async put(key: string, data: Buffer, contentType: string) {
    const res = await fetch(this.endpoint(key), {
      method: "POST",
      headers: this.headers({ "Content-Type": contentType, "x-upsert": "true" }),
      body: new Uint8Array(data),
    });
    if (!res.ok) throw new Error(`Supabase upload failed: ${res.status} ${await res.text()}`);
  }

  async get(key: string) {
    const res = await fetch(this.endpoint(key), { headers: this.headers() });
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) throw new Error(`Supabase download failed: ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }

  async open(key: string, range?: ByteRange) {
    const res = await fetch(this.endpoint(key), { headers: this.headers(range ? { Range: `bytes=${range.start}-${range.end}` } : {}) });
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok || !res.body) throw new Error(`Supabase download failed: ${res.status}`);
    const len = res.headers.get("content-length");
    return { stream: res.body as ReadableStream<Uint8Array>, size: len ? Number(len) : null };
  }

  async delete(key: string) {
    await fetch(this.endpoint(key), { method: "DELETE", headers: this.headers() });
  }
}
