(function (root) {
  'use strict';

  const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
  const MODEL_OPTIONS = [
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Fast & Default)' },
    { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
    { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
    { id: 'gemini-4-argon', label: 'Gemini 4 Argon' },
  ];

  const KEY_STORAGE = 'skillswap_gemini_api_key';
  const MODEL_STORAGE = 'skillswap_gemini_model';
  const HISTORY_STORAGE = 'skillswap_gemini_chat_history';

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatInlineMarkdown(escapedLine) {
    return escapedLine
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }

  function renderMarkdownSafe(rawText) {
    const text = String(rawText || '');
    const segments = text.split(/```(?:[a-zA-Z0-9_-]+)?\n?([\s\S]*?)```/g);
    const htmlParts = [];

    for (let i = 0; i < segments.length; i++) {
      if (i % 2 === 1) {
        htmlParts.push(`<pre><code>${escapeHtml(segments[i].trim())}</code></pre>`);
        continue;
      }

      const lines = segments[i].split(/\r?\n/);
      let listItems = [];
      let paraLines = [];

      const flushPara = () => {
        if (paraLines.length > 0) {
          htmlParts.push(`<p>${paraLines.map((l) => formatInlineMarkdown(escapeHtml(l))).join('<br />')}</p>`);
          paraLines = [];
        }
      };

      const flushList = () => {
        if (listItems.length > 0) {
          htmlParts.push(
            `<ul>${listItems.map((item) => `<li>${formatInlineMarkdown(escapeHtml(item))}</li>`).join('')}</ul>`
          );
          listItems = [];
        }
      };

      for (const line of lines) {
        const trimmed = line.trim();
        const bulletMatch = line.match(/^\s*[-*]\s+(.+)$/);
        if (!trimmed) {
          flushList();
          flushPara();
        } else if (bulletMatch) {
          flushPara();
          listItems.push(bulletMatch[1]);
        } else {
          flushList();
          paraLines.push(line);
        }
      }
      flushList();
      flushPara();
    }

    return htmlParts.join('') || `<p>${escapeHtml(text)}</p>`;
  }

  function buildSkillSwapContext() {
    try {
      const store = root.SkillSwapAppStore;
      if (!store) return '';
      const state = store.getState();
      const member = store.getActiveMember();
      if (!state || !member) return '';

      const activeBookings = (state.bookings || [])
        .filter((b) => b.learnerId === member.id && b.status === 'Booked')
        .map((b) => `${b.skillTitle} with ${b.mentorName} (${b.creditsSpent} cr)`);

      const offersSummary = (state.offers || [])
        .slice(0, 14)
        .map((o) => `${o.id}: "${o.title}" by ${o.mentorName} (${o.category}, ${o.difficulty}, ${o.durationMinutes}m, ${o.creditCost} cr)`)
        .join('; ');

      return [
        `Active member: ${member.name} (${member.role}), Credit balance: ${member.credits} credits.`,
        `Active learner bookings (${activeBookings.length}/3): ${activeBookings.join('; ') || 'None'}.`,
        `Marketplace offers: ${offersSummary}`,
      ].join('\n');
    } catch (_err) {
      return '';
    }
  }

  function extractGeminiText(data) {
    const candidate = data && Array.isArray(data.candidates) ? data.candidates[0] : null;
    if (!candidate) {
      const reason = data && data.promptFeedback && data.promptFeedback.blockReason;
      if (reason) throw new Error(`Response blocked (${reason}).`);
      throw new Error('Gemini returned an empty response.');
    }
    const parts = candidate.content && Array.isArray(candidate.content.parts)
      ? candidate.content.parts
      : [];
    const text = parts
      .map((p) => (typeof p.text === 'string' ? p.text : ''))
      .join('')
      .trim();
    if (!text) {
      throw new Error(`No response text returned (${candidate.finishReason || 'unknown'}).`);
    }
    return text;
  }

  async function requestGeminiReply({ messages, model, localApiKey, context, fetchFn }) {
    const doFetch = fetchFn || root.fetch.bind(root);
    const selectedModel = (model || DEFAULT_MODEL).trim() || DEFAULT_MODEL;

    // 1. Prefer Vercel serverless endpoint (/api/gemini) so server key remains secret
    let serverErrMsg = '';
    try {
      const serverRes = await doFetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: selectedModel,
          messages,
          context,
        }),
      });

      if (serverRes.ok) {
        const data = await serverRes.json();
        if (data && typeof data.reply === 'string') {
          return { reply: data.reply, source: 'server', model: data.model || selectedModel };
        }
      }

      const canFallbackToLocal =
        serverRes.status === 404 ||
        serverRes.status === 405 ||
        serverRes.status === 501 ||
        serverRes.status === 503;

      if (!canFallbackToLocal) {
        const errData = await serverRes.json().catch(() => ({}));
        serverErrMsg = (errData && errData.error) || `Server error (${serverRes.status}).`;
      }
    } catch (_networkErr) {
      // Static server / offline network error -> allow local key fallback if configured
    }

    if (serverErrMsg) {
      throw new Error(serverErrMsg);
    }

    // 2. Fallback to browser BYO Gemini API key (for static local server / Netlify)
    const cleanKey = String(localApiKey || '').trim();
    if (!cleanKey) {
      const err = new Error('NO_API_KEY');
      err.code = 'NO_API_KEY';
      throw err;
    }

    const systemText = [
      'You are Swappy AI, a helpful assistant inside SkillSwap. Answer any question clearly and concisely.',
      context ? `Current SkillSwap session context:\n${context}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const contents = messages.slice(-20).map((m) => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(m.text || '').trim() }],
    }));

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      selectedModel
    )}:generateContent`;

    const directRes = await doFetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': cleanKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 2048,
        },
      }),
    });

    const directData = await directRes.json().catch(() => ({}));
    if (!directRes.ok) {
      const msg =
        (directData && directData.error && directData.error.message) ||
        `Gemini API request failed (${directRes.status}).`;
      throw new Error(msg);
    }

    return {
      reply: extractGeminiText(directData),
      source: 'direct',
      model: selectedModel,
    };
  }

  function loadStored(storage, key, fallback) {
    try {
      const val = storage.getItem(key);
      return val !== null ? val : fallback;
    } catch (_e) {
      return fallback;
    }
  }

  function saveStored(storage, key, value) {
    try {
      if (value === null || value === '') {
        storage.removeItem(key);
      } else {
        storage.setItem(key, value);
      }
    } catch (_e) {
      // Ignore storage errors
    }
  }

  function initChatWidget() {
    if (typeof document === 'undefined') return;

    let messages = [];
    try {
      const savedHistory = sessionStorage.getItem(HISTORY_STORAGE);
      if (savedHistory) {
        const parsed = JSON.parse(savedHistory);
        if (Array.isArray(parsed)) messages = parsed;
      }
    } catch (_e) {
      messages = [];
    }

    let isOpen = false;
    let isLoading = false;
    let showSettings = false;
    let apiKey = loadStored(localStorage, KEY_STORAGE, '');
    let model = loadStored(localStorage, MODEL_STORAGE, DEFAULT_MODEL);
    let lastError = '';

    const container = document.createElement('div');
    container.id = 'skillswap-chat-root';
    container.innerHTML = `
      <button type="button" id="chat-fab" class="chat-fab" aria-expanded="false" aria-controls="chat-panel">
        <span class="chat-fab-dot" aria-hidden="true"></span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        <span>Ask Gemini AI</span>
      </button>

      <section id="chat-panel" class="chat-panel" role="dialog" aria-label="Gemini AI Chatbot" hidden>
        <header class="chat-header">
          <div class="chat-header-title">
            <span class="chat-avatar" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
              </svg>
            </span>
            <div>
              <h2>Swappy AI Assistant</h2>
              <small id="chat-model-label"></small>
            </div>
          </div>
          <div class="chat-header-actions">
            <button type="button" id="chat-settings-btn" class="chat-icon-btn" title="Gemini API Settings" aria-label="Gemini API settings">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
            <button type="button" id="chat-clear-btn" class="chat-icon-btn" title="Clear conversation" aria-label="Clear conversation">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              </svg>
            </button>
            <button type="button" id="chat-close-btn" class="chat-icon-btn" title="Close chat" aria-label="Close chat">&times;</button>
          </div>
        </header>

        <div id="chat-settings-drawer" class="chat-settings" hidden>
          <p class="chat-settings-note">
            On <strong>Vercel</strong>, set <code>GEMINI_API_KEY</code> in Environment Variables (no browser key needed). For local/static use, enter your Gemini API key below (saved only in this browser):
          </p>
          <div class="form-field">
            <label for="chat-model-select" class="form-label">Gemini Model</label>
            <select id="chat-model-select" class="select"></select>
          </div>
          <div class="form-field">
            <label for="chat-apikey-input" class="form-label">Local Gemini API Key (optional fallback)</label>
            <div class="chat-settings-row">
              <input id="chat-apikey-input" type="password" class="input" placeholder="AIza..." autocomplete="off" />
              <button type="button" id="chat-save-key-btn" class="btn btn-primary btn-sm">Save</button>
              <button type="button" id="chat-clear-key-btn" class="btn btn-secondary btn-sm">Clear</button>
            </div>
          </div>
        </div>

        <div id="chat-messages" class="chat-messages" aria-live="polite"></div>

        <form id="chat-form" class="chat-form">
          <label for="chat-input" class="sr-only">Ask any question</label>
          <textarea
            id="chat-input"
            class="chat-input"
            rows="1"
            placeholder="Ask me anything..."
          ></textarea>
          <button type="submit" id="chat-send-btn" class="btn btn-primary btn-sm">Send</button>
        </form>
      </section>
    `;
    document.body.appendChild(container);

    const fab = document.getElementById('chat-fab');
    const panel = document.getElementById('chat-panel');
    const modelLabel = document.getElementById('chat-model-label');
    const settingsBtn = document.getElementById('chat-settings-btn');
    const clearBtn = document.getElementById('chat-clear-btn');
    const closeBtn = document.getElementById('chat-close-btn');
    const settingsDrawer = document.getElementById('chat-settings-drawer');
    const modelSelect = document.getElementById('chat-model-select');
    const apiKeyInput = document.getElementById('chat-apikey-input');
    const saveKeyBtn = document.getElementById('chat-save-key-btn');
    const clearKeyBtn = document.getElementById('chat-clear-key-btn');
    const messagesEl = document.getElementById('chat-messages');
    const form = document.getElementById('chat-form');
    const input = document.getElementById('chat-input');
    const sendBtn = document.getElementById('chat-send-btn');

    function persistHistory() {
      try {
        sessionStorage.setItem(HISTORY_STORAGE, JSON.stringify(messages.slice(-30)));
      } catch (_e) {
        // Ignore storage errors
      }
    }

    function renderChat() {
      panel.hidden = !isOpen;
      fab.setAttribute('aria-expanded', String(isOpen));
      settingsDrawer.hidden = !showSettings;

      modelLabel.textContent = `Powered by Gemini (${model})`;
      modelSelect.innerHTML = MODEL_OPTIONS.map(
        (m) => `<option value="${escapeHtml(m.id)}" ${m.id === model ? 'selected' : ''}>${escapeHtml(m.label)}</option>`
      ).join('');
      if (apiKeyInput.value !== apiKey) {
        apiKeyInput.value = apiKey;
      }

      sendBtn.disabled = isLoading;
      input.disabled = isLoading;

      if (messages.length === 0 && !isLoading) {
        messagesEl.innerHTML = `
          <div class="chat-welcome">
            <p><strong>Hi! Ask me any question</strong> — coding, math, study topics, writing, or what skills to book on SkillSwap.</p>
            <div class="chat-prompts">
              <button type="button" class="chat-prompt-chip" data-chat-prompt="What SkillSwap offers can I afford right now?">What can I afford right now?</button>
              <button type="button" class="chat-prompt-chip" data-chat-prompt="Explain dynamic programming with a simple example.">Explain dynamic programming</button>
              <button type="button" class="chat-prompt-chip" data-chat-prompt="How do SkillSwap credits and cancellation refunds work?">How do refunds work?</button>
            </div>
          </div>
          ${lastError ? `<div class="chat-msg chat-msg-error">${escapeHtml(lastError)}</div>` : ''}
        `;
      } else {
        const itemsHtml = messages
          .map((m) =>
            m.role === 'user'
              ? `<div class="chat-msg chat-msg-user">${renderMarkdownSafe(m.text)}</div>`
              : `<div class="chat-msg chat-msg-model">${renderMarkdownSafe(m.text)}</div>`
          )
          .join('');
        const loadingHtml = isLoading
          ? `<div class="chat-msg chat-msg-model"><div class="chat-typing" aria-label="Thinking"><span></span><span></span><span></span></div></div>`
          : '';
        const errHtml = lastError
          ? `<div class="chat-msg chat-msg-error">${escapeHtml(lastError)}</div>`
          : '';
        messagesEl.innerHTML = itemsHtml + loadingHtml + errHtml;
      }

      messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    async function sendMessage(rawText) {
      const text = String(rawText || '').trim();
      if (!text || isLoading) return;

      lastError = '';
      messages.push({ role: 'user', text });
      persistHistory();
      input.value = '';
      input.style.height = '';
      isLoading = true;
      renderChat();

      try {
        const res = await requestGeminiReply({
          messages,
          model,
          localApiKey: apiKey,
          context: buildSkillSwapContext(),
        });
        messages.push({ role: 'model', text: res.reply });
        persistHistory();
      } catch (err) {
        if (err && err.code === 'NO_API_KEY') {
          messages.pop();
          persistHistory();
          input.value = text;
          showSettings = true;
          lastError =
            'Gemini API key not configured yet. Add GEMINI_API_KEY on Vercel or paste your Gemini API key in Settings above.';
        } else {
          lastError = err && err.message ? err.message : 'Unable to reach Gemini right now.';
        }
      } finally {
        isLoading = false;
        renderChat();
        if (isOpen) input.focus();
      }
    }

    fab.addEventListener('click', () => {
      isOpen = !isOpen;
      renderChat();
      if (isOpen) input.focus();
    });

    closeBtn.addEventListener('click', () => {
      isOpen = false;
      renderChat();
    });

    settingsBtn.addEventListener('click', () => {
      showSettings = !showSettings;
      renderChat();
    });

    clearBtn.addEventListener('click', () => {
      messages = [];
      lastError = '';
      persistHistory();
      renderChat();
    });

    modelSelect.addEventListener('change', () => {
      model = modelSelect.value;
      saveStored(localStorage, MODEL_STORAGE, model);
      renderChat();
    });

    saveKeyBtn.addEventListener('click', () => {
      apiKey = apiKeyInput.value.trim();
      saveStored(localStorage, KEY_STORAGE, apiKey);
      lastError = '';
      if (apiKey) showSettings = false;
      renderChat();
    });

    clearKeyBtn.addEventListener('click', () => {
      apiKey = '';
      apiKeyInput.value = '';
      saveStored(localStorage, KEY_STORAGE, '');
      renderChat();
    });

    messagesEl.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-chat-prompt]');
      if (chip) {
        sendMessage(chip.getAttribute('data-chat-prompt'));
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      sendMessage(input.value);
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage(input.value);
      }
    });

    input.addEventListener('input', () => {
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 110)}px`;
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) {
        isOpen = false;
        renderChat();
      }
    });

    renderChat();
  }

  root.SkillSwapChat = {
    DEFAULT_MODEL,
    MODEL_OPTIONS,
    renderMarkdownSafe,
    extractGeminiText,
    requestGeminiReply,
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initChatWidget);
  }
})(typeof self !== 'undefined' ? self : this);
