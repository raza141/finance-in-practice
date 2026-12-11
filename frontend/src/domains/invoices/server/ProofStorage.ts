import "server-only";

import { get, put } from "@vercel/blob";

/**
 * Payment proofs (transfer screenshots, PDFs) in Vercel Blob, stored private:
 * they are financial records, so they are only served through the admin.
 * Needs BLOB_READ_WRITE_TOKEN and a Blob store that allows private access.
 */
export class ProofStorage {
  // ponytail: uploads go through a server action, so the 4.5 MB request cap applies.
  static readonly MAX_BYTES = 4 * 1024 * 1024;
  private static readonly TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/heic": "heic", "application/pdf": "pdf" };

  /** Why the file can't be stored, or null. Checks the bytes too: the browser's type is only a claim. */
  static async verify(file: File): Promise<string | null> {
    if (file.size > ProofStorage.MAX_BYTES) return "Keep the proof under 4 MB.";
    if (!(file.type in ProofStorage.TYPES)) return "Upload an image (PNG, JPG, WebP, HEIC) or a PDF.";
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const ascii = (from: number, to: number) => String.fromCharCode(...head.slice(from, to));
    const matches: Record<string, boolean> = {
      "image/png": head[0] === 0x89 && ascii(1, 4) === "PNG",
      "image/jpeg": head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff,
      "image/webp": ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP",
      "image/heic": ascii(4, 8) === "ftyp",
      "application/pdf": ascii(0, 5) === "%PDF-",
    };
    return matches[file.type] ? null : "That file isn't a valid image or PDF.";
  }

  /** The stored blob's URL (private: not openable without the token). */
  static async upload(file: File, invoiceId: string): Promise<string> {
    const blob = await put(`payment-proofs/${invoiceId}/proof.${ProofStorage.TYPES[file.type]}`, file, {
      access: "private",
      addRandomSuffix: true,
      contentType: file.type,
    });
    return blob.url;
  }

  /** The proof's bytes for the admin viewer, or null when it is gone. */
  static async read(url: string): Promise<{ stream: ReadableStream<Uint8Array>; contentType: string } | null> {
    const result = await get(url, { access: "private" });
    if (!result?.stream) return null;
    return { stream: result.stream, contentType: result.blob.contentType ?? "application/octet-stream" };
  }
}
