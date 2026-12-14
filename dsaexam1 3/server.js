'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT_DIR = __dirname;
const PORT = Number(process.env.PORT) || 8080;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function parseEnvFile(content) {
  const vars = {};
  for (const rawLine of String(content || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

function loadEnvFiles(rootDir) {
  const merged = {};
  for (const filename of ['.env', '.env.local']) {
    const fullPath = path.join(rootDir, filename);
    if (fs.existsSync(fullPath)) {
      const parsed = parseEnvFile(fs.readFileSync(fullPath, 'utf8'));
      for (const [k, v] of Object.entries(parsed)) {
        if (v !== '' || !(k in merged)) {
          merged[k] = v;
        }
      }
    }
  }
  for (const [k, v] of Object.entries(merged)) {
    if (!(k in process.env) || process.env[k] === '') {
      process.env[k] = v;
    }
  }
}

loadEnvFiles(ROOT_DIR);

const geminiHandler = require('./api/gemini.js');

function enhanceResponse(res) {
  res.status = function status(code) {
    res.statusCode = code;
    return res;
  };
  res.json = function json(payload) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(payload));
    return res;
  };
  return res;
}

function createServer() {
  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    let pathname;
    try {
      pathname = decodeURIComponent(reqUrl.pathname);
    } catch (_err) {
      res.statusCode = 400;
      res.end('Bad Request');
      return;
    }

    if (pathname === '/api/gemini') {
      geminiHandler(req, enhanceResponse(res));
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      res.end('Method Not Allowed');
      return;
    }

    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const filePath = path.resolve(ROOT_DIR, relPath);
    if (!filePath.startsWith(ROOT_DIR + path.sep) && filePath !== path.join(ROOT_DIR, 'index.html')) {
      res.statusCode = 403;
      res.end('Forbidden');
      return;
    }

    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.statusCode = 404;
        res.end('Not Found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(filePath).pipe(res);
    });
  });
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, () => {
    console.log(`SkillSwap running at http://localhost:${PORT} (Gemini API key: ${process.env.GEMINI_API_KEY ? 'loaded' : 'missing'})`);
  });
}

module.exports = {
  parseEnvFile,
  loadEnvFiles,
  createServer,
};
