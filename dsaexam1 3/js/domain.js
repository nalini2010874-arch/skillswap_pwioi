(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SkillSwapDomain = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STARTING_CREDITS = 10;
  const MAX_ACTIVE_BOOKINGS = 3;
  const MIN_CREDIT_COST = 1;
  const MAX_CREDIT_COST = 5;
  const VALID_DURATIONS = [30, 60];
  const VALID_DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced'];
  const VALID_CATEGORIES = [
    'Programming',
    'Design',
    'Data & AI',
    'Languages',
    'Music & Arts',
    'Career & Soft Skills',
    'Academics',
  ];
  const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

  function cloneState(state) {
    return JSON.parse(JSON.stringify(state));
  }

  function generateId(prefix, existingSet) {
    let candidate;
    do {
      const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
      const timePart = Date.now().toString(36).slice(-4).toUpperCase();
      candidate = `${prefix}-${timePart}${rand}`;
    } while (existingSet && existingSet.has(candidate));
    return candidate;
  }

  function intervalsOverlap(startA, endA, startB, endB) {
    return startA < endB && startB < endA;
  }

  function getMemberById(state, memberId) {
    return (state.members || []).find((m) => m.id === memberId) || null;
  }

  function getOfferById(state, offerId) {
    return (state.offers || []).find((o) => o.id === offerId) || null;
  }

  function getBookingById(state, bookingId) {
    return (state.bookings || []).find((b) => b.id === bookingId) || null;
  }

  function computeWalletSummary(state, memberId) {
    const member = getMemberById(state, memberId);
    if (!member) {
      return null;
    }
    const ledger = (state.transactions || [])
      .filter((t) => t.memberId === memberId)
      .slice()
      .sort((a, b) => b.timestampMs - a.timestampMs);

    let totalEarned = 0;
    let totalRefunded = 0;
    let totalSpent = 0;

    for (const tx of ledger) {
      if (tx.type === 'Earning') {
        totalEarned += tx.amount;
      } else if (tx.type === 'Refund') {
        totalRefunded += tx.amount;
      } else if (tx.type === 'Booking') {
        totalSpent += tx.amount;
      }
    }

    const startingCredits =
      typeof member.startingCredits === 'number'
        ? member.startingCredits
        : STARTING_CREDITS;
    const computedBalance =
      startingCredits + totalEarned + totalRefunded - totalSpent;

    return {
      memberId,
      startingCredits,
      totalEarned,
      totalRefunded,
      totalSpent,
      currentBalance: computedBalance,
      storedBalance: member.credits,
      isConsistent:
        computedBalance >= 0 && member.credits === computedBalance,
      ledger,
    };
  }

  function assertWalletIntegrity(state, memberId) {
    const summary = computeWalletSummary(state, memberId);
    if (!summary) {
      throw new Error(`Member ${memberId} not found during integrity check.`);
    }
    if (summary.currentBalance < 0) {
      throw new Error(`Negative credit balance detected for ${memberId}.`);
    }
    if (!summary.isConsistent) {
      throw new Error(
        `Wallet ledger mismatch for ${memberId}: stored=${summary.storedBalance}, computed=${summary.currentBalance}`
      );
    }
    return summary;
  }

  function getOfferStats(state, offerId, now) {
    const currentNow = typeof now === 'number' ? now : Date.now();
    const offer = getOfferById(state, offerId);
    if (!offer) return null;

    const openFutureSlots = (offer.slots || []).filter(
      (s) => !s.isBooked && s.startMs > currentNow
    );
    const allSlots = offer.slots || [];
    const bookedSlots = allSlots.filter((s) => s.isBooked);

    const ratedBookings = (state.bookings || []).filter(
      (b) =>
        b.offerId === offerId &&
        b.status === 'Completed' &&
        typeof b.rating === 'number'
    );

    const ratingCount = ratedBookings.length;
    const averageRating =
      ratingCount > 0
        ? Number(
            (
              ratedBookings.reduce((sum, b) => sum + b.rating, 0) / ratingCount
            ).toFixed(2)
          )
        : 0;

    return {
      offerId,
      openSlotsCount: openFutureSlots.length,
      totalSlotsCount: allSlots.length,
      bookedSlotsCount: bookedSlots.length,
      isFullyBooked: openFutureSlots.length === 0,
      averageRating,
      ratingCount,
      openSlots: openFutureSlots
        .slice()
        .sort((a, b) => a.startMs - b.startMs),
    };
  }

  function filterAndSortOffers(state, criteria, now) {
    const currentNow = typeof now === 'number' ? now : Date.now();
    const opts = criteria || {};
    const query = (opts.query || '').trim().toLowerCase();
    const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
    const category = opts.category || 'All';
    const difficulty = opts.difficulty || 'All';
    const sortBy = opts.sortBy || 'rating-desc';

    const enriched = (state.offers || []).map((offer) => {
      const stats = getOfferStats(state, offer.id, currentNow);
      return { offer, stats };
    });

    const filtered = enriched.filter(({ offer }) => {
      if (category !== 'All' && offer.category !== category) {
        return false;
      }
      if (difficulty !== 'All' && offer.difficulty !== difficulty) {
        return false;
      }
      if (tokens.length > 0) {
        const haystack = `${offer.title} ${offer.mentorName}`.toLowerCase();
        for (const token of tokens) {
          if (!haystack.includes(token)) {
            return false;
          }
        }
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sortBy === 'cost-asc') {
        return (
          a.offer.creditCost - b.offer.creditCost ||
          b.stats.averageRating - a.stats.averageRating
        );
      }
      if (sortBy === 'cost-desc') {
        return (
          b.offer.creditCost - a.offer.creditCost ||
          b.stats.averageRating - a.stats.averageRating
        );
      }
      if (sortBy === 'rating-asc') {
        return (
          a.stats.averageRating - b.stats.averageRating ||
          a.offer.creditCost - b.offer.creditCost
        );
      }
      if (sortBy === 'slots-desc') {
        return (
          b.stats.openSlotsCount - a.stats.openSlotsCount ||
          b.stats.averageRating - a.stats.averageRating
        );
      }
      // Default: rating-desc
      return (
        b.stats.averageRating - a.stats.averageRating ||
        b.stats.ratingCount - a.stats.ratingCount ||
        b.stats.openSlotsCount - a.stats.openSlotsCount
      );
    });

    return filtered;
  }

  function validateBooking(state, params, now) {
    const currentNow = typeof now === 'number' ? now : Date.now();
    const { learnerId, offerId, slotId } = params || {};

    const learner = getMemberById(state, learnerId);
    if (!learner) {
      return { ok: false, code: 'INVALID_LEARNER', error: 'Selected learner account was not found.' };
    }

    const offer = getOfferById(state, offerId);
    if (!offer) {
      return { ok: false, code: 'INVALID_OFFER', error: 'Skill offer was not found.' };
    }

    if (offer.mentorId === learnerId) {
      return {
        ok: false,
        code: 'SELF_BOOKING',
        error: 'You cannot book your own skill offer.',
      };
    }

    const slot = (offer.slots || []).find((s) => s.id === slotId);
    if (!slot) {
      return {
        ok: false,
        code: 'INVALID_SLOT',
        error: 'Selected time slot does not exist for this offer.',
      };
    }

    if (slot.isBooked) {
      return {
        ok: false,
        code: 'SLOT_UNAVAILABLE',
        error: 'This time slot is already booked by another learner.',
      };
    }

    if (slot.startMs <= currentNow) {
      return {
        ok: false,
        code: 'SLOT_IN_PAST',
        error: 'This time slot is in the past and cannot be booked.',
      };
    }

    const activeLearnerBookings = (state.bookings || []).filter(
      (b) => b.learnerId === learnerId && b.status === 'Booked'
    );

    if (activeLearnerBookings.length >= MAX_ACTIVE_BOOKINGS) {
      return {
        ok: false,
        code: 'MAX_ACTIVE_BOOKINGS',
        error: `You already have ${MAX_ACTIVE_BOOKINGS} active bookings. Complete or cancel an existing session first.`,
      };
    }

    const slotEndMs = slot.startMs + offer.durationMinutes * 60 * 1000;
    const conflictingLearnerBooking = (state.bookings || []).find((b) => {
      if (b.status !== 'Booked') return false;
      if (b.learnerId !== learnerId && b.mentorId !== learnerId) return false;
      const bEndMs = b.slotStartMs + b.durationMinutes * 60 * 1000;
      return intervalsOverlap(slot.startMs, slotEndMs, b.slotStartMs, bEndMs);
    });

    if (conflictingLearnerBooking) {
      return {
        ok: false,
        code: 'OVERLAPPING_SESSION',
        error: `This slot overlaps with your existing booked session "${conflictingLearnerBooking.skillTitle}" (${conflictingLearnerBooking.id}).`,
      };
    }

    const conflictingMentorBooking = (state.bookings || []).find((b) => {
      if (b.status !== 'Booked') return false;
      if (b.mentorId !== offer.mentorId && b.learnerId !== offer.mentorId) return false;
      const bEndMs = b.slotStartMs + b.durationMinutes * 60 * 1000;
      return intervalsOverlap(slot.startMs, slotEndMs, b.slotStartMs, bEndMs);
    });

    if (conflictingMentorBooking) {
      return {
        ok: false,
        code: 'MENTOR_UNAVAILABLE',
        error: `Mentor ${offer.mentorName} already has another booked session overlapping this time slot.`,
      };
    }

    const wallet = computeWalletSummary(state, learnerId);
    if (!wallet || wallet.currentBalance < offer.creditCost) {
      const available = wallet ? wallet.currentBalance : 0;
      return {
        ok: false,
        code: 'INSUFFICIENT_CREDITS',
        error: `Not enough credits. You need ${offer.creditCost}, you have ${available}.`,
      };
    }

    return { ok: true };
  }

  function bookSession(state, params, now) {
    const currentNow = typeof now === 'number' ? now : Date.now();
    const validation = validateBooking(state, params, currentNow);
    if (!validation.ok) {
      return validation;
    }

    const nextState = cloneState(state);
    const { learnerId, offerId, slotId } = params;
    const learner = getMemberById(nextState, learnerId);
    const offer = getOfferById(nextState, offerId);
    const slot = offer.slots.find((s) => s.id === slotId);

    const existingBookingIds = new Set(nextState.bookings.map((b) => b.id));
    const existingTxIds = new Set(nextState.transactions.map((t) => t.id));

    const bookingId = generateId('BKG', existingBookingIds);
    const txId = generateId('TXN', existingTxIds);

    const booking = {
      id: bookingId,
      offerId: offer.id,
      slotId: slot.id,
      skillTitle: offer.title,
      category: offer.category,
      mentorId: offer.mentorId,
      mentorName: offer.mentorName,
      learnerId: learner.id,
      learnerName: learner.name,
      slotStartMs: slot.startMs,
      durationMinutes: offer.durationMinutes,
      creditsSpent: offer.creditCost,
      status: 'Booked',
      createdAtMs: currentNow,
      completedAtMs: null,
      cancelledAtMs: null,
      refundAmount: null,
      refundProcessed: false,
      earningProcessed: false,
      rating: null,
      review: '',
      ratedAtMs: null,
    };

    const transaction = {
      id: txId,
      memberId: learner.id,
      type: 'Booking',
      amount: offer.creditCost,
      timestampMs: currentNow,
      relatedBookingId: bookingId,
      description: `Booked "${offer.title}" with ${offer.mentorName}`,
    };

    slot.isBooked = true;
    slot.bookingId = bookingId;
    learner.credits -= offer.creditCost;
    nextState.bookings.push(booking);
    nextState.transactions.push(transaction);

    assertWalletIntegrity(nextState, learner.id);

    return {
      ok: true,
      state: nextState,
      booking,
      transaction,
    };
  }

  function calculateCancellationRefund(booking, now) {
    const currentNow = typeof now === 'number' ? now : Date.now();
    const msUntilStart = booking.slotStartMs - currentNow;
    const isFullRefund = msUntilStart >= TWO_HOURS_MS;
    const refundAmount = isFullRefund
      ? booking.creditsSpent
      : Math.floor(booking.creditsSpent * 0.5);

    return {
      isFullRefund,
      isLate: !isFullRefund,
      refundPercentage: isFullRefund ? 100 : 50,
      refundAmount,
      msUntilStart,
    };
  }

  function cancelBooking(state, params, now) {
    const currentNow = typeof now === 'number' ? now : Date.now();
    const { bookingId, actorId } = params || {};

    const existingBooking = getBookingById(state, bookingId);
    if (!existingBooking) {
      return { ok: false, code: 'NOT_FOUND', error: 'Booking not found.' };
    }
    if (existingBooking.learnerId !== actorId) {
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Only the learner who booked this session can cancel it.',
      };
    }
    if (existingBooking.status === 'Completed') {
      return {
        ok: false,
        code: 'ALREADY_COMPLETED',
        error: 'Completed sessions cannot be cancelled.',
      };
    }
    if (existingBooking.status === 'Cancelled' || existingBooking.refundProcessed) {
      return {
        ok: false,
        code: 'ALREADY_CANCELLED',
        error: 'This booking has already been cancelled and refunded.',
      };
    }
    if (existingBooking.status !== 'Booked') {
      return {
        ok: false,
        code: 'INVALID_STATUS',
        error: 'Only active booked sessions can be cancelled.',
      };
    }

    const nextState = cloneState(state);
    const booking = getBookingById(nextState, bookingId);
    const learner = getMemberById(nextState, booking.learnerId);
    const offer = getOfferById(nextState, booking.offerId);

    const calc = calculateCancellationRefund(booking, currentNow);
    const existingTxIds = new Set(nextState.transactions.map((t) => t.id));
    const txId = generateId('TXN', existingTxIds);

    booking.status = 'Cancelled';
    booking.cancelledAtMs = currentNow;
    booking.refundProcessed = true;
    booking.refundAmount = calc.refundAmount;

    if (offer) {
      const slot = (offer.slots || []).find((s) => s.id === booking.slotId);
      if (slot) {
        slot.isBooked = false;
        slot.bookingId = null;
      }
    }

    const policyText = calc.isFullRefund
      ? '100% refund (>= 2h notice)'
      : '50% late cancellation refund (< 2h notice)';

    const transaction = {
      id: txId,
      memberId: learner.id,
      type: 'Refund',
      amount: calc.refundAmount,
      timestampMs: currentNow,
      relatedBookingId: booking.id,
      description: `Cancelled "${booking.skillTitle}" — ${policyText}`,
    };

    learner.credits += calc.refundAmount;
    nextState.transactions.push(transaction);

    assertWalletIntegrity(nextState, learner.id);

    return {
      ok: true,
      state: nextState,
      booking,
      transaction,
      refundAmount: calc.refundAmount,
      isFullRefund: calc.isFullRefund,
      isLate: calc.isLate,
    };
  }

  function rateCompletedSession(state, params, now) {
    const currentNow = typeof now === 'number' ? now : Date.now();
    const { bookingId, learnerId, rating, review } = params || {};

    const existingBooking = getBookingById(state, bookingId);
    if (!existingBooking) {
      return { ok: false, code: 'NOT_FOUND', error: 'Session booking not found.' };
    }
    if (existingBooking.learnerId !== learnerId) {
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Only the learner who attended this session can rate it.',
      };
    }
    if (existingBooking.status !== 'Completed') {
      return {
        ok: false,
        code: 'NOT_COMPLETED',
        error: 'You can only rate a session after it is marked Completed.',
      };
    }
    if (existingBooking.rating !== null && existingBooking.rating !== undefined) {
      return {
        ok: false,
        code: 'DUPLICATE_RATING',
        error: 'You have already rated this session.',
      };
    }

    const parsedRating = Number(rating);
    if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
      return {
        ok: false,
        code: 'INVALID_RATING',
        error: 'Please select a star rating between 1 and 5.',
      };
    }

    const nextState = cloneState(state);
    const booking = getBookingById(nextState, bookingId);
    booking.rating = parsedRating;
    booking.review = typeof review === 'string' ? review.trim().slice(0, 280) : '';
    booking.ratedAtMs = currentNow;

    const offerStats = getOfferStats(nextState, booking.offerId, currentNow);
    const offer = getOfferById(nextState, booking.offerId);
    if (offer && offerStats) {
      offer.averageRating = offerStats.averageRating;
      offer.ratingCount = offerStats.ratingCount;
    }

    return {
      ok: true,
      state: nextState,
      booking,
      offerStats,
    };
  }

  function createOffer(state, params, now) {
    const currentNow = typeof now === 'number' ? now : Date.now();
    const {
      mentorId,
      title,
      category,
      difficulty,
      durationMinutes,
      creditCost,
      slots,
      description,
    } = params || {};

    const mentor = getMemberById(state, mentorId);
    if (!mentor) {
      return { ok: false, code: 'INVALID_MENTOR', error: 'Active mentor member not found.' };
    }

    const trimmedTitle = typeof title === 'string' ? title.trim() : '';
    if (!trimmedTitle || trimmedTitle.length < 3) {
      return {
        ok: false,
        code: 'INVALID_TITLE',
        error: 'Skill title is required and must be at least 3 characters.',
      };
    }

    if (!VALID_CATEGORIES.includes(category)) {
      return {
        ok: false,
        code: 'INVALID_CATEGORY',
        error: 'Please choose a valid skill category.',
      };
    }

    if (!VALID_DIFFICULTIES.includes(difficulty)) {
      return {
        ok: false,
        code: 'INVALID_DIFFICULTY',
        error: 'Difficulty level must be Beginner, Intermediate, or Advanced.',
      };
    }

    const duration = Number(durationMinutes);
    if (!VALID_DURATIONS.includes(duration)) {
      return {
        ok: false,
        code: 'INVALID_DURATION',
        error: 'Session duration must be either 30 or 60 minutes.',
      };
    }

    const cost = Number(creditCost);
    if (
      !Number.isInteger(cost) ||
      cost < MIN_CREDIT_COST ||
      cost > MAX_CREDIT_COST
    ) {
      return {
        ok: false,
        code: 'INVALID_COST',
        error: `Credit cost must be a whole number between ${MIN_CREDIT_COST} and ${MAX_CREDIT_COST}.`,
      };
    }

    if (!Array.isArray(slots) || slots.length === 0) {
      return {
        ok: false,
        code: 'NO_SLOTS',
        error: 'Add at least one time slot.',
      };
    }

    const normalizedTimestamps = [];
    for (const rawSlot of slots) {
      const startMs =
        typeof rawSlot === 'number'
          ? rawSlot
          : rawSlot && typeof rawSlot.startMs === 'number'
            ? rawSlot.startMs
            : NaN;

      if (!Number.isFinite(startMs)) {
        return {
          ok: false,
          code: 'INVALID_SLOT',
          error: 'One or more time slots have an invalid date or time.',
        };
      }

      if (startMs <= currentNow) {
        return {
          ok: false,
          code: 'PAST_SLOT',
          error: 'Time slots cannot be in the past. Please choose future dates and times.',
        };
      }

      normalizedTimestamps.push(startMs);
    }

    normalizedTimestamps.sort((a, b) => a - b);
    const durationMs = duration * 60 * 1000;
    for (let i = 1; i < normalizedTimestamps.length; i++) {
      const prevStart = normalizedTimestamps[i - 1];
      const currStart = normalizedTimestamps[i];
      if (intervalsOverlap(prevStart, prevStart + durationMs, currStart, currStart + durationMs)) {
        return {
          ok: false,
          code: 'OVERLAPPING_OFFER_SLOTS',
          error: 'Two time slots on the same offer cannot overlap.',
        };
      }
    }

    const nextState = cloneState(state);
    const existingOfferIds = new Set(nextState.offers.map((o) => o.id));
    const offerId = generateId('OFF', existingOfferIds);

    const builtSlots = normalizedTimestamps.map((startMs, idx) => ({
      id: `${offerId}-S${idx + 1}`,
      startMs,
      isBooked: false,
      bookingId: null,
    }));

    const newOffer = {
      id: offerId,
      title: trimmedTitle,
      description:
        typeof description === 'string' && description.trim()
          ? description.trim().slice(0, 240)
          : `Peer-led ${duration}-minute ${difficulty.toLowerCase()} session on ${trimmedTitle}.`,
      mentorId: mentor.id,
      mentorName: mentor.name,
      category,
      difficulty,
      durationMinutes: duration,
      creditCost: cost,
      averageRating: 0,
      ratingCount: 0,
      slots: builtSlots,
      createdAtMs: currentNow,
    };

    nextState.offers.unshift(newOffer);

    return {
      ok: true,
      state: nextState,
      offer: newOffer,
    };
  }

  function completeSession(state, params, now) {
    const currentNow = typeof now === 'number' ? now : Date.now();
    const { bookingId, mentorId } = params || {};

    const existingBooking = getBookingById(state, bookingId);
    if (!existingBooking) {
      return { ok: false, code: 'NOT_FOUND', error: 'Booking not found.' };
    }
    if (existingBooking.mentorId !== mentorId) {
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Only the mentor of this offer can mark this session completed.',
      };
    }
    if (existingBooking.status === 'Completed' || existingBooking.earningProcessed) {
      return {
        ok: false,
        code: 'ALREADY_COMPLETED',
        error: 'This session has already been marked as Completed.',
      };
    }
    if (existingBooking.status !== 'Booked') {
      return {
        ok: false,
        code: 'INVALID_STATUS',
        error: `Only Booked sessions can be completed (current status: ${existingBooking.status}).`,
      };
    }
    if (currentNow < existingBooking.slotStartMs) {
      return {
        ok: false,
        code: 'SESSION_NOT_STARTED',
        error: 'You can mark this session as Completed only after its scheduled start time has arrived.',
      };
    }

    const nextState = cloneState(state);
    const booking = getBookingById(nextState, bookingId);
    const mentor = getMemberById(nextState, booking.mentorId);
    const existingTxIds = new Set(nextState.transactions.map((t) => t.id));
    const txId = generateId('TXN', existingTxIds);

    booking.status = 'Completed';
    booking.completedAtMs = currentNow;
    booking.earningProcessed = true;

    const transaction = {
      id: txId,
      memberId: mentor.id,
      type: 'Earning',
      amount: booking.creditsSpent,
      timestampMs: currentNow,
      relatedBookingId: booking.id,
      description: `Completed "${booking.skillTitle}" for ${booking.learnerName}`,
    };

    mentor.credits += booking.creditsSpent;
    nextState.transactions.push(transaction);

    assertWalletIntegrity(nextState, mentor.id);

    return {
      ok: true,
      state: nextState,
      booking,
      transaction,
    };
  }

  function getMentorBookings(state, mentorId) {
    return (state.bookings || [])
      .filter((b) => b.mentorId === mentorId)
      .slice()
      .sort((a, b) => a.slotStartMs - b.slotStartMs);
  }

  function getLearnerBookings(state, learnerId) {
    return (state.bookings || [])
      .filter((b) => b.learnerId === learnerId)
      .slice()
      .sort((a, b) => a.slotStartMs - b.slotStartMs);
  }

  function verifyAllWallets(state) {
    return (state.members || []).map((m) => assertWalletIntegrity(state, m.id));
  }

  return {
    STARTING_CREDITS,
    MAX_ACTIVE_BOOKINGS,
    MIN_CREDIT_COST,
    MAX_CREDIT_COST,
    VALID_DURATIONS,
    VALID_DIFFICULTIES,
    VALID_CATEGORIES,
    TWO_HOURS_MS,
    cloneState,
    intervalsOverlap,
    computeWalletSummary,
    assertWalletIntegrity,
    verifyAllWallets,
    getOfferStats,
    filterAndSortOffers,
    validateBooking,
    bookSession,
    calculateCancellationRefund,
    cancelBooking,
    rateCompletedSession,
    createOffer,
    completeSession,
    getMentorBookings,
    getLearnerBookings,
  };
});
