/**
 * 사진 로딩 폴백 연결고리
 * Google Sheets 모드에서 Drive 썸네일이 (조직 정책 등으로) 깨졌을 때
 * Avatar 의 <img onError> 가 이 핸들러를 불러 Apps Script 의 photo.get(base64) 로 다시 받아옵니다.
 */
type PhotoFallbackHandler = (photoUrl: string) => void;

let handler: PhotoFallbackHandler | null = null;

export function setPhotoFallbackHandler(next: PhotoFallbackHandler | null): void {
  handler = next;
}

export function requestPhotoFallback(photoUrl: string): void {
  if (!handler) return;
  try {
    handler(photoUrl);
  } catch {
    // 폴백 요청 실패는 화면(이니셜 아바타)에 영향을 주지 않는다.
  }
}
