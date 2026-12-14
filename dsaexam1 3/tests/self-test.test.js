'use strict';

const assert = require('assert');
const Domain = require('../js/domain.js');
const Seed = require('../js/seed.js');
const StoreLib = require('../js/store.js');

const HOUR = 60 * 60 * 1000;
const MIN = 60 * 1000;
const BASE_NOW = 1797240000000;

let passed = 0;
let failed = 0;

function checkWallets(state) {
  const wallets = Domain.verifyAllWallets(state);
  for (const w of wallets) {
    assert.strictEqual(w.isConsistent, true);
    assert.ok(w.currentBalance >= 0);
  }
}

function scenario(num, title, fn) {
  try {
    fn();
    console.log(`PASS  #${String(num).padStart(2, '0')}  ${title}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL  #${String(num).padStart(2, '0')}  ${title}`);
    console.error(err);
    failed += 1;
  }
}

scenario(1, 'Book a 3-credit session with 10 credits -> Balance 7, booking ledger entry', () => {
  const state = Seed.createInitialState(BASE_NOW);
  // mem-5 (Priya) starts with 10 credits; OFF-104 costs 3 credits
  const res = Domain.bookSession(
    state,
    { learnerId: 'mem-5', offerId: 'OFF-104', slotId: 'OFF-104-S1' },
    BASE_NOW
  );
  assert.strictEqual(res.ok, true);
  assert.strictEqual(Domain.computeWalletSummary(res.state, 'mem-5').currentBalance, 7);
  assert.strictEqual(res.transaction.type, 'Booking');
  assert.strictEqual(res.transaction.amount, 3);
  checkWallets(res.state);
});

scenario(2, '5-credit session with 1 credit -> Blocked: "Not enough credits. You need 5, you have 1."', () => {
  let state = Seed.createInitialState(BASE_NOW);
  // Bring mem-5 from 10 credits down to 1 credit via 4 + 3 + 2 = 9 credits spent
  state = Domain.bookSession(state, { learnerId: 'mem-5', offerId: 'OFF-101', slotId: 'OFF-101-S1' }, BASE_NOW).state; // -4 -> 6
  state = Domain.bookSession(state, { learnerId: 'mem-5', offerId: 'OFF-102', slotId: 'OFF-102-S1' }, BASE_NOW).state; // -3 -> 3
  state = Domain.bookSession(state, { learnerId: 'mem-5', offerId: 'OFF-109', slotId: 'OFF-109-S1' }, BASE_NOW).state; // -2 -> 1
  assert.strictEqual(Domain.computeWalletSummary(state, 'mem-5').currentBalance, 1);

  // Cancel one? Wait: mem-5 already has 3 active bookings, so cancel one? No, make sure credits check vs max bookings:
  // Complete one of mem-5's 3 bookings? Instead, create an offer & complete it or use 2 bookings (4+5? no, 4+3+2=9 -> 3 active).
  // Use a state where mem-5 completed one 4-credit and one 5-credit? Easier: cancel none, complete one:
  // Actually let's use mem-4 (4 credits) -> book OFF-104 (3 cr) -> 1 credit left and 2 active bookings!
  let s2 = Seed.createInitialState(BASE_NOW);
  // mem-4 has 4 credits and 1 active booking (BKG-9010). Book OFF-104 (3 cr) -> 1 credit left, 2 active bookings.
  const b = Domain.bookSession(s2, { learnerId: 'mem-4', offerId: 'OFF-104', slotId: 'OFF-104-S1' }, BASE_NOW);
  assert.strictEqual(b.ok, true);
  s2 = b.state;
  assert.strictEqual(Domain.computeWalletSummary(s2, 'mem-4').currentBalance, 1);

  // Now try booking OFF-108 (5 credits) with 1 credit
  const res = Domain.bookSession(s2, { learnerId: 'mem-4', offerId: 'OFF-108', slotId: 'OFF-108-S1' }, BASE_NOW);
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.code, 'INSUFFICIENT_CREDITS');
  assert.strictEqual(res.error, 'Not enough credits. You need 5, you have 1.');
  checkWallets(s2);
});

scenario(3, 'Own offer -> Blocked', () => {
  const state = Seed.createInitialState(BASE_NOW);
  const res = Domain.bookSession(
    state,
    { learnerId: 'mem-1', offerId: 'OFF-101', slotId: 'OFF-101-S1' },
    BASE_NOW
  );
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.code, 'SELF_BOOKING');
  checkWallets(state);
});

scenario(4, 'Slot already taken -> Blocked', () => {
  const state = Seed.createInitialState(BASE_NOW);
  const res = Domain.bookSession(
    state,
    { learnerId: 'mem-5', offerId: 'OFF-103', slotId: 'OFF-103-S1' },
    BASE_NOW
  );
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.code, 'SLOT_UNAVAILABLE');
  checkWallets(state);
});

scenario(5, 'Fourth active booking -> Blocked: booking limit reached', () => {
  let state = Seed.createInitialState(BASE_NOW);
  state = Domain.bookSession(state, { learnerId: 'mem-5', offerId: 'OFF-112', slotId: 'OFF-112-S1' }, BASE_NOW).state;
  state = Domain.bookSession(state, { learnerId: 'mem-5', offerId: 'OFF-105', slotId: 'OFF-105-S2' }, BASE_NOW).state;
  state = Domain.bookSession(state, { learnerId: 'mem-5', offerId: 'OFF-109', slotId: 'OFF-109-S2' }, BASE_NOW).state;

  const fourth = Domain.bookSession(state, { learnerId: 'mem-5', offerId: 'OFF-110', slotId: 'OFF-110-S3' }, BASE_NOW);
  assert.strictEqual(fourth.ok, false);
  assert.strictEqual(fourth.code, 'MAX_ACTIVE_BOOKINGS');
  checkWallets(state);
});

scenario(6, 'Overlapping time -> Blocked', () => {
  let state = Seed.createInitialState(BASE_NOW);
  const slotTime = BASE_NOW + 12 * HOUR;
  const o1 = Domain.createOffer(
    state,
    {
      mentorId: 'mem-2',
      title: 'Overlap One',
      category: 'Design',
      difficulty: 'Beginner',
      durationMinutes: 60,
      creditCost: 1,
      slots: [slotTime],
    },
    BASE_NOW
  );
  state = o1.state;

  const o2 = Domain.createOffer(
    state,
    {
      mentorId: 'mem-3',
      title: 'Overlap Two',
      category: 'Data & AI',
      difficulty: 'Beginner',
      durationMinutes: 60,
      creditCost: 1,
      slots: [slotTime + 30 * MIN],
    },
    BASE_NOW
  );
  state = o2.state;

  state = Domain.bookSession(state, { learnerId: 'mem-5', offerId: o1.offer.id, slotId: o1.offer.slots[0].id }, BASE_NOW).state;
  const overlap = Domain.bookSession(state, { learnerId: 'mem-5', offerId: o2.offer.id, slotId: o2.offer.slots[0].id }, BASE_NOW);
  assert.strictEqual(overlap.ok, false);
  assert.strictEqual(overlap.code, 'OVERLAPPING_SESSION');
  checkWallets(state);
});

scenario(7, 'Cancel ~5h before -> Full refund, slot reopens (and another learner can rebook it)', () => {
  let state = Seed.createInitialState(BASE_NOW);
  // OFF-104-S1 starts at +6h; book as mem-5, then advance ~1h (now ~5h before start) and cancel
  const booked = Domain.bookSession(state, { learnerId: 'mem-5', offerId: 'OFF-104', slotId: 'OFF-104-S1' }, BASE_NOW);
  assert.strictEqual(booked.ok, true);
  state = booked.state;
  const beforeCancel = Domain.computeWalletSummary(state, 'mem-5').currentBalance;

  const cancelNow = BASE_NOW + 1 * HOUR; // ~5h before start (+6h)
  const cancelled = Domain.cancelBooking(state, { bookingId: booked.booking.id, actorId: 'mem-5' }, cancelNow);
  assert.strictEqual(cancelled.ok, true);
  assert.strictEqual(cancelled.isFullRefund, true);
  assert.strictEqual(cancelled.refundAmount, 3);
  assert.strictEqual(Domain.computeWalletSummary(cancelled.state, 'mem-5').currentBalance, beforeCancel + 3);
  state = cancelled.state;

  // Another learner (mem-3) can rebook the reopened slot
  const rebooked = Domain.bookSession(state, { learnerId: 'mem-3', offerId: 'OFF-104', slotId: 'OFF-104-S1' }, cancelNow);
  assert.strictEqual(rebooked.ok, true);
  checkWallets(rebooked.state);
});

scenario(8, 'Cancel ~1h before (cost 3) -> Refund 1 (50%, rounded down)', () => {
  const state = Seed.createInitialState(BASE_NOW);
  // BKG-9005 is mem-1 at +50m (~1h before start), cost 3
  const before = Domain.computeWalletSummary(state, 'mem-1').currentBalance;
  const res = Domain.cancelBooking(state, { bookingId: 'BKG-9005', actorId: 'mem-1' }, BASE_NOW);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.refundAmount, 1);
  assert.strictEqual(Domain.computeWalletSummary(res.state, 'mem-1').currentBalance, before + 1);
  checkWallets(res.state);
});

scenario(9, 'Cancel a Completed session -> Blocked', () => {
  const state = Seed.createInitialState(BASE_NOW);
  const res = Domain.cancelBooking(state, { bookingId: 'BKG-9001', actorId: 'mem-1' }, BASE_NOW);
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.code, 'ALREADY_COMPLETED');
  checkWallets(state);
});

scenario(10, 'Mentor completes before start, on Cancelled session, after start (+4 earning; 0 at booking)', () => {
  let state = Seed.createInitialState(BASE_NOW);
  const mentorStartBal = Domain.computeWalletSummary(state, 'mem-1').currentBalance;

  // Book a 4-credit offer (OFF-101, mem-1 mentor) at +1d3h -> mentor earns nothing at booking time
  const booked = Domain.bookSession(state, { learnerId: 'mem-5', offerId: 'OFF-101', slotId: 'OFF-101-S1' }, BASE_NOW);
  assert.strictEqual(booked.ok, true);
  state = booked.state;
  assert.strictEqual(Domain.computeWalletSummary(state, 'mem-1').currentBalance, mentorStartBal);

  // Before start -> blocked
  const tooEarly = Domain.completeSession(state, { bookingId: booked.booking.id, mentorId: 'mem-1' }, BASE_NOW);
  assert.strictEqual(tooEarly.ok, false);
  assert.strictEqual(tooEarly.code, 'SESSION_NOT_STARTED');

  // Cancelled session -> blocked (BKG-9007 is Cancelled, mentor mem-2)
  const onCancelled = Domain.completeSession(state, { bookingId: 'BKG-9007', mentorId: 'mem-2' }, BASE_NOW + 10 * 24 * HOUR);
  assert.strictEqual(onCancelled.ok, false);
  assert.strictEqual(onCancelled.code, 'INVALID_STATUS');

  // After start -> mentor wallet +4 with Earning entry
  const afterStartNow = booked.booking.slotStartMs + 5 * MIN;
  const completed = Domain.completeSession(state, { bookingId: booked.booking.id, mentorId: 'mem-1' }, afterStartNow);
  assert.strictEqual(completed.ok, true);
  assert.strictEqual(completed.transaction.type, 'Earning');
  assert.strictEqual(completed.transaction.amount, 4);
  assert.strictEqual(Domain.computeWalletSummary(completed.state, 'mem-1').currentBalance, mentorStartBal + 4);
  checkWallets(completed.state);
});

scenario(11, 'Rate twice -> Second rating blocked; average updates', () => {
  const state = Seed.createInitialState(BASE_NOW);
  // BKG-9002 is Completed & unrated on OFF-107
  const r1 = Domain.rateCompletedSession(
    state,
    { bookingId: 'BKG-9002', learnerId: 'mem-1', rating: 4, review: 'Clear explanation' },
    BASE_NOW
  );
  assert.strictEqual(r1.ok, true);
  assert.strictEqual(r1.offerStats.averageRating, 4);

  const r2 = Domain.rateCompletedSession(
    r1.state,
    { bookingId: 'BKG-9002', learnerId: 'mem-1', rating: 5 },
    BASE_NOW
  );
  assert.strictEqual(r2.ok, false);
  assert.strictEqual(r2.code, 'DUPLICATE_RATING');
  checkWallets(r1.state);
});

scenario(12, 'Offer with no slot -> Rejected: "Add at least one time slot."', () => {
  const state = Seed.createInitialState(BASE_NOW);
  const res = Domain.createOffer(
    state,
    {
      mentorId: 'mem-5',
      title: 'Test Offer Without Slots',
      category: 'Programming',
      difficulty: 'Beginner',
      durationMinutes: 60,
      creditCost: 2,
      slots: [],
    },
    BASE_NOW
  );
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.code, 'NO_SLOTS');
  assert.strictEqual(res.error, 'Add at least one time slot.');
  checkWallets(state);
});

scenario(13, 'Refresh -> Data survives a reload, including the selected member', () => {
  const backing = {};
  const mockStorage = {
    getItem: (k) => (k in backing ? backing[k] : null),
    setItem: (k, v) => { backing[k] = String(v); },
    removeItem: (k) => { delete backing[k]; },
  };
  const store1 = StoreLib.createStore({ storage: mockStorage, nowFn: () => BASE_NOW });
  store1.switchMember('mem-5');
  const bRes = store1.bookSession({ offerId: 'OFF-104', slotId: 'OFF-104-S1' });
  assert.strictEqual(bRes.ok, true);

  // Simulated reload
  const store2 = StoreLib.createStore({ storage: mockStorage, nowFn: () => BASE_NOW });
  assert.strictEqual(store2.getActiveMember().id, 'mem-5');
  assert.strictEqual(store2.getActiveMember().credits, 7);
  assert.ok(store2.getState().bookings.some((b) => b.id === bRes.booking.id));
  checkWallets(store2.getState());
});

scenario(14, 'Wallet matches ledger -> Every wallet reconciles after every action', () => {
  let state = Seed.createInitialState(BASE_NOW);
  checkWallets(state);

  const created = Domain.createOffer(
    state,
    {
      mentorId: 'mem-5',
      title: 'Ledger Check Session',
      category: 'Programming',
      difficulty: 'Beginner',
      durationMinutes: 30,
      creditCost: 2,
      slots: [BASE_NOW + 4 * HOUR],
    },
    BASE_NOW
  );
  state = created.state;
  checkWallets(state);

  const booked = Domain.bookSession(
    state,
    { learnerId: 'mem-3', offerId: created.offer.id, slotId: created.offer.slots[0].id },
    BASE_NOW
  );
  state = booked.state;
  checkWallets(state);

  const completed = Domain.completeSession(
    state,
    { bookingId: booked.booking.id, mentorId: 'mem-5' },
    BASE_NOW + 4 * HOUR + 60000
  );
  state = completed.state;
  checkWallets(state);

  const rated = Domain.rateCompletedSession(
    state,
    { bookingId: booked.booking.id, learnerId: 'mem-3', rating: 5 },
    BASE_NOW + 5 * HOUR
  );
  state = rated.state;
  checkWallets(state);
});

console.log(`\nSelf-test summary: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exit(1);
}
