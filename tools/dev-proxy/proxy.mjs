#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { URL } from 'node:url';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.png': 'image/png',
};

const HASHED_ASSET_RE = /\.[0-9a-f]{8,16}\.(?:js|mjs|css|wasm|bin|png|webp|svg|mp4)$/i;

function acceptsEncoding(header, encoding) {
  if (typeof header !== 'string' || !header) return false;
  for (const part of header.split(',')) {
    const [rawToken, ...params] = part.trim().toLowerCase().split(';');
    const token = rawToken.trim();
    if (token !== encoding) continue;
    const qParam = params.find((p) => p.trim().startsWith('q='));
    if (qParam) {
      const qVal = Number.parseFloat(qParam.trim().slice(2));
      if (!Number.isNaN(qVal) && qVal <= 0) return false;
    }
    return true;
  }
  return false;
}

function cacheControlForAsset(cleanRel) {
  if (cleanRel === 'index.html' || !HASHED_ASSET_RE.test(cleanRel)) {
    return 'no-cache';
  }
  return 'public, max-age=31536000, immutable';
}

function resolvePrecompressedVariant(fileAbs, acceptEncodingHeader, cb) {
  const candidates = [];
  if (acceptsEncoding(acceptEncodingHeader, 'br')) {
    candidates.push({ encoding: 'br', path: `${fileAbs}.br` });
  }
  if (acceptsEncoding(acceptEncodingHeader, 'gzip')) {
    candidates.push({ encoding: 'gzip', path: `${fileAbs}.gz` });
  }
  let idx = 0;
  const tryNext = () => {
    if (idx >= candidates.length) {
      cb(null);
      return;
    }
    const current = candidates[idx++];
    fs.stat(current.path, (err, st) => {
      if (!err && st.isFile()) {
        cb({ encoding: current.encoding, path: current.path, size: st.size });
      } else {
        tryNext();
      }
    });
  };
  tryNext();
}

function serveStaticFile(staticDir, req, rawPathname, res) {
  let pathname;
  try {
    pathname = decodeURIComponent(rawPathname);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain' });
    res.end('Bad Request');
    return;
  }
  if (pathname.includes('\0')) {
    res.writeHead(400, { 'content-type': 'text/plain' });
    res.end('Bad Request');
    return;
  }
  const cleanRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const rootAbs = path.resolve(staticDir);
  const fileAbs = path.resolve(rootAbs, cleanRel);
  if (fileAbs !== rootAbs && !fileAbs.startsWith(`${rootAbs}${path.sep}`)) {
    res.writeHead(403, { 'content-type': 'text/plain' });
    res.end('Forbidden');
    return;
  }
  fs.stat(fileAbs, (err, st) => {
    if (err || !st.isFile()) {
      if (cleanRel === 'favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(fileAbs).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const cacheControl = cacheControlForAsset(cleanRel);
    const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : '';
    const isHead = req.method === 'HEAD';

    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader.trim())) {
      const [startRaw, endRaw] = rangeHeader.trim().slice('bytes='.length).split('-');
      if (!startRaw && !endRaw) {
        res.writeHead(416, { 'content-range': `bytes */${st.size}` });
        res.end();
        return;
      }
      let start = startRaw ? Number.parseInt(startRaw, 10) : 0;
      let end = endRaw ? Number.parseInt(endRaw, 10) : st.size - 1;
      if (!startRaw && endRaw) {
        const suffix = Number.parseInt(endRaw, 10);
        start = Math.max(0, st.size - suffix);
        end = st.size - 1;
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= st.size || end < start) {
        res.writeHead(416, { 'content-range': `bytes */${st.size}` });
        res.end();
        return;
      }
      end = Math.min(end, st.size - 1);
      res.writeHead(206, {
        'content-type': contentType,
        'content-length': String(end - start + 1),
        'content-range': `bytes ${start}-${end}/${st.size}`,
        'accept-ranges': 'bytes',
        'cache-control': cacheControl,
        vary: 'Accept-Encoding',
      });
      if (isHead) {
        res.end();
        return;
      }
      const stream = fs.createReadStream(fileAbs, { start, end });
      stream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      stream.pipe(res);
      return;
    }

    const acceptEncoding = typeof req.headers['accept-encoding'] === 'string' ? req.headers['accept-encoding'] : '';
    resolvePrecompressedVariant(fileAbs, acceptEncoding, (compressed) => {
      const targetPath = compressed ? compressed.path : fileAbs;
      const targetSize = compressed ? compressed.size : st.size;
      const headers = {
        'content-type': contentType,
        'content-length': String(targetSize),
        'accept-ranges': compressed ? 'none' : 'bytes',
        'cache-control': cacheControl,
        vary: 'Accept-Encoding',
      };
      if (compressed) {
        headers['content-encoding'] = compressed.encoding;
      }
      res.writeHead(200, headers);
      if (isHead) {
        res.end();
        return;
      }
      const stream = fs.createReadStream(targetPath);
      stream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      stream.pipe(res);
    });
  });
}

function pickTarget(req, reqUrl, headerName, queryParam, fallbackUrl) {
  const fromHeader = req.headers[headerName];
  if (typeof fromHeader === 'string' && fromHeader.trim()) {
    return fromHeader.trim();
  }
  const fromQuery = reqUrl.searchParams.get(queryParam);
  if (fromQuery && fromQuery.trim()) {
    return fromQuery.trim();
  }
  return fallbackUrl;
}

function buildUpstreamUrl(baseUrl, strippedPathname, origSearchParams, stripKeys = []) {
  const target = new URL(baseUrl);
  const basePath = target.pathname.replace(/\/+$/, '');
  target.pathname = `${basePath}${strippedPathname.startsWith('/') ? strippedPathname : `/${strippedPathname}`}`;
  const nextParams = new URLSearchParams(origSearchParams);
  for (const key of stripKeys) nextParams.delete(key);
  const qs = nextParams.toString();
  target.search = qs ? `?${qs}` : '';
  return target;
}

function applyCorsHeaders(res, origin) {
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Accept, X-Target-Control-Plane, X-Target-Node, Cache-Control, Range',
  );
  res.setHeader('Access-Control-Expose-Headers', 'Content-Type, Content-Disposition, Content-Range, Accept-Ranges');
}

function filterRequestHeaders(headers, targetHost, extraHeaders = {}) {
  const out = {};
  for (const [k, v] of Object.entries(headers)) {
    if (v === undefined) continue;
    const lower = k.toLowerCase();
    if (
      lower === 'host' ||
      lower === 'connection' ||
      lower === 'x-target-control-plane' ||
      lower === 'x-target-node' ||
      lower === 'content-length'
    ) {
      if (lower === 'content-length' && v !== undefined) {
        out[k] = v;
      }
      continue;
    }
    out[k] = v;
  }
  out.host = targetHost;
  for (const [k, v] of Object.entries(extraHeaders)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function buildWsUpgradeHeaders(reqHeaders, targetHost, extraHeaders = {}) {
  const out = {
    host: targetHost,
    connection: 'Upgrade',
    upgrade: 'websocket',
  };
  const allowKeys = new Set([
    'sec-websocket-key',
    'sec-websocket-version',
    'sec-websocket-protocol',
    'user-agent',
  ]);
  for (const [k, v] of Object.entries(reqHeaders)) {
    if (v === undefined) continue;
    const lower = k.toLowerCase();
    if (allowKeys.has(lower)) {
      out[lower] = v;
    }
  }
  for (const [k, v] of Object.entries(extraHeaders)) {
    if (v !== undefined) out[k.toLowerCase()] = v;
  }
  return out;
}

function writeRawUpgradeResponse(socket, proxyRes, head) {
  const statusLine = `HTTP/${proxyRes.httpVersion || '1.1'} ${proxyRes.statusCode || 101} ${proxyRes.statusMessage || 'Switching Protocols'}\r\n`;
  let rawHeaders = statusLine;
  for (let i = 0; i < proxyRes.rawHeaders.length; i += 2) {
    rawHeaders += `${proxyRes.rawHeaders[i]}: ${proxyRes.rawHeaders[i + 1]}\r\n`;
  }
  rawHeaders += '\r\n';
  socket.write(rawHeaders);
  if (head && head.length > 0) {
    socket.write(head);
  }
}

export function createDevProxyServer(options = {}) {
  const cpFallback = options.controlPlaneUrl ?? process.env.BEATRICE_CP_URL ?? 'http://127.0.0.1:8000';
  const nodeFallback = options.nodeUrl ?? process.env.BEATRICE_NODE_URL ?? 'http://127.0.0.1:8001';
  const nshWebFallback = options.nshWebUrl ?? process.env.NSH_WEB_URL ?? 'http://127.0.0.1:8790';
  const staticDirRaw = options.staticDir ?? process.env.BEATRICE_WEB_STATIC_DIR;
  const staticDir = staticDirRaw && staticDirRaw.trim() ? path.resolve(staticDirRaw.trim()) : null;

  const server = http.createServer((req, res) => {
    let reqUrl;
    try {
      reqUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    } catch {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }
    applyCorsHeaders(res, typeof req.headers.origin === 'string' ? req.headers.origin : '*');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    let upstreamUrl;
    if (reqUrl.pathname === '/_cp' || reqUrl.pathname.startsWith('/_cp/')) {
      const base = pickTarget(req, reqUrl, 'x-target-control-plane', '_cp', cpFallback);
      const subPath = reqUrl.pathname.slice('/_cp'.length) || '/';
      upstreamUrl = buildUpstreamUrl(base, subPath, reqUrl.searchParams, ['_cp']);
    } else if (reqUrl.pathname === '/_node' || reqUrl.pathname.startsWith('/_node/')) {
      const base = pickTarget(req, reqUrl, 'x-target-node', '_node', nodeFallback);
      const subPath = reqUrl.pathname.slice('/_node'.length) || '/';
      upstreamUrl = buildUpstreamUrl(base, subPath, reqUrl.searchParams, ['_node']);
    } else if (staticDir) {
      serveStaticFile(staticDir, req, reqUrl.pathname, res);
      return;
    } else {
      upstreamUrl = buildUpstreamUrl(nshWebFallback, reqUrl.pathname, reqUrl.searchParams);
    }

    const client = upstreamUrl.protocol === 'https:' ? https : http;
    const proxyReq = client.request(
      upstreamUrl,
      {
        method: req.method,
        headers: filterRequestHeaders(req.headers, upstreamUrl.host),
      },
      (proxyRes) => {
        if ((proxyRes.statusCode || 0) >= 400) {
          console.error(
            `[dev-proxy] HTTP ${proxyRes.statusCode} ${req.method} ${upstreamUrl.origin}${upstreamUrl.pathname}`,
          );
        }
        const headers = { ...proxyRes.headers };
        // Ensure SSE streams flush immediately without buffering/compression issues
        if (String(headers['content-type'] || '').includes('text/event-stream')) {
          headers['cache-control'] = 'no-cache, no-transform';
          headers['x-accel-buffering'] = 'no';
        }
        applyCorsHeaders(res, typeof req.headers.origin === 'string' ? req.headers.origin : '*');
        res.writeHead(proxyRes.statusCode || 502, proxyRes.statusMessage, headers);
        res.flushHeaders?.();
        proxyRes.on('data', (chunk) => {
          res.write(chunk);
        });
        proxyRes.on('end', () => {
          res.end();
        });
        proxyRes.on('error', () => {
          if (!res.writableEnded) res.end();
        });
      },
    );

    proxyReq.on('error', (err) => {
      console.error(
        `[dev-proxy] HTTP upstream error (${upstreamUrl.origin}${upstreamUrl.pathname}): ${err.code || ''} ${err.message}`.trim(),
      );
      if (!res.headersSent) {
        res.writeHead(502, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'proxy_upstream_error', detail: err.message }));
      } else if (!res.writableEnded) {
        res.end();
      }
    });

    req.on('aborted', () => {
      proxyReq.destroy();
    });
    req.pipe(proxyReq);
  });

  server.on('upgrade', (req, clientSocket, clientHead) => {
    let reqUrl;
    try {
      reqUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    } catch {
      console.error('[dev-proxy] WS malformed URL');
      clientSocket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      clientSocket.destroy();
      return;
    }

    let upstreamUrl;
    const extraHeaders = {
      connection: req.headers.connection || 'Upgrade',
      upgrade: req.headers.upgrade || 'websocket',
    };

    if (reqUrl.pathname.startsWith('/_node/')) {
      const base = pickTarget(req, reqUrl, 'x-target-node', '_node', nodeFallback);
      const token = reqUrl.searchParams.get('token');
      if (token) {
        extraHeaders.authorization = `Bearer ${token}`;
      }
      const subPath = reqUrl.pathname.slice('/_node'.length) || '/';
      upstreamUrl = buildUpstreamUrl(base, subPath, reqUrl.searchParams, ['token', '_node']);
    } else if (reqUrl.pathname.startsWith('/_cp/')) {
      const base = pickTarget(req, reqUrl, 'x-target-control-plane', '_cp', cpFallback);
      const token = reqUrl.searchParams.get('token');
      if (token) {
        extraHeaders.authorization = `Bearer ${token}`;
      }
      const subPath = reqUrl.pathname.slice('/_cp'.length) || '/';
      upstreamUrl = buildUpstreamUrl(base, subPath, reqUrl.searchParams, ['token', '_cp']);
    } else {
      upstreamUrl = buildUpstreamUrl(nshWebFallback, reqUrl.pathname, reqUrl.searchParams);
    }

    if (upstreamUrl.protocol === 'ws:') upstreamUrl.protocol = 'http:';
    if (upstreamUrl.protocol === 'wss:') upstreamUrl.protocol = 'https:';

    console.log(`[dev-proxy] WS upgrade -> ${upstreamUrl.origin}${upstreamUrl.pathname}`);

    const client = upstreamUrl.protocol === 'https:' ? https : http;
    const upstreamReq = client.request(upstreamUrl, {
      method: 'GET',
      agent: false,
      headers: buildWsUpgradeHeaders(req.headers, upstreamUrl.host, extraHeaders),
    });

    const abortUpstream = () => {
      if (!upstreamReq.destroyed) upstreamReq.destroy();
    };
    clientSocket.once('error', abortUpstream);

    upstreamReq.on('upgrade', (proxyRes, upstreamSocket, upstreamHead) => {
      clientSocket.removeListener('error', abortUpstream);
      console.log(`[dev-proxy] WS 101 ${upstreamUrl.origin}${upstreamUrl.pathname}`);
      writeRawUpgradeResponse(clientSocket, proxyRes, upstreamHead);
      if (clientHead && clientHead.length > 0) {
        upstreamSocket.write(clientHead);
      }
      upstreamSocket.pipe(clientSocket);
      clientSocket.pipe(upstreamSocket);

      const teardown = () => {
        if (!upstreamSocket.destroyed) upstreamSocket.destroy();
        if (!clientSocket.destroyed) clientSocket.destroy();
      };
      upstreamSocket.on('error', teardown);
      clientSocket.on('error', teardown);
      upstreamSocket.on('close', () => {
        if (!clientSocket.destroyed) clientSocket.end();
      });
      clientSocket.on('close', () => {
        if (!upstreamSocket.destroyed) upstreamSocket.end();
      });
    });

    upstreamReq.on('response', (proxyRes) => {
      clientSocket.removeListener('error', abortUpstream);
      console.error(
        `[dev-proxy] WS rejected (${proxyRes.statusCode}) ${upstreamUrl.origin}${upstreamUrl.pathname}`,
      );
      const chunks = [];
      let total = 0;
      proxyRes.on('data', (c) => {
        if (total < 512) {
          chunks.push(c);
          total += c.length;
        }
      });
      proxyRes.on('end', () => {
        const snippet = Buffer.concat(chunks).toString('utf8').slice(0, 512).replace(/\s+/g, ' ').trim();
        if (snippet) {
          console.error(
            `[dev-proxy] WS rejected (${proxyRes.statusCode}) body ${upstreamUrl.origin}${upstreamUrl.pathname}: ${snippet}`,
          );
        }
        if (!clientSocket.destroyed) clientSocket.end();
      });
      proxyRes.on('error', () => {
        if (!clientSocket.destroyed) clientSocket.destroy();
      });
      writeRawUpgradeResponse(clientSocket, proxyRes, null);
      proxyRes.pipe(clientSocket);
    });

    upstreamReq.on('error', (err) => {
      clientSocket.removeListener('error', abortUpstream);
      console.error(
        `[dev-proxy] WS upstream error (${upstreamUrl.origin}${upstreamUrl.pathname}): ${err.code || ''} ${err.message}`.trim(),
      );
      if (!clientSocket.destroyed) {
        clientSocket.write(`HTTP/1.1 502 Bad Gateway\r\nContent-Type: text/plain\r\n\r\n${err.message}`);
        clientSocket.destroy();
      }
    });

    upstreamReq.end();
  });

  return server;
}

if (import.meta.main) {
  const port = Number(process.env.PROXY_PORT || 8780);
  const host = process.env.PROXY_HOST || '127.0.0.1';
  const server = createDevProxyServer();
  server.listen(port, host, () => {
    console.log(
      `Beatrice NSH dev proxy listening on http://${host}:${port} (NSH_WEB_URL=${process.env.NSH_WEB_URL || 'http://127.0.0.1:8790'})`,
    );
  });
}
