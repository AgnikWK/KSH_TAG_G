/**
 * A picture file → black-and-white PNG, as a thermal printer needs it. Drawing it on a canvas also
 * drops everything else the file may contain (metadata, scripts in SVG files).
 */
const MAX_PX = 800;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
/** The schema's limit for one embedded picture. */
const MAX_SRC_CHARS = 200_000;

export interface Logo {
  src: string;
  pxW: number;
  pxH: number;
}

export async function fileToLogo(file: File): Promise<Logo> {
  if (!/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) throw new Error('Choose a PNG or JPG picture.');
  if (file.size > MAX_FILE_BYTES) throw new Error('The picture is too big (limit 8 MB).');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('The picture could not be read.');
  }
  try {
    for (let limit = MAX_PX; limit >= 100; limit = Math.floor(limit * 0.7)) {
      const k = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
      const pxW = Math.max(1, Math.round(bitmap.width * k));
      const pxH = Math.max(1, Math.round(bitmap.height * k));
      const canvas = document.createElement('canvas');
      canvas.width = pxW;
      canvas.height = pxH;
      const g = canvas.getContext('2d', { willReadFrequently: true });
      if (!g) throw new Error('This browser cannot convert pictures.');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, pxW, pxH);
      g.drawImage(bitmap, 0, 0, pxW, pxH);
      const img = g.getImageData(0, 0, pxW, pxH);
      for (let i = 0; i < img.data.length; i += 4) {
        const light = img.data[i] * 0.299 + img.data[i + 1] * 0.587 + img.data[i + 2] * 0.114;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = light < 150 ? 0 : 255;
        img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      const src = canvas.toDataURL('image/png');
      if (src.length <= MAX_SRC_CHARS) return { src, pxW, pxH };
    }
    throw new Error('The picture has too much detail for a logo.');
  } finally {
    bitmap.close();
  }
}
