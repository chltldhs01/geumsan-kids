/**
 * 로컬 E2E 용 Google Sheets(Apps Script) 목 서버
 * ----------------------------------------------------------------------------
 * google-apps-script/Code.gs 를 gas-mock-runtime 으로 실제 실행해서
 * POST(text/plain JSON) / GET 요청을 그대로 처리합니다.
 *
 * 실행 예:
 *   node scripts/sheets-mock-server.mjs --port 4174
 *   node scripts/sheets-mock-server.mjs --port 4174 --pin 482913 --delay-ms 120
 *
 * 브라우저(GitHub Pages 와 같은 정적 프론트엔드)에서 부르는 주소:
 *   http://127.0.0.1:4174/exec
 */
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createGasBackend } from './gas-mock-runtime.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

function argValue(name, fallback = null) {
  const i = args.indexOf(name);
  return i !== -1 && i + 1 < args.length ? args[i + 1] : fallback;
}

const port = Number(argValue('--port', '4174'));
const pin = argValue('--pin', '');
const delayMs = Number(argValue('--delay-ms', '0'));
const codePath = resolve(__dirname, '../google-apps-script/Code.gs');

const backend = createGasBackend(codePath);
backend.gas.initSheets();
if (pin) backend.gas.setAdminPin(pin);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '600',
};

function send(res, status, body, contentType = 'application/json; charset=utf-8') {
  res.writeHead(status, { ...CORS_HEADERS, 'Content-Type': contentType, 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS);
    res.end();
    return;
  }

  if (req.method === 'GET' && url.pathname === '/__state') {
    // E2E 확인용 읽기 전용 상태
    const snapshot = backend.callAction('bootstrap', {});
    send(
      res,
      200,
      JSON.stringify({
        ok: true,
        counts: {
          classes: snapshot.data.classes.length,
          staff: snapshot.data.staff.length,
          students: snapshot.data.students.length,
          attendance: snapshot.data.attendance.length,
        },
        pinConfigured: snapshot.data.pinConfigured,
        version: snapshot.data.version,
      }),
    );
    return;
  }

  if (req.method === 'GET') {
    send(res, 200, backend.gas.doGet().getContent());
    return;
  }

  if (req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 8 * 1024 * 1024) {
        req.destroy();
      }
    });
    req.on('end', () => {
      const handle = () => {
        let output;
        try {
          output = backend.gas.doPost({ postData: { contents: body } }).getContent();
        } catch (err) {
          output = JSON.stringify({
            ok: false,
            error: { code: 'server_error', message: String(err && err.message ? err.message : err) },
          });
        }
        send(res, 200, output);
      };
      if (delayMs > 0) setTimeout(handle, delayMs);
      else handle();
    });
    return;
  }

  send(res, 405, JSON.stringify({ ok: false, error: 'method_not_allowed' }));
});

server.listen(port, '127.0.0.1', () => {
  console.log(`[sheets-mock-server] listening on http://127.0.0.1:${port} (POST /exec, GET /, GET /__state) pin=${pin ? 'set' : 'unset'}`);
});
