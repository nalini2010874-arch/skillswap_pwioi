# SkillSwap — Peer Skill Exchange & Time-Credit Platform

> **"Teach What You Know. Learn What You Love."**

SkillSwap is a responsive, zero-dependency HTML5 + CSS3 + Vanilla JavaScript web application with `localStorage` persistence. Students trade skills using virtual time credits instead of money.

## Project Structure

- `index.html` — Semantic HTML5 shell, accessible modals, responsive sidebar & mobile bottom navigation.
- `css/theme.css` — Typography, hero, home panels, and dark-mode layer on top of styles.css.
- `css/styles.css` — Modern SaaS styling with an indigo/violet palette, responsive breakpoints, and accessible contrast.
- `js/domain.js` — Pure, deterministic business logic, atomic state transitions, and wallet ledger integrity verification.
- `js/seed.js` — Initial demo dataset (5 demo members starting at 10 credits, 14 realistic skill offers across 7 categories, pre-seeded bookings & ledger entries).
- `js/store.js` — `localStorage` persistence wrapper (`skillswap_platform_state_v1`) with atomic commits and pub/sub reactivity.
- `js/ui.js` — XSS-safe view and modal renderers.
- `js/app.js` — Event handling, live combined search/filter/sort, and notifications.
- `js/chat.js` & `css/chat.css` — Floating Gemini AI chatbot widget (`Swappy AI Assistant`) for answering general and SkillSwap questions.
- `api/gemini.js` — Vercel Serverless Function proxy for `/api/gemini` using `process.env.GEMINI_API_KEY`.
- `tests/domain.test.js` — Automated unit/integration test suite (Node.js).
- `netlify.toml` & `vercel.json` — Ready-to-deploy static + Vercel serverless configurations.

## Gemini AI Chatbot Setup

- **On Vercel (recommended):** Add `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`, default `gemini-3.5-flash-lite`) in your Vercel Project → **Settings → Environment Variables**. The chatbot automatically uses `/api/gemini` so your API key stays server-side.
- **Locally with `.env`:** Put `GEMINI_API_KEY=...` in `.env` or `.env.local` and start `node server.js` (or `vercel dev`) so `/api/gemini` reads your key from the environment file.
- **Static-only hosting:** Click **Ask Gemini AI** → Settings gear icon and paste a Gemini API key (stored only in your browser's `localStorage`).

## Student Roll Number

- Shown on the landing page hero as an editable field (default placeholder `2601010025`). Type your own roll number and press **Save roll number**; it persists across refreshes and is also shown in the sidebar.

## Premium Features Included

- Dark mode toggle (remembers your choice), upcoming-sessions agenda, recommendations based on your booked categories, top-mentor leaderboard, wallet CSV export, toast notifications, and a confirmation dialog before **Reset Demo Data**.

## Known Issues

- Google Fonts load from the web; offline the app falls back to system fonts.
- Data lives in each browser's localStorage, so it is not shared between devices.

## Running Locally & Testing

```bash
# Run automated unit tests
node tests/domain.test.js

# Serve locally for live testing
python3 -m http.server 8080
```

## Deploying to Netlify or Vercel

- **Netlify:** Drag and drop the project folder to Netlify Drop, or connect the repository (`publish = "."`, no build step required).
- **Vercel:** Run `vercel --prod` from the project root or import the repository as a Static/Other framework project with output directory `.`.
