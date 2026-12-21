export function toUploadSrc(path: string | null | undefined): string | null {
  if (!path || typeof path !== "string") return null;
  const trimmed = path.trim();
  if (!trimmed) return null;
  // Never load external URLs or data URIs
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:")
  ) {
    return null;
  }
  if (trimmed.startsWith("/uploads/")) {
    const file = trimmed.slice("/uploads/".length);
    if (!file || file.includes("/") || file.includes("..")) return null;
    return `/api/uploads/${encodeURIComponent(file)}`;
  }
  if (trimmed.startsWith("/api/uploads/")) {
    return trimmed;
  }
  return null;
}
