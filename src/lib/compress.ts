export type CompressedImage = {
  blob: Blob;
  width: number;
  height: number;
  previewUrl: string;
};

const MAX_EDGE = 1920;
const QUALITY = 0.82;

export async function compressImage(file: Blob, options?: { maxEdge?: number; quality?: number }): Promise<CompressedImage> {
  const maxEdge = options?.maxEdge ?? MAX_EDGE;
  const quality = options?.quality ?? QUALITY;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error("compress"))), "image/jpeg", quality);
  });
  return { blob, width, height, previewUrl: URL.createObjectURL(blob) };
}

/** 모델에 보내기 전 휴대전화 사진을 한 번 더 줄입니다. */
export async function compressForAi(file: Blob): Promise<Blob> {
  const first = await compressImage(file, { maxEdge: 1280, quality: 0.72 });
  if (first.blob.size <= 1_200_000) return first.blob;
  const second = await compressImage(first.blob, { maxEdge: 1024, quality: 0.6 });
  return second.blob.size < first.blob.size ? second.blob : first.blob;
}
