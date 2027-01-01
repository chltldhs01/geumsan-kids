import { describe, expect, it } from 'vitest';
import {
  AVATAR_MAX_SIZE,
  AVATAR_QUALITY,
  computeResizePlan,
  computeSquareCrop,
  isSupportedImageFile,
} from '../src/lib/image';

describe('이미지 리사이즈 파라미터', () => {
  it('아바타는 512px · 품질 0.82 기준', () => {
    expect(AVATAR_MAX_SIZE).toBe(512);
    expect(AVATAR_QUALITY).toBe(0.82);
  });

  it('가로로 긴 사진은 가운데 정사각형으로 크롭한다', () => {
    expect(computeSquareCrop(1600, 1200)).toEqual({ sx: 200, sy: 0, size: 1200 });
    expect(computeSquareCrop(900, 1400)).toEqual({ sx: 0, sy: 250, size: 900 });
    expect(computeSquareCrop(512, 512)).toEqual({ sx: 0, sy: 0, size: 512 });
  });

  it('잘못된 이미지 크기는 오류를 던진다', () => {
    expect(() => computeSquareCrop(0, 100)).toThrow();
    expect(() => computeSquareCrop(Number.NaN, 100)).toThrow();
    expect(() => computeResizePlan(-1, 100)).toThrow();
  });

  it('512px 보다 크면 비율을 유지하며 줄인다', () => {
    expect(computeResizePlan(1200, 1200, 512)).toEqual({ width: 512, height: 512 });
    expect(computeResizePlan(4000, 3000, 512)).toEqual({ width: 512, height: 384 });
    expect(computeResizePlan(3000, 4000, 512)).toEqual({ width: 384, height: 512 });
  });

  it('512px 이하이면 확대하지 않는다', () => {
    expect(computeResizePlan(300, 200, 512)).toEqual({ width: 300, height: 200 });
    expect(computeResizePlan(512, 512, 512)).toEqual({ width: 512, height: 512 });
  });

  it('지원하는 사진 파일 형식을 판별한다', () => {
    expect(isSupportedImageFile({ type: 'image/jpeg', name: 'a.jpg' })).toBe(true);
    expect(isSupportedImageFile({ type: 'image/heic', name: 'a.HEIC' })).toBe(true);
    expect(isSupportedImageFile({ type: '', name: 'photo.PNG' })).toBe(true);
    expect(isSupportedImageFile({ type: 'application/pdf', name: 'a.pdf' })).toBe(false);
    expect(isSupportedImageFile({ type: '', name: 'document.txt' })).toBe(false);
  });
});
