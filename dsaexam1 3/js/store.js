(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./domain.js'), require('./seed.js'));
  } else {
    root.SkillSwapStore = factory(root.SkillSwapDomain, root.SkillSwapSeed);
  }
})(typeof self !== 'undefined' ? self : this, function (Domain, Seed) {
  'use strict';

  const STORAGE_KEY = 'skillswap_platform_state_v1';

  function createMemoryStorage() {
    let store = {};
    return {
      getItem(key) {
        return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
      },
      setItem(key, val) {
        store[key] = String(val);
      },
      removeItem(key) {
        delete store[key];
      },
    };
  }

  function resolveStorage(customStorage) {
    if (customStorage) return customStorage;
    try {
      if (typeof localStorage !== 'undefined') {
        const testKey = '__skillswap_test__';
        localStorage.setItem(testKey, '1');
        localStorage.removeItem(testKey);
        return localStorage;
      }
    } catch (_err) {
      // Fallback to memory storage
    }
    return createMemoryStorage();
  }

  function createStore(options) {
    const opts = options || {};
    const storage = resolveStorage(opts.storage);
    const nowFn = typeof opts.nowFn === 'function' ? opts.nowFn : () => Date.now();
    const listeners = new Set();

    let state = loadOrInitialize();

    function loadOrInitialize() {
      try {
        const raw = storage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (
            parsed &&
            parsed.version === 1 &&
            Array.isArray(parsed.members) &&
            parsed.members.length > 0 &&
            Array.isArray(parsed.offers) &&
            Array.isArray(parsed.bookings) &&
            Array.isArray(parsed.transactions)
          ) {
            Domain.verifyAllWallets(parsed);
            if (!parsed.studentRollNumber) parsed.studentRollNumber = Seed.DEFAULT_STUDENT_ROLL_NUMBER;
            return parsed;
          }
        }
      } catch (_err) {
        // Fall through to re-seed cleanly
      }
      const fresh = Seed.createInitialState(nowFn());
      Domain.verifyAllWallets(fresh);
      persist(fresh);
      return fresh;
    }

    function persist(nextState) {
      storage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    }

    function commit(nextState) {
      Domain.verifyAllWallets(nextState);
      persist(nextState);
      state = nextState;
      notify();
    }

    function notify() {
      for (const listener of listeners) {
        listener(state);
      }
    }

    function subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }

    function getState() {
      return state;
    }

    function getActiveMember() {
      return (
        state.members.find((m) => m.id === state.activeMemberId) ||
        state.members[0]
      );
    }

    function switchMember(memberId) {
      const exists = state.members.some((m) => m.id === memberId);
      if (!exists) {
        return { ok: false, error: 'Selected demo member does not exist.' };
      }
      const next = Domain.cloneState(state);
      next.activeMemberId = memberId;
      commit(next);
      return { ok: true, member: getActiveMember() };
    }

    function setStudentRollNumber(value) {
      const clean = String(value == null ? '' : value).trim();
      if (!/^[A-Za-z0-9][A-Za-z0-9\-\/ ]{2,23}$/.test(clean)) {
        return {
          ok: false,
          error: 'Roll number must be 3-24 characters (letters, digits, dash, slash or space).',
        };
      }
      const next = Domain.cloneState(state);
      next.studentRollNumber = clean;
      commit(next);
      return { ok: true, rollNumber: clean };
    }

    function bookSession({ offerId, slotId }) {
      const result = Domain.bookSession(
        state,
        {
          learnerId: state.activeMemberId,
          offerId,
          slotId,
        },
        nowFn()
      );
      if (!result.ok) return result;
      commit(result.state);
      return result;
    }

    function cancelBooking(bookingId) {
      const result = Domain.cancelBooking(
        state,
        {
          bookingId,
          actorId: state.activeMemberId,
        },
        nowFn()
      );
      if (!result.ok) return result;
      commit(result.state);
      return result;
    }

    function rateSession({ bookingId, rating, review }) {
      const result = Domain.rateCompletedSession(
        state,
        {
          bookingId,
          learnerId: state.activeMemberId,
          rating,
          review,
        },
        nowFn()
      );
      if (!result.ok) return result;
      commit(result.state);
      return result;
    }

    function createOffer(payload) {
      const result = Domain.createOffer(
        state,
        {
          ...payload,
          mentorId: state.activeMemberId,
        },
        nowFn()
      );
      if (!result.ok) return result;
      commit(result.state);
      return result;
    }

    function completeSession(bookingId) {
      const result = Domain.completeSession(
        state,
        {
          bookingId,
          mentorId: state.activeMemberId,
        },
        nowFn()
      );
      if (!result.ok) return result;
      commit(result.state);
      return result;
    }

    function resetDemoData() {
      const fresh = Seed.createInitialState(nowFn());
      fresh.studentRollNumber = state.studentRollNumber || Seed.DEFAULT_STUDENT_ROLL_NUMBER;
      commit(fresh);
      return { ok: true };
    }

    return {
      STORAGE_KEY,
      subscribe,
      getState,
      getActiveMember,
      switchMember,
      setStudentRollNumber,
      bookSession,
      cancelBooking,
      rateSession,
      createOffer,
      completeSession,
      resetDemoData,
    };
  }

  return {
    STORAGE_KEY,
    createStore,
  };
});
