# 🌈 금산제일교회 아동부 출석관리 PWA

금산제일교회 아동부를 위한 모바일 우선 출석관리 앱(PWA)입니다.
**무지개 7반(빨강·주황·노랑·초록·파랑·남색·보라)** 출석부 · 통계/CSV · 서기(관리자) 명단 관리를
**Google Sheets + Apps Script**(권장) 또는 **Supabase**(보조) 실시간 동기화와 함께 제공합니다.

- **배포 주소**: https://chltldhs01.github.io/geumsan-kids/
- **저장소**: https://github.com/chltldhs01/geumsan-kids (GitHub Pages 무료 호스팅을 위해 public)
- **설치 가이드 (권장)**: [GOOGLE_SHEETS_SETUP.md](./GOOGLE_SHEETS_SETUP.md) — 구글 시트 + Apps Script 4단계 연결
- **서버 코드**: [google-apps-script/Code.gs](./google-apps-script/Code.gs) — 단일 파일 Apps Script 백엔드
- **설치 가이드 (보조)**: [SUPABASE_SETUP.md](./SUPABASE_SETUP.md) — Supabase 연결

> ⚠️ **개인정보 0건 원칙**
> 이 저장소에는 실제 교사·스텝·학생의 이름·사진·연락처가 **단 한 건도 들어 있지 않습니다.**
> 시트 시드(`google-apps-script/Code.gs` 의 `initSheets`, `supabase/schema.sql`)와 앱 초기 화면 모두
> **무지개 7반 틀만 존재**하고 `staff` · `students` · `attendance` 는 **완전히 빈 상태**로 시작합니다.
> 민감한 명단과 사진은 선생님들의 Google Sheets·Drive 폴더(또는 Supabase)에만 저장됩니다.

> 🔐 **하드코딩된 비밀번호·백도어 없음**
> Google Sheets 모드: 관리자(서기) PIN 은 **솔트 + SHA-256 해시로만** Apps Script 속성에 저장되고,
> 명단·사진 변경은 PIN 으로 발급받은 **6시간 관리자 토큰**이 서버에서 검증될 때만 허용됩니다.
> Supabase 모드: Supabase Auth 계정 + `staff.role = 'admin'` + RLS/Storage 정책으로 서버에서 강제합니다.

---

## 주요 기능

### 1. 출석 체크 (`/`)
- 상단: `금산제일교회 아동부` · 실시간 연결 상태 뱃지 · **날짜 선택**(가장 가까운 주일 자동 선택, `<` `>` 주 단위 이동, `이번 주일로`)
- 가로 스크롤 **무지개 7반 칩** — `전체` + 7반, 반별 `출석/전체` 숫자
- 반 배너: 해당 반 담당 교사(최대 2명) 이름·사진 / 미등록 시 `담당 교사 미배정`
- 학생 카드 그리드(모바일 2열 · 태블릿 3열 · 데스크톱 4열): **큰 원형 사진 + 이름 + 원탭 상태 토글**
  - 사진을 누르면 **출석** 한 번에 체크(다시 누르면 해제)
  - `출석`(초록) · `지각`(노랑) · `결석`(빨강) 버튼으로 바로 변경(활성 버튼 다시 누르면 미체크)
- 빈 상태: *“등록된 학생이 없습니다. 서기(관리자) 모드에서 학생을 등록해 주세요.”*
- Supabase 연결 시 `postgres_changes` Realtime 구독으로 다른 교사 폰의 체크가 즉시 반영

### 2. 출석부 / 통계
- 선택한 주일의 **전체 요약 카드**(출석률·출석·지각·결석·미체크·재적) + **반별 요약 카드 7개**
- **월별 출석 히스토리 표** — 그 달의 모든 주일 × 무지개 7반 + 전체 (가로 스크롤, 첫 열 고정)
- **CSV 다운로드** — 그 달의 출석 기록을 **UTF-8 BOM** 포함 CSV로 저장 (엑셀 한글 깨짐 방지)

### 3. 관리자(서기) 탭
- **미연결 시**: 3분 연결 순서 · 안전 원칙 · 설치 가이드 링크 안내 화면
- **연결 시**: Supabase Auth 이메일/비밀번호 로그인
  - **서기(관리자)**: 학생 관리(사진 촬영/앨범 → 512px WebP/JPEG 자동 압축 업로드 + 이름 + 반 + 메모, 수정·반 이동·비활성·삭제) / 교사·스텝 관리(**정원 게이지: 교사 N/14 · 전도사·부장·스텝 N/8 · 전체 N/22**, 반당 2명 가이드 경고, 역할·담당 반·사진·연락처 메모, 로그인 `user_id` 연결 SQL 복사) / 관리자 지정 안내(SQL 3종 복사 버튼)
  - **일반 교사·스텝**: 읽기 전용 명단 안내 + 출석·통계는 그대로 사용 가능
  - **등록되지 않은 계정**: 접근 차단 안내 + 로그아웃

### 4. 스마트폰 전 기종 최적화 (PWA)
- `manifest.webmanifest` · 서비스 워커(`sw.js`) 앱 셸 오프라인 캐시 · `viewport-fit=cover`
- `env(safe-area-inset-*)` 안전 영역(노치·홈 인디케이터) 대응
- 큰 터치 영역: 학생 상태 버튼 48px · 날짜 이동 48px · 반 칩 46px · 하단 탭 54px · 입력창 16px(iOS 확대 방지)
- 사진 입력: `<input type="file" accept="image/*">` + 카메라 `capture="environment"` → 정사각형 중앙 크롭 → 512px WebP(미지원 브라우저 JPEG) 자동 압축
- Pretendard 가변 폰트 내장(한글 서브셋 woff2)
- 홈 화면에 추가: iPhone Safari 공유 → **홈 화면에 추가** / Android Chrome 메뉴 → **앱 설치**

### 5. Google Sheets + Apps Script 모드 (권장 · 로그인 없음)
환경변수 `VITE_SHEETS_API_URL` 에 Apps Script 웹 앱 주소(`…/exec`)를 넣고 빌드하면 자동으로 Google Sheets 모드가 켜집니다.
(`VITE_SHEETS_API_URL` 이 있으면 Supabase 설정이 있어도 Google Sheets 모드가 우선입니다. 둘 다 없으면 아래 ‘연결 대기 모드’.)

- **선생님 22명**: 일반 주소만 열면 **별도 로그인 없이** 출석 체크·통계·CSV 사용 (앱 열릴 때 + **15초마다 폴링**, 저장 직후 즉시 반영)
- **상단 상태 배지**: `동기화됨` / `연결 오류` + **새로고침(↻)** 버튼으로 즉시 동기화
- **관리자(서기)**: 관리자 탭에서 **PIN 최초 1회 설정** → **6시간 관리자 토큰**으로 학생·교사·스텝 명단과 사진 관리
  - PIN 은 솔트 + SHA-256 해시로만 저장, 잘못된 PIN 8회 시 10분 잠금, PIN 변경은 기존 PIN 필수
- **사진**: 기존 512px 정사각형 WebP/JPEG 압축 그대로 → Google Drive `금산제일교회 아동부 사진` 폴더에 저장 →
  `drive.google.com/thumbnail?id=…&sz=w512` 로 표시, 링크 공유가 막힌 환경에서는 Apps Script `photo.get`(base64) 으로 자동 폴백
- **CORS preflight 0회**: `POST` + `Content-Type: text/plain;charset=utf-8` JSON 본문으로 Apps Script `doPost(e)` 와 통신
- **시트 탭 4개**: `classes`(무지개 7반만 시드) · `staff` · `students` · `attendance` (나머지는 빈 상태로 시작)
- 자세한 설치 방법: [GOOGLE_SHEETS_SETUP.md](./GOOGLE_SHEETS_SETUP.md)

### 6. Supabase 모드 (보조)
`VITE_SHEETS_API_URL` 이 비어 있고 `VITE_SUPABASE_URL`·`VITE_SUPABASE_ANON_KEY` 가 있으면 기존 Supabase 모드(Auth 로그인 + Realtime 구독)로 동작합니다.

### 7. 연결 대기 모드
환경변수가 아무것도 없어도 빌드·배포·화면이 그대로 동작합니다.
상단에 아래 배너를 띄우고, 무지개 7반 틀·빈 명단·출석/통계 UI·관리자 연결 안내(Google Sheets 3단계 + Supabase 접힘)를 정상 렌더링합니다.

> 실시간 동기화 연결 대기 중 — Google Sheets 를 연결하면 전 교사가 같은 출석부를 실시간으로 함께 봅니다

---

## 기술 스택

| 구분 | 사용 |
| --- | --- |
| 프런트엔드 | Vite 5 · React 18 · TypeScript (strict) |
| 백엔드/실시간 (권장) | Google Sheets + Apps Script (`google-apps-script/Code.gs`) — 15초 폴링 · CacheService 관리자 토큰 · Drive 사진 |
| 백엔드/실시간 (보조) | Supabase (Postgres + Auth + Storage + Realtime) `@supabase/supabase-js` v2 |
| 테스트 | Vitest (순수 로직 + Apps Script 목 런타임 98개 테스트) |
| 배포 | GitHub Pages (`gh-pages` 브랜치) — `https://chltldhs01.github.io/geumsan-kids/` |
| 폰트 | Pretendard Variable (SIL OFL, woff2 서브셋) |

## 프로젝트 구조

```
.
├─ google-apps-script/Code.gs     # Google Sheets + Apps Script 백엔드 (단일 파일)
├─ scripts/gas-mock-runtime.mjs   # Code.gs 테스트용 Apps Script 목 런타임
├─ scripts/sheets-mock-server.mjs # 로컬 E2E 용 목 서버 (POST /exec)
├─ GOOGLE_SHEETS_SETUP.md         # 구글 시트 + Apps Script 4단계 연결 가이드 (권장)
├─ docs/github-pages-workflow.yml # GitHub Actions 배포 workflow 원본 (아래 ‘배포’ 참고)
├─ .env.example                   # VITE_SHEETS_API_URL / VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY 예시
├─ index.html                     # PWA 메타(viewport-fit=cover, manifest, apple-touch-icon)
├─ public/
│  ├─ manifest.webmanifest        # 앱 이름·아이콘·standalone
│  ├─ sw.js                       # 서비스 워커(앱 셸 오프라인 캐시)
│  ├─ icons/                      # 192/512/maskable/apple-touch/favicon
│  └─ fonts/PretendardVariable.woff2
├─ src/
│  ├─ App.tsx                     # 상단 바(브랜드·상태 배지·새로고침·날짜·반 칩) + 탭 라우팅 + 모드별 게이트
│  ├─ components/                 # 출석·통계·관리자(PIN 게이트·시트 안내)·시트·아바타 등 UI
│  ├─ hooks/useChurchData.ts      # Google Sheets(폴링·관리자 토큰·사진 폴백) / Supabase(Realtime) 어댑터 훅
│  ├─ hooks/useSession.ts         # (Supabase) Auth 세션 구독
│  ├─ lib/backend.ts              # VITE_SHEETS_API_URL 우선 모드 선택 어댑터
│  ├─ lib/sheetsBackend.ts        # Apps Script 프로토콜(text/plain POST) · Drive 사진 URL · 토큰 보관
│  ├─ lib/photoFallback.ts        # Drive 썸네일 실패 시 photo.get(base64) 폴백 연결
│  ├─ lib/rainbow.ts              # 무지개 7반 상수 · 정원 상수 · 라벨
│  ├─ lib/date.ts                 # 가장 가까운 주일 · 월·주일 계산 (로컬 날짜)
│  ├─ lib/csv.ts                  # UTF-8 BOM CSV 생성
│  ├─ lib/image.ts                # 정사각형 크롭 · 512px 리사이즈 파라미터 · WebP/JPEG 압축
│  ├─ lib/stats.ts                # 반별/전체 출석 요약 · 월별 히스토리
│  ├─ lib/photo.ts                # (Supabase) avatars 버킷 업로드/삭제/서명 URL
│  ├─ lib/adminSql.ts             # (Supabase) 관리자 지정·계정 연결 SQL 문구
│  ├─ lib/supabase.ts             # 환경변수 기반 클라이언트(미연결 시 null)
│  └─ styles.css
├─ supabase/schema.sql            # (보조) 테이블 · RLS · Storage 정책 · Realtime · 시드(7반 틀만)
├─ tests/                         # Vitest 테스트 (Code.gs 목 런타임 · Sheets 프로토콜 · 기존 로직)
├─ SUPABASE_SETUP.md              # (보조) Supabase 연결 가이드
└─ README.md
```

## 로컬 개발

```bash
npm install
npm run dev        # http://localhost:5173/geumsan-kids/
npm test           # Vitest 98 tests (기존 55 + Sheets/Code.gs 43)
npm run build      # tsc --noEmit && vite build → dist/
npm run preview    # dist 미리보기
```

환경변수는 `.env` 파일에 넣습니다(`.env.example` 참고). 비워 두면 연결 대기 모드로 동작합니다.
Google Sheets 로 연결하려면 `VITE_SHEETS_API_URL` 에 Apps Script 웹 앱 주소를 넣으세요. (`GOOGLE_SHEETS_SETUP.md`)

로컬에서 Google Sheets 모드를 바로 시험해 보려면 (목 서버):
```bash
node scripts/sheets-mock-server.mjs --port 4174          # Code.gs 를 실제로 실행하는 목 서버
# 개발 서버: http://localhost:5173/geumsan-kids/?api=http://127.0.0.1:4174/exec  (dev 전용)
```

## 배포 (GitHub Pages)

- **라이브**: https://chltldhs01.github.io/geumsan-kids/ — GitHub Pages 소스 `gh-pages / (root)` (HTTPS 강제, 빌드 `dist/` 그대로 게시)
- **자동 빌드 workflow 파일**: [`docs/github-pages-workflow.yml`](./docs/github-pages-workflow.yml)
  - 이 파일은 `main` 푸시 시 **테스트 → 빌드(Secrets의 `VITE_SHEETS_API_URL`·`VITE_SUPABASE_URL`·`VITE_SUPABASE_ANON_KEY` 주입) → `gh-pages` 브랜치로 게시**를 수행합니다.
  - 이 저장소를 만든 Pickle GitHub 연결 토큰에는 `.github/workflows/*` 파일 쓰기(`workflows`) 권한이 없어, workflow 파일만 저장소의 `docs/`에 두었습니다. **아래 중 한 번만 해 주면 자동 배포가 켜집니다.**
    1. GitHub 저장소 → **Actions** 탭 → **set up a workflow yourself** (또는 Code → Add file → Create new file → 파일 이름 `.github/workflows/deploy.yml`)
    2. [`docs/github-pages-workflow.yml`](./docs/github-pages-workflow.yml) 내용을 그대로 붙여넣고 **Commit changes**
    3. 저장소 **Settings → Secrets and variables → Actions** 에 `VITE_SHEETS_API_URL`(권장), 필요 시 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` 등록
    4. **Actions → Deploy to GitHub Pages → Run workflow**
  - Secret이 비어 있어도 workflow는 정상 동작하며 ‘연결 대기 모드’로 배포합니다.
  - Actions가 `gh-pages`에 쓰려면 저장소 **Settings → Actions → General → Workflow permissions** 가 `Read and write permissions` 여야 합니다.
- workflow를 추가하기 전까지는 `npm run build` 결과를 `gh-pages` 브랜치에 푸시하면 라이브에 반영됩니다.

## Supabase 스키마 요약 (`supabase/schema.sql`)

- **`classes`** — 무지개 7반 틀(시드 7행만: red…violet, `target_size = 8`)
- **`staff`** — 교사·스텝(빈 테이블): `user_id`(nullable, auth.users unique), `name`, `role`(`admin|teacher|pastor|director|staff`), `class_id`, `photo_path`, `phone_note`, `is_active`
- **`students`** — 학생(빈 테이블): `name`, `class_id`, `photo_path`, `memo`, `is_active`, `updated_at`
- **`attendance`** — 출석(빈 테이블): `attendance_date`, `student_id`(cascade), `status`(`present|late|absent`), `note`, `checked_by`, `updated_at`, `UNIQUE(attendance_date, student_id)`
- **RLS 전면 활성화**
  - `is_registered_staff()`: `staff.user_id = auth.uid() and is_active` → 명단·출석 조회, 출석 INSERT/UPDATE/DELETE
  - `is_admin()`: `role = 'admin'` → `classes` · `staff` · `students` 쓰기, Storage 업로드/삭제
- **Storage `avatars`** — 비공개 버킷(5MB 제한, webp/jpeg/png), 조회는 서명 URL(1시간)로 등록 스텝만
- **Realtime** — `attendance` · `students` · `staff` (replica identity full)
- **최초 관리자 지정 SQL** — 파일 맨 아래 주석 참고

## 보안 메모

- `VITE_SUPABASE_ANON_KEY` 는 공개되어도 되는 키입니다. 실제 보호는 **RLS + Storage 정책**이 담당합니다.
- **`service_role` 키는 절대 GitHub Secrets·저장소·앱에 넣지 마세요.**
- 앱에는 회원가입 기능이 없습니다. 계정은 서기(관리자)가 Supabase Authentication에서 직접 만듭니다.
- 명단·사진·출석 데이터는 전부 Supabase에만 있으며 저장소 커밋·빌드 결과물에 포함되지 않습니다.
