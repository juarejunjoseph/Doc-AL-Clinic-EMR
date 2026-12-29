export async function fileToCompactDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!file.type.startsWith('image/') || file.size <= 450_000) {
        resolve(result);
        return;
      }

      const img = new Image();
      img.onload = () => {
        const maxWidth = 1400;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => resolve(result);
      img.src = result;
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export function getDocumentAccessUrl(doc: {
  localFilePath?: string | null;
  previewDataUrl?: string | null;
  driveWebViewLink?: string | null;
}): string | null {
  if (doc.localFilePath) {
    return `/api/files/${encodeURIComponent(doc.localFilePath)}`;
  }
  if (doc.previewDataUrl) {
    return doc.previewDataUrl;
  }
  if (doc.driveWebViewLink) {
    return doc.driveWebViewLink;
  }
  return null;
}
