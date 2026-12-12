import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createDevProxyServer } from './proxy.mjs';

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve(addr.port);
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

function encodeWsTextFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  assert.ok(payload.length < 126);
  return Buffer.concat([Buffer.from([0x81, payload.length]), payload]);
}

function decodeWsClientFrame(buf) {
  const masked = (buf[1] & 0x80) !== 0;
  let len = buf[1] & 0x7f;
  let offset = 2;
  assert.ok(len < 126);
  let mask = null;
  if (masked) {
    mask = buf.subarray(offset, offset + 4);
    offset += 4;
  }
  const data = Buffer.from(buf.subarray(offset, offset + len));
  if (mask) {
    for (let i = 0; i < data.length; i += 1) {
      data[i] ^= mask[i % 4];
    }
  }
  return data.toString('utf8');
}

function encodeWsMaskedClientTextFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const mask = crypto.randomBytes(4);
  const masked = Buffer.alloc(payload.length);
  for (let i = 0; i < payload.length; i += 1) {
    masked[i] = payload[i] ^ mask[i % 4];
  }
  return Buffer.concat([Buffer.from([0x81, 0x80 | payload.length]), mask, masked]);
}

test('dev-proxy forwards CP JSON, streams SSE unbuffered, and injects WS Bearer token', async () => {
  const receivedSseChunks = [];
  let seenWsUrl = null;
  let seenWsAuth = null;

  const mockCp = http.createServer(async (req, res) => {
    if (req.method === 'POST' && req.url === '/auth/login') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ result: { operator: body.username, ok: true } }));
      return;
    }
    if (req.method === 'GET' && req.url === '/team/v1/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
      });
      res.write('data: {"type":"ready"}\n\n');
      setTimeout(() => {
        res.write('data: {"type":"issue:updated","id":"iss-1"}\n\n');
        res.end();
      }, 30);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const mockNode = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, path: req.url }));
  });

  mockNode.on('upgrade', (req, socket) => {
    seenWsUrl = req.url;
    seenWsAuth = req.headers.authorization;
    const key = req.headers['sec-websocket-key'];
    const accept = crypto
      .createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    socket.on('data', (chunk) => {
      const text = decodeWsClientFrame(chunk);
      socket.write(encodeWsTextFrame(`echo:${text}`));
      socket.end();
    });
  });

  const mockWeb = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<h1>nsh-web</h1>');
  });

  const cpPort = await listen(mockCp);
  const nodePort = await listen(mockNode);
  const webPort = await listen(mockWeb);

  const proxy = createDevProxyServer({
    controlPlaneUrl: `http://127.0.0.1:${cpPort}`,
    nodeUrl: `http://127.0.0.1:${nodePort}`,
    nshWebUrl: `http://127.0.0.1:${webPort}`,
  });
  const proxyPort = await listen(proxy);

  try {
    // 1. /_cp/auth/login forwards JSON body
    const loginRes = await fetch(`http://127.0.0.1:${proxyPort}/_cp/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'alice', password: 'pw' }),
    });
    assert.equal(loginRes.status, 200);
    assert.deepEqual(await loginRes.json(), { result: { operator: 'alice', ok: true } });

    // 2. /_cp/team/v1/events streams SSE incrementally
    const sseRes = await fetch(`http://127.0.0.1:${proxyPort}/_cp/team/v1/events`);
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      receivedSseChunks.push(decoder.decode(value, { stream: true }));
    }
    const allSse = receivedSseChunks.join('');
    assert.match(allSse, /"type":"ready"/);
    assert.match(allSse, /"type":"issue:updated"/);
    assert.ok(receivedSseChunks.length >= 2, `expected incremental chunks, got ${receivedSseChunks.length}`);

    // 3. /_node/term?workspace=demo&token=secret-jwt strips token, injects Bearer, echoes frames
    const wsEcho = await new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString('base64');
      const sock = net.connect(proxyPort, '127.0.0.1', () => {
        sock.write(
          'GET /_node/term?workspace=demo&token=secret-jwt HTTP/1.1\r\n' +
            `Host: 127.0.0.1:${proxyPort}\r\n` +
            'Upgrade: websocket\r\n' +
            'Connection: Upgrade\r\n' +
            `Sec-WebSocket-Key: ${key}\r\n` +
            'Sec-WebSocket-Version: 13\r\n\r\n',
        );
      });
      let handshakeDone = false;
      let buf = Buffer.alloc(0);
      sock.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        if (!handshakeDone) {
          const endIdx = buf.indexOf('\r\n\r\n');
          if (endIdx === -1) return;
          const head = buf.subarray(0, endIdx).toString('utf8');
          assert.match(head, /^HTTP\/1\.1 101 /);
          handshakeDone = true;
          buf = buf.subarray(endIdx + 4);
          sock.write(encodeWsMaskedClientTextFrame('hello-beatrice'));
        }
        if (handshakeDone && buf.length >= 2) {
          const len = buf[1] & 0x7f;
          if (buf.length >= 2 + len) {
            const msg = buf.subarray(2, 2 + len).toString('utf8');
            sock.destroy();
            resolve(msg);
          }
        }
      });
      sock.on('error', reject);
    });

    assert.equal(seenWsUrl, '/term?workspace=demo');
    assert.equal(seenWsAuth, 'Bearer secret-jwt');
    assert.equal(wsEcho, 'echo:hello-beatrice');
  } finally {
    await Promise.all([
      closeServer(proxy),
      closeServer(mockCp),
      closeServer(mockNode),
      closeServer(mockWeb),
    ]);
  }
});

test('dev-proxy serves staticDir assets with MIME types and blocks traversal while proxying /_cp', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'beatrice-static-'));
  fs.writeFileSync(path.join(tmpDir, 'index.html'), '<h1>Beatrice Static</h1>', 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'app.wasm'), Buffer.from([0x00, 0x61, 0x73, 0x6d]));

  const mockCp = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ url: req.url }));
  });
  const cpPort = await listen(mockCp);

  const proxy = createDevProxyServer({
    controlPlaneUrl: `http://127.0.0.1:${cpPort}`,
    staticDir: tmpDir,
  });
  const proxyPort = await listen(proxy);

  try {
    const htmlRes = await fetch(`http://127.0.0.1:${proxyPort}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-type') || '', /text\/html/);
    assert.equal(await htmlRes.text(), '<h1>Beatrice Static</h1>');

    const wasmRes = await fetch(`http://127.0.0.1:${proxyPort}/app.wasm`);
    assert.equal(wasmRes.status, 200);
    assert.equal(wasmRes.headers.get('content-type'), 'application/wasm');

    const traversalRes = await fetch(`http://127.0.0.1:${proxyPort}/../package.json`);
    assert.ok(traversalRes.status === 403 || traversalRes.status === 404);

    const cpRes = await fetch(`http://127.0.0.1:${proxyPort}/_cp/healthz`);
    assert.equal(cpRes.status, 200);
    assert.deepEqual(await cpRes.json(), { url: '/healthz' });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await Promise.all([closeServer(proxy), closeServer(mockCp)]);
  }
});

test('dev-proxy supports HTTP Range 206, 416, HEAD, and returns 400 on malformed URI encoding', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'beatrice-range-'));
  fs.writeFileSync(path.join(tmpDir, 'sample.txt'), '0123456789abcdef', 'utf8');

  const proxy = createDevProxyServer({ staticDir: tmpDir });
  const proxyPort = await listen(proxy);

  try {
    // 1. Explicit byte range 206 Partial Content
    const rangeRes = await fetch(`http://127.0.0.1:${proxyPort}/sample.txt`, {
      headers: { Range: 'bytes=4-9' },
    });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers.get('accept-ranges'), 'bytes');
    assert.equal(rangeRes.headers.get('content-range'), 'bytes 4-9/16');
    assert.equal(rangeRes.headers.get('content-length'), '6');
    assert.equal(await rangeRes.text(), '456789');

    // 2. Suffix byte range 206 Partial Content
    const suffixRes = await fetch(`http://127.0.0.1:${proxyPort}/sample.txt`, {
      headers: { Range: 'bytes=-4' },
    });
    assert.equal(suffixRes.status, 206);
    assert.equal(suffixRes.headers.get('content-range'), 'bytes 12-15/16');
    assert.equal(await suffixRes.text(), 'cdef');

    // 3. Out-of-bounds and empty range return 416
    const oobRes = await fetch(`http://127.0.0.1:${proxyPort}/sample.txt`, {
      headers: { Range: 'bytes=999-1000' },
    });
    assert.equal(oobRes.status, 416);
    assert.equal(oobRes.headers.get('content-range'), 'bytes */16');

    const emptyRangeRes = await fetch(`http://127.0.0.1:${proxyPort}/sample.txt`, {
      headers: { Range: 'bytes=-' },
    });
    assert.equal(emptyRangeRes.status, 416);

    // 4. HEAD returns headers with empty body
    const headRes = await fetch(`http://127.0.0.1:${proxyPort}/sample.txt`, {
      method: 'HEAD',
    });
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers.get('content-length'), '16');
    assert.equal(headRes.headers.get('accept-ranges'), 'bytes');
    assert.equal(await headRes.text(), '');

    // 5. Malformed percent-encoding returns 400 Bad Request without crashing server
    const badUriRes = await fetch(`http://127.0.0.1:${proxyPort}/%E0%A4%A`);
    assert.equal(badUriRes.status, 400);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await closeServer(proxy);
  }
});

test('dev-proxy negotiates precompressed .br/.gz assets and applies immutable caching to hashed bundles', async () => {
  const zlib = await import('node:zlib');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'beatrice-precomp-'));
  const rawWasm = Buffer.from('0123456789abcdef'.repeat(32), 'utf8');
  const brWasm = zlib.brotliCompressSync(rawWasm);
  const gzWasm = zlib.gzipSync(rawWasm);

  fs.writeFileSync(path.join(tmpDir, 'index.html'), '<h1>Home</h1>', 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'nsh.128e393fa9.wasm'), rawWasm);
  fs.writeFileSync(path.join(tmpDir, 'nsh.128e393fa9.wasm.br'), brWasm);
  fs.writeFileSync(path.join(tmpDir, 'nsh.128e393fa9.wasm.gz'), gzWasm);

  const proxy = createDevProxyServer({ staticDir: tmpDir });
  const proxyPort = await listen(proxy);

  const rawReq = (method, reqPath, headers = {}) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        { host: '127.0.0.1', port: proxyPort, path: reqPath, method, headers },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
        },
      );
      req.on('error', reject);
      req.end();
    });
  const rawGet = (reqPath, headers = {}) => rawReq('GET', reqPath, headers);

  try {
    // 1. Prefers .br over .gz when both are accepted, preserves original MIME type, immutable cache & accept-ranges: none
    const brRes = await rawGet('/nsh.128e393fa9.wasm', { 'accept-encoding': 'gzip, deflate, br' });
    assert.equal(brRes.status, 200);
    assert.equal(brRes.headers['content-encoding'], 'br');
    assert.equal(brRes.headers['content-type'], 'application/wasm');
    assert.equal(brRes.headers['vary'], 'Accept-Encoding');
    assert.equal(brRes.headers['accept-ranges'], 'none');
    assert.equal(brRes.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.deepEqual(zlib.brotliDecompressSync(brRes.body), rawWasm);

    // 1b. HEAD with br returns compressed size and empty body
    const headBr = await rawReq('HEAD', '/nsh.128e393fa9.wasm', { 'accept-encoding': 'br' });
    assert.equal(headBr.status, 200);
    assert.equal(headBr.headers['content-encoding'], 'br');
    assert.equal(headBr.headers['content-length'], String(brWasm.length));
    assert.equal(headBr.body.length, 0);

    // 2. Respects q=0 exclusion (including whitespace before `;`) and falls back to .gz
    const gzRes = await rawGet('/nsh.128e393fa9.wasm', { 'accept-encoding': 'br ; q=0, gzip' });
    assert.equal(gzRes.status, 200);
    assert.equal(gzRes.headers['content-encoding'], 'gzip');
    assert.deepEqual(zlib.gunzipSync(gzRes.body), rawWasm);

    // 3. index.html always uses no-cache and advertises accept-ranges: bytes when uncompressed
    const htmlRes = await rawGet('/', { 'accept-encoding': 'identity' });
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers['cache-control'], 'no-cache');
    assert.equal(htmlRes.headers['accept-ranges'], 'bytes');
    assert.equal(htmlRes.headers['content-encoding'], undefined);

    // 4. Range requests bypass precompressed files and still include Vary: Accept-Encoding
    const rangeRes = await rawGet('/nsh.128e393fa9.wasm', {
      'accept-encoding': 'br, gzip',
      range: 'bytes=0-15',
    });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers['content-encoding'], undefined);
    assert.equal(rangeRes.headers['vary'], 'Accept-Encoding');
    assert.equal(rangeRes.body.toString('utf8'), '0123456789abcdef');

    // 5. Encoded NUL byte returns 400 Bad Request without crashing fs.stat
    const nulRes = await rawGet('/%00');
    assert.equal(nulRes.status, 400);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await closeServer(proxy);
  }
});

test('dev-proxy WS upgrade strips Origin/extensions, forwards subprotocol & auth, and cleanly handles non-101 rejection', async () => {
  let capturedHeaders = null;
  let rejectNext = false;

  const mockNode = http.createServer((_req, res) => {
    res.writeHead(404);
    res.end();
  });

  mockNode.on('upgrade', (req, socket) => {
    capturedHeaders = { ...req.headers };
    if (rejectNext) {
      socket.write('HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain\r\nContent-Length: 9\r\n\r\nforbidden');
      socket.end();
      return;
    }
    const key = req.headers['sec-websocket-key'];
    const accept = crypto
      .createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    socket.end();
  });

  const nodePort = await listen(mockNode);
  const proxy = createDevProxyServer({ nodeUrl: `http://127.0.0.1:${nodePort}` });
  const proxyPort = await listen(proxy);

  try {
    // 1. Clean headers on upgrade
    const head101 = await new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString('base64');
      const sock = net.connect(proxyPort, '127.0.0.1', () => {
        sock.write(
          'GET /_node/cc-mgr?session_id=s1&token=jwt-123 HTTP/1.1\r\n' +
            `Host: 127.0.0.1:${proxyPort}\r\n` +
            'Origin: http://127.0.0.1:8788\r\n' +
            'Cookie: session=abc\r\n' +
            'Upgrade: websocket\r\n' +
            'Connection: Upgrade\r\n' +
            `Sec-WebSocket-Key: ${key}\r\n` +
            'Sec-WebSocket-Version: 13\r\n' +
            'Sec-WebSocket-Protocol: json\r\n' +
            'Sec-WebSocket-Extensions: permessage-deflate; client_max_window_bits\r\n\r\n',
        );
      });
      let buf = Buffer.alloc(0);
      sock.on('data', (c) => {
        buf = Buffer.concat([buf, c]);
      });
      sock.on('end', () => resolve(buf.toString('utf8')));
      sock.on('error', reject);
    });

    assert.match(head101, /^HTTP\/1\.1 101 /);
    assert.equal(capturedHeaders.authorization, 'Bearer jwt-123');
    assert.equal(capturedHeaders['sec-websocket-protocol'], 'json');
    assert.equal(capturedHeaders.origin, undefined);
    assert.equal(capturedHeaders['sec-websocket-extensions'], undefined);
    assert.equal(capturedHeaders.cookie, undefined);

    // 2. Non-101 upstream HTTP rejection cleanly forwards status and closes client socket
    rejectNext = true;
    const head403 = await new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString('base64');
      const sock = net.connect(proxyPort, '127.0.0.1', () => {
        sock.write(
          'GET /_node/cc-mgr?session_id=s1&token=jwt-123 HTTP/1.1\r\n' +
            `Host: 127.0.0.1:${proxyPort}\r\n` +
            'Upgrade: websocket\r\n' +
            'Connection: Upgrade\r\n' +
            `Sec-WebSocket-Key: ${key}\r\n` +
            'Sec-WebSocket-Version: 13\r\n\r\n',
        );
      });
      let buf = Buffer.alloc(0);
      sock.on('data', (c) => {
        buf = Buffer.concat([buf, c]);
      });
      sock.on('end', () => resolve(buf.toString('utf8')));
      sock.on('error', reject);
    });

    assert.match(head403, /^HTTP\/1\.1 403 Forbidden/);
    assert.match(head403, /forbidden$/);
  } finally {
    await Promise.all([closeServer(proxy), closeServer(mockNode)]);
  }
});
