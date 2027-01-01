/** 사진 촬영/앨범 선택 → 정사각형 중앙 크롭 → 512px WebP(미지원 브라우저는 JPEG) 자동 압축 */

export const AVATAR_MAX_SIZE = 512;
export const AVATAR_QUALITY = 0.82;

export interface SquareCrop {
  sx: number;
  sy: number;
  size: number;
}

export function computeSquareCrop(width: number, height: number): SquareCrop {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('사진 크기를 읽을 수 없어요.');
  }
  const size = Math.max(1, Math.round(Math.min(width, height)));
  return {
    sx: Math.floor((width - size) / 2),
    sy: Math.floor((height - size) / 2),
    size,
  };
}

export interface ResizePlan {
  width: number;
  height: number;
}

export function computeResizePlan(width: number, height: number, maxSize = AVATAR_MAX_SIZE): ResizePlan {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('사진 크기를 읽을 수 없어요.');
  }
  if (width <= maxSize && height <= maxSize) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxSize / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|heic|heif|bmp|gif)$/i;

export function isSupportedImageFile(file: { type: string; name?: string }): boolean {
  if (file.type.startsWith('image/')) return true;
  // 일부 기기(파일 앱 경유)는 type 이 비어 있을 수 있어 확장자로도 허용한다.
  return file.type === '' && IMAGE_EXT_RE.test(file.name ?? '');
}

export interface PreparedAvatar {
  blob: Blob;
  extension: 'webp' | 'jpg';
  contentType: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
}

type DecodedImage = ImageBitmap | HTMLImageElement;

function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file, { imageOrientation: 'from-image' })
      .catch(() => decodeWithImgElement(file));
  }
  return decodeWithImgElement(file);
}

function decodeWithImgElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('사진을 불러오지 못했어요. 다른 사진을 선택해 주세요.'));
    };
    img.src = url;
  });
}

function imageSize(img: DecodedImage): { width: number; height: number } {
  if (img instanceof HTMLImageElement) {
    return { width: img.naturalWidth, height: img.naturalHeight };
  }
  return { width: img.width, height: img.height };
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

export async function prepareAvatar(
  file: File,
  maxSize: number = AVATAR_MAX_SIZE,
  quality: number = AVATAR_QUALITY,
): Promise<PreparedAvatar> {
  if (!isSupportedImageFile(file)) {
    throw new Error('이미지 파일(사진)만 등록할 수 있어요.');
  }
  const source = await decodeImage(file);
  try {
    const { width, height } = imageSize(source);
    const crop = computeSquareCrop(width, height);
    const plan = computeResizePlan(crop.size, crop.size, maxSize);
    const canvas = document.createElement('canvas');
    canvas.width = plan.width;
    canvas.height = plan.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('이 브라우저에서는 사진을 처리할 수 없어요.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // 투명 PNG 가 JPEG 로 바뀔 때 검게 나오지 않도록 따뜻한 배경을 깐다.
    ctx.fillStyle = '#F4EFE6';
    ctx.fillRect(0, 0, plan.width, plan.height);
    ctx.drawImage(source, crop.sx, crop.sy, crop.size, crop.size, 0, 0, plan.width, plan.height);

    const webp = await canvasToBlob(canvas, 'image/webp', quality);
    if (webp && webp.type === 'image/webp') {
      return { blob: webp, extension: 'webp', contentType: 'image/webp', width: plan.width, height: plan.height };
    }
    const jpeg = await canvasToBlob(canvas, 'image/jpeg', quality);
    if (!jpeg) throw new Error('사진을 압축하지 못했어요. 다시 시도해 주세요.');
    return { blob: jpeg, extension: 'jpg', contentType: 'image/jpeg', width: plan.width, height: plan.height };
  } finally {
    if ('close' in source && typeof source.close === 'function') source.close();
  }
}
