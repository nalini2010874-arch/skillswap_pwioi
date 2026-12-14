(function (root) {
  'use strict';

  const Domain = root.SkillSwapDomain;
  const StoreLib = root.SkillSwapStore;
  const UI = root.SkillSwapUI;

  const VIEW_META = {
    home: {
      title: 'Overview & Home',
      subtitle: 'Teach What You Know. Learn What You Love.',
    },
    marketplace: {
      title: 'Skill Marketplace',
      subtitle: 'Browse peer offers, filter by skill level, and book open slots.',
    },
    wallet: {
      title: 'Credit Wallet',
      subtitle: 'Track earnings, bookings, refunds, and ledger integrity.',
    },
    sessions: {
      title: 'My Sessions',
      subtitle: 'Manage upcoming, completed, and cancelled learning sessions.',
    },
    mentor: {
      title: 'Mentor Desk',
      subtitle: 'Publish skill offers and mark started sessions completed.',
    },
  };

  function getDefaultDraft(now) {
    const tomorrow = new Date(now + 24 * 60 * 60 * 1000);
    const defaultDate = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    return {
      title: '',
      category: Domain.VALID_CATEGORIES[0],
      difficulty: Domain.VALID_DIFFICULTIES[0],
      durationMinutes: 60,
      creditCost: 3,
      description: '',
      slotDate: defaultDate,
      slotTime: '14:00',
      slots: [],
      error: '',
    };
  }

  function initApp() {
    const store = StoreLib.createStore();
    root.SkillSwapAppStore = store;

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
      mentorDraft: getDefaultDraft(Date.now()),
      modal: null, // { type: 'book'|'cancel'|'rate', ... }
    };

    const els = {
      sidebar: document.getElementById('app-sidebar'),
      backdrop: document.getElementById('sidebar-backdrop'),
      openSidebarBtn: document.getElementById('open-sidebar-btn'),
      closeSidebarBtn: document.getElementById('close-sidebar-btn'),
      pageTitle: document.getElementById('page-title'),
      pageSubtitle: document.getElementById('page-subtitle'),
      topbarBalance: document.getElementById('topbar-balance-text'),
      topbarAvatar: document.getElementById('topbar-avatar'),
      memberSwitcher: document.getElementById('member-switcher'),
      sidebarRollValue: document.getElementById('sidebar-roll-value'),
      navBadgeOffers: document.getElementById('nav-badge-offers'),
      navBadgeCredits: document.getElementById('nav-badge-credits'),
      navBadgeSessions: document.getElementById('nav-badge-sessions'),
      navBadgeMentor: document.getElementById('nav-badge-mentor'),
      resetDemoBtn: document.getElementById('reset-demo-btn'),
      main: document.getElementById('app-main'),
      modalRoot: document.getElementById('modal-root'),
      modalCard: document.getElementById('modal-card'),
      toastRegion: document.getElementById('toast-region'),
    };

    function showToast(message, type) {
      const kind = type || 'info';
      const toast = document.createElement('div');
      toast.className = `toast toast-${kind}`;
      toast.setAttribute('role', 'status');
      toast.innerHTML = `
        <span>${UI.escapeHtml(message)}</span>
        <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 6px;" aria-label="Dismiss notification">&times;</button>
      `;
      const closeBtn = toast.querySelector('button');
      const remove = () => {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      };
      closeBtn.addEventListener('click', remove);
      els.toastRegion.appendChild(toast);
      setTimeout(remove, 4800);
    }

    function openSidebar() {
      els.sidebar.classList.add('is-open');
      els.backdrop.hidden = false;
    }

    function closeSidebar() {
      els.sidebar.classList.remove('is-open');
      els.backdrop.hidden = true;
    }

    function setView(viewName) {
      if (!VIEW_META[viewName]) return;
      if (uiState.currentView === 'mentor') {
        syncMentorDraftFromDom();
      }
      uiState.currentView = viewName;
      closeSidebar();
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function renderChrome(state, now) {
      const member = store.getActiveMember();
      const wallet = Domain.computeWalletSummary(state, member.id);
      const activeSessionsCount = state.bookings.filter(
        (b) => b.learnerId === member.id && b.status === 'Booked'
      ).length;
      const readyMentorSessions = state.bookings.filter(
        (b) => b.mentorId === member.id && b.status === 'Booked' && now >= b.slotStartMs
      ).length;

      // Page title
      const meta = VIEW_META[uiState.currentView];
      els.pageTitle.textContent = meta.title;
      els.pageSubtitle.textContent = meta.subtitle;

      // Topbar member & balance
      els.topbarBalance.textContent = `${wallet.currentBalance} ${
        wallet.currentBalance === 1 ? 'Credit' : 'Credits'
      }`;
      els.topbarAvatar.textContent = member.initials;
      els.topbarAvatar.style.background = member.avatarGradient;

      els.memberSwitcher.innerHTML = state.members
        .map(
          (m) =>
            `<option value="${UI.escapeHtml(m.id)}" ${
              m.id === member.id ? 'selected' : ''
            }>${UI.escapeHtml(m.name)} (${m.credits} cr)</option>`
        )
        .join('');

      // Sidebar badges & roll number
      els.sidebarRollValue.textContent = state.studentRollNumber;
      els.navBadgeOffers.textContent = String(state.offers.length);
      els.navBadgeCredits.textContent = `${wallet.currentBalance} cr`;
      els.navBadgeSessions.textContent = String(activeSessionsCount);
      els.navBadgeMentor.textContent = String(readyMentorSessions);

      // Active nav state
      document.querySelectorAll('[data-view]').forEach((btn) => {
        if (btn.classList.contains('nav-item') || btn.classList.contains('mobile-nav-btn')) {
          btn.classList.toggle('active', btn.getAttribute('data-view') === uiState.currentView);
        }
      });
    }

    function renderModal(state, now) {
      if (!uiState.modal) {
        els.modalRoot.hidden = true;
        els.modalCard.innerHTML = '';
        return;
      }

      let html = '';
      if (uiState.modal.type === 'book') {
        html = UI.renderBookingModal(
          state,
          uiState.modal.offerId,
          uiState.modal.selectedSlotId,
          uiState.modal.error,
          now
        );
      } else if (uiState.modal.type === 'cancel') {
        html = UI.renderCancelModal(state, uiState.modal.bookingId, now);
      } else if (uiState.modal.type === 'reset') {
        html = UI.renderResetModal();
      } else if (uiState.modal.type === 'rate') {
        html = UI.renderRatingModal(
          state,
          uiState.modal.bookingId,
          uiState.modal.rating,
          uiState.modal.review
        );
      }

      if (!html) {
        uiState.modal = null;
        els.modalRoot.hidden = true;
        return;
      }

      els.modalCard.innerHTML = html;
      els.modalRoot.hidden = false;
    }

    function renderMain(state, now) {
      // Preserve search input focus/cursor across re-renders
      const activeEl = document.activeElement;
      const wasSearchFocused = activeEl && activeEl.id === 'marketplace-search';
      const selStart = wasSearchFocused ? activeEl.selectionStart : null;
      const selEnd = wasSearchFocused ? activeEl.selectionEnd : null;

      let html = '';
      if (uiState.currentView === 'home') {
        html = UI.renderLandingView(state, uiState, now);
      } else if (uiState.currentView === 'marketplace') {
        html = UI.renderMarketplaceView(state, uiState, now);
      } else if (uiState.currentView === 'wallet') {
        html = UI.renderWalletView(state, uiState, now);
      } else if (uiState.currentView === 'sessions') {
        html = UI.renderSessionsView(state, uiState, now);
      } else if (uiState.currentView === 'mentor') {
        html = UI.renderMentorDeskView(state, uiState, now);
      }

      els.main.innerHTML = html;

      if (wasSearchFocused) {
        const searchInput = document.getElementById('marketplace-search');
        if (searchInput) {
          searchInput.focus();
          if (typeof selStart === 'number' && typeof selEnd === 'number') {
            searchInput.setSelectionRange(selStart, selEnd);
          }
        }
      }
    }

    function render() {
      const state = store.getState();
      const now = Date.now();
      renderChrome(state, now);
      renderMain(state, now);
      renderModal(state, now);
    }

    function openBookModal(offerId) {
      const state = store.getState();
      const stats = Domain.getOfferStats(state, offerId, Date.now());
      const firstOpen = stats && stats.openSlots[0] ? stats.openSlots[0].id : null;
      uiState.modal = {
        type: 'book',
        offerId,
        selectedSlotId: firstOpen,
        error: '',
      };
      renderModal(state, Date.now());
    }

    function openCancelModal(bookingId) {
      uiState.modal = {
        type: 'cancel',
        bookingId,
      };
      renderModal(store.getState(), Date.now());
    }

    function openRatingModal(bookingId) {
      uiState.modal = {
        type: 'rate',
        bookingId,
        rating: 5,
        review: '',
      };
      renderModal(store.getState(), Date.now());
    }

    function closeModal() {
      uiState.modal = null;
      renderModal(store.getState(), Date.now());
    }

    function addDraftSlot(ts) {
      if (!Number.isFinite(ts)) {
        uiState.mentorDraft.error = 'The entered date or time is invalid.';
        return;
      }
      if (ts <= Date.now()) {
        uiState.mentorDraft.error = 'Past time slots are not allowed. Please select a future date and time.';
        return;
      }
      const durationMs = Number(uiState.mentorDraft.durationMinutes || 60) * 60 * 1000;
      const overlaps = uiState.mentorDraft.slots.some((s) =>
        Domain.intervalsOverlap(s, s + durationMs, ts, ts + durationMs)
      );
      if (overlaps) {
        uiState.mentorDraft.error = 'This slot overlaps with another slot already added to this offer.';
        return;
      }
      uiState.mentorDraft.slots.push(ts);
      uiState.mentorDraft.error = '';
    }

    function syncMentorDraftFromDom() {
      const titleEl = document.getElementById('offer-title-input');
      const catEl = document.getElementById('offer-category-select');
      const diffEl = document.getElementById('offer-difficulty-select');
      const durEl = document.getElementById('offer-duration-select');
      const costEl = document.getElementById('offer-cost-input');
      const descEl = document.getElementById('offer-desc-input');
      const dateEl = document.getElementById('slot-date-input');
      const timeEl = document.getElementById('slot-time-input');

      if (titleEl) uiState.mentorDraft.title = titleEl.value;
      if (catEl) uiState.mentorDraft.category = catEl.value;
      if (diffEl) uiState.mentorDraft.difficulty = diffEl.value;
      if (durEl) uiState.mentorDraft.durationMinutes = durEl.value;
      if (costEl) uiState.mentorDraft.creditCost = costEl.value;
      if (descEl) uiState.mentorDraft.description = descEl.value;
      if (dateEl) uiState.mentorDraft.slotDate = dateEl.value;
      if (timeEl) uiState.mentorDraft.slotTime = timeEl.value;
    }

    // Store updates trigger re-render
    store.subscribe(() => {
      render();
    });

    // Global navigation clicks
    document.addEventListener('click', (e) => {
      const viewTrigger = e.target.closest('[data-view]');
      if (viewTrigger) {
        e.preventDefault();
        setView(viewTrigger.getAttribute('data-view'));
        return;
      }

      const actionEl = e.target.closest('[data-action]');
      if (actionEl) {
        const action = actionEl.getAttribute('data-action');
        if (action === 'open-book-modal') {
          openBookModal(actionEl.getAttribute('data-offer-id'));
          return;
        }
        if (action === 'open-cancel-modal') {
          openCancelModal(actionEl.getAttribute('data-booking-id'));
          return;
        }
        if (action === 'open-rating-modal') {
          openRatingModal(actionEl.getAttribute('data-booking-id'));
          return;
        }
        if (action === 'close-modal') {
          closeModal();
          return;
        }
        if (action === 'confirm-reset') {
          uiState.modal = null;
          uiState.mentorDraft = getDefaultDraft(Date.now());
          store.resetDemoData();
          showToast('Demo data reset to its initial state. All wallets verified.', 'info');
          return;
        }
        if (action === 'clear-marketplace-filters') {
          uiState.marketplace = {
            query: '',
            category: 'All',
            difficulty: 'All',
            sortBy: 'rating-desc',
          };
          render();
          return;
        }
        if (action === 'export-csv') {
          const st = store.getState();
          const m = store.getActiveMember();
          const blob = new Blob([UI.toCsv(st, m.id)], { type: 'text/csv;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `skillswap-wallet-${m.id}.csv`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 500);
          showToast('Wallet transactions exported as CSV.', 'success');
          return;
        }
        if (action === 'confirm-cancel-booking') {
          const bookingId = actionEl.getAttribute('data-booking-id');
          const res = store.cancelBooking(bookingId);
          if (!res.ok) {
            showToast(res.error, 'error');
            closeModal();
            return;
          }
          closeModal();
          showToast(
            `Booking ${res.booking.id} cancelled. +${res.refundAmount} credit(s) refunded and time slot released.`,
            'success'
          );
          return;
        }
        if (action === 'select-star') {
          if (uiState.modal && uiState.modal.type === 'rate') {
            const reviewEl = document.getElementById('rating-review-input');
            if (reviewEl) {
              uiState.modal.review = reviewEl.value;
            }
            uiState.modal.rating = Number(actionEl.getAttribute('data-star'));
            renderModal(store.getState(), Date.now());
          }
          return;
        }
        if (action === 'remove-draft-slot') {
          syncMentorDraftFromDom();
          const targetMs = Number(actionEl.getAttribute('data-slot-ms'));
          uiState.mentorDraft.slots = uiState.mentorDraft.slots.filter((s) => s !== targetMs);
          uiState.mentorDraft.error = '';
          render();
          return;
        }
        if (action === 'complete-session') {
          const bookingId = actionEl.getAttribute('data-booking-id');
          const res = store.completeSession(bookingId);
          if (!res.ok) {
            showToast(res.error, 'error');
            return;
          }
          showToast(
            `Session ${res.booking.id} marked Completed! +${res.transaction.amount} credits added to your wallet.`,
            'success'
          );
          return;
        }
      }

      // Quick slot presets in Mentor Desk
      const quickSlotBtn = e.target.closest('[data-quick-slot-days]');
      if (quickSlotBtn) {
        syncMentorDraftFromDom();
        const daysAhead = Number(quickSlotBtn.getAttribute('data-quick-slot-days'));
        const base = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
        base.setHours(daysAhead === 1 ? 10 : 15, 0, 0, 0);
        addDraftSlot(base.getTime());
        render();
        return;
      }

      // Wallet filter tabs
      const walletTab = e.target.closest('[data-wallet-filter]');
      if (walletTab) {
        uiState.walletFilter = walletTab.getAttribute('data-wallet-filter');
        render();
        return;
      }

      // Session status tabs
      const sessionTab = e.target.closest('[data-session-tab]');
      if (sessionTab) {
        uiState.sessionsTab = sessionTab.getAttribute('data-session-tab');
        render();
        return;
      }

      // Add manual slot in Mentor Desk
      if (e.target.closest('#add-slot-btn')) {
        syncMentorDraftFromDom();
        const dateVal = uiState.mentorDraft.slotDate;
        const timeVal = uiState.mentorDraft.slotTime;
        if (!dateVal || !timeVal) {
          uiState.mentorDraft.error = 'Please choose both a date and a time before adding a slot.';
          render();
          return;
        }
        addDraftSlot(new Date(`${dateVal}T${timeVal}`).getTime());
        render();
        return;
      }
    });

    // Input & Change handlers
    document.addEventListener('input', (e) => {
      if (e.target.id === 'marketplace-search') {
        uiState.marketplace.query = e.target.value;
        render();
      }
    });

    document.addEventListener('change', (e) => {
      if (e.target.id === 'member-switcher') {
        const res = store.switchMember(e.target.value);
        if (res.ok) {
          uiState.modal = null;
          uiState.mentorDraft.error = '';
          render();
          showToast(`Switched active member to ${res.member.name} (${res.member.credits} cr).`, 'info');
        }
        return;
      }
      if (e.target.id === 'marketplace-category') {
        uiState.marketplace.category = e.target.value;
        render();
        return;
      }
      if (e.target.id === 'marketplace-difficulty') {
        uiState.marketplace.difficulty = e.target.value;
        render();
        return;
      }
      if (e.target.id === 'marketplace-sort') {
        uiState.marketplace.sortBy = e.target.value;
        render();
        return;
      }
      if (e.target.name === 'booking-slot-id' && uiState.modal && uiState.modal.type === 'book') {
        uiState.modal.selectedSlotId = e.target.value;
      }
    });

    // Form Submissions
    document.addEventListener('submit', (e) => {
      if (e.target.id === 'confirm-booking-form') {
        e.preventDefault();
        const offerId = e.target.getAttribute('data-offer-id');
        const checked = e.target.querySelector('input[name="booking-slot-id"]:checked');
        const slotId = checked ? checked.value : null;

        if (!slotId) {
          uiState.modal.error = 'Please select an available time slot first.';
          renderModal(store.getState(), Date.now());
          return;
        }

        const res = store.bookSession({ offerId, slotId });
        if (!res.ok) {
          uiState.modal.error = res.error;
          renderModal(store.getState(), Date.now());
          showToast(res.error, 'error');
          return;
        }

        closeModal();
        showToast(
          `Confirmed booking ${res.booking.id} for "${res.booking.skillTitle}" (-${res.booking.creditsSpent} cr).`,
          'success'
        );
        return;
      }

      if (e.target.id === 'roll-form') {
        e.preventDefault();
        const input = document.getElementById('roll-input');
        const res = store.setStudentRollNumber(input ? input.value : '');
        if (!res.ok) {
          showToast(res.error, 'error');
          return;
        }
        showToast(`Roll number saved: ${res.rollNumber}.`, 'success');
        return;
      }

      if (e.target.id === 'confirm-rating-form') {
        e.preventDefault();
        const bookingId = e.target.getAttribute('data-booking-id');
        const reviewEl = document.getElementById('rating-review-input');
        const rating = uiState.modal ? uiState.modal.rating : 5;
        const res = store.rateSession({
          bookingId,
          rating,
          review: reviewEl ? reviewEl.value : '',
        });
        if (!res.ok) {
          showToast(res.error, 'error');
          closeModal();
          return;
        }
        closeModal();
        showToast(
          `Thank you! Rated ${rating}/5 stars. Offer rating updated to ${res.offerStats.averageRating.toFixed(
            1
          )}.`,
          'success'
        );
        return;
      }

      if (e.target.id === 'create-offer-form') {
        e.preventDefault();
        syncMentorDraftFromDom();
        const d = uiState.mentorDraft;
        const res = store.createOffer({
          title: d.title,
          category: d.category,
          difficulty: d.difficulty,
          durationMinutes: Number(d.durationMinutes),
          creditCost: Number(d.creditCost),
          description: d.description,
          slots: d.slots,
        });

        if (!res.ok) {
          uiState.mentorDraft.error = res.error;
          render();
          showToast(res.error, 'error');
          return;
        }

        uiState.mentorDraft = getDefaultDraft(Date.now());
        render();
        showToast(`Skill offer "${res.offer.title}" (${res.offer.id}) published to Marketplace!`, 'success');
      }
    });

    // Sidebar mobile controls
    els.openSidebarBtn.addEventListener('click', openSidebar);
    els.closeSidebarBtn.addEventListener('click', closeSidebar);
    els.backdrop.addEventListener('click', closeSidebar);

    // Modal backdrop & Escape key
    els.modalRoot.addEventListener('click', (e) => {
      if (e.target === els.modalRoot) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && uiState.modal) {
        closeModal();
      }
    });

    // Reset Demo Data
    els.resetDemoBtn.addEventListener('click', () => {
      uiState.modal = { type: 'reset' };
      renderModal(store.getState(), Date.now());
    });

    // Dark mode (persisted separately from app data)
    const THEME_KEY = 'skillswap_theme';
    function applyTheme(theme) {
      document.documentElement.setAttribute('data-theme', theme);
      const btn = document.getElementById('theme-toggle-btn');
      if (btn) {
        btn.setAttribute('aria-pressed', String(theme === 'dark'));
        btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      }
    }
    let savedTheme = null;
    try { savedTheme = localStorage.getItem(THEME_KEY); } catch (_e) { /* ignore */ }
    if (!savedTheme && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      savedTheme = 'dark';
    }
    applyTheme(savedTheme || 'light');
    const themeBtn = document.getElementById('theme-toggle-btn');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        try { localStorage.setItem(THEME_KEY, next); } catch (_e) { /* ignore */ }
      });
    }

    // Initial render
    render();
  }

  document.addEventListener('DOMContentLoaded', initApp);
})(typeof self !== 'undefined' ? self : this);
