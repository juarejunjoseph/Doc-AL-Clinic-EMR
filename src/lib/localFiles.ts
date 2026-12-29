import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const ALLOWED_MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

export function getUploadBaseDir(): string {
  const configured = process.env.UPLOAD_DIR?.trim();
  return path.resolve(configured || path.join(process.cwd(), 'data', 'uploads'));
}

export function resolveSafeUploadPath(fileName: string): string {
  const baseDir = getUploadBaseDir();
  const safeName = path.basename(fileName);
  const resolved = path.resolve(baseDir, safeName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid file path.');
  }
  return resolved;
}

export async function saveDataUrlToDisk(
  dataUrl: string,
  fallbackMimeType: string,
): Promise<{ localFilePath: string; mimeType: string } | null> {
  if (!dataUrl || !dataUrl.startsWith('data:')) {
    return null;
  }

  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) {
    return null;
  }

  const mimeType = (match[1] || fallbackMimeType || 'image/jpeg').toLowerCase();
  const ext = ALLOWED_MIME_EXTENSIONS[mimeType];
  if (!ext) {
    throw new Error('Unsupported document type. Allowed: JPG, PNG, WebP, or PDF.');
  }

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 12 * 1024 * 1024) {
    throw new Error('Document size must be between 1 byte and 12 MB.');
  }

  const baseDir = getUploadBaseDir();
  await fs.mkdir(baseDir, { recursive: true });

  const fileName = `${Date.now()}-${crypto.randomUUID()}${ext}`;
  const targetPath = resolveSafeUploadPath(fileName);
  await fs.writeFile(targetPath, buffer);

  return {
    localFilePath: fileName,
    mimeType,
  };
}

export async function deleteUploadedFileFromDisk(localFilePath: string | null | undefined): Promise<void> {
  if (!localFilePath) return;
  try {
    const targetPath = resolveSafeUploadPath(localFilePath);
    await fs.unlink(targetPath);
  } catch {
    // Ignore missing file on disk
  }
}
