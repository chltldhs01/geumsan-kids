/**
 * 금산제일교회 아동부 출석관리 — Google Sheets + Apps Script 백엔드 (단일 파일)
 * ============================================================================
 * 이 파일 하나만 구글 시트의 [확장 프로그램 > Apps Script] 편집기에 붙여넣고
 * 아래 순서로 실행하면 됩니다. (자세한 내용은 저장소의 GOOGLE_SHEETS_SETUP.md)
 *
 *   1) initSheets()          — 시트 4개(classes · staff · students · attendance)를 만들고
 *                              무지개 7반(classes 7행)만 시드합니다. staff/students/attendance 는 빈 상태!
 *   2) setAdminPin('1234')   — 관리자(서기) PIN 을 SHA-256(솔트 포함) 해시로 ScriptProperties 에만 저장.
 *                              앱의 관리자 탭에서 최초 1회 직접 설정할 수도 있습니다.
 *   3) 배포 > 새 배포 > 웹 앱 — 실행: 나, 액세스: 모든 사용자 → 받은 /exec URL 을
 *                              앱 빌드 환경변수 VITE_SHEETS_API_URL 에 넣습니다.
 *
 * 통신 규칙(중요)
 *  - 프런트엔드(GitHub Pages)는 CORS preflight 를 피하기 위해
 *    POST + Content-Type: text/plain;charset=utf-8 + JSON 문자열 본문으로 요청합니다.
 *  - doPost(e) 는 e.postData.contents 를 JSON.parse 하여 { action, ... } 를 처리하고
 *    항상 { ok: true, data } 또는 { ok: false, error: { code, message } } JSON 으로 응답합니다.
 *
 * 권한 분리
 *  - 출석 조회(bootstrap/sync) · 출석 체크(attendance.set) 는 선생님 공유 링크로 누구나(로그인 없음).
 *  - 학생/교사/스텝 추가·수정·삭제, 사진 업로드/삭제는 auth.login / auth.setPin 으로 발급받은
 *    adminToken(CacheService, 6시간) 이 검증될 때만 허용합니다.
 *  - 관리자 PIN 은 평문으로 어디에도 저장하지 않습니다(솔트 + SHA-256 해시만 ScriptProperties).
 *  - 학생·교사·스텝·출석 데이터는 이 스프레드시트에만 있으며 저장소(코드)에는 절대 들어가지 않습니다.
 */

const CODE_VERSION = '1.0.0';

const SHEET_NAMES = ['classes', 'staff', 'students', 'attendance'];

const SHEET_HEADERS = {
  classes: ['id', 'slug', 'name', 'color_hex', 'sort_order', 'target_size'],
  staff: ['id', 'user_id', 'name', 'role', 'class_id', 'photo_path', 'phone_note', 'is_active', 'created_at'],
  students: ['id', 'name', 'class_id', 'photo_path', 'memo', 'is_active', 'created_at', 'updated_at'],
  attendance: ['id', 'attendance_date', 'student_id', 'status', 'note', 'checked_by', 'updated_at'],
};

/** 무지개 7반 — 앱의 src/lib/rainbow.ts · supabase/schema.sql 시드와 1:1로 같은 값 */
const RAINBOW_CLASSES = [
  { id: '00000000-0000-4000-8000-000000000001', slug: 'red', name: '빨강반', color_hex: '#DC5A54', sort_order: 1, target_size: 8 },
  { id: '00000000-0000-4000-8000-000000000002', slug: 'orange', name: '주황반', color_hex: '#E8893F', sort_order: 2, target_size: 8 },
  { id: '00000000-0000-4000-8000-000000000003', slug: 'yellow', name: '노랑반', color_hex: '#D9A526', sort_order: 3, target_size: 8 },
  { id: '00000000-0000-4000-8000-000000000004', slug: 'green', name: '초록반', color_hex: '#4E9E69', sort_order: 4, target_size: 8 },
  { id: '00000000-0000-4000-8000-000000000005', slug: 'blue', name: '파랑반', color_hex: '#3F7FC4', sort_order: 5, target_size: 8 },
  { id: '00000000-0000-4000-8000-000000000006', slug: 'indigo', name: '남색반', color_hex: '#46549E', sort_order: 6, target_size: 8 },
  { id: '00000000-0000-4000-8000-000000000007', slug: 'violet', name: '보라반', color_hex: '#7D5BB5', sort_order: 7, target_size: 8 },
];

const STAFF_ROLES = ['admin', 'teacher', 'pastor', 'director', 'staff'];
const ATTENDANCE_STATUSES = ['present', 'late', 'absent'];

const PHOTO_FOLDER_NAME = '금산제일교회 아동부 사진';
const PHOTO_THUMB_SIZE = 512;
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const ALLOWED_PHOTO_TYPES = ['image/webp', 'image/jpeg', 'image/png'];

const PIN_MIN_LENGTH = 4;
const PIN_MAX_LENGTH = 12;
const TOKEN_TTL_SECONDS = 6 * 60 * 60; // 6시간 (CacheService 최대 TTL)
const MAX_LOGIN_FAILURES = 8;
const LOGIN_LOCK_SECONDS = 10 * 60;

const PROP_KEYS = {
  SPREADSHEET_ID: 'SPREADSHEET_ID',
  PHOTO_FOLDER_ID: 'PHOTO_FOLDER_ID',
  PIN_HASH: 'ADMIN_PIN_HASH',
  PIN_SALT: 'ADMIN_PIN_SALT',
  TOKEN_EPOCH: 'ADMIN_TOKEN_EPOCH',
  DATA_VERSION: 'DATA_VERSION',
};

const LOGIN_FAIL_CACHE_KEY = 'geumsan_admin_login_fail';

// ============================================================================
// 1. 편집기에서 직접 실행하는 함수 (시트 준비 · PIN 설정)
// ============================================================================

/**
 * 시트 4개와 헤더를 만들고, classes 에 무지개 7반만 시드합니다.
 * staff · students · attendance 는 완전히 빈 상태로 둡니다(가짜 명단 0건).
 * 여러 번 실행해도 안전합니다(이미 있는 시트·데이터는 유지).
 */
function initSheets() {
  const ss = getSpreadsheet_();
  return withLock_(function () {
    SHEET_NAMES.forEach(function (name) {
      let sheet = ss.getSheetByName(name);
      if (!sheet) sheet = ss.insertSheet(name);
      const headers = SHEET_HEADERS[name];
      if (sheet.getLastRow() === 0) {
        // 날짜/시간 문자열이 시트에서 자동으로 Date 로 바뀌지 않도록 전체를 텍스트 서식으로 둡니다.
        sheet.getRange(1, 1, Math.max(sheet.getMaxRows(), 1), Math.max(sheet.getMaxColumns(), headers.length)).setNumberFormat('@');
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        sheet.setFrozenRows(1);
      }
    });

    const existingClasses = readTable_('classes').rows;
    let seeded = 0;
    if (existingClasses.length === 0) {
      RAINBOW_CLASSES.forEach(function (c) {
        appendObject_('classes', {
          id: c.id,
          slug: c.slug,
          name: c.name,
          color_hex: c.color_hex,
          sort_order: c.sort_order,
          target_size: c.target_size,
        });
        seeded += 1;
      });
    }
    if (seeded > 0) bumpVersion_();
    const message = 'initSheets 완료 — 시트 4개(classes·staff·students·attendance) 준비, 무지개 7반 ' + (seeded > 0 ? seeded + '행 시드' : '이미 있음(유지)');
    console.log(message);
    return message;
  });
}

/**
 * 편집기에서 관리자 PIN 을 설정/변경할 때 실행합니다.
 * 예) setAdminPin('482913')
 * PIN 은 숫자 4~12자리. 솔트 + SHA-256 해시만 ScriptProperties 에 저장됩니다.
 * 이미 PIN 이 있으면 이 함수는 확인 없이 덮어쓰므로(편집자 전용 복구 수단) 평소 변경은 앱의 관리자 탭에서 하세요.
 */
function setAdminPin(pin) {
  if (pin === undefined || pin === null || String(pin).trim() === '') {
    throw new Error('setAdminPin("1234") 처럼 PIN 값을 넣어 실행해 주세요. (숫자 4~12자리)');
  }
  const normalized = normalizePin_(pin);
  if (!isValidPinFormat_(normalized)) {
    throw new Error('PIN 은 숫자 4~12자리여야 합니다.');
  }
  withLock_(function () {
    storePinHash_(normalized);
  });
  return '관리자 PIN 이 설정되었습니다. (해시로만 저장됨)';
}

/**
 * PIN 을 잊었을 때 편집기에서만 실행하는 초기화 함수.
 * 모든 관리자 토큰도 함께 무효화됩니다. 이후 앱 관리자 탭에서 새 PIN 을 최초 설정하거나 setAdminPin() 을 실행하세요.
 */
function clearAdminPin() {
  const props = PropertiesService.getScriptProperties();
  props.deleteProperty(PROP_KEYS.PIN_HASH);
  props.deleteProperty(PROP_KEYS.PIN_SALT);
  bumpTokenEpoch_(props);
  return '관리자 PIN 이 초기화되었습니다. 앱 관리자 탭에서 새 PIN 을 설정할 수 있습니다.';
}

// ============================================================================
// 2. HTTP 진입점
// ============================================================================

function doGet() {
  return jsonOutput_({
    ok: true,
    data: {
      service: 'geumsan-kids-sheets',
      version: CODE_VERSION,
      message: '금산제일교회 아동부 출석관리 앱 전용 백엔드입니다. 앱에서 자동으로 연결됩니다.',
      time: new Date().toISOString(),
    },
  });
}

function doPost(e) {
  try {
    if (!e || !e.postData || typeof e.postData.contents !== 'string' || e.postData.contents === '') {
      throw apiError_('bad_request', '요청 본문이 비어 있습니다.');
    }
    let body;
    try {
      body = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      throw apiError_('bad_request', '요청 JSON 을 읽을 수 없습니다.');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw apiError_('bad_request', '요청 형식이 올바르지 않습니다.');
    }
    const action = typeof body.action === 'string' ? body.action : '';
    const data = routeRequest_(action, body);
    return jsonOutput_({ ok: true, data: data });
  } catch (err) {
    if (err && err.__apiError) {
      return jsonOutput_({ ok: false, error: { code: err.code, message: err.message } });
    }
    console.error('[geumsan-kids] unexpected error: ' + (err && err.stack ? err.stack : err));
    return jsonOutput_({
      ok: false,
      error: { code: 'server_error', message: '서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' },
    });
  }
}

function jsonOutput_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

function routeRequest_(action, body) {
  switch (action) {
    case 'bootstrap':
      return snapshot_(body, true);
    case 'sync':
      return snapshot_(body, false);

    case 'attendance.set':
      return setAttendanceHandler_(body);

    case 'auth.status':
      return { pinConfigured: isPinConfigured_() };
    case 'auth.login':
      return loginHandler_(body);
    case 'auth.setPin':
      return setPinHandler_(body);
    case 'auth.logout':
      return logoutHandler_(body);
    case 'auth.check':
      return {
        valid: isAdminTokenValid_(body.token),
        pinConfigured: isPinConfigured_(),
        ttlSeconds: TOKEN_TTL_SECONDS,
      };

    case 'students.create':
      return createStudentHandler_(body);
    case 'students.update':
      return updateStudentHandler_(body);
    case 'students.delete':
      return deleteStudentHandler_(body);

    case 'staff.create':
      return createStaffHandler_(body);
    case 'staff.update':
      return updateStaffHandler_(body);
    case 'staff.delete':
      return deleteStaffHandler_(body);

    case 'photo.upload':
      return uploadPhotoHandler_(body);
    case 'photo.delete':
      return deletePhotoHandler_(body);
    case 'photo.get':
      return getPhotoHandler_(body);

    default:
      throw apiError_('unknown_action', '알 수 없는 요청입니다. (' + action + ')');
  }
}

// ============================================================================
// 3. 읽기 — bootstrap / sync
// ============================================================================

function snapshot_(body, isBootstrap) {
  ensureSheetsReady_();
  const version = currentVersion_();
  if (!isBootstrap && body.sinceVersion && String(body.sinceVersion) === version) {
    return {
      unchanged: true,
      version: version,
      serverTime: new Date().toISOString(),
      pinConfigured: isPinConfigured_(),
    };
  }
  const from = typeof body.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.from) ? body.from : '';
  const to = typeof body.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.to) ? body.to : '';

  const classes = readTable_('classes').rows
    .map(classFromRaw_)
    .sort(function (a, b) {
      return a.sort_order - b.sort_order;
    });

  const staff = readTable_('staff').rows
    .map(staffFromRaw_)
    .sort(function (a, b) {
      return String(a.created_at).localeCompare(String(b.created_at));
    });

  const students = readTable_('students').rows
    .map(studentFromRaw_)
    .sort(function (a, b) {
      return String(a.created_at).localeCompare(String(b.created_at));
    });

  let attendance = readTable_('attendance').rows.map(attendanceFromRaw_).filter(function (row) {
    if (from && row.attendance_date < from) return false;
    if (to && row.attendance_date > to) return false;
    return true;
  });
  attendance.sort(function (a, b) {
    return String(a.attendance_date).localeCompare(String(b.attendance_date));
  });

  return {
    unchanged: false,
    version: version,
    serverTime: new Date().toISOString(),
    pinConfigured: isPinConfigured_(),
    classes: classes,
    staff: staff,
    students: students,
    attendance: attendance,
  };
}

function ensureSheetsReady_() {
  const ss = getSpreadsheet_();
  for (let i = 0; i < SHEET_NAMES.length; i += 1) {
    if (!ss.getSheetByName(SHEET_NAMES[i])) {
      throw apiError_('not_initialized', '시트가 아직 준비되지 않았습니다. Apps Script 편집기에서 initSheets() 를 먼저 실행해 주세요.');
    }
  }
}

// ============================================================================
// 4. 출석 체크 — 로그인 없이 누구나(선생님 공유 링크)
// ============================================================================

function setAttendanceHandler_(body) {
  const date = typeof body.date === 'string' ? body.date.trim() : '';
  const studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
  const status = body.status === null || body.status === undefined ? null : String(body.status);
  const checkedBy = cleanNullableText_(body.checkedBy, 40);

  if (!isValidDateString_(date)) throw apiError_('bad_request', '날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)');
  if (!studentId) throw apiError_('bad_request', '학생을 찾을 수 없습니다.');
  if (status !== null && ATTENDANCE_STATUSES.indexOf(status) === -1) {
    throw apiError_('bad_request', '출석 상태가 올바르지 않습니다. (present · late · absent)');
  }

  return withLock_(function () {
    ensureSheetsReady_();
    const studentRows = readTable_('students').rows;
    const studentExists = studentRows.some(function (r) {
      return String(r.id) === studentId;
    });
    if (!studentExists) throw apiError_('not_found', '등록된 학생이 아닙니다. 명단을 새로고침해 주세요.');

    const table = readTable_('attendance');
    const headers = table.headers;
    let matchIndex = -1;
    for (let i = 0; i < table.rows.length; i += 1) {
      const r = table.rows[i];
      if (cellText_(r.attendance_date) === date && String(r.student_id) === studentId) {
        matchIndex = i;
        break;
      }
    }

    if (status === null) {
      if (matchIndex === -1) return { row: null, removed: false, version: currentVersion_() };
      table.sheet.deleteRow(matchIndex + 2);
      bumpVersion_();
      return { row: null, removed: true, version: currentVersion_() };
    }

    const now = nowIso_();
    let saved;
    if (matchIndex === -1) {
      saved = {
        id: newId_(),
        attendance_date: date,
        student_id: studentId,
        status: status,
        note: null,
        checked_by: checkedBy,
        updated_at: now,
      };
      appendObject_('attendance', saved);
    } else {
      const existing = table.rows[matchIndex];
      saved = {
        id: cellText_(existing.id) || newId_(),
        attendance_date: date,
        student_id: studentId,
        status: status,
        note: existing.note === '' || existing.note === undefined ? null : existing.note,
        checked_by: checkedBy !== null ? checkedBy : cellText_(existing.checked_by) || null,
        updated_at: now,
      };
      table.sheet.getRange(matchIndex + 2, 1, 1, headers.length).setValues([rowValues_('attendance', saved)]);
    }
    bumpVersion_();
    return { row: attendanceFromRaw_(saved), removed: false, version: currentVersion_() };
  });
}

// ============================================================================
// 5. 관리자 인증 — PIN(해시) · 6시간 토큰
// ============================================================================

function isPinConfigured_() {
  const props = PropertiesService.getScriptProperties();
  return Boolean(props.getProperty(PROP_KEYS.PIN_HASH) && props.getProperty(PROP_KEYS.PIN_SALT));
}

function loginHandler_(body) {
  if (!isPinConfigured_()) {
    throw apiError_('pin_not_set', '아직 관리자 PIN 이 설정되지 않았습니다. 최초 PIN 을 먼저 설정해 주세요.');
  }
  checkLoginThrottle_();
  const pin = normalizePin_(body.pin);
  if (!isValidPinFormat_(pin) || !verifyPin_(pin)) {
    recordLoginFailure_();
    throw apiError_('invalid_pin', 'PIN 이 올바르지 않습니다.');
  }
  clearLoginFailures_();
  return issueAdminToken_();
}

function setPinHandler_(body) {
  const props = PropertiesService.getScriptProperties();
  const hasPin = isPinConfigured_();
  const newPin = normalizePin_(body.newPin);
  if (!isValidPinFormat_(newPin)) {
    throw apiError_('bad_request', 'PIN 은 숫자 4~12자리로 정해 주세요.');
  }
  if (hasPin) {
    checkLoginThrottle_();
    const current = normalizePin_(body.currentPin);
    if (!isValidPinFormat_(current) || !verifyPin_(current)) {
      recordLoginFailure_();
      throw apiError_('invalid_pin', '기존 PIN 이 올바르지 않습니다. PIN 을 변경하려면 기존 PIN 이 필요합니다.');
    }
    clearLoginFailures_();
  }
  withLock_(function () {
    storePinHash_(newPin);
  });
  return issueAdminToken_();
}

function logoutHandler_(body) {
  const token = typeof body.token === 'string' ? body.token : '';
  if (token) CacheService.getScriptCache().remove(tokenCacheKey_(token));
  return { loggedOut: true };
}

function normalizePin_(raw) {
  if (raw === null || raw === undefined) return '';
  return String(raw).replace(/\s+/g, '');
}

function isValidPinFormat_(pin) {
  return typeof pin === 'string' && new RegExp('^\\d{' + PIN_MIN_LENGTH + ',' + PIN_MAX_LENGTH + '}$').test(pin);
}

function storePinHash_(pin) {
  const props = PropertiesService.getScriptProperties();
  const salt = newSalt_();
  props.setProperty(PROP_KEYS.PIN_SALT, salt);
  props.setProperty(PROP_KEYS.PIN_HASH, sha256Hex_(salt + ':' + pin));
  bumpTokenEpoch_(props);
}

function verifyPin_(pin) {
  const props = PropertiesService.getScriptProperties();
  const salt = props.getProperty(PROP_KEYS.PIN_SALT);
  const expected = props.getProperty(PROP_KEYS.PIN_HASH);
  if (!salt || !expected) return false;
  const actual = sha256Hex_(salt + ':' + pin);
  return constantTimeEqual_(expected, actual);
}

function newSalt_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function sha256Hex_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return Utilities.bytesToHex(bytes);
}

function constantTimeEqual_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function bumpTokenEpoch_(props) {
  const current = Number(props.getProperty(PROP_KEYS.TOKEN_EPOCH) || '0');
  props.setProperty(PROP_KEYS.TOKEN_EPOCH, String(current + 1));
}

function issueAdminToken_() {
  const props = PropertiesService.getScriptProperties();
  const epoch = props.getProperty(PROP_KEYS.TOKEN_EPOCH) || '0';
  const token = newSalt_() + newSalt_();
  CacheService.getScriptCache().put(tokenCacheKey_(token), epoch, TOKEN_TTL_SECONDS);
  return {
    token: token,
    expiresAt: new Date(Date.now() + TOKEN_TTL_SECONDS * 1000).toISOString(),
    ttlSeconds: TOKEN_TTL_SECONDS,
  };
}

function tokenCacheKey_(token) {
  return 'admin_tok_' + sha256Hex_(String(token));
}

function isAdminTokenValid_(token) {
  if (typeof token !== 'string' || token.length < 32) return false;
  const cached = CacheService.getScriptCache().get(tokenCacheKey_(token));
  if (cached === null || cached === undefined) return false;
  const epoch = PropertiesService.getScriptProperties().getProperty(PROP_KEYS.TOKEN_EPOCH) || '0';
  return String(cached) === String(epoch);
}

function requireAdmin_(token) {
  if (!isAdminTokenValid_(token)) {
    throw apiError_('unauthorized', '관리자 인증이 필요합니다. PIN 을 다시 입력해 주세요.');
  }
}

function checkLoginThrottle_() {
  const cache = CacheService.getScriptCache();
  const raw = cache.get(LOGIN_FAIL_CACHE_KEY);
  if (!raw) return;
  let state;
  try {
    state = JSON.parse(raw);
  } catch (e) {
    cache.remove(LOGIN_FAIL_CACHE_KEY);
    return;
  }
  if (state && state.until && Date.now() < state.until) {
    const remainMin = Math.max(1, Math.ceil((state.until - Date.now()) / 60000));
    throw apiError_('too_many_attempts', 'PIN 시도가 너무 많습니다. ' + remainMin + '분 후 다시 시도해 주세요.');
  }
  if (state && state.until && Date.now() >= state.until) cache.remove(LOGIN_FAIL_CACHE_KEY);
}

function recordLoginFailure_() {
  const cache = CacheService.getScriptCache();
  let state = { count: 0, until: 0 };
  try {
    const raw = cache.get(LOGIN_FAIL_CACHE_KEY);
    if (raw) state = JSON.parse(raw) || state;
  } catch (e) {
    state = { count: 0, until: 0 };
  }
  if (state.until && Date.now() >= state.until) state = { count: 0, until: 0 };
  state.count = (state.count || 0) + 1;
  if (state.count >= MAX_LOGIN_FAILURES) {
    state.count = 0;
    state.until = Date.now() + LOGIN_LOCK_SECONDS * 1000;
  }
  cache.put(LOGIN_FAIL_CACHE_KEY, JSON.stringify(state), LOGIN_LOCK_SECONDS);
}

function clearLoginFailures_() {
  CacheService.getScriptCache().remove(LOGIN_FAIL_CACHE_KEY);
}

// ============================================================================
// 6. 학생 CRUD — 관리자 토큰 필수
// ============================================================================

function createStudentHandler_(body) {
  requireAdmin_(body.token);
  const payload = body.payload && typeof body.payload === 'object' ? body.payload : {};
  const name = cleanText_(payload.name, 20);
  if (!name) throw apiError_('bad_request', '학생 이름을 입력해 주세요.');
  const classId = cleanText_(payload.class_id, 64);
  const photoPath = normalizePhotoPath_(payload.photo_path);
  const memo = cleanNullableText_(payload.memo, 100);

  return withLock_(function () {
    ensureSheetsReady_();
    requireClassExists_(classId);
    const now = nowIso_();
    const row = {
      id: newId_(),
      name: name,
      class_id: classId,
      photo_path: photoPath,
      memo: memo,
      is_active: true,
      created_at: now,
      updated_at: now,
    };
    appendObject_('students', row);
    bumpVersion_();
    return { row: studentFromRaw_(row), version: currentVersion_() };
  });
}

function updateStudentHandler_(body) {
  requireAdmin_(body.token);
  const id = cleanText_(body.id, 64);
  const patch = body.patch && typeof body.patch === 'object' ? body.patch : {};
  if (!id) throw apiError_('bad_request', '학생을 찾을 수 없습니다.');

  return withLock_(function () {
    ensureSheetsReady_();
    const table = readTable_('students');
    const index = findRowIndexById_(table.rows, id);
    if (index === -1) throw apiError_('not_found', '학생을 찾을 수 없습니다. 명단을 새로고침해 주세요.');
    const existing = studentFromRaw_(table.rows[index]);
    const next = {
      id: existing.id,
      name: existing.name,
      class_id: existing.class_id,
      photo_path: existing.photo_path,
      memo: existing.memo,
      is_active: existing.is_active,
      created_at: existing.created_at,
      updated_at: existing.updated_at,
    };
    if (patch.name !== undefined) {
      const name = cleanText_(patch.name, 20);
      if (!name) throw apiError_('bad_request', '학생 이름을 입력해 주세요.');
      next.name = name;
    }
    if (patch.class_id !== undefined) {
      const classId = cleanText_(patch.class_id, 64);
      requireClassExists_(classId);
      next.class_id = classId;
    }
    if (patch.memo !== undefined) next.memo = cleanNullableText_(patch.memo, 100);
    if (patch.photo_path !== undefined) next.photo_path = normalizePhotoPath_(patch.photo_path);
    if (patch.is_active !== undefined) next.is_active = Boolean(patch.is_active);
    next.updated_at = nowIso_();

    table.sheet.getRange(index + 2, 1, 1, table.headers.length).setValues([rowValues_('students', next)]);
    if (existing.photo_path && existing.photo_path !== next.photo_path) {
      trashPhotoQuietly_(existing.photo_path);
    }
    bumpVersion_();
    return { row: studentFromRaw_(next), version: currentVersion_() };
  });
}

function deleteStudentHandler_(body) {
  requireAdmin_(body.token);
  const id = cleanText_(body.id, 64);
  if (!id) throw apiError_('bad_request', '학생을 찾을 수 없습니다.');

  return withLock_(function () {
    ensureSheetsReady_();
    const table = readTable_('students');
    const index = findRowIndexById_(table.rows, id);
    if (index === -1) throw apiError_('not_found', '학생을 찾을 수 없습니다. 명단을 새로고침해 주세요.');
    const existing = studentFromRaw_(table.rows[index]);
    table.sheet.deleteRow(index + 2);

    // 이 학생의 출석 기록도 함께 삭제 (아래에서부터 지워야 행 번호가 밀리지 않음)
    const att = readTable_('attendance');
    for (let i = att.rows.length - 1; i >= 0; i -= 1) {
      if (String(att.rows[i].student_id) === id) att.sheet.deleteRow(i + 2);
    }
    if (existing.photo_path) trashPhotoQuietly_(existing.photo_path);
    bumpVersion_();
    return { deleted: true, version: currentVersion_() };
  });
}

// ============================================================================
// 7. 교사·스텝 CRUD — 관리자 토큰 필수
// ============================================================================

function createStaffHandler_(body) {
  requireAdmin_(body.token);
  const payload = body.payload && typeof body.payload === 'object' ? body.payload : {};
  const name = cleanText_(payload.name, 20);
  if (!name) throw apiError_('bad_request', '이름을 입력해 주세요.');
  const role = cleanText_(payload.role, 20);
  if (STAFF_ROLES.indexOf(role) === -1) throw apiError_('bad_request', '역할이 올바르지 않습니다.');
  const classId = role === 'teacher' ? cleanText_(payload.class_id, 64) : null;
  const photoPath = normalizePhotoPath_(payload.photo_path);
  const phoneNote = cleanNullableText_(payload.phone_note, 40);

  return withLock_(function () {
    ensureSheetsReady_();
    if (role === 'teacher') requireClassExists_(classId);
    const row = {
      id: newId_(),
      user_id: null,
      name: name,
      role: role,
      class_id: classId,
      photo_path: photoPath,
      phone_note: phoneNote,
      is_active: true,
      created_at: nowIso_(),
    };
    appendObject_('staff', row);
    bumpVersion_();
    return { row: staffFromRaw_(row), version: currentVersion_() };
  });
}

function updateStaffHandler_(body) {
  requireAdmin_(body.token);
  const id = cleanText_(body.id, 64);
  const patch = body.patch && typeof body.patch === 'object' ? body.patch : {};
  if (!id) throw apiError_('bad_request', '교사·스텝을 찾을 수 없습니다.');

  return withLock_(function () {
    ensureSheetsReady_();
    const table = readTable_('staff');
    const index = findRowIndexById_(table.rows, id);
    if (index === -1) throw apiError_('not_found', '교사·스텝을 찾을 수 없습니다. 명단을 새로고침해 주세요.');
    const existing = staffFromRaw_(table.rows[index]);
    const next = {
      id: existing.id,
      user_id: existing.user_id,
      name: existing.name,
      role: existing.role,
      class_id: existing.class_id,
      photo_path: existing.photo_path,
      phone_note: existing.phone_note,
      is_active: existing.is_active,
      created_at: existing.created_at,
    };
    if (patch.name !== undefined) {
      const name = cleanText_(patch.name, 20);
      if (!name) throw apiError_('bad_request', '이름을 입력해 주세요.');
      next.name = name;
    }
    if (patch.role !== undefined) {
      const role = cleanText_(patch.role, 20);
      if (STAFF_ROLES.indexOf(role) === -1) throw apiError_('bad_request', '역할이 올바르지 않습니다.');
      next.role = role;
    }
    if (patch.class_id !== undefined) next.class_id = cleanNullableText_(patch.class_id, 64);
    if (patch.phone_note !== undefined) next.phone_note = cleanNullableText_(patch.phone_note, 40);
    if (patch.photo_path !== undefined) next.photo_path = normalizePhotoPath_(patch.photo_path);
    if (patch.is_active !== undefined) next.is_active = Boolean(patch.is_active);

    // 교사가 아니면 담당 반은 항상 비웁니다.
    if (next.role !== 'teacher') {
      next.class_id = null;
    } else if (patch.class_id !== undefined || patch.role !== undefined) {
      requireClassExists_(next.class_id || '');
    }

    table.sheet.getRange(index + 2, 1, 1, table.headers.length).setValues([rowValues_('staff', next)]);
    if (existing.photo_path && existing.photo_path !== next.photo_path) {
      trashPhotoQuietly_(existing.photo_path);
    }
    bumpVersion_();
    return { row: staffFromRaw_(next), version: currentVersion_() };
  });
}

function deleteStaffHandler_(body) {
  requireAdmin_(body.token);
  const id = cleanText_(body.id, 64);
  if (!id) throw apiError_('bad_request', '교사·스텝을 찾을 수 없습니다.');

  return withLock_(function () {
    ensureSheetsReady_();
    const table = readTable_('staff');
    const index = findRowIndexById_(table.rows, id);
    if (index === -1) throw apiError_('not_found', '교사·스텝을 찾을 수 없습니다. 명단을 새로고침해 주세요.');
    const existing = staffFromRaw_(table.rows[index]);
    table.sheet.deleteRow(index + 2);
    if (existing.photo_path) trashPhotoQuietly_(existing.photo_path);
    bumpVersion_();
    return { deleted: true, version: currentVersion_() };
  });
}

// ============================================================================
// 8. 사진 — Google Drive 폴더 저장 + thumbnail URL + (폴백) base64 읽기
// ============================================================================

function uploadPhotoHandler_(body) {
  requireAdmin_(body.token);
  const folderKey = body.folder === 'staff' ? 'staff' : body.folder === 'students' ? 'students' : '';
  if (!folderKey) throw apiError_('bad_request', '사진 폴더 구분이 올바르지 않습니다.');
  const contentType = String(body.contentType || '').toLowerCase();
  if (ALLOWED_PHOTO_TYPES.indexOf(contentType) === -1) {
    throw apiError_('bad_request', '사진은 WebP · JPEG · PNG 형식만 올릴 수 있습니다.');
  }
  const base64 = stripDataUrlPrefix_(String(body.dataBase64 || ''));
  if (!base64) throw apiError_('bad_request', '사진 데이터가 비어 있습니다.');
  if (base64.length > Math.ceil((MAX_PHOTO_BYTES * 4) / 3) + 16) {
    throw apiError_('payload_too_large', '사진 용량이 너무 큽니다. 다른 사진을 선택해 주세요.');
  }

  let bytes;
  try {
    bytes = Utilities.base64Decode(base64);
  } catch (e) {
    throw apiError_('bad_request', '사진 데이터를 읽을 수 없습니다.');
  }
  if (!bytes || bytes.length === 0) throw apiError_('bad_request', '사진 데이터가 비어 있습니다.');
  if (bytes.length > MAX_PHOTO_BYTES) {
    throw apiError_('payload_too_large', '사진 용량이 너무 큽니다. 다른 사진을 선택해 주세요.');
  }

  const folder = getOrCreatePhotoFolder_();
  const ext = contentType === 'image/png' ? 'png' : contentType === 'image/jpeg' ? 'jpg' : 'webp';
  const filename = folderKey + '-' + newId_() + '.' + ext;
  const file = folder.createFile(Utilities.newBlob(bytes, contentType, filename));
  try {
    // 앱에서 drive.google.com/thumbnail?id=...&sz=w512 로 바로 표시하기 위해 링크 공유 시도.
    // 조직 정책으로 링크 공유가 막혀 있어도 앱은 photo.get(base64) 폴백으로 사진을 표시합니다.
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (shareErr) {
    // 링크 공유 실패는 무시 — photo.get 폴백이 동작합니다.
  }
  return {
    fileId: file.getId(),
    url: driveThumbnailUrl_(file.getId()),
    contentType: contentType,
    size: bytes.length,
  };
}

function deletePhotoHandler_(body) {
  requireAdmin_(body.token);
  const fileId = cleanText_(body.fileId, 128);
  if (!isDriveFileId_(fileId)) return { deleted: false };
  const file = findPhotoFileInFolder_(fileId);
  if (!file || (file.isTrashed && file.isTrashed())) return { deleted: false };
  try {
    file.setTrashed(true);
  } catch (e) {
    // 이미 삭제된 파일 등은 무시
  }
  return { deleted: true };
}

/** Drive 파일 ID 로 사진을 읽어 data URL 로 돌려주는 폴백(썸네일 링크 공유가 막힌 경우). */
function getPhotoHandler_(body) {
  const fileId = cleanText_(body.id, 128);
  if (!isDriveFileId_(fileId)) throw apiError_('not_found', '사진을 찾을 수 없습니다.');
  const file = findPhotoFileInFolder_(fileId);
  if (!file || (file.isTrashed && file.isTrashed())) throw apiError_('not_found', '사진을 찾을 수 없습니다.');
  const blob = file.getBlob();
  const contentType = blob.getContentType() || 'image/jpeg';
  const bytes = blob.getBytes();
  return {
    id: fileId,
    contentType: contentType,
    dataUrl: 'data:' + contentType + ';base64,' + Utilities.base64Encode(bytes),
  };
}

function getOrCreatePhotoFolder_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty(PROP_KEYS.PHOTO_FOLDER_ID);
  if (savedId) {
    try {
      const saved = DriveApp.getFolderById(savedId);
      if (saved) return saved;
    } catch (e) {
      // 저장된 폴더가 사라졌으면 아래에서 다시 만든다.
    }
  }
  const iter = DriveApp.getFoldersByName(PHOTO_FOLDER_NAME);
  let folder = iter.hasNext() ? iter.next() : null;
  if (!folder) folder = DriveApp.createFolder(PHOTO_FOLDER_NAME);
  props.setProperty(PROP_KEYS.PHOTO_FOLDER_ID, folder.getId());
  return folder;
}

function findPhotoFileInFolder_(fileId) {
  let file;
  try {
    file = DriveApp.getFileById(fileId);
  } catch (e) {
    return null;
  }
  if (!file) return null;
  let folderId;
  try {
    folderId = getOrCreatePhotoFolder_().getId();
  } catch (e) {
    return null;
  }
  try {
    const parents = file.getParents();
    while (parents.hasNext()) {
      const parent = parents.next();
      if (parent.getId() === folderId) return file;
    }
  } catch (e) {
    return null;
  }
  return null;
}

function trashPhotoQuietly_(fileId) {
  if (!isDriveFileId_(fileId)) return;
  try {
    const file = findPhotoFileInFolder_(fileId);
    if (file) file.setTrashed(true);
  } catch (e) {
    // 사진 정리는 최선 노력 — 명단 저장에는 영향을 주지 않는다.
  }
}

function driveThumbnailUrl_(fileId) {
  return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(fileId) + '&sz=w' + PHOTO_THUMB_SIZE;
}

function isDriveFileId_(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{10,128}$/.test(value);
}

function stripDataUrlPrefix_(value) {
  const trimmed = value.trim();
  const comma = trimmed.indexOf(',');
  if (trimmed.indexOf('data:') === 0 && comma !== -1) return trimmed.slice(comma + 1);
  return trimmed;
}

function normalizePhotoPath_(value) {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).trim();
  if (!text) return null;
  if (isDriveFileId_(text)) return text;
  if (/^https?:\/\/\S+$/i.test(text)) return text.slice(0, 500);
  return null;
}

// ============================================================================
// 9. 시트 읽기/쓰기 도우미
// ============================================================================

function getSpreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  const id = PropertiesService.getScriptProperties().getProperty(PROP_KEYS.SPREADSHEET_ID);
  if (id) {
    const opened = SpreadsheetApp.openById(id);
    if (opened) return opened;
  }
  throw apiError_('not_initialized', '스프레드시트를 찾을 수 없습니다. 빈 구글 시트의 [확장 프로그램 > Apps Script]에서 Code.gs 를 붙여넣었는지 확인해 주세요.');
}

function getSheet_(name) {
  const sheet = getSpreadsheet_().getSheetByName(name);
  if (!sheet) throw apiError_('not_initialized', '시트(' + name + ')가 없습니다. Apps Script 편집기에서 initSheets() 를 실행해 주세요.');
  return sheet;
}

function readTable_(name) {
  const sheet = getSheet_(name);
  const headers = SHEET_HEADERS[name];
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { sheet: sheet, headers: headers, rows: [] };
  const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  const rows = values.map(function (row) {
    const obj = {};
    for (let i = 0; i < headers.length; i += 1) obj[headers[i]] = row[i];
    return obj;
  });
  return { sheet: sheet, headers: headers, rows: rows };
}

function appendObject_(name, obj) {
  const sheet = getSheet_(name);
  sheet.appendRow(rowValues_(name, obj));
}

function rowValues_(name, obj) {
  const headers = SHEET_HEADERS[name];
  return headers.map(function (h) {
    const v = obj[h];
    return v === null || v === undefined ? '' : v;
  });
}

function findRowIndexById_(rows, id) {
  for (let i = 0; i < rows.length; i += 1) {
    if (String(rows[i].id) === id) return i;
  }
  return -1;
}

function requireClassExists_(classId) {
  if (!classId) throw apiError_('bad_request', '반을 선택해 주세요.');
  const exists = readTable_('classes').rows.some(function (r) {
    return String(r.id) === classId;
  });
  if (!exists) throw apiError_('bad_request', '존재하지 않는 반입니다. 시트를 새로고침해 주세요.');
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// 10. 값 변환 · 검증
// ============================================================================

function classFromRaw_(r) {
  return {
    id: cellText_(r.id),
    slug: cellText_(r.slug),
    name: cellText_(r.name),
    color_hex: cellText_(r.color_hex),
    sort_order: toNumber_(r.sort_order, 0),
    target_size: toNumber_(r.target_size, 8),
  };
}

function staffFromRaw_(r) {
  return {
    id: cellText_(r.id),
    user_id: nullableText_(r.user_id),
    name: cellText_(r.name),
    role: cellText_(r.role) || 'staff',
    class_id: nullableText_(r.class_id),
    photo_path: nullableText_(r.photo_path),
    phone_note: nullableText_(r.phone_note),
    is_active: toBool_(r.is_active, true),
    created_at: cellTimestamp_(r.created_at),
  };
}

function studentFromRaw_(r) {
  return {
    id: cellText_(r.id),
    name: cellText_(r.name),
    class_id: cellText_(r.class_id),
    photo_path: nullableText_(r.photo_path),
    memo: nullableText_(r.memo),
    is_active: toBool_(r.is_active, true),
    created_at: cellTimestamp_(r.created_at),
    updated_at: cellTimestamp_(r.updated_at),
  };
}

function attendanceFromRaw_(r) {
  return {
    id: cellText_(r.id),
    attendance_date: cellDate_(r.attendance_date),
    student_id: cellText_(r.student_id),
    status: cellText_(r.status),
    note: nullableText_(r.note),
    checked_by: nullableText_(r.checked_by),
    updated_at: cellTimestamp_(r.updated_at),
  };
}

function cellText_(v) {
  if (v === null || v === undefined) return '';
  if (isDateValue_(v)) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return String(v).trim();
}

function cellDate_(v) {
  if (isDateValue_(v)) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return cellText_(v).slice(0, 10);
}

function cellTimestamp_(v) {
  if (v === null || v === undefined) return '';
  if (isDateValue_(v)) return Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm:ss'Z'");
  return String(v).trim();
}

function isDateValue_(v) {
  return Object.prototype.toString.call(v) === '[object Date]';
}

function nullableText_(v) {
  const s = cellText_(v);
  return s === '' ? null : s;
}

function toNumber_(v, fallback) {
  const n = Number(v);
  return isFinite(n) && String(v).trim() !== '' ? n : fallback;
}

function toBool_(v, fallback) {
  if (typeof v === 'boolean') return v;
  if (v === null || v === undefined || v === '') return fallback;
  const s = String(v).trim().toUpperCase();
  if (s === 'TRUE' || s === '1' || s === 'YES' || s === 'Y') return true;
  if (s === 'FALSE' || s === '0' || s === 'NO' || s === 'N') return false;
  return fallback;
}

function cleanText_(v, maxLen) {
  if (v === null || v === undefined) return '';
  const s = String(v).replace(/\s+/g, ' ').trim();
  return maxLen && s.length > maxLen ? s.slice(0, maxLen) : s;
}

function cleanNullableText_(v, maxLen) {
  const s = cleanText_(v, maxLen);
  return s === '' ? null : s;
}

function isValidDateString_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const parts = s.split('-').map(Number);
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return d.getUTCFullYear() === parts[0] && d.getUTCMonth() === parts[1] - 1 && d.getUTCDate() === parts[2];
}

function newId_() {
  return Utilities.getUuid();
}

function nowIso_() {
  return new Date().toISOString();
}

function currentVersion_() {
  return PropertiesService.getScriptProperties().getProperty(PROP_KEYS.DATA_VERSION) || '0';
}

function bumpVersion_() {
  const props = PropertiesService.getScriptProperties();
  const current = Number(props.getProperty(PROP_KEYS.DATA_VERSION) || '0');
  // 같은 밀리초에 두 번 바뀌어도 버전이 반드시 달라지도록 항상 +1 이상 올린다.
  const next = Math.max(Date.now(), current + 1);
  props.setProperty(PROP_KEYS.DATA_VERSION, String(next));
}

function apiError_(code, message) {
  const err = new Error(message);
  err.__apiError = true;
  err.code = code;
  return err;
}
