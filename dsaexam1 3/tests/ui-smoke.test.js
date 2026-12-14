'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const Domain = require('../js/domain.js');
const Seed = require('../js/seed.js');

const BASE_NOW = 1797240000000;

// Load js/ui.js into a clean sandboxed context
const uiSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'ui.js'), 'utf8');
const sandbox = {
  SkillSwapDomain: Domain,
  Date,
  Math,
  Number,
  String,
  Array,
  Object,
  JSON,
};
sandbox.self = sandbox;
vm.runInNewContext(uiSource, sandbox, { filename: 'js/ui.js' });

const UI = sandbox.SkillSwapUI;
assert.ok(UI, 'SkillSwapUI should attach to global object');

const state = Seed.createInitialState(BASE_NOW);
const uiState = {
  currentView: 'home',
  marketplace: {
    query: '',
    category: 'All',
    difficulty: 'All',
    sortBy: 'rating-desc',
  },
  walletFilter: 'All',
  sessionsTab: 'Booked',
  mentorDraft: {
    title: '',
    category: 'Programming',
    difficulty: 'Beginner',
    durationMinutes: 60,
    creditCost: 3,
    description: '',
    slotDate: '2026-12-20',
    slotTime: '14:00',
    slots: [],
    error: '',
  },
};

const landingHtml = UI.renderLandingView(state, uiState, BASE_NOW);
assert.ok(landingHtml.includes('Teach What You Know.'));
assert.ok(landingHtml.includes('2601010025'));
assert.ok(!landingHtml.includes('Edit Roll Number'));
assert.ok(!landingHtml.includes('roll-edit-form'));

const marketHtml = UI.renderMarketplaceView(state, uiState, BASE_NOW);
assert.ok(marketHtml.includes('Showing 14 of 14 offers'));
assert.ok(marketHtml.includes('FULLY BOOKED'));
assert.ok(marketHtml.includes('Your Offer'));

const walletHtml = UI.renderWalletView(state, uiState, BASE_NOW);
assert.ok(walletHtml.includes('Ledger Integrity Verified'));
assert.ok(walletHtml.includes('TXN-5001'));

const sessionsHtml = UI.renderSessionsView(state, uiState, BASE_NOW);
assert.ok(sessionsHtml.includes('BKG-9005'));
assert.ok(sessionsHtml.includes('Cancel &lt;2h: 50% refund (1 cr)'));

const mentorHtml = UI.renderMentorDeskView(state, uiState, BASE_NOW);
assert.ok(mentorHtml.includes('BKG-9003'));
assert.ok(mentorHtml.includes('Mark Completed (+3 cr)'));

const bookModalHtml = UI.renderBookingModal(state, 'OFF-104', 'OFF-104-S1', '', BASE_NOW);
assert.ok(bookModalHtml.includes('Figma UI/UX Prototyping from Scratch'));

const cancelModalHtml = UI.renderCancelModal(state, 'BKG-9005', BASE_NOW);
assert.ok(cancelModalHtml.includes('Cancel &amp; Refund +1 cr'));

const rateModalHtml = UI.renderRatingModal(state, 'BKG-9002', 5, 'Very helpful session!');
assert.ok(rateModalHtml.includes('Submit Rating'));
assert.ok(rateModalHtml.includes('Very helpful session!'));

const emptyMarketHtml = UI.renderMarketplaceView(
  state,
  {
    ...uiState,
    marketplace: { ...uiState.marketplace, query: 'zzznonexistentqueryzzz' },
  },
  BASE_NOW
);
const clearBtnMatches = emptyMarketHtml.match(/id="clear-marketplace-filters-btn"/g) || [];
assert.strictEqual(clearBtnMatches.length, 1, 'Clear button ID must remain unique in empty state');

console.log('PASS  All 5 views and 3 modals render cleanly with expected state');
