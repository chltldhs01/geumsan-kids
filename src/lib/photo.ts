import type { SupabaseClient } from '@supabase/supabase-js';
import { AVATAR_MAX_SIZE, AVATAR_QUALITY, prepareAvatar } from './image';

export const AVATAR_BUCKET = 'avatars';
export const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1시간

export type AvatarFolder = 'students' | 'staff';

export function buildAvatarPath(folder: AvatarFolder, extension: 'webp' | 'jpg', uuid?: string): string {
  const id = uuid ?? crypto.randomUUID();
  return `${folder}/${id}.${extension}`;
}

/** 사진을 512px 정사각형 WebP/JPEG로 압축해 비공개 avatars 버킷에 올리고 photo_path 를 돌려준다. */
export async function uploadAvatar(client: SupabaseClient, folder: AvatarFolder, file: File): Promise<string> {
  const prepared = await prepareAvatar(file, AVATAR_MAX_SIZE, AVATAR_QUALITY);
  const path = buildAvatarPath(folder, prepared.extension);
  const { error } = await client.storage.from(AVATAR_BUCKET).upload(path, prepared.blob, {
    contentType: prepared.contentType,
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) throw error;
  return path;
}

/** 사진 삭제는 최선 노력(best-effort) — 실패해도 명단 저장은 계속 진행한다. */
export async function removeAvatars(client: SupabaseClient, paths: (string | null | undefined)[]): Promise<void> {
  const list = paths.filter((p): p is string => Boolean(p));
  if (list.length === 0) return;
  try {
    await client.storage.from(AVATAR_BUCKET).remove(list);
  } catch {
    // 무시: 남은 파일은 관리자가 Storage에서 정리할 수 있다.
  }
}

/** 비공개 버킷 사진들의 서명 URL 맵({ photo_path: signedUrl }) */
export async function createSignedUrlMap(
  client: SupabaseClient,
  paths: string[],
  expiresIn: number = SIGNED_URL_TTL_SECONDS,
): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data, error } = await client.storage.from(AVATAR_BUCKET).createSignedUrls(paths, expiresIn);
  if (error) throw error;
  const map: Record<string, string> = {};
  for (const item of data ?? []) {
    if (item.path && item.signedUrl && !item.error) map[item.path] = item.signedUrl;
  }
  return map;
}
