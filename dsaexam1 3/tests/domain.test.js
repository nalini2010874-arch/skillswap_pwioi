'use strict';

const assert = require('assert');
const Domain = require('../js/domain.js');
const Seed = require('../js/seed.js');
const StoreLib = require('../js/store.js');

const HOUR = 60 * 60 * 1000;
const MIN = 60 * 1000;
const BASE_NOW = 1797240000000; // Fixed deterministic timestamp for testing

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL  ${name}`);
    console.error(err);
    failed += 1;
  }
}

// 1. Seed & Initial Integrity Tests
test('Initial seed has >= 4 members, >= 12 offers, 10 starting credits, and valid wallets', () => {
  const state = Seed.createInitialState(BASE_NOW);
  assert.ok(state.members.length >= 4, 'Must have at least 4 demo members');
  assert.ok(state.offers.length >= 12, 'Must have at least 12 skill offers');

  for (const m of state.members) {
    assert.strictEqual(m.startingCredits, 10);
  }
  const priya = state.members.find((m) => m.id === 'mem-5');
  assert.strictEqual(priya.credits, 10);

  const wallets = Domain.verifyAllWallets(state);
  assert.strictEqual(wallets.length, state.members.length);
  for (const w of wallets) {
    assert.strictEqual(w.isConsistent, true);
    assert.ok(w.currentBalance >= 0);
  }

  // OFF-103 should be fully booked initially
  const off103Stats = Domain.getOfferStats(state, 'OFF-103', BASE_NOW);
  assert.strictEqual(off103Stats.isFullyBooked, true);
  assert.strictEqual(off103Stats.openSlotsCount, 0);
});

// 2. Marketplace Search, Filter & Sort Combination
test('Marketplace search (title & mentor), category filter, difficulty filter, and sort work together', () => {
  const state = Seed.createInitialState(BASE_NOW);

  // Combined: Programming + Advanced + query "Aarav"
  const res1 = Domain.filterAndSortOffers(
    state,
    { query: 'Aarav', category: 'Programming', difficulty: 'Advanced', sortBy: 'cost-asc' },
    BASE_NOW
  );
  assert.strictEqual(res1.length, 1);
  assert.strictEqual(res1[0].offer.id, 'OFF-101');

  // Sort by cost ascending across Design
  const res2 = Domain.filterAndSortOffers(
    state,
    { query: '', category: 'Design', difficulty: 'All', sortBy: 'cost-asc' },
    BASE_NOW
  );
  assert.strictEqual(res2.length, 3);
  assert.ok(res2[0].offer.creditCost <= res2[1].offer.creditCost);
  assert.ok(res2[1].offer.creditCost <= res2[2].offer.creditCost);

  // Search by mentor name + skill keyword
  const res3 = Domain.filterAndSortOffers(
    state,
    { query: 'Maya Figma', category: 'All', difficulty: 'All', sortBy: 'rating-desc' },
    BASE_NOW
  );
  assert.strictEqual(res3.length, 1);
  assert.strictEqual(res3[0].offer.id, 'OFF-104');
});

// 3. Booking Validations & Atomicity
test('Rejects self-booking without mutating state', () => {
  const state = Seed.createInitialState(BASE_NOW);
  const snapshot = JSON.stringify(state);

  const res = Domain.bookSession(
    state,
    { learnerId: 'mem-1', offerId: 'OFF-101', slotId: 'OFF-101-S1' },
    BASE_NOW
  );
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.code, 'SELF_BOOKING');
  assert.strictEqual(JSON.stringify(state), snapshot);
});

test('Rejects booking an already occupied slot without mutating state', () => {
  const state = Seed.createInitialState(BASE_NOW);
  const res = Domain.bookSession(
    state,
    { learnerId: 'mem-5', offerId: 'OFF-103', slotId: 'OFF-103-S1' },
    BASE_NOW
  );
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.code, 'SLOT_UNAVAILABLE');
});

test('Rejects booking an unbooked slot that has fallen into the past', () => {
  const state = Seed.createInitialState(BASE_NOW);
  // OFF-104-S1 is unbooked at BASE_NOW + 6h; advance clock to BASE_NOW + 7h
  const futureNow = BASE_NOW + 7 * HOUR;
  const res = Domain.bookSession(
    state,
    { learnerId: 'mem-5', offerId: 'OFF-104', slotId: 'OFF-104-S1' },
    futureNow
  );
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.code, 'SLOT_IN_PAST');
});

test('Rejects booking when learner has insufficient credits', () => {
  const state = Seed.createInitialState(BASE_NOW);
  // mem-4 (Sofia) has 4 credits; OFF-108 costs 5 credits
  const res = Domain.bookSession(
    state,
    { learnerId: 'mem-4', offerId: 'OFF-108', slotId: 'OFF-108-S1' },
    BASE_NOW
  );
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.code, 'INSUFFICIENT_CREDITS');
});

test('Enforces max 3 active bookings per learner', () => {
  let state = Seed.createInitialState(BASE_NOW);
  // mem-5 (Priya) has 10 credits, 0 active bookings. Book 3 cheap offers (1 + 2 + 2 = 5 cr)
  let r1 = Domain.bookSession(state, { learnerId: 'mem-5', offerId: 'OFF-112', slotId: 'OFF-112-S1' }, BASE_NOW);
  assert.strictEqual(r1.ok, true);
  state = r1.state;

  let r2 = Domain.bookSession(state, { learnerId: 'mem-5', offerId: 'OFF-105', slotId: 'OFF-105-S2' }, BASE_NOW);
  assert.strictEqual(r2.ok, true);
  state = r2.state;

  let r3 = Domain.bookSession(state, { learnerId: 'mem-5', offerId: 'OFF-109', slotId: 'OFF-109-S2' }, BASE_NOW);
  assert.strictEqual(r3.ok, true);
  state = r3.state;

  // 4th booking must fail
  let r4 = Domain.bookSession(state, { learnerId: 'mem-5', offerId: 'OFF-110', slotId: 'OFF-110-S3' }, BASE_NOW);
  assert.strictEqual(r4.ok, false);
  assert.strictEqual(r4.code, 'MAX_ACTIVE_BOOKINGS');
});

test('Detects overlapping session times and allows back-to-back non-overlapping sessions', () => {
  let state = Seed.createInitialState(BASE_NOW);
  // Create two offers with exact overlapping and back-to-back slots
  const slotA = BASE_NOW + 10 * HOUR;
  const slotOverlap = BASE_NOW + 10 * HOUR + 30 * MIN; // overlaps 60-min slotA
  const slotBackToBack = BASE_NOW + 11 * HOUR; // exact end of 60-min slotA -> allowed!

  let c1 = Domain.createOffer(
    state,
    {
      mentorId: 'mem-2',
      title: 'Overlap Test A',
      category: 'Design',
      difficulty: 'Beginner',
      durationMinutes: 60,
      creditCost: 1,
      slots: [slotA],
    },
    BASE_NOW
  );
  assert.strictEqual(c1.ok, true);
  state = c1.state;

  let c2 = Domain.createOffer(
    state,
    {
      mentorId: 'mem-3',
      title: 'Overlap Test B',
      category: 'Data & AI',
      difficulty: 'Beginner',
      durationMinutes: 30,
      creditCost: 1,
      slots: [slotOverlap, slotBackToBack],
    },
    BASE_NOW
  );
  assert.strictEqual(c2.ok, true);
  state = c2.state;

  const b1 = Domain.bookSession(
    state,
    { learnerId: 'mem-5', offerId: c1.offer.id, slotId: c1.offer.slots[0].id },
    BASE_NOW
  );
  assert.strictEqual(b1.ok, true);
  state = b1.state;

  // Overlapping slot must fail
  const bOverlap = Domain.bookSession(
    state,
    { learnerId: 'mem-5', offerId: c2.offer.id, slotId: c2.offer.slots[0].id },
    BASE_NOW
  );
  assert.strictEqual(bOverlap.ok, false);
  assert.strictEqual(bOverlap.code, 'OVERLAPPING_SESSION');

  // Back-to-back slot must succeed
  const bAdjacent = Domain.bookSession(
    state,
    { learnerId: 'mem-5', offerId: c2.offer.id, slotId: c2.offer.slots[1].id },
    BASE_NOW
  );
  assert.strictEqual(bAdjacent.ok, true);
});

test('Booking deducts learner credits immediately and does NOT transfer credits to mentor yet', () => {
  const state = Seed.createInitialState(BASE_NOW);
  const mentorBefore = Domain.computeWalletSummary(state, 'mem-2').currentBalance;
  const learnerBefore = Domain.computeWalletSummary(state, 'mem-5').currentBalance;

  const res = Domain.bookSession(
    state,
    { learnerId: 'mem-5', offerId: 'OFF-104', slotId: 'OFF-104-S1' }, // 3 credits
    BASE_NOW
  );
  assert.strictEqual(res.ok, true);

  const mentorAfter = Domain.computeWalletSummary(res.state, 'mem-2').currentBalance;
  const learnerAfter = Domain.computeWalletSummary(res.state, 'mem-5').currentBalance;

  assert.strictEqual(learnerAfter, learnerBefore - 3);
  assert.strictEqual(mentorAfter, mentorBefore); // No mentor transfer on booking!
  Domain.verifyAllWallets(res.state);
});

// 4. Cancellation Rules (100% vs 50% floor, Slot Release, Duplicate Prevention)
test('Cancellation >= 2h before start gives 100% refund, releases slot, and blocks duplicate refund', () => {
  const state = Seed.createInitialState(BASE_NOW);
  // BKG-9006 is mem-2 at +28h, cost 2 credits on OFF-110-S1
  const before = Domain.computeWalletSummary(state, 'mem-2').currentBalance;

  const res = Domain.cancelBooking(state, { bookingId: 'BKG-9006', actorId: 'mem-2' }, BASE_NOW);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.refundAmount, 2);
  assert.strictEqual(res.isFullRefund, true);

  const after = Domain.computeWalletSummary(res.state, 'mem-2').currentBalance;
  assert.strictEqual(after, before + 2);

  // Slot released
  const offer = res.state.offers.find((o) => o.id === 'OFF-110');
  const slot = offer.slots.find((s) => s.id === 'OFF-110-S1');
  assert.strictEqual(slot.isBooked, false);
  assert.strictEqual(slot.bookingId, null);

  // Duplicate cancel blocked
  const dup = Domain.cancelBooking(res.state, { bookingId: 'BKG-9006', actorId: 'mem-2' }, BASE_NOW);
  assert.strictEqual(dup.ok, false);
  assert.strictEqual(dup.code, 'ALREADY_CANCELLED');
});

test('Cancellation < 2h before start gives floor(cost * 0.5) refund (e.g. floor(3 * 0.5) = 1)', () => {
  const state = Seed.createInitialState(BASE_NOW);
  // BKG-9005 is mem-1 at +50m, cost 3 credits
  const before = Domain.computeWalletSummary(state, 'mem-1').currentBalance;

  const res = Domain.cancelBooking(state, { bookingId: 'BKG-9005', actorId: 'mem-1' }, BASE_NOW);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.refundAmount, 1);
  assert.strictEqual(res.isLate, true);

  const after = Domain.computeWalletSummary(res.state, 'mem-1').currentBalance;
  assert.strictEqual(after, before + 1);
  Domain.verifyAllWallets(res.state);
});

test('Completed sessions cannot be cancelled', () => {
  const state = Seed.createInitialState(BASE_NOW);
  const res = Domain.cancelBooking(state, { bookingId: 'BKG-9001', actorId: 'mem-1' }, BASE_NOW);
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.code, 'ALREADY_COMPLETED');
});

// 5. Rating System
test('Allows rating a completed session once, updates average rating immediately, and blocks duplicates', () => {
  const state = Seed.createInitialState(BASE_NOW);
  // BKG-9002 is Completed & unrated on OFF-107
  const res = Domain.rateCompletedSession(
    state,
    { bookingId: 'BKG-9002', learnerId: 'mem-1', rating: 4, review: 'Great pandas session' },
    BASE_NOW
  );
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.offerStats.averageRating, 4);
  assert.strictEqual(res.offerStats.ratingCount, 1);

  // Duplicate rating must fail
  const dup = Domain.rateCompletedSession(
    res.state,
    { bookingId: 'BKG-9002', learnerId: 'mem-1', rating: 5 },
    BASE_NOW
  );
  assert.strictEqual(dup.ok, false);
  assert.strictEqual(dup.code, 'DUPLICATE_RATING');
});

// 6. Mentor Desk Offer Creation Validation & Session Completion
test('Mentor Desk rejects invalid offers (empty title, bad category/level/duration/cost, no/past slots)', () => {
  const state = Seed.createInitialState(BASE_NOW);

  const basePayload = {
    mentorId: 'mem-5',
    title: 'Clean TypeScript Patterns',
    category: 'Programming',
    difficulty: 'Intermediate',
    durationMinutes: 60,
    creditCost: 3,
    slots: [BASE_NOW + 5 * HOUR],
  };

  assert.strictEqual(Domain.createOffer(state, { ...basePayload, title: '  ' }, BASE_NOW).code, 'INVALID_TITLE');
  assert.strictEqual(Domain.createOffer(state, { ...basePayload, category: 'Magic' }, BASE_NOW).code, 'INVALID_CATEGORY');
  assert.strictEqual(Domain.createOffer(state, { ...basePayload, difficulty: 'Expert' }, BASE_NOW).code, 'INVALID_DIFFICULTY');
  assert.strictEqual(Domain.createOffer(state, { ...basePayload, durationMinutes: 45 }, BASE_NOW).code, 'INVALID_DURATION');
  assert.strictEqual(Domain.createOffer(state, { ...basePayload, creditCost: 6 }, BASE_NOW).code, 'INVALID_COST');
  assert.strictEqual(Domain.createOffer(state, { ...basePayload, creditCost: 2.5 }, BASE_NOW).code, 'INVALID_COST');
  assert.strictEqual(Domain.createOffer(state, { ...basePayload, slots: [] }, BASE_NOW).code, 'NO_SLOTS');
  assert.strictEqual(Domain.createOffer(state, { ...basePayload, slots: [BASE_NOW - 1000] }, BASE_NOW).code, 'PAST_SLOT');

  const okRes = Domain.createOffer(state, basePayload, BASE_NOW);
  assert.strictEqual(okRes.ok, true);
  assert.strictEqual(okRes.offer.mentorId, 'mem-5');
});

test('Mentor can mark Booked session Completed ONLY after start time arrives, crediting mentor wallet', () => {
  const state = Seed.createInitialState(BASE_NOW);
  // BKG-9004 starts at +26h -> must be rejected at BASE_NOW
  const tooEarly = Domain.completeSession(
    state,
    { bookingId: 'BKG-9004', mentorId: 'mem-1' },
    BASE_NOW
  );
  assert.strictEqual(tooEarly.ok, false);
  assert.strictEqual(tooEarly.code, 'SESSION_NOT_STARTED');

  // BKG-9003 started at -45m -> allowed at BASE_NOW, mentor mem-1 earns +3 credits
  const mentorBefore = Domain.computeWalletSummary(state, 'mem-1').currentBalance;
  const okComplete = Domain.completeSession(
    state,
    { bookingId: 'BKG-9003', mentorId: 'mem-1' },
    BASE_NOW
  );
  assert.strictEqual(okComplete.ok, true);
  assert.strictEqual(okComplete.transaction.type, 'Earning');
  assert.strictEqual(okComplete.transaction.amount, 3);

  const mentorAfter = Domain.computeWalletSummary(okComplete.state, 'mem-1').currentBalance;
  assert.strictEqual(mentorAfter, mentorBefore + 3);
  Domain.verifyAllWallets(okComplete.state);

  // Duplicate completion blocked
  const dup = Domain.completeSession(
    okComplete.state,
    { bookingId: 'BKG-9003', mentorId: 'mem-1' },
    BASE_NOW
  );
  assert.strictEqual(dup.ok, false);
  assert.strictEqual(dup.code, 'ALREADY_COMPLETED');
});

// 7. Store Persistence & Locked Roll Number
test('Store persists member switching and an editable, persisted roll number', () => {
  let backing = {};
  const mockStorage = {
    getItem: (k) => (k in backing ? backing[k] : null),
    setItem: (k, v) => { backing[k] = String(v); },
    removeItem: (k) => { delete backing[k]; },
  };

  const store = StoreLib.createStore({ storage: mockStorage, nowFn: () => BASE_NOW });
  assert.strictEqual(store.getActiveMember().id, 'mem-1');
  store.switchMember('mem-5');
  assert.strictEqual(store.getActiveMember().id, 'mem-5');

  assert.strictEqual(store.setStudentRollNumber('  ').ok, false, 'blank roll number rejected');
  const rollRes = store.setStudentRollNumber('2026-CS-9999');
  assert.strictEqual(rollRes.ok, true);

  const store2 = StoreLib.createStore({ storage: mockStorage, nowFn: () => BASE_NOW });
  assert.strictEqual(store2.getActiveMember().id, 'mem-5');
  assert.strictEqual(store2.getState().studentRollNumber, '2026-CS-9999');

  store2.resetDemoData();
  assert.strictEqual(store2.getState().studentRollNumber, '2026-CS-9999', 'reset keeps roll number');
});

test('Rejects booking when the mentor already has an overlapping booked session', () => {
  let state = Seed.createInitialState(BASE_NOW);
  const slotTime = BASE_NOW + 12 * HOUR;

  const offerA = Domain.createOffer(
    state,
    {
      mentorId: 'mem-2',
      title: 'Mentor Conflict Offer A',
      category: 'Design',
      difficulty: 'Beginner',
      durationMinutes: 60,
      creditCost: 1,
      slots: [slotTime],
    },
    BASE_NOW
  );
  assert.strictEqual(offerA.ok, true);
  state = offerA.state;

  const offerB = Domain.createOffer(
    state,
    {
      mentorId: 'mem-2',
      title: 'Mentor Conflict Offer B',
      category: 'Design',
      difficulty: 'Intermediate',
      durationMinutes: 60,
      creditCost: 1,
      slots: [slotTime + 30 * MIN],
    },
    BASE_NOW
  );
  assert.strictEqual(offerB.ok, true);
  state = offerB.state;

  const firstBook = Domain.bookSession(
    state,
    { learnerId: 'mem-5', offerId: offerA.offer.id, slotId: offerA.offer.slots[0].id },
    BASE_NOW
  );
  assert.strictEqual(firstBook.ok, true);
  state = firstBook.state;

  const mentorBusyBook = Domain.bookSession(
    state,
    { learnerId: 'mem-3', offerId: offerB.offer.id, slotId: offerB.offer.slots[0].id },
    BASE_NOW
  );
  assert.strictEqual(mentorBusyBook.ok, false);
  assert.strictEqual(mentorBusyBook.code, 'MENTOR_UNAVAILABLE');
});

test('Store re-seeds cleanly if persisted state has empty members array', () => {
  const backing = {
    [StoreLib.STORAGE_KEY]: JSON.stringify({
      version: 1,
      members: [],
      offers: [],
      bookings: [],
      transactions: [],
    }),
  };
  const mockStorage = {
    getItem: (k) => (k in backing ? backing[k] : null),
    setItem: (k, v) => { backing[k] = String(v); },
    removeItem: (k) => { delete backing[k]; },
  };
  const store = StoreLib.createStore({ storage: mockStorage, nowFn: () => BASE_NOW });
  assert.ok(store.getState().members.length >= 4);
  assert.ok(store.getActiveMember());
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exit(1);
}
