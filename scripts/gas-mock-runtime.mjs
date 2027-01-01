/**
 * Google Apps Script 런타임 목(mock) — Code.gs 를 Node vm 에서 실제로 실행하기 위한 최소 구현.
 * 용도:
 *   1) Vitest 테스트(tests/codeGs.test.ts)에서 Code.gs 의 동작을 진짜로 검증
 *   2) 로컬 Playwright E2E 용 목 서버(scripts/sheets-mock-server.mjs)
 *
 * 실제 Apps Script 서비스 중 Code.gs 가 사용하는 표면만 구현한다:
 *   SpreadsheetApp · PropertiesService · CacheService · Utilities · DriveApp ·
 *   ContentService · LockService · Session
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';

const TZ = 'Asia/Seoul';

function toSignedBytes(buffer) {
  const out = new Array(buffer.length);
  for (let i = 0; i < buffer.length; i += 1) {
    const b = buffer[i];
    out[i] = b > 127 ? b - 256 : b;
  }
  return out;
}

function unsignedBytes(bytes) {
  if (!Array.isArray(bytes)) return Array.from(bytes);
  return bytes.map((b) => b & 0xff);
}

function isNonEmptyCell(v) {
  return v !== '' && v !== null && v !== undefined;
}

function formatDateInTz(date, tz, pattern) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t)?.value ?? '';
  const values = {
    yyyy: get('year'),
    MM: get('month'),
    dd: get('day'),
    HH: get('hour'),
    mm: get('minute'),
    ss: get('second'),
  };
  const unquoted = pattern.replace(/'/g, '');
  return unquoted.replace(/yyyy|MM|dd|HH|mm|ss/g, (token) => values[token]);
}

function makeIterator(items) {
  let i = 0;
  return {
    hasNext: () => i < items.length,
    next: () => {
      if (i >= items.length) throw new Error('Iterator has no more items');
      const item = items[i];
      i += 1;
      return item;
    },
  };
}

class FakeRange {
  constructor(sheet, row, col, numRows, numCols) {
    if (!Number.isInteger(row) || !Number.isInteger(col) || row < 1 || col < 1) {
      throw new Error(`Invalid range start ${row},${col}`);
    }
    if (!Number.isInteger(numRows) || !Number.isInteger(numCols) || numRows < 1 || numCols < 1) {
      throw new Error(`Invalid range size ${numRows}x${numCols}`);
    }
    this.sheet = sheet;
    this.row = row;
    this.col = col;
    this.numRows = numRows;
    this.numCols = numCols;
  }

  getValues() {
    const out = [];
    for (let r = 0; r < this.numRows; r += 1) {
      const rowArr = [];
      for (let c = 0; c < this.numCols; c += 1) {
        const value = this.sheet.data[this.row - 1 + r]?.[this.col - 1 + c];
        rowArr.push(value === undefined ? '' : value);
      }
      out.push(rowArr);
    }
    return out;
  }

  setValues(values) {
    if (!Array.isArray(values) || values.length !== this.numRows) {
      throw new Error('setValues row count mismatch');
    }
    for (let r = 0; r < this.numRows; r += 1) {
      const rowVals = values[r];
      if (!Array.isArray(rowVals) || rowVals.length !== this.numCols) {
        throw new Error('setValues column count mismatch');
      }
      const targetRow = this.row - 1 + r;
      while (this.sheet.data.length <= targetRow) this.sheet.data.push([]);
      for (let c = 0; c < this.numCols; c += 1) {
        this.sheet.data[targetRow][this.col - 1 + c] = rowVals[c];
      }
    }
    this.sheet._normalizeRowLengths();
    return this;
  }

  setNumberFormat(_fmt) {
    return this;
  }
}

class FakeSheet {
  constructor(name) {
    this.name = name;
    this.data = [];
    this.frozenRows = 0;
  }

  getName() {
    return this.name;
  }

  getLastRow() {
    for (let r = this.data.length - 1; r >= 0; r -= 1) {
      if ((this.data[r] || []).some(isNonEmptyCell)) return r + 1;
    }
    return 0;
  }

  getLastColumn() {
    let max = 0;
    for (const row of this.data) {
      for (let c = (row || []).length - 1; c >= 0; c -= 1) {
        if (isNonEmptyCell(row[c])) {
          if (c + 1 > max) max = c + 1;
          break;
        }
      }
    }
    return max;
  }

  getMaxRows() {
    return Math.max(1000, this.data.length);
  }

  getMaxColumns() {
    let max = 26;
    for (const row of this.data) max = Math.max(max, (row || []).length);
    return max;
  }

  getRange(row, col, numRows = 1, numCols = 1) {
    return new FakeRange(this, row, col, numRows, numCols);
  }

  appendRow(values) {
    this.data.push(Array.isArray(values) ? [...values] : [values]);
    return this;
  }

  deleteRow(rowPosition) {
    if (rowPosition < 1 || rowPosition > this.data.length) throw new Error('deleteRow out of range');
    this.data.splice(rowPosition - 1, 1);
    return this;
  }

  setFrozenRows(n) {
    this.frozenRows = n;
    return this;
  }

  clear() {
    this.data = [];
    return this;
  }

  _normalizeRowLengths() {
    // 실제 시트처럼 셀 값이 없는 곳은 '' 로 읽히므로 별도 정규화는 필요 없다.
  }
}

class FakeSpreadsheet {
  constructor(id = 'mock-spreadsheet') {
    this.id = id;
    this.sheets = new Map();
  }

  getId() {
    return this.id;
  }

  getSheetByName(name) {
    return this.sheets.get(name) ?? null;
  }

  insertSheet(name) {
    if (this.sheets.has(name)) throw new Error(`Sheet already exists: ${name}`);
    const sheet = new FakeSheet(name);
    this.sheets.set(name, sheet);
    return sheet;
  }

  getSheets() {
    return [...this.sheets.values()];
  }
}

class FakeBlob {
  constructor(bytes, contentType, name) {
    this.bytes = unsignedBytes(bytes);
    this.contentType = contentType || 'application/octet-stream';
    this.name = name || '';
  }

  getBytes() {
    return toSignedBytes(Buffer.from(this.bytes));
  }

  getContentType() {
    return this.contentType;
  }

  getName() {
    return this.name;
  }
}

class FakeFile {
  constructor(id, name, blob, parent) {
    this.id = id;
    this.name = name;
    this.blob = blob;
    this.parent = parent;
    this.trashed = false;
    this.sharing = null;
  }

  getId() {
    return this.id;
  }

  getName() {
    return this.name;
  }

  getBlob() {
    return this.blob;
  }

  setSharing(access, permission) {
    this.sharing = { access, permission };
    return this;
  }

  setTrashed(flag) {
    this.trashed = Boolean(flag);
    return this;
  }

  isTrashed() {
    return this.trashed;
  }

  getParents() {
    return makeIterator(this.parent ? [this.parent] : []);
  }
}

class FakeFolder {
  constructor(id, name, store) {
    this.id = id;
    this.name = name;
    this.store = store;
  }

  getId() {
    return this.id;
  }

  getName() {
    return this.name;
  }

  createFile(blob) {
    const id = this.store.nextId('file');
    const file = new FakeFile(id, blob.getName ? blob.getName() : '', blob, this);
    this.store.files.set(id, file);
    return file;
  }
}

export function createGasBackend(codePath) {
  const code = fs.readFileSync(codePath, 'utf8');
  const spreadsheet = new FakeSpreadsheet();
  const properties = new Map();
  const cache = new Map();
  const drive = {
    files: new Map(),
    folders: new Map(),
    counter: 0,
    nextId(kind) {
      this.counter += 1;
      // 실제 Drive 파일 ID 처럼 충분히 긴 영숫자 문자열
      return `${kind}MockId_${String(this.counter).padStart(4, '0')}_${crypto.randomBytes(8).toString('hex')}`;
    },
  };
  let uuidCounter = 0;
  const logs = [];

  const scriptProperties = {
    getProperty: (key) => (properties.has(key) ? properties.get(key) : null),
    setProperty: (key, value) => {
      properties.set(key, String(value));
    },
    deleteProperty: (key) => {
      properties.delete(key);
    },
    getProperties: () => Object.fromEntries(properties.entries()),
    setProperties: (obj) => {
      for (const [k, v] of Object.entries(obj)) properties.set(k, String(v));
    },
  };

  const scriptCache = {
    get: (key) => {
      const entry = cache.get(key);
      if (!entry) return null;
      if (entry.expiresAt <= Date.now()) {
        cache.delete(key);
        return null;
      }
      return entry.value;
    },
    put: (key, value, ttlSeconds = 600) => {
      if (ttlSeconds > 21600) throw new Error('CacheService TTL max is 21600 seconds');
      cache.set(key, { value: String(value), expiresAt: Date.now() + ttlSeconds * 1000 });
    },
    remove: (key) => {
      cache.delete(key);
    },
  };

  const Utilities = {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
    computeDigest(_alg, value) {
      return toSignedBytes(crypto.createHash('sha256').update(String(value), 'utf8').digest());
    },
    bytesToHex(bytes) {
      return unsignedBytes(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
    },
    getUuid() {
      uuidCounter += 1;
      // 결정적이되 매번 다른 UUID (crypto.randomUUID 사용)
      return crypto.randomUUID();
    },
    newBlob(bytes, contentType, name) {
      return new FakeBlob(bytes, contentType, name);
    },
    base64Decode(str) {
      return toSignedBytes(Buffer.from(String(str), 'base64'));
    },
    base64Encode(bytes) {
      return Buffer.from(unsignedBytes(bytes)).toString('base64');
    },
    formatDate(date, tz, pattern) {
      return formatDateInTz(date, tz || TZ, pattern);
    },
  };

  const SpreadsheetApp = {
    getActiveSpreadsheet: () => spreadsheet,
    openById: (id) => (id ? spreadsheet : null),
  };

  const DriveApp = {
    Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', ANYONE: 'ANYONE', PRIVATE: 'PRIVATE' },
    Permission: { VIEW: 'VIEW', EDIT: 'EDIT' },
    getFoldersByName(name) {
      return makeIterator([...drive.folders.values()].filter((f) => f.name === name));
    },
    createFolder(name) {
      const id = drive.nextId('folder');
      const folder = new FakeFolder(id, name, drive);
      drive.folders.set(id, folder);
      return folder;
    },
    getFolderById(id) {
      const folder = drive.folders.get(id);
      if (!folder) throw new Error(`Folder not found: ${id}`);
      return folder;
    },
    getFileById(id) {
      const file = drive.files.get(id);
      if (!file) throw new Error(`File not found: ${id}`);
      return file;
    },
  };

  const ContentService = {
    MimeType: { JSON: 'application/json', TEXT: 'text/plain' },
    createTextOutput(text) {
      const output = {
        text,
        mimeType: 'text/plain',
        setMimeType(mime) {
          this.mimeType = mime;
          return this;
        },
        getContent() {
          return this.text;
        },
      };
      return output;
    },
  };

  const LockService = {
    getScriptLock: () => ({
      waitLock(_ms) {},
      releaseLock() {},
    }),
  };

  const Session = {
    getScriptTimeZone: () => TZ,
  };

  const context = vm.createContext({
    console: {
      log: (...args) => logs.push(['log', ...args]),
      error: (...args) => logs.push(['error', ...args]),
    },
    SpreadsheetApp,
    PropertiesService: { getScriptProperties: () => scriptProperties },
    CacheService: { getScriptCache: () => scriptCache },
    Utilities,
    DriveApp,
    ContentService,
    LockService,
    Session,
    Date,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    Error,
    isFinite,
    encodeURIComponent,
  });

  vm.runInContext(
    `${code}\n;globalThis.__gasExports = { doPost, doGet, initSheets, setAdminPin, clearAdminPin };`,
    context,
    { filename: codePath },
  );
  const gas = context.__gasExports;

  function postRaw(bodyText) {
    const output = gas.doPost({ postData: { contents: bodyText } });
    return JSON.parse(output.getContent());
  }

  function callAction(action, payload = {}) {
    return postRaw(JSON.stringify({ action, ...payload }));
  }

  return {
    gas,
    context,
    spreadsheet,
    properties,
    cache,
    drive,
    logs,
    postRaw,
    callAction,
    doGet: () => JSON.parse(gas.doGet().getContent()),
    // 테스트 편의
    sheetRows(name) {
      const sheet = spreadsheet.getSheetByName(name);
      return sheet ? sheet.data.map((r) => [...r]) : null;
    },
  };
}
