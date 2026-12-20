import { getCfEnv } from "./cf-env";
import { ALLOWED_IMAGE_MIME_TYPES, MAX_UPLOAD_BYTES } from "./constants";
import { getPrisma } from "./prisma";

const EXT_TO_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

function detectImageExtension(
  bytes: Uint8Array
): { ext: string; mime: string } | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { ext: ".png", mime: "image/png" };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: ".jpg", mime: "image/jpeg" };
  }

  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.subarray(start, end));

  // GIF: GIF87a / GIF89a
  const gifHeader = ascii(0, 6);
  if (gifHeader === "GIF87a" || gifHeader === "GIF89a") {
    return { ext: ".gif", mime: "image/gif" };
  }

  // WEBP: RIFF....WEBP
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
    return { ext: ".webp", mime: "image/webp" };
  }

  return null;
}

export function extractUploadFilename(
  publicPath: string | null | undefined
): string | null {
  if (!publicPath || typeof publicPath !== "string") return null;
  if (!publicPath.startsWith("/uploads/")) return null;

  const relativeName = publicPath.slice("/uploads/".length);
  if (
    !relativeName ||
    relativeName.includes("/") ||
    relativeName.includes("\\") ||
    relativeName.includes("..")
  ) {
    return null;
  }

  return relativeName;
}

function getUploadsKv(): KVNamespace {
  const kv = getCfEnv().UPLOADS_KV;
  if (!kv) {
    throw new Error(
      "Cloudflare KV binding `UPLOADS_KV` is not configured. Check cloudflare.config.ts."
    );
  }
  return kv;
}

export async function saveUploadedImage(
  file: File,
  prefix = "img",
  uploadedBy?: string
): Promise<{ ok: true; publicPath: string } | { ok: false; error: string }> {
  if (!file || typeof file.arrayBuffer !== "function") {
    return { ok: false, error: "No image file provided." };
  }

  if (file.size <= 0) {
    return { ok: false, error: "Uploaded file is empty." };
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: "Image must be 5 MB or smaller." };
  }

  const normalizedMime = file.type.toLowerCase();
  if (
    !ALLOWED_IMAGE_MIME_TYPES.includes(
      normalizedMime as (typeof ALLOWED_IMAGE_MIME_TYPES)[number]
    )
  ) {
    return {
      ok: false,
      error: "Only PNG, JPEG, WEBP, and GIF image files are allowed.",
    };
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  const detected = detectImageExtension(bytes);
  if (!detected) {
    return {
      ok: false,
      error:
        "File contents do not match a supported image format (PNG, JPEG, WEBP, GIF).",
    };
  }

  const safePrefix =
    prefix.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 20) || "img";
  const fileName = `${safePrefix}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}${detected.ext}`;

  const kv = getUploadsKv();
  await kv.put(fileName, arrayBuffer, {
    metadata: {
      contentType: detected.mime,
      size: bytes.byteLength,
      ...(uploadedBy ? { uploadedBy } : {}),
    },
  });

  // Track upload metadata in D1 for strongly consistent existence checks
  const prisma = getPrisma();
  await prisma.uploadAsset.upsert({
    where: { filename: fileName },
    update: {
      contentType: detected.mime,
      size: bytes.byteLength,
    },
    create: {
      filename: fileName,
      contentType: detected.mime,
      size: bytes.byteLength,
    },
  });

  return { ok: true, publicPath: `/uploads/${fileName}` };
}

export async function uploadedFileExists(
  publicPath: string | null | undefined
): Promise<boolean> {
  const filename = extractUploadFilename(publicPath);
  if (!filename) return false;

  const prisma = getPrisma();
  const record = await prisma.uploadAsset.findUnique({
    where: { filename },
    select: { filename: true },
  });
  if (record) return true;

  const kv = getUploadsKv();
  const value = await kv.get(filename, "arrayBuffer");
  return value !== null;
}

export async function readUploadedFile(
  publicPath: string | null | undefined
): Promise<{ bytes: Uint8Array; contentType: string; uploadedBy?: string } | null> {
  const filename = extractUploadFilename(publicPath);
  if (!filename) return null;

  const kv = getUploadsKv();
  const result = await kv.getWithMetadata<{ contentType?: string; uploadedBy?: string }>(
    filename,
    "arrayBuffer"
  );
  if (!result.value) return null;

  const dotIdx = filename.lastIndexOf(".");
  const ext = dotIdx >= 0 ? filename.slice(dotIdx).toLowerCase() : "";
  const contentType =
    result.metadata?.contentType ||
    EXT_TO_MIME[ext] ||
    "application/octet-stream";

  return {
    bytes: new Uint8Array(result.value),
    contentType,
    uploadedBy: result.metadata?.uploadedBy,
  };
}

export async function deleteUploadedFile(
  publicPath: string | null | undefined
): Promise<boolean> {
  const filename = extractUploadFilename(publicPath);
  if (!filename) return false;

  try {
    const kv = getUploadsKv();
    const prisma = getPrisma();
    const existing = await prisma.uploadAsset.findUnique({
      where: { filename },
      select: { filename: true },
    });
    const kvVal = existing ? true : (await kv.get(filename, "arrayBuffer")) !== null;

    await kv.delete(filename);
    await prisma.uploadAsset.deleteMany({ where: { filename } });
    return Boolean(existing || kvVal);
  } catch {
    return false;
  }
}
