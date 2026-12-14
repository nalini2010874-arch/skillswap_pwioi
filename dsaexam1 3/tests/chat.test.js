'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const apiHandler = require('../api/gemini.js');

const chatSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'chat.js'), 'utf8');
const sandbox = {
  Date,
  Math,
  Number,
  String,
  Array,
  Object,
  JSON,
  encodeURIComponent,
};
sandbox.self = sandbox;
vm.runInNewContext(chatSource, sandbox, { filename: 'js/chat.js' });
const Chat = sandbox.SkillSwapChat;

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    ended: false,
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      this.ended = true;
      return this;
    },
    end() {
      this.ended = true;
      return this;
    },
  };
  return res;
}

async function run() {
  assert.ok(Chat, 'SkillSwapChat should attach to global object');

  // 1. Markdown & XSS escaping
  const safeHtml = Chat.renderMarkdownSafe(
    'Hello **World** `<img src=x onerror=alert(1)>`\n\n- Item <script>alert(1)</script>\n\n```js\nconst a = 1 < 2;\n```'
  );
  assert.ok(safeHtml.includes('<strong>World</strong>'));
  assert.ok(safeHtml.includes('<code>&lt;img src=x onerror=alert(1)&gt;</code>'));
  assert.ok(safeHtml.includes('<ul><li>Item &lt;script&gt;alert(1)&lt;/script&gt;</li></ul>'));
  assert.ok(safeHtml.includes('<pre><code>const a = 1 &lt; 2;</code></pre>'));
  assert.ok(!safeHtml.includes('<script>'));

  // 2. requestGeminiReply uses /api/gemini when server succeeds
  const serverRes = await Chat.requestGeminiReply({
    messages: [{ role: 'user', text: 'Hi' }],
    model: 'gemini-3.5-flash-lite',
    context: 'test context',
    fetchFn: async (url) => {
      assert.strictEqual(url, '/api/gemini');
      return {
        ok: true,
        status: 200,
        json: async () => ({ reply: 'Hello from server!', model: 'gemini-3.5-flash-lite' }),
      };
    },
  });
  assert.strictEqual(serverRes.source, 'server');
  assert.strictEqual(serverRes.reply, 'Hello from server!');

  // 3. requestGeminiReply falls back to local key when /api/gemini returns 501/503
  let seenHeaderKey = '';
  const directRes = await Chat.requestGeminiReply({
    messages: [{ role: 'user', text: '2+2?' }],
    model: 'gemini-3.5-flash-lite',
    localApiKey: 'AIzaTestKey123',
    fetchFn: async (url, init) => {
      if (url === '/api/gemini') {
        return { ok: false, status: 501, json: async () => ({}) };
      }
      assert.ok(url.includes('generativelanguage.googleapis.com'));
      seenHeaderKey = init.headers['x-goog-api-key'];
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: '4' }] } }],
        }),
      };
    },
  });
  assert.strictEqual(seenHeaderKey, 'AIzaTestKey123');
  assert.strictEqual(directRes.source, 'direct');
  assert.strictEqual(directRes.reply, '4');

  // 4. requestGeminiReply throws NO_API_KEY when neither server nor local key exists
  let noKeyErr = null;
  try {
    await Chat.requestGeminiReply({
      messages: [{ role: 'user', text: 'Hi' }],
      fetchFn: async () => ({ ok: false, status: 503, json: async () => ({ code: 'MISSING_SERVER_KEY' }) }),
    });
  } catch (err) {
    noKeyErr = err;
  }
  assert.ok(noKeyErr && noKeyErr.code === 'NO_API_KEY');

  // 5. Vercel handler: rejects GET
  const resMethod = createMockRes();
  await apiHandler({ method: 'GET' }, resMethod);
  assert.strictEqual(resMethod.statusCode, 405);

  // 6. Vercel handler: reports missing server key
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const resNoKey = createMockRes();
  await apiHandler({ method: 'POST', body: { messages: [{ role: 'user', text: 'Hi' }] } }, resNoKey);
  assert.strictEqual(resNoKey.statusCode, 503);
  assert.strictEqual(resNoKey.body.code, 'MISSING_SERVER_KEY');

  // 7. Vercel handler: proxies cleanly when GEMINI_API_KEY is present
  const prevFetch = global.fetch;
  process.env.GEMINI_API_KEY = 'server-secret-key';
  global.fetch = async (url, init) => {
    assert.ok(url.includes('gemini-3.5-flash-lite:generateContent'));
    assert.strictEqual(init.headers['x-goog-api-key'], 'server-secret-key');
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'Mocked Gemini reply' }] } }],
      }),
    };
  };
  try {
    const resOk = createMockRes();
    await apiHandler(
      {
        method: 'POST',
        body: {
          model: 'gemini-3.5-flash-lite',
          messages: [{ role: 'user', text: 'What is SkillSwap?' }],
          context: 'Active member: Aarav',
        },
      },
      resOk
    );
    assert.strictEqual(resOk.statusCode, 200);
    assert.strictEqual(resOk.body.reply, 'Mocked Gemini reply');
  } finally {
    global.fetch = prevFetch;
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  }

  console.log('PASS  Gemini API serverless handler and chat client tests passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
