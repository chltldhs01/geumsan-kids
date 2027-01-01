import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { RAINBOW_CLASSES } from '../src/lib/rainbow';

interface GasRuntime {
  gas: {
    initSheets: () => string;
    setAdminPin: (pin: string) => string;
    clearAdminPin: () => string;
    doGet: () => unknown;
    doPost: (e: { postData: { contents: string } }) => unknown;
  };
  callAction: (action: string, payload?: Record<string, unknown>) => any;
  postRaw: (bodyText: string) => any;
  doGet: () => any;
  properties: Map<string, string>;
  cache: Map<string, { value: string; expiresAt: number }>;
  context: any;
  sheetRows: (name: string) => any[][] | null;
}

type RuntimeFactory = (codePath: string) => GasRuntime;

const codePath = resolve(__dirname, '../google-apps-script/Code.gs');
const codeSource = readFileSync(codePath, 'utf8');

let createGasBackend: RuntimeFactory;

beforeAll(async () => {
  const runtimeUrl = new URL('../scripts/gas-mock-runtime.mjs', import.meta.url).href;
  const mod = (await import(/* @vite-ignore */ runtimeUrl)) as { createGasBackend: RuntimeFactory };
  createGasBackend = mod.createGasBackend;
});

const RED_CLASS_ID = '00000000-0000-4000-8000-000000000001';
const BLUE_CLASS_ID = '00000000-0000-4000-8000-000000000005';

function freshInit(): GasRuntime {
  const backend = createGasBackend(codePath);
  backend.gas.initSheets();
  return backend;
}

function loginAdmin(backend: GasRuntime, pin = '482913'): string {
  if (backend.callAction('auth.status').data.pinConfigured === false) {
    const set = backend.callAction('auth.setPin', { newPin: pin });
    expect(set.ok).toBe(true);
    return set.data.token as string;
  }
  const res = backend.callAction('auth.login', { pin });
  expect(res.ok).toBe(true);
  return res.data.token as string;
}

describe('Code.gs 정적 안전 점검', () => {
  it('doPost 는 text/plain JSON 본문을 JSON.parse(e.postData.contents) 로 처리한다', () => {
    expect(codeSource).toMatch(/function\s+doPost\s*\(\s*e\s*\)/);
    expect(codeSource).toMatch(/JSON\.parse\(\s*e\.postData\.contents\s*\)/);
  });

  it('관리자 PIN 은 평문/하드코딩 없이 ScriptProperties + SHA-256 해시로만 다룬다', () => {
    expect(codeSource).toMatch(/PropertiesService\.getScriptProperties\(\)/);
    expect(codeSource).toMatch(/Utilities\.computeDigest\(\s*Utilities\.DigestAlgorithm\.SHA_256/);
    expect(codeSource).toMatch(/ADMIN_PIN_HASH/);
    // 기본 PIN 같은 하드코딩 상수 없음
    expect(codeSource).not.toMatch(/DEFAULT_PIN|DEFAULT_ADMIN|ADMIN_PASSWORD|MASTER_PIN|BACKDOOR/i);
    // PIN 비교는 해시 비교(verifyPin_)로만
    expect(codeSource).toMatch(/function\s+verifyPin_/);
  });

  it('토큰은 CacheService 6시간(21600초) 유효', () => {
    expect(codeSource).toMatch(/TOKEN_TTL_SECONDS\s*=\s*6\s*\*\s*60\s*\*\s*60/);
    expect(codeSource).toMatch(/CacheService\.getScriptCache\(\)\.put\(/);
  });

  it('사진 폴더 이름과 시트 4개 탭 이름이 요구사항과 일치한다', () => {
    expect(codeSource).toContain("PHOTO_FOLDER_NAME = '금산제일교회 아동부 사진'");
    for (const name of ['classes', 'staff', 'students', 'attendance']) {
      expect(codeSource).toContain(`'${name}'`);
    }
    for (const action of [
      'bootstrap',
      'sync',
      'attendance.set',
      'auth.login',
      'auth.setPin',
      'students.create',
      'students.update',
      'students.delete',
      'staff.create',
      'staff.update',
      'staff.delete',
      'photo.upload',
      'photo.get',
    ]) {
      expect(codeSource).toContain(`'${action}'`);
    }
  });
});

describe('initSheets — 시트 4개 + 무지개 7반만 시드', () => {
  it('앱 상수와 1:1 인 무지개 7반만 만들고 staff/students/attendance 는 빈 상태', () => {
    const backend = createGasBackend(codePath);
    expect(backend.callAction('bootstrap').error.code).toBe('not_initialized');

    const message = backend.gas.initSheets();
    expect(message).toContain('initSheets 완료');

    expect(backend.sheetRows('classes')?.[0]).toEqual([
      'id',
      'slug',
      'name',
      'color_hex',
      'sort_order',
      'target_size',
    ]);
    expect(backend.sheetRows('staff')?.length).toBe(1); // 헤더만
    expect(backend.sheetRows('students')?.length).toBe(1);
    expect(backend.sheetRows('attendance')?.length).toBe(1);

    const snap = backend.callAction('bootstrap', { from: '2027-01-01', to: '2027-01-31' });
    expect(snap.ok).toBe(true);
    expect(snap.data.pinConfigured).toBe(false);
    expect(typeof snap.data.version).toBe('string');
    expect(snap.data.classes).toHaveLength(7);
    snap.data.classes.forEach((cls: any, i: number) => {
      const def = RAINBOW_CLASSES[i];
      expect(cls).toEqual({
        id: `00000000-0000-4000-8000-00000000000${i + 1}`,
        slug: def.slug,
        name: def.name,
        color_hex: def.colorHex,
        sort_order: def.sortOrder,
        target_size: 8,
      });
    });
    expect(snap.data.staff).toEqual([]);
    expect(snap.data.students).toEqual([]);
    expect(snap.data.attendance).toEqual([]);
  });

  it('여러 번 실행해도 안전(중복 시드 없음)', () => {
    const backend = createGasBackend(codePath);
    backend.gas.initSheets();
    backend.gas.initSheets();
    const snap = backend.callAction('bootstrap', {});
    expect(snap.data.classes).toHaveLength(7);
    expect(backend.sheetRows('classes')?.length).toBe(8);
  });
});

describe('관리자 PIN · 토큰', () => {
  it('PIN 미설정 상태에서는 로그인할 수 없고, 최초 설정 시 해시로만 저장된다', () => {
    const backend = freshInit();
    expect(backend.callAction('auth.login', { pin: '4829' }).error.code).toBe('pin_not_set');

    const res = backend.callAction('auth.setPin', { newPin: '482913' });
    expect(res.ok).toBe(true);
    expect(res.data.token.length).toBeGreaterThanOrEqual(32);
    expect(res.data.ttlSeconds).toBe(21600);
    const ttlMs = Date.parse(res.data.expiresAt) - Date.now();
    expect(ttlMs).toBeGreaterThan(21600 * 1000 - 5000);
    expect(ttlMs).toBeLessThanOrEqual(21600 * 1000 + 1000);

    const props = Object.fromEntries(backend.properties.entries());
    expect(props.ADMIN_PIN_HASH).toMatch(/^[0-9a-f]{64}$/i);
    expect(props.ADMIN_PIN_HASH).not.toBe(createHash('sha256').update('482913').digest('hex'));
    expect(props.ADMIN_PIN_SALT.length).toBeGreaterThanOrEqual(32);
    for (const value of Object.values(props)) {
      expect(value).not.toBe('482913');
    }
    expect(backend.callAction('auth.status').data.pinConfigured).toBe(true);
  });

  it('로그인 성공 → 토큰 검증 → 로그아웃 무효화, 잘못된 PIN 은 거부', () => {
    const backend = freshInit();
    backend.gas.setAdminPin('482913');

    expect(backend.callAction('auth.login', { pin: '0000' }).error.code).toBe('invalid_pin');
    const login = backend.callAction('auth.login', { pin: '482913' });
    expect(login.ok).toBe(true);
    const token = login.data.token;

    expect(backend.callAction('auth.check', { token }).data).toMatchObject({ valid: true, pinConfigured: true });
    expect(backend.callAction('auth.logout', { token }).ok).toBe(true);
    expect(backend.callAction('auth.check', { token }).data.valid).toBe(false);
  });

  it('토큰 캐시 TTL 은 21600초(6시간)', () => {
    const backend = freshInit();
    backend.gas.setAdminPin('1234');
    backend.callAction('auth.login', { pin: '1234' });
    const entries = [...backend.cache.values()];
    expect(entries).toHaveLength(1);
    const ttl = entries[0].expiresAt - Date.now();
    expect(ttl).toBeGreaterThan(21600 * 1000 - 5000);
    expect(ttl).toBeLessThanOrEqual(21600 * 1000 + 1000);
  });

  it('PIN 변경은 기존 PIN 이 필수이고, 변경하면 이전 토큰은 모두 무효화된다', () => {
    const backend = freshInit();
    const oldToken = loginAdmin(backend);

    expect(backend.callAction('auth.setPin', { newPin: '9999' }).error.code).toBe('invalid_pin');
    expect(backend.callAction('auth.setPin', { newPin: '9999', currentPin: '1111' }).error.code).toBe('invalid_pin');

    const changed = backend.callAction('auth.setPin', { newPin: '9999', currentPin: '482913' });
    expect(changed.ok).toBe(true);
    const newToken = changed.data.token;
    expect(newToken).not.toBe(oldToken);

    expect(backend.callAction('auth.check', { token: oldToken }).data.valid).toBe(false);
    expect(backend.callAction('auth.check', { token: newToken }).data.valid).toBe(true);
    expect(backend.callAction('auth.login', { pin: '482913' }).error.code).toBe('invalid_pin');
    expect(backend.callAction('auth.login', { pin: '9999' }).ok).toBe(true);
  });

  it('PIN 형식: 숫자 4~12자리만 허용', () => {
    const backend = freshInit();
    for (const bad of ['123', '1234567890123', 'abcd', '12 34a']) {
      expect(backend.callAction('auth.setPin', { newPin: bad }).error.code).toBe('bad_request');
    }
    expect(backend.callAction('auth.setPin', { newPin: '1234' }).ok).toBe(true);
  });

  it('반복 실패는 잠시 잠근다 (무차별 대입 방지)', () => {
    const backend = freshInit();
    backend.gas.setAdminPin('1234');
    for (let i = 0; i < 8; i += 1) {
      expect(backend.callAction('auth.login', { pin: '0000' }).error.code).toBe('invalid_pin');
    }
    const blocked = backend.callAction('auth.login', { pin: '1234' });
    expect(blocked.ok).toBe(false);
    expect(blocked.error.code).toBe('too_many_attempts');
  });

  it('편집기 도우미 setAdminPin / clearAdminPin', () => {
    const backend = freshInit();
    expect(() => backend.gas.setAdminPin('12')).toThrow();
    expect(backend.gas.setAdminPin('24680')).toContain('설정');
    const token = loginAdmin(backend, '24680');
    expect(backend.callAction('auth.check', { token }).data.valid).toBe(true);
    expect(backend.gas.clearAdminPin()).toContain('초기화');
    expect(backend.callAction('auth.status').data.pinConfigured).toBe(false);
    expect(backend.callAction('auth.check', { token }).data.valid).toBe(false);
  });
});

describe('출석 체크 — 로그인 없이 가능, 저장/수정/삭제', () => {
  it('학생이 있으면 토큰 없이 출석/지각/해제가 되고 시트에 1행만 유지된다', () => {
    const backend = freshInit();
    const token = loginAdmin(backend);
    const created = backend.callAction('students.create', {
      token,
      payload: { name: '학생가', class_id: RED_CLASS_ID, memo: '테스트', photo_path: null },
    });
    expect(created.ok).toBe(true);
    const studentId = created.data.row.id;

    // 토큰 없이 출석 체크
    const present = backend.callAction('attendance.set', {
      date: '2027-01-03',
      studentId,
      status: 'present',
    });
    expect(present.ok).toBe(true);
    expect(present.data.row).toMatchObject({
      attendance_date: '2027-01-03',
      student_id: studentId,
      status: 'present',
    });
    const rowId = present.data.row.id;

    // 같은 날 같은 학생 → 새 행이 아니라 수정
    const late = backend.callAction('attendance.set', {
      date: '2027-01-03',
      studentId,
      status: 'late',
    });
    expect(late.data.row.id).toBe(rowId);
    expect(late.data.row.status).toBe('late');
    expect(backend.sheetRows('attendance')?.length).toBe(2); // 헤더 + 1행

    // 날짜 범위 필터 (bootstrap)
    const inJan = backend.callAction('bootstrap', { from: '2027-01-01', to: '2027-01-31' });
    expect(inJan.data.attendance).toHaveLength(1);
    expect(inJan.data.attendance[0].status).toBe('late');
    const inFeb = backend.callAction('bootstrap', { from: '2027-02-01', to: '2027-02-28' });
    expect(inFeb.data.attendance).toHaveLength(0);

    // 해제 (status: null) → 행 삭제
    const cleared = backend.callAction('attendance.set', {
      date: '2027-01-03',
      studentId,
      status: null,
    });
    expect(cleared.ok).toBe(true);
    expect(cleared.data.row).toBeNull();
    expect(cleared.data.removed).toBe(true);
    expect(backend.sheetRows('attendance')?.length).toBe(1);
  });

  it('잘못된 날짜·상태·없는 학생은 거부한다', () => {
    const backend = freshInit();
    const token = loginAdmin(backend);
    const studentId = backend.callAction('students.create', {
      token,
      payload: { name: '학생나', class_id: RED_CLASS_ID, memo: null, photo_path: null },
    }).data.row.id;

    expect(
      backend.callAction('attendance.set', { date: '2027-1-3', studentId, status: 'present' }).error.code,
    ).toBe('bad_request');
    expect(
      backend.callAction('attendance.set', { date: '2027-01-03', studentId, status: 'excused' }).error.code,
    ).toBe('bad_request');
    expect(
      backend.callAction('attendance.set', { date: '2027-01-03', studentId: 'no-such', status: 'present' }).error
        .code,
    ).toBe('not_found');
    expect(
      backend.callAction('attendance.set', { date: '2027-01-03', studentId: '', status: 'present' }).error.code,
    ).toBe('bad_request');
  });
});

describe('bootstrap / sync — 가벼운 폴링', () => {
  it('버전이 같으면 unchanged:true 로 아주 작은 응답만 돌려준다', () => {
    const backend = freshInit();
    const first = backend.callAction('bootstrap', { from: '2027-01-01', to: '2027-01-31' });
    const version = first.data.version;

    const unchanged = backend.callAction('sync', {
      from: '2027-01-01',
      to: '2027-01-31',
      sinceVersion: version,
    });
    expect(unchanged.ok).toBe(true);
    expect(unchanged.data.unchanged).toBe(true);
    expect(unchanged.data.version).toBe(version);
    expect(unchanged.data.classes).toBeUndefined();
    expect(unchanged.data.students).toBeUndefined();
    expect(unchanged.data.pinConfigured).toBe(false);

    // 데이터가 바뀌면 버전이 바뀌고 전체 스냅샷이 온다
    const token = loginAdmin(backend);
    backend.callAction('students.create', {
      token,
      payload: { name: '학생다', class_id: BLUE_CLASS_ID, memo: null, photo_path: null },
    });
    const changed = backend.callAction('sync', {
      from: '2027-01-01',
      to: '2027-01-31',
      sinceVersion: version,
    });
    expect(changed.data.unchanged).toBe(false);
    expect(changed.data.version).not.toBe(version);
    expect(changed.data.students).toHaveLength(1);
    expect(changed.data.classes).toHaveLength(7);
  });
});

describe('권한 분리 — 명단·사진 변경은 관리자 토큰 필수', () => {
  it('토큰 없이/가짜 토큰으로 학생·교사 생성·수정·삭제 불가', () => {
    const backend = freshInit();
    const fakeToken = 'f'.repeat(64);
    for (const token of [undefined, '', 'short', fakeToken]) {
      const create = backend.callAction('students.create', {
        ...(token !== undefined ? { token } : {}),
        payload: { name: '몰래', class_id: RED_CLASS_ID, memo: null, photo_path: null },
      });
      expect(create.ok).toBe(false);
      expect(create.error.code).toBe('unauthorized');

      const staff = backend.callAction('staff.create', {
        ...(token !== undefined ? { token } : {}),
        payload: { name: '몰래', role: 'teacher', class_id: RED_CLASS_ID, photo_path: null, phone_note: null },
      });
      expect(staff.error.code).toBe('unauthorized');
    }
    expect(backend.sheetRows('students')?.length).toBe(1);
    expect(backend.sheetRows('staff')?.length).toBe(1);
  });

  it('로그아웃된 토큰으로는 변경할 수 없다', () => {
    const backend = freshInit();
    const token = loginAdmin(backend);
    backend.callAction('auth.logout', { token });
    const res = backend.callAction('students.create', {
      token,
      payload: { name: '학생라', class_id: RED_CLASS_ID, memo: null, photo_path: null },
    });
    expect(res.error.code).toBe('unauthorized');
  });
});

describe('학생 CRUD (관리자 토큰)', () => {
  it('생성 · 수정 · 비활성 · 삭제(출석 기록·사진 정리 포함)', () => {
    const backend = freshInit();
    const token = loginAdmin(backend);

    // 사진 먼저 업로드
    const photoBytes = Buffer.from('RIFF-fake-webp-bytes');
    const upload = backend.callAction('photo.upload', {
      token,
      folder: 'students',
      contentType: 'image/webp',
      dataBase64: photoBytes.toString('base64'),
    });
    expect(upload.ok).toBe(true);
    const fileId = upload.data.fileId;

    const created = backend.callAction('students.create', {
      token,
      payload: { name: '학생마', class_id: RED_CLASS_ID, memo: '형제 있음', photo_path: fileId },
    });
    expect(created.ok).toBe(true);
    const row = created.data.row;
    expect(row).toMatchObject({
      name: '학생마',
      class_id: RED_CLASS_ID,
      memo: '형제 있음',
      photo_path: fileId,
      is_active: true,
    });
    expect(row.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    // 이름·반·메모·비활성 수정
    const updated = backend.callAction('students.update', {
      token,
      id: row.id,
      patch: { name: '학생마2', class_id: BLUE_CLASS_ID, memo: null, is_active: false },
    });
    expect(updated.ok).toBe(true);
    expect(updated.data.row).toMatchObject({
      id: row.id,
      name: '학생마2',
      class_id: BLUE_CLASS_ID,
      memo: null,
      is_active: false,
      photo_path: fileId,
    });

    // 출석 기록을 만들고 삭제 → 학생·출석·사진 모두 정리
    backend.callAction('attendance.set', { date: '2027-01-03', studentId: row.id, status: 'present' });
    expect(backend.sheetRows('attendance')?.length).toBe(2);

    const deleted = backend.callAction('students.delete', { token, id: row.id });
    expect(deleted.ok).toBe(true);
    expect(backend.sheetRows('students')?.length).toBe(1);
    expect(backend.sheetRows('attendance')?.length).toBe(1);
    // 학생과 함께 사진도 휴지통으로 정리된다
    const fileAfterDelete = backend.context.DriveApp.getFileById(fileId);
    expect(fileAfterDelete.trashed).toBe(true);
    const snap = backend.callAction('bootstrap', {});
    expect(snap.data.students).toEqual([]);
    expect(deleted.data.deleted).toBe(true);

    // 없는 학생 삭제/수정
    expect(backend.callAction('students.delete', { token, id: row.id }).error.code).toBe('not_found');
    expect(backend.callAction('students.update', { token, id: row.id, patch: { name: 'x' } }).error.code).toBe(
      'not_found',
    );
  });

  it('이름 없음·없는 반은 거부한다', () => {
    const backend = freshInit();
    const token = loginAdmin(backend);
    expect(
      backend.callAction('students.create', {
        token,
        payload: { name: '   ', class_id: RED_CLASS_ID, memo: null, photo_path: null },
      }).error.code,
    ).toBe('bad_request');
    expect(
      backend.callAction('students.create', {
        token,
        payload: { name: '학생바', class_id: 'no-such-class', memo: null, photo_path: null },
      }).error.code,
    ).toBe('bad_request');
  });
});

describe('교사·스텝 CRUD (관리자 토큰)', () => {
  it('교사는 담당 반 필수, 교사가 아니면 담당 반은 항상 비운다', () => {
    const backend = freshInit();
    const token = loginAdmin(backend);

    const missingClass = backend.callAction('staff.create', {
      token,
      payload: { name: '교사가', role: 'teacher', class_id: '', photo_path: null, phone_note: null },
    });
    expect(missingClass.error.code).toBe('bad_request');

    const teacher = backend.callAction('staff.create', {
      token,
      payload: { name: '교사가', role: 'teacher', class_id: RED_CLASS_ID, photo_path: null, phone_note: '010-0000' },
    });
    expect(teacher.ok).toBe(true);
    expect(teacher.data.row).toMatchObject({
      name: '교사가',
      role: 'teacher',
      class_id: RED_CLASS_ID,
      is_active: true,
      user_id: null,
      phone_note: '010-0000',
    });

    const pastor = backend.callAction('staff.create', {
      token,
      payload: { name: '전도사님', role: 'pastor', class_id: RED_CLASS_ID, photo_path: null, phone_note: null },
    });
    expect(pastor.data.row.role).toBe('pastor');
    expect(pastor.data.row.class_id).toBeNull();

    // 역할 변경: 교사 → 부장 이면 담당 반 비워짐
    const demoted = backend.callAction('staff.update', {
      token,
      id: teacher.data.row.id,
      patch: { role: 'director' },
    });
    expect(demoted.data.row.role).toBe('director');
    expect(demoted.data.row.class_id).toBeNull();

    // 다시 교사로 바꾸려면 반이 필요
    const backToTeacher = backend.callAction('staff.update', {
      token,
      id: teacher.data.row.id,
      patch: { role: 'teacher' },
    });
    expect(backToTeacher.error.code).toBe('bad_request');
    const backWithClass = backend.callAction('staff.update', {
      token,
      id: teacher.data.row.id,
      patch: { role: 'teacher', class_id: BLUE_CLASS_ID },
    });
    expect(backWithClass.data.row.class_id).toBe(BLUE_CLASS_ID);

    // 삭제
    expect(backend.callAction('staff.delete', { token, id: teacher.data.row.id }).ok).toBe(true);
    expect(backend.callAction('staff.delete', { token, id: teacher.data.row.id }).error.code).toBe('not_found');
    const snap = backend.callAction('bootstrap', {});
    expect(snap.data.staff).toHaveLength(1);
    expect(snap.data.staff[0].name).toBe('전도사님');
  });
});

describe('사진 — Drive 폴더 저장 · thumbnail · base64 폴백', () => {
  it('업로드는 관리자 토큰이 필요하고, 링크 공유 설정과 함께 Drive 폴더에 저장된다', () => {
    const backend = freshInit();
    const token = loginAdmin(backend);
    const bytes = Buffer.from('fake-image-bytes-12345');
    const base64 = bytes.toString('base64');

    expect(
      backend.callAction('photo.upload', { folder: 'students', contentType: 'image/webp', dataBase64: base64 }).error
        .code,
    ).toBe('unauthorized');
    expect(
      backend.callAction('photo.upload', {
        token,
        folder: 'students',
        contentType: 'text/html',
        dataBase64: base64,
      }).error.code,
    ).toBe('bad_request');
    expect(
      backend.callAction('photo.upload', { token, folder: 'other', contentType: 'image/webp', dataBase64: base64 })
        .error.code,
    ).toBe('bad_request');

    const uploaded = backend.callAction('photo.upload', {
      token,
      folder: 'staff',
      contentType: 'image/webp',
      dataBase64: base64,
    });
    expect(uploaded.ok).toBe(true);
    const { fileId, url } = uploaded.data;
    expect(fileId).toMatch(/^[A-Za-z0-9_-]{10,128}$/);
    expect(url).toBe(`https://drive.google.com/thumbnail?id=${fileId}&sz=w512`);

    // 실제 폴더/파일 상태 확인
    const folderIter = backend.context.DriveApp.getFoldersByName('금산제일교회 아동부 사진');
    expect(folderIter.hasNext()).toBe(true);
    const savedFolder = folderIter.next();
    expect(savedFolder.getName()).toBe('금산제일교회 아동부 사진');
    const file = backend.context.DriveApp.getFileById(fileId);
    expect(file.sharing).toEqual({ access: 'ANYONE_WITH_LINK', permission: 'VIEW' });
    expect(file.getName()).toMatch(/^staff-.*\.webp$/);
  });

  it('photo.get 은 폴더 안의 사진만 data URL 로 돌려주고, 토큰 없이 조회된다', () => {
    const backend = freshInit();
    const token = loginAdmin(backend);
    const bytes = Buffer.from('fallback-bytes');
    const uploaded = backend.callAction('photo.upload', {
      token,
      folder: 'students',
      contentType: 'image/jpeg',
      dataBase64: `data:image/jpeg;base64,${bytes.toString('base64')}`,
    });
    const fileId = uploaded.data.fileId;

    const got = backend.callAction('photo.get', { id: fileId });
    expect(got.ok).toBe(true);
    expect(got.data.dataUrl).toBe(`data:image/jpeg;base64,${bytes.toString('base64')}`);

    // 존재하지 않는 ID / 폴더 밖 파일은 not_found
    expect(backend.callAction('photo.get', { id: 'nonexistent-file-id-000' }).error.code).toBe('not_found');
    const otherFolder = backend.context.DriveApp.createFolder('다른 폴더');
    const otherFile = otherFolder.createFile(backend.context.Utilities.newBlob([1, 2, 3], 'image/png', 'x.png'));
    expect(backend.callAction('photo.get', { id: otherFile.getId() }).error.code).toBe('not_found');

    // 삭제는 토큰 필요
    expect(backend.callAction('photo.delete', { fileId }).error.code).toBe('unauthorized');
    expect(backend.callAction('photo.delete', { token, fileId }).data.deleted).toBe(true);
    expect(backend.callAction('photo.delete', { token, fileId }).data.deleted).toBe(false);
  });
});

describe('HTTP 진입점 · 오류 처리', () => {
  it('doGet 은 서비스 상태 JSON 을 돌려준다', () => {
    const backend = freshInit();
    const res = backend.doGet();
    expect(res.ok).toBe(true);
    expect(res.data.service).toBe('geumsan-kids-sheets');
  });

  it('잘못된 JSON · 알 수 없는 action 은 오류 봉투로 응답한다', () => {
    const backend = freshInit();
    expect(backend.postRaw('{not json').error.code).toBe('bad_request');
    expect(backend.postRaw('').error.code).toBe('bad_request');
    expect(backend.postRaw('[]').error.code).toBe('bad_request');
    expect(backend.callAction('no.such.action').error.code).toBe('unknown_action');
  });

  it('응답은 항상 ok/data 또는 ok/error 봉투 형식이다', () => {
    const backend = freshInit();
    const ok = backend.callAction('bootstrap', {});
    expect(ok.ok).toBe(true);
    expect(ok).toHaveProperty('data');
    const err = backend.callAction('attendance.set', { date: 'bad', studentId: 'x', status: 'present' });
    expect(err.ok).toBe(false);
    expect(err.error).toHaveProperty('code');
    expect(err.error).toHaveProperty('message');
  });
});
