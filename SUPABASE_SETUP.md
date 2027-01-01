# Supabase 3분 연결 가이드 — 금산제일교회 아동부 출석관리

> 📌 **안내**: 이제 **Google Sheets + Apps Script** 방식이 기본(권장)입니다. 로그인 없이 선생님 공유 링크로 바로 쓰고
> 관리자만 PIN 으로 명단을 관리하려면 [GOOGLE_SHEETS_SETUP.md](./GOOGLE_SHEETS_SETUP.md) 를 먼저 보세요.
> 이 문서는 `VITE_SHEETS_API_URL` 없이 `VITE_SUPABASE_URL`·`VITE_SUPABASE_ANON_KEY` 로 연결하는 **보조 방식**입니다.

앱은 Supabase 없이도 열립니다. 다만 **전 교사 실시간 공유·명단 관리**를 쓰려면 아래 순서로 한 번만 연결해 주세요.
순서대로 따라 하면 **약 3분**이면 끝납니다. (명령어 입력 없음, 클릭과 붙여넣기만!)

> 준비물: GitHub 계정(`chltldhs01`), 브라우저
> 저장소: https://github.com/chltldhs01/geumsan-kids

---

## 1단계 — Supabase 무료 프로젝트 만들기 (약 1분)

1. https://supabase.com 접속 → **Start your project** → GitHub로 로그인
2. **New project** 클릭
3. 아래처럼 입력합니다.
   - **Project name**: `geumsan-kids`
   - **Database Password**: 자동 생성된 비밀번호를 안전한 곳에 저장 (나중에 직접 쓸 일은 거의 없음)
   - **Region**: `Northeast Asia (Seoul)` 추천
4. **Create new project** → 1~2분 기다립니다.

---

## 2단계 — 스키마 붙여넣고 실행 (약 30초)

1. Supabase 왼쪽 메뉴에서 **SQL Editor** 클릭 → **New query**
2. 저장소의 [`supabase/schema.sql`](https://github.com/chltldhs01/geumsan-kids/blob/main/supabase/schema.sql) 파일을 열어 **전체 복사** → SQL Editor에 **붙여넣기**
3. 오른쪽 아래 **Run** (또는 `Ctrl+Enter`) 클릭
4. `Success. No rows returned` 가 나오면 성공입니다.

이 한 번으로 아래가 모두 만들어집니다.

- 테이블 4개: `classes`(무지개 7반 **틀만** 시드) · `staff` · `students` · `attendance` (**명단은 전부 빈 상태**)
- 보안 정책(RLS): 등록 스텝은 조회·출석 가능, **명단 편집은 서기(관리자)만**
- 저장소: 비공개 버킷 **`avatars`** + 업로드/조회/삭제 정책
- 실시간(Realtime): `attendance` · `students` · `staff`

확인(선택): 왼쪽 **Table Editor** → `classes` 에서 빨강반~보라반 7행만 보이고, `staff`·`students`·`attendance` 는 0행이면 정상입니다.

---

## 3단계 — 첫 관리자(서기) 계정 만들기 (약 30초)

1. Supabase 왼쪽 메뉴 **Authentication** → **Users** → **Add user** → **Create new user**
2. 서기로 쓸 **이메일**과 **비밀번호**를 입력합니다. (예: `admin@example.com` / 본인만 아는 비밀번호)
3. **Auto Confirm User** 를 반드시 켜고 **Create user** 클릭

> 이 계정이 앞으로 앱의 **관리자(서기) 모드**에 로그인할 계정입니다.
> 앱에는 하드코딩된 비밀번호나 백도어가 없으므로, 이 과정 없이는 아무도 관리자 권한을 가질 수 없습니다.

---

## 4단계 — 첫 관리자를 서기로 지정하는 SQL 한 벌 (약 30초)

**SQL Editor** → **New query** 에서 아래를 붙여넣고, `'서기이름'` 과 `'admin@example.com'` 을 실제 값으로 바꾼 뒤 **Run** 합니다.
(처음에는 `staff` 명단이 비어 있으므로 **insert** 문을 사용합니다.)

```sql
insert into public.staff (name, role, user_id)
values ('서기이름', 'admin', (select id from auth.users where email = 'admin@example.com'));
```

예를 들어 이름이 `김시온`, 이메일이 `sion@example.com` 이라면:

```sql
insert into public.staff (name, role, user_id)
values ('김시온', 'admin', (select id from auth.users where email = 'sion@example.com'));
```

> 이미 명단에 등록되어 있는 사람을 나중에 서기로 승격할 때는:
>
> ```sql
> update public.staff
> set role = 'admin',
>     user_id = (select id from auth.users where email = 'admin@example.com')
> where name = '서기이름';
> ```

---

## 5단계 — 환경변수 연결하고 다시 배포 (약 1분)

1. Supabase 왼쪽 아래 **Project Settings (⚙)** → **API** (또는 **API Keys**) 로 이동해 두 값을 복사합니다.
   - **Project URL** 예: `https://abcdefghijkl.supabase.co`
   - **anon public** 키 (또는 **Publishable** 키) — *`service_role` 키는 절대 사용하지 마세요!*
2. GitHub 저장소 → **Settings** → **Secrets and variables** → **Actions** → **New repository secret** 로 두 개를 추가합니다.
   - Name: `VITE_SUPABASE_URL` / Secret: Project URL
   - Name: `VITE_SUPABASE_ANON_KEY` / Secret: anon public 키
3. GitHub 저장소 → **Actions** 탭에서 자동 배포 workflow가 아직 안 보이면, 먼저 한 번만 추가합니다.
   - **Actions → set up a workflow yourself** → 파일 이름을 `.github/workflows/deploy.yml` 로 두고 저장소의 [`docs/github-pages-workflow.yml`](https://github.com/chltldhs01/geumsan-kids/blob/main/docs/github-pages-workflow.yml) 내용을 그대로 붙여넣기 → **Commit changes**
   - 저장소 **Settings → Actions → General → Workflow permissions** 를 `Read and write permissions` 로 설정
4. **Actions → Deploy to GitHub Pages → Run workflow** (또는 `main` 에 푸시) → 1~2분 뒤 초록 체크!
5. 앱을 엽니다: https://chltldhs01.github.io/geumsan-kids/

> workflow는 테스트 → 빌드(Secrets 주입) → `gh-pages` 브랜치 게시를 수행하고, GitHub Pages 가 그 브랜치를 서빙합니다.
> workflow를 추가하기 전에도 라이브 주소는 열려 있습니다(연결 대기 모드).

> 이제 상단의 노란 배너(“실시간 동기화 연결 대기 중…”)가 사라지고 **로그인 화면**이 나옵니다.

---

## 6단계 — 로그인해서 명단 채우기

1. 사이트 → **관리자** 탭 → 3단계에서 만든 **서기 이메일·비밀번호**로 로그인
2. **학생 관리 → 학생 추가**: 사진(촬영/앨범) + 이름 + 반 + 메모 → 저장
   - 사진은 자동으로 512px 정사각형 WebP/JPEG로 압축되어 비공개 저장소에 올라갑니다.
3. **교사·스텝 관리 → 스텝 추가**:
   - 교사 14명(7반 × 2명), 전도사·부장·스텝 8명 → 정원 게이지가 채워집니다.
   - 교사는 **담당 반**을 고르세요. 같은 반에 이미 2명이면 안내 문구가 뜹니다.
4. **관리자 지정 안내** 탭에서 관리자 추가·변경 SQL을 복사할 수 있습니다.

### 교사가 출석 체크하게 하려면 (계정 연결)

교사도 **자기 이메일 계정**으로 로그인해야 출석부에 들어갈 수 있습니다.

1. Supabase **Authentication → Users → Add user** 에서 그 교사의 이메일·비밀번호로 계정을 만듭니다. (Auto Confirm User 켜기)
2. 앱 → **관리자 → 교사·스텝 관리** → 그 교사의 **수정** → **‘연결 SQL 복사’** 클릭
3. Supabase **SQL Editor** 에서 복사한 SQL의 `'admin@example.com'` 부분을 그 교사 이메일로 바꿔 실행
4. 그 교사가 폰에서 사이트를 열고 **이메일·비밀번호로 로그인** → 바로 출석 체크 가능
   (관리자 탭은 읽기 전용 명단만 보입니다.)

---

## 자주 막히는 곳

| 증상 | 원인 / 해결 |
| --- | --- |
| 상단에 “실시간 동기화 연결 대기 중” 이 계속 보임 | GitHub Secrets 두 개가 비었거나 Actions 재배포 전입니다. 5단계 확인 → Actions → Run workflow |
| 로그인 후 “등록된 스텝 계정이 아닙니다” | 그 이메일 계정이 `staff.user_id` 에 연결되지 않았습니다. 4단계(또는 교사 연결 SQL) 실행 |
| “관리자(서기) 권한이 필요합니다” | 계정은 연결됐지만 `role` 이 `admin` 이 아닙니다. 4단계 SQL로 승격 |
| “Supabase 스키마가 아직 준비되지 않았습니다” | 2단계 `schema.sql` 을 아직 실행하지 않았습니다. SQL Editor에서 다시 실행 |
| 사진 업로드가 안 됨 | `avatars` 버킷·정책이 없거나 관리자 계정이 아닙니다. `schema.sql` 재실행(SQL Editor에 붙여넣고 Run) |
| 이메일·비밀번호가 맞는데 로그인이 안 됨 | Authentication → Users에서 **Auto Confirm** 되었는지 확인(이메일 인증 필요 상태면 로그인 불가) |
| 명단이 안 보임 | 로그인 계정이 활성 스텝인지(`show is_active`), `staff.user_id` 가 정확한지 확인 |
| 엑셀에서 한글이 깨짐 | 앱의 CSV 다운로드는 UTF-8 BOM이 포함되어 있어 그대로 열면 됩니다 |
| 폰에서 앱처럼 쓰고 싶어요 | iPhone: Safari 공유 → **홈 화면에 추가** / Android: Chrome 메뉴 → **앱 설치** |

## 자주 묻는 보안 질문

- **anon key를 GitHub에 넣어도 되나요?** — 네, anon(public) 키는 공개용입니다. 모든 테이블이 RLS로 보호되어 로그인한 등록 스텝만 데이터에 접근할 수 있습니다.
- **service_role 키는요?** — 절대 안 됩니다. RLS를 무시하는 관리자 키이므로 GitHub Secrets에도 저장하지 마세요.
- **앱에 비밀번호가 들어 있나요?** — 없습니다. 로그인은 전적으로 Supabase Auth가 처리하고, 관리자 권한은 DB의 `staff.role = 'admin'` 으로만 결정됩니다.
- **저장소에 아이들 이름이 보이나요?** — 아니요. 저장소·시드·코드에는 개인정보가 0건입니다. 명단과 사진은 Supabase에만 있습니다.
- **백업은?** — Supabase Dashboard → Database → Backups (무료 플랜은 자동 백업이 제한적이므로, 출석부 탭의 **월별 CSV 다운로드**로 꼭 한 번씩 저장해 두세요).
