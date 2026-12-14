(function (root) {
  'use strict';

  const Domain = root.SkillSwapDomain;

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateTime(ms) {
    const d = new Date(ms);
    return d.toLocaleString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  function formatTimeOnly(ms) {
    return new Date(ms).toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  function formatRelativeTime(targetMs, nowMs) {
    const diff = targetMs - nowMs;
    const absMin = Math.round(Math.abs(diff) / 60000);
    if (absMin < 1) return diff >= 0 ? 'starting now' : 'just started';
    if (absMin < 60) return diff >= 0 ? `in ${absMin}m` : `${absMin}m ago`;
    const hours = Math.floor(absMin / 60);
    const mins = absMin % 60;
    if (hours < 24) {
      const hm = mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
      return diff >= 0 ? `in ${hm}` : `${hm} ago`;
    }
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    const dh = remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
    return diff >= 0 ? `in ${dh}` : `${dh} ago`;
  }

  function getMemberMap(state) {
    const map = {};
    for (const m of state.members) {
      map[m.id] = m;
    }
    return map;
  }

  function difficultyBadgeClass(level) {
    if (level === 'Beginner') return 'badge-success';
    if (level === 'Intermediate') return 'badge-indigo';
    return 'badge-violet';
  }

  function statusBadgeClass(status) {
    if (status === 'Booked') return 'badge-info';
    if (status === 'Completed') return 'badge-success';
    return 'badge-danger';
  }

  function renderStarSvg(filled) {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="${
      filled ? 'currentColor' : 'none'
    }" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
  }

  function renderOfferCard(offer, stats, state, memberMap, now) {
    const isOwner = offer.mentorId === state.activeMemberId;
    const mentor = memberMap[offer.mentorId];
    const mentorInitials = mentor ? mentor.initials : offer.mentorName.slice(0, 2).toUpperCase();
    const mentorGradient = mentor
      ? mentor.avatarGradient
      : 'linear-gradient(135deg, #4f46e5, #7c3aed)';
    const nextSlot = stats.openSlots[0] || null;

    let actionBtnHtml;
    if (isOwner) {
      actionBtnHtml = `<button type="button" class="btn btn-secondary btn-sm" disabled title="You cannot book your own skill offer">Your Offer</button>`;
    } else if (stats.isFullyBooked) {
      actionBtnHtml = `<button type="button" class="btn btn-secondary btn-sm" disabled>Fully Booked</button>`;
    } else {
      actionBtnHtml = `<button type="button" class="btn btn-primary btn-sm" data-action="open-book-modal" data-offer-id="${escapeHtml(
        offer.id
      )}">Book Session</button>`;
    }

    const ratingHtml =
      stats.ratingCount > 0
        ? `<span class="star-rating-inline"><span class="star-gold">${renderStarSvg(
            true
          )}</span> ${stats.averageRating.toFixed(1)} <span style="color:var(--text-muted);font-weight:500;">(${
            stats.ratingCount
          })</span></span>`
        : `<span class="badge badge-neutral">New Offer</span>`;

    const slotsBadge = stats.isFullyBooked
      ? `<span class="badge badge-danger">FULLY BOOKED</span>`
      : `<span class="badge badge-success">${stats.openSlotsCount} open ${
          stats.openSlotsCount === 1 ? 'slot' : 'slots'
        }</span>`;

    return `
      <article class="card card-interactive offer-card ${
        stats.isFullyBooked ? 'is-fully-booked' : ''
      }" data-offer-id="${escapeHtml(offer.id)}">
        <div class="offer-top-meta">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span class="badge badge-indigo">${escapeHtml(offer.category)}</span>
            <span class="badge ${difficultyBadgeClass(offer.difficulty)}">${escapeHtml(
      offer.difficulty
    )}</span>
          </div>
          <span class="offer-id-tag">${escapeHtml(offer.id)}</span>
        </div>

        <div>
          <h3 class="offer-title">${escapeHtml(offer.title)}</h3>
          <p class="offer-desc">${escapeHtml(offer.description || '')}</p>
        </div>

        <div class="mentor-row">
          <div class="mentor-info">
            <span class="avatar-circle avatar-sm" style="background:${escapeHtml(
              mentorGradient
            )}">${escapeHtml(mentorInitials)}</span>
            <span class="mentor-name">${escapeHtml(offer.mentorName)}</span>
          </div>
          ${isOwner ? '<span class="badge badge-violet">Your Offer</span>' : ''}
        </div>

        <div class="offer-metrics">
          <div class="metric-cell">
            <span>Duration</span>
            <strong>${offer.durationMinutes} min</strong>
          </div>
          <div class="metric-cell">
            <span>Cost</span>
            <strong>${offer.creditCost} ${offer.creditCost === 1 ? 'credit' : 'credits'}</strong>
          </div>
          <div class="metric-cell">
            <span>Slots</span>
            <strong>${stats.openSlotsCount} / ${stats.totalSlotsCount}</strong>
          </div>
        </div>

        <div class="offer-slots-preview">
          ${slotsBadge}
          <span style="color:var(--text-muted);">
            ${
              nextSlot
                ? `Next: ${escapeHtml(formatDateTime(nextSlot.startMs))}`
                : 'No upcoming open slots'
            }
          </span>
        </div>

        <div class="offer-footer">
          ${ratingHtml}
          ${actionBtnHtml}
        </div>
      </article>
    `;
  }

  function renderLandingView(state, uiState, now) {
    const member = state.members.find((m) => m.id === state.activeMemberId) || state.members[0];
    const wallet = Domain.computeWalletSummary(state, member.id);
    const memberMap = getMemberMap(state);

    const allOfferStats = state.offers.map((o) => ({
      offer: o,
      stats: Domain.getOfferStats(state, o.id, now),
    }));
    const totalOpenSlots = allOfferStats.reduce((sum, x) => sum + x.stats.openSlotsCount, 0);
    const completedCount = state.bookings.filter((b) => b.status === 'Completed').length;

    const featured = Domain.filterAndSortOffers(state, { sortBy: 'rating-desc' }, now).slice(0, 3);

    return `
      <section class="hero-banner" aria-label="SkillSwap Introduction">
        <div>
          <span class="hero-eyebrow">Peer-to-Peer Time-Credit Skill Exchange</span>
          <h2 class="hero-title">Teach What You Know.<br />Learn What You Love.</h2>
          <p class="hero-tagline">
            Trade knowledge with fellow students using fair virtual time credits. Teach a 30 or 60-minute session to earn credits, then spend them to master new skills across campus.
          </p>
          <div class="hero-actions">
            <button type="button" class="btn btn-hero-primary" data-view="marketplace">
              Explore Skill Marketplace
            </button>
            <button type="button" class="btn btn-hero-secondary" data-view="mentor">
              Open Mentor Desk
            </button>
          </div>
        </div>

        <!-- Editable Student Roll Number card on landing page -->
        <form class="roll-card" id="roll-form" autocomplete="off" novalidate>
          <label class="roll-card-label" for="roll-input">Student Roll Number</label>
          <input id="roll-input" class="roll-input" type="text" maxlength="24" value="${escapeHtml(
            state.studentRollNumber
          )}" aria-describedby="roll-hint" />
          <div class="roll-actions">
            <button type="submit" class="btn btn-hero-primary btn-sm">Save roll number</button>
            <span id="roll-hint" class="roll-hint">Replace the placeholder with your own roll number.</span>
          </div>
        </form>
      </section>

      <section class="kpi-grid" aria-label="Platform Snapshot">
        <div class="kpi-card">
          <div class="kpi-label">Active Member Balance</div>
          <div class="kpi-value" style="color:var(--indigo-600);">${wallet.currentBalance} Credits</div>
          <div class="kpi-sub">${escapeHtml(member.name)} &bull; Starts with 10 cr</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Marketplace Offers</div>
          <div class="kpi-value">${state.offers.length}</div>
          <div class="kpi-sub">Across ${Domain.VALID_CATEGORIES.length} skill categories</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Open Future Slots</div>
          <div class="kpi-value">${totalOpenSlots}</div>
          <div class="kpi-sub">Bookable within the next 7 days</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Completed Exchanges</div>
          <div class="kpi-value">${completedCount}</div>
          <div class="kpi-sub">Verified peer learning sessions</div>
        </div>
      </section>

      <section class="steps-grid" aria-label="How SkillSwap Works">
        <article class="card step-card">
          <span class="step-num">1</span>
          <h3>Offer a Skill &amp; Set Time Slots</h3>
          <p>Publish 30 or 60-minute mentoring offers worth 1–5 credits from your Mentor Desk with open future time slots.</p>
        </article>
        <article class="card step-card">
          <span class="step-num">2</span>
          <h3>Book Atomically with Credits</h3>
          <p>Credits are deducted on booking and held safely—never transferred until the session starts and is marked Completed.</p>
        </article>
        <article class="card step-card">
          <span class="step-num">3</span>
          <h3>Complete, Earn &amp; Rate</h3>
          <p>Mentors earn credits upon completion. Learners rate sessions 1–5 stars, updating marketplace rankings immediately.</p>
        </article>
      </section>

      ${renderHomeExtras(state, member, now, memberMap)}

      <section>
        <div class="section-header" style="margin-bottom:14px;">
          <div>
            <h2 class="section-title">Top-Rated Peer Skill Offers</h2>
            <p class="section-desc">Jump straight into a session or browse all ${state.offers.length} offers in the marketplace.</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-view="marketplace">
            View All Offers &rarr;
          </button>
        </div>
        <div class="offers-grid">
          ${featured
            .map(({ offer, stats }) => renderOfferCard(offer, stats, state, memberMap, now))
            .join('')}
        </div>
      </section>
    `;
  }

  function renderHomeExtras(state, member, now, memberMap) {
    // Upcoming sessions agenda
    const upcoming = state.bookings
      .filter((b) => b.learnerId === member.id && b.status === 'Booked')
      .sort((x, y) => x.slotStartMs - y.slotStartMs)
      .slice(0, 4);
    const agenda = upcoming.length
      ? upcoming
          .map((b) => {
            const d = new Date(b.slotStartMs);
            return `<li class="agenda-item">
              <div class="agenda-date"><strong>${d.getDate()}</strong><span>${escapeHtml(
              d.toLocaleString(undefined, { month: 'short' })
            )}</span></div>
              <div class="agenda-body">
                <strong>${escapeHtml(b.skillTitle)}</strong>
                <small>${escapeHtml(formatTimeOnly(b.slotStartMs))} &bull; ${escapeHtml(
              formatRelativeTime(b.slotStartMs, now)
            )}</small>
              </div>
              <span class="badge badge-info">${b.creditsSpent} cr</span>
            </li>`;
          })
          .join('')
      : `<li class="agenda-empty">No upcoming sessions. Book one from the marketplace.</li>`;

    // Recommendations based on previously booked categories
    const myBookings = state.bookings.filter((b) => b.learnerId === member.id && b.status !== 'Cancelled');
    const offerById = {};
    state.offers.forEach((o) => (offerById[o.id] = o));
    const catCount = {};
    myBookings.forEach((b) => {
      const o = offerById[b.offerId];
      if (o) catCount[o.category] = (catCount[o.category] || 0) + 1;
    });
    const bookedOfferIds = new Set(myBookings.filter((b) => b.status === 'Booked').map((b) => b.offerId));
    const ranked = state.offers
      .filter((o) => o.mentorId !== member.id && !bookedOfferIds.has(o.id))
      .map((o) => ({ o, stats: Domain.getOfferStats(state, o.id, now) }))
      .filter((x) => x.stats.openSlotsCount > 0)
      .sort(
        (x, y) =>
          (catCount[y.o.category] || 0) - (catCount[x.o.category] || 0) ||
          y.stats.averageRating - x.stats.averageRating
      )
      .slice(0, 3);
    const hasHistory = Object.keys(catCount).length > 0;
    const recs = ranked.length
      ? ranked
          .map(
            ({ o, stats }) => `<li class="rec-item">
              <div>
                <strong>${escapeHtml(o.title)}</strong>
                <small>${escapeHtml(o.category)} &bull; ${escapeHtml(
              (memberMap[o.mentorId] || {}).name || 'Mentor'
            )} &bull; ${stats.averageRating.toFixed(1)}&#9733;</small>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" data-action="open-book-modal" data-offer-id="${escapeHtml(
                o.id
              )}">${o.creditCost} cr</button>
            </li>`
          )
          .join('')
      : `<li class="agenda-empty">No open offers match right now.</li>`;

    // Mentor leaderboard
    const tally = {};
    state.bookings
      .filter((b) => b.status === 'Completed')
      .forEach((b) => (tally[b.mentorId] = (tally[b.mentorId] || 0) + 1));
    const board = state.members
      .map((m) => ({ m, n: tally[m.id] || 0 }))
      .sort((x, y) => y.n - x.n)
      .slice(0, 5);
    const boardHtml = board
      .map(
        ({ m, n }, i) => `<li class="board-item">
          <span class="board-rank">${i + 1}</span>
          <span class="avatar-circle avatar-sm" style="background:${escapeHtml(
            m.avatarGradient
          )};">${escapeHtml(
          m.initials
        )}</span>
          <span class="board-name">${escapeHtml(m.name)}</span>
          <span class="board-score">${n} ${n === 1 ? 'session' : 'sessions'}</span>
        </li>`
      )
      .join('');

    return `
      <section class="home-panels" aria-label="Personal highlights">
        <article class="card panel">
          <h3 class="panel-title">Upcoming sessions</h3>
          <ul class="plain-list">${agenda}</ul>
        </article>
        <article class="card panel">
          <h3 class="panel-title">${hasHistory ? 'Recommended from your bookings' : 'Popular right now'}</h3>
          <ul class="plain-list">${recs}</ul>
        </article>
        <article class="card panel">
          <h3 class="panel-title">Top mentors</h3>
          <ul class="plain-list">${boardHtml}</ul>
        </article>
      </section>
    `;
  }

  function renderResetModal() {
    return `
      <div class="modal-header">
        <div>
          <span class="badge badge-danger" style="margin-bottom:6px;">Reset demo data</span>
          <h2 id="modal-title" class="modal-title">Restore the original demo data?</h2>
        </div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="Close modal">&times;</button>
      </div>
      <div class="alert alert-warning">
        <div>All members, wallets, offers, bookings, ratings and ledgers return to their starting state. Your roll number is kept. This cannot be undone.</div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-action="close-modal">Keep my data</button>
        <button type="button" class="btn btn-danger-outline" data-action="confirm-reset">Reset everything</button>
      </div>
    `;
  }

  function toCsv(state, memberId) {
    const wallet = Domain.computeWalletSummary(state, memberId);
    const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['Transaction ID', 'Type', 'Credits', 'Date and time', 'Related booking', 'Description']];
    wallet.ledger.forEach((tx) =>
      rows.push([
        tx.id,
        tx.type,
        (tx.type === 'Booking' ? '-' : '+') + tx.amount,
        new Date(tx.timestampMs).toISOString(),
        tx.relatedBookingId || '',
        tx.description,
      ])
    );
    return rows.map((r) => r.map(esc).join(',')).join('\r\n');
  }

  function renderMarketplaceView(state, uiState, now) {
    const memberMap = getMemberMap(state);
    const criteria = uiState.marketplace;
    const results = Domain.filterAndSortOffers(state, criteria, now);

    const categoryOptions = ['All', ...Domain.VALID_CATEGORIES]
      .map(
        (cat) =>
          `<option value="${escapeHtml(cat)}" ${
            criteria.category === cat ? 'selected' : ''
          }>${escapeHtml(cat === 'All' ? 'All Categories' : cat)}</option>`
      )
      .join('');

    const difficultyOptions = ['All', ...Domain.VALID_DIFFICULTIES]
      .map(
        (diff) =>
          `<option value="${escapeHtml(diff)}" ${
            criteria.difficulty === diff ? 'selected' : ''
          }>${escapeHtml(diff === 'All' ? 'All Levels' : diff)}</option>`
      )
      .join('');

    const sortOptions = [
      { value: 'rating-desc', label: 'Rating: High to Low' },
      { value: 'rating-asc', label: 'Rating: Low to High' },
      { value: 'cost-asc', label: 'Credit Cost: Low to High' },
      { value: 'cost-desc', label: 'Credit Cost: High to Low' },
      { value: 'slots-desc', label: 'Most Open Slots' },
    ]
      .map(
        (opt) =>
          `<option value="${opt.value}" ${
            criteria.sortBy === opt.value ? 'selected' : ''
          }>${opt.label}</option>`
      )
      .join('');

    const cardsHtml =
      results.length > 0
        ? `<div class="offers-grid">${results
            .map(({ offer, stats }) => renderOfferCard(offer, stats, state, memberMap, now))
            .join('')}</div>`
        : `
          <div class="card empty-state">
            <div class="empty-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            </div>
            <h3>No matching skill offers found</h3>
            <p>Try broadening your search query, switching categories, or resetting the active filters.</p>
            <button type="button" data-action="clear-marketplace-filters" class="btn btn-primary btn-sm">
              Reset Filters
            </button>
          </div>
        `;

    return `
      <div class="section-header">
        <div>
          <h2 class="section-title">Skill Marketplace</h2>
          <p class="section-desc">Search by skill title or mentor name, filter by category and difficulty, and sort dynamically.</p>
        </div>
        <span class="badge badge-indigo" id="marketplace-count-badge">Showing ${results.length} of ${state.offers.length} offers</span>
      </div>

      <section class="card toolbar-card" aria-label="Marketplace Search and Filters">
        <div class="form-field">
          <label for="marketplace-search" class="form-label">Search Skill or Mentor</label>
          <input
            id="marketplace-search"
            type="search"
            class="input"
            placeholder="e.g. React, Figma, Aarav, Maya..."
            value="${escapeHtml(criteria.query)}"
          />
        </div>

        <div class="form-field">
          <label for="marketplace-category" class="form-label">Category</label>
          <select id="marketplace-category" class="select">${categoryOptions}</select>
        </div>

        <div class="form-field">
          <label for="marketplace-difficulty" class="form-label">Difficulty</label>
          <select id="marketplace-difficulty" class="select">${difficultyOptions}</select>
        </div>

        <div class="form-field">
          <label for="marketplace-sort" class="form-label">Sort By</label>
          <select id="marketplace-sort" class="select">${sortOptions}</select>
        </div>

        <button type="button" id="clear-marketplace-filters-btn" data-action="clear-marketplace-filters" class="btn btn-secondary">
          Clear
        </button>
      </section>

      ${cardsHtml}
    `;
  }

  function renderWalletView(state, uiState) {
    const member = state.members.find((m) => m.id === state.activeMemberId) || state.members[0];
    const wallet = Domain.computeWalletSummary(state, member.id);
    const txFilter = uiState.walletFilter || 'All';

    const filteredLedger =
      txFilter === 'All'
        ? wallet.ledger
        : wallet.ledger.filter((tx) => tx.type === txFilter);

    const filterTabs = ['All', 'Booking', 'Refund', 'Earning']
      .map(
        (t) =>
          `<button type="button" class="tab-btn ${
            txFilter === t ? 'active' : ''
          }" data-wallet-filter="${t}">${t}</button>`
      )
      .join('');

    const ledgerRowsHtml =
      filteredLedger.length > 0
        ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Transaction ID</th>
                  <th>Type</th>
                  <th>Credits</th>
                  <th>Date &amp; Time</th>
                  <th>Related Booking</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                ${filteredLedger
                  .map((tx) => {
                    const isDebit = tx.type === 'Booking';
                    const typeBadge =
                      tx.type === 'Earning'
                        ? 'badge-success'
                        : tx.type === 'Refund'
                          ? 'badge-indigo'
                          : 'badge-warning';
                    const sign = isDebit ? '-' : '+';
                    const cls = isDebit ? 'amount-negative' : 'amount-positive';
                    return `
                      <tr>
                        <td class="mono">${escapeHtml(tx.id)}</td>
                        <td><span class="badge ${typeBadge}">${escapeHtml(tx.type)}</span></td>
                        <td class="${cls}">${sign}${tx.amount} cr</td>
                        <td>${escapeHtml(formatDateTime(tx.timestampMs))}</td>
                        <td class="mono">${escapeHtml(tx.relatedBookingId || '—')}</td>
                        <td>${escapeHtml(tx.description)}</td>
                      </tr>
                    `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        `
        : `
          <div class="card empty-state">
            <div class="empty-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>
            </div>
            <h3>No ${txFilter === 'All' ? '' : txFilter.toLowerCase() + ' '}transactions yet</h3>
            <p>${escapeHtml(
              member.name
            )} has ${wallet.startingCredits} starting credits ready to spend in the marketplace.</p>
          </div>
        `;

    return `
      <div class="section-header">
        <div>
          <h2 class="section-title">Credit Wallet — ${escapeHtml(member.name)}</h2>
          <p class="section-desc">Complete immutable ledger tracking every booking deduction, refund, and mentor earning.</p>
        </div>
        <div class="header-actions">
          <span class="badge ${wallet.isConsistent ? 'badge-success' : 'badge-danger'}">
            ${wallet.isConsistent ? 'Ledger Integrity Verified ✓' : 'Integrity Warning'}
          </span>
          <button type="button" class="btn btn-secondary btn-sm" data-action="export-csv">Export CSV</button>
        </div>
      </div>

      <section class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Current Credit Balance</div>
          <div class="kpi-value" style="color:var(--indigo-600);" id="wallet-balance-value">${
            wallet.currentBalance
          } cr</div>
          <div class="kpi-sub">Never drops below 0 credits</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Credits Earned</div>
          <div class="kpi-value" style="color:#059669;">+${wallet.totalEarned} cr</div>
          <div class="kpi-sub">Credited after session completion</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Booking Deductions</div>
          <div class="kpi-value" style="color:#dc2626;">-${wallet.totalSpent} cr</div>
          <div class="kpi-sub">Deducted immediately on booking</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Refunds Received</div>
          <div class="kpi-value">+${wallet.totalRefunded} cr</div>
          <div class="kpi-sub">From eligible cancellations</div>
        </div>
      </section>

      <section class="integrity-banner" aria-label="Credit Integrity Formula">
        <div class="integrity-formula">
          <strong>Balance Formula:</strong>
          <span class="formula-chip">${wallet.startingCredits} Start</span>
          <span>+</span>
          <span class="formula-chip">${wallet.totalEarned} Earned</span>
          <span>+</span>
          <span class="formula-chip">${wallet.totalRefunded} Refunded</span>
          <span>&minus;</span>
          <span class="formula-chip">${wallet.totalSpent} Spent</span>
          <span>=</span>
          <span class="formula-chip" style="color:var(--indigo-700);border-color:var(--indigo-500);">${
            wallet.currentBalance
          } Credits</span>
        </div>
      </section>

      <section style="display:flex;flex-direction:column;gap:14px;">
        <div class="section-header">
          <h3 class="section-title" style="font-size:1.05rem;">Transaction History</h3>
          <div class="tabs-row">${filterTabs}</div>
        </div>
        ${ledgerRowsHtml}
      </section>
    `;
  }

  function renderSessionsView(state, uiState, now) {
    const member = state.members.find((m) => m.id === state.activeMemberId) || state.members[0];
    const allBookings = Domain.getLearnerBookings(state, member.id);
    const activeTab = uiState.sessionsTab || 'Booked';

    const counts = {
      Booked: allBookings.filter((b) => b.status === 'Booked').length,
      Completed: allBookings.filter((b) => b.status === 'Completed').length,
      Cancelled: allBookings.filter((b) => b.status === 'Cancelled').length,
      All: allBookings.length,
    };

    const filtered =
      activeTab === 'All'
        ? allBookings
        : allBookings.filter((b) => b.status === activeTab);

    const tabsHtml = [
      { key: 'Booked', label: `Upcoming (${counts.Booked})` },
      { key: 'Completed', label: `Completed (${counts.Completed})` },
      { key: 'Cancelled', label: `Cancelled (${counts.Cancelled})` },
      { key: 'All', label: `All (${counts.All})` },
    ]
      .map(
        (t) =>
          `<button type="button" class="tab-btn ${
            activeTab === t.key ? 'active' : ''
          }" data-session-tab="${t.key}">${t.label}</button>`
      )
      .join('');

    const listHtml =
      filtered.length > 0
        ? `<div class="sessions-list">${filtered
            .map((b) => {
              let actionHtml = '';
              if (b.status === 'Booked') {
                const refundCalc = Domain.calculateCancellationRefund(b, now);
                const policyBadge = refundCalc.isFullRefund
                  ? `<span class="badge badge-success">Cancel: 100% refund (${refundCalc.refundAmount} cr)</span>`
                  : `<span class="badge badge-warning">Cancel &lt;2h: 50% refund (${refundCalc.refundAmount} cr)</span>`;
                actionHtml = `
                  ${policyBadge}
                  <button type="button" class="btn btn-danger-outline btn-sm" data-action="open-cancel-modal" data-booking-id="${escapeHtml(
                    b.id
                  )}">Cancel Booking</button>
                `;
              } else if (b.status === 'Completed') {
                if (typeof b.rating === 'number') {
                  actionHtml = `<span class="badge badge-success"><span class="star-gold">${renderStarSvg(
                    true
                  )}</span> Rated ${b.rating}/5</span>`;
                } else {
                  actionHtml = `<button type="button" class="btn btn-primary btn-sm" data-action="open-rating-modal" data-booking-id="${escapeHtml(
                    b.id
                  )}">Rate Session</button>`;
                }
              } else if (b.status === 'Cancelled') {
                actionHtml = `<span class="badge badge-neutral">Refunded +${
                  b.refundAmount || 0
                } cr</span>`;
              }

              return `
                <article class="card session-card" data-booking-id="${escapeHtml(b.id)}">
                  <div class="session-main">
                    <div class="session-meta-row">
                      <span class="mono badge badge-neutral">${escapeHtml(b.id)}</span>
                      <span class="badge ${statusBadgeClass(b.status)}">${escapeHtml(
                b.status
              )}</span>
                      <span class="badge badge-indigo">${escapeHtml(b.category)}</span>
                    </div>
                    <h3 style="margin:2px 0;font-size:1.02rem;">${escapeHtml(b.skillTitle)}</h3>
                    <div class="session-details-grid">
                      <span><strong>Mentor:</strong> ${escapeHtml(b.mentorName)}</span>
                      <span><strong>When:</strong> ${escapeHtml(
                        formatDateTime(b.slotStartMs)
                      )} (${escapeHtml(formatRelativeTime(b.slotStartMs, now))})</span>
                      <span><strong>Duration:</strong> ${b.durationMinutes} min</span>
                      <span><strong>Credits Spent:</strong> ${b.creditsSpent} cr</span>
                    </div>
                    ${
                      b.review
                        ? `<p style="margin:4px 0 0;font-size:0.82rem;color:var(--text-muted);font-style:italic;">&ldquo;${escapeHtml(
                            b.review
                          )}&rdquo;</p>`
                        : ''
                    }
                  </div>
                  <div class="session-actions">
                    ${actionHtml}
                  </div>
                </article>
              `;
            })
            .join('')}</div>`
        : `
          <div class="card empty-state">
            <div class="empty-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            </div>
            <h3>No ${activeTab === 'All' ? '' : activeTab.toLowerCase() + ' '}sessions</h3>
            <p>Browse the Skill Marketplace to book a session using your time credits.</p>
            <button type="button" class="btn btn-primary btn-sm" data-view="marketplace">
              Browse Marketplace
            </button>
          </div>
        `;

    return `
      <div class="section-header">
        <div>
          <h2 class="section-title">My Learning Sessions</h2>
          <p class="section-desc">Active bookings limit: <strong>${counts.Booked} / ${Domain.MAX_ACTIVE_BOOKINGS}</strong> used. Cancel &ge; 2 hours before start for 100% refund, or &lt; 2 hours for 50% rounded down.</p>
        </div>
        <div class="tabs-row">${tabsHtml}</div>
      </div>

      ${listHtml}
    `;
  }

  function renderMentorDeskView(state, uiState, now) {
    const member = state.members.find((m) => m.id === state.activeMemberId) || state.members[0];
    const mentorBookings = Domain.getMentorBookings(state, member.id);
    const myOffers = state.offers.filter((o) => o.mentorId === member.id);
    const draft = uiState.mentorDraft;

    const categoryOpts = Domain.VALID_CATEGORIES.map(
      (cat) =>
        `<option value="${escapeHtml(cat)}" ${
          draft.category === cat ? 'selected' : ''
        }>${escapeHtml(cat)}</option>`
    ).join('');

    const difficultyOpts = Domain.VALID_DIFFICULTIES.map(
      (diff) =>
        `<option value="${escapeHtml(diff)}" ${
          draft.difficulty === diff ? 'selected' : ''
        }>${escapeHtml(diff)}</option>`
    ).join('');

    const draftSlotChips =
      draft.slots.length > 0
        ? `<div class="slot-chips">${draft.slots
            .slice()
            .sort((a, b) => a - b)
            .map(
              (ms) => `
              <span class="slot-chip">
                ${escapeHtml(formatDateTime(ms))}
                <button type="button" data-action="remove-draft-slot" data-slot-ms="${ms}" aria-label="Remove slot">&times;</button>
              </span>
            `
            )
            .join('')}</div>`
        : `<p style="margin:0;font-size:0.8rem;color:var(--text-muted);">No slots added yet. Add at least one future time slot below.</p>`;

    const bookingsHtml =
      mentorBookings.length > 0
        ? `<div class="sessions-list">${mentorBookings
            .map((b) => {
              const hasStarted = now >= b.slotStartMs;
              let controlHtml = '';
              if (b.status === 'Booked') {
                if (hasStarted) {
                  controlHtml = `<button type="button" class="btn btn-success btn-sm" data-action="complete-session" data-booking-id="${escapeHtml(
                    b.id
                  )}">Mark Completed (+${b.creditsSpent} cr)</button>`;
                } else {
                  controlHtml = `
                    <div style="text-align:right;">
                      <button type="button" class="btn btn-secondary btn-sm" disabled>
                        Mark Completed
                      </button>
                      <div style="font-size:0.74rem;color:var(--text-muted);margin-top:4px;">
                        Unlocks ${escapeHtml(formatRelativeTime(b.slotStartMs, now))}
                      </div>
                    </div>
                  `;
                }
              } else if (b.status === 'Completed') {
                controlHtml = `
                  <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
                    <span class="badge badge-success">Completed &bull; +${b.creditsSpent} cr earned</span>
                    ${
                      typeof b.rating === 'number'
                        ? `<span class="star-rating-inline" style="font-size:0.78rem;"><span class="star-gold">${renderStarSvg(
                            true
                          )}</span> Rated ${b.rating}/5</span>`
                        : ''
                    }
                  </div>
                `;
              } else {
                controlHtml = `<span class="badge badge-danger">Cancelled</span>`;
              }

              return `
                <article class="card session-card" style="padding:15px 16px;" data-mentor-booking-id="${escapeHtml(
                  b.id
                )}">
                  <div class="session-main" style="min-width:210px;">
                    <div class="session-meta-row">
                      <span class="mono badge badge-neutral">${escapeHtml(b.id)}</span>
                      <span class="badge ${statusBadgeClass(b.status)}">${escapeHtml(
                b.status
              )}</span>
                    </div>
                    <strong style="font-size:0.95rem;">${escapeHtml(b.skillTitle)}</strong>
                    <div class="session-details-grid" style="gap:10px;font-size:0.8rem;">
                      <span><strong>Learner:</strong> ${escapeHtml(b.learnerName)}</span>
                      <span><strong>Start:</strong> ${escapeHtml(
                        formatDateTime(b.slotStartMs)
                      )}</span>
                      <span><strong>Reward:</strong> ${b.creditsSpent} cr</span>
                    </div>
                  </div>
                  <div class="session-actions">${controlHtml}</div>
                </article>
              `;
            })
            .join('')}</div>`
        : `
          <div class="card empty-state" style="padding:30px 18px;">
            <h3>No bookings on your offers yet</h3>
            <p>Once learners book one of your published skill offers, sessions will appear here sorted by start time.</p>
          </div>
        `;

    const myOffersHtml =
      myOffers.length > 0
        ? `<div class="offers-grid">${myOffers
            .map((o) => {
              const stats = Domain.getOfferStats(state, o.id, now);
              return `
                <article class="card offer-card">
                  <div class="offer-top-meta">
                    <span class="badge badge-indigo">${escapeHtml(o.category)}</span>
                    <span class="offer-id-tag">${escapeHtml(o.id)}</span>
                  </div>
                  <h4 class="offer-title">${escapeHtml(o.title)}</h4>
                  <div class="offer-metrics">
                    <div class="metric-cell">
                      <span>Cost</span>
                      <strong>${o.creditCost} cr</strong>
                    </div>
                    <div class="metric-cell">
                      <span>Duration</span>
                      <strong>${o.durationMinutes} min</strong>
                    </div>
                    <div class="metric-cell">
                      <span>Open Slots</span>
                      <strong>${stats.openSlotsCount} / ${stats.totalSlotsCount}</strong>
                    </div>
                  </div>
                  <div class="offer-footer">
                    <span class="badge ${difficultyBadgeClass(o.difficulty)}">${escapeHtml(
                o.difficulty
              )}</span>
                    ${
                      stats.isFullyBooked
                        ? '<span class="badge badge-danger">FULLY BOOKED</span>'
                        : `<span class="badge badge-success">${stats.bookedSlotsCount} booked</span>`
                    }
                  </div>
                </article>
              `;
            })
            .join('')}</div>`
        : `<div class="card empty-state"><p>You haven't published any skill offers yet. Use the form above to publish your first one!</p></div>`;

    // Default date/time suggestion for slot picker
    const tomorrow = new Date(now + 24 * 60 * 60 * 1000);
    const defaultDateStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(tomorrow.getDate()).padStart(2, '0')}`;

    return `
      <div class="section-header">
        <div>
          <h2 class="section-title">Mentor Desk — ${escapeHtml(member.name)}</h2>
          <p class="section-desc">Publish validated skill offers and complete started sessions to earn credits.</p>
        </div>
      </div>

      <section class="mentor-grid">
        <div class="card">
          <h3 style="margin:0 0 4px;font-size:1.08rem;">Create a New Skill Offer</h3>
          <p style="margin:0 0 16px;font-size:0.84rem;color:var(--text-muted);">
            Learners can book any open slot. Credits transfer to your wallet only after you mark a started session Completed.
          </p>

          ${
            draft.error
              ? `<div class="alert alert-error" id="mentor-form-error" style="margin-bottom:14px;">${escapeHtml(
                  draft.error
                )}</div>`
              : ''
          }

          <form id="create-offer-form" style="display:flex;flex-direction:column;gap:14px;" novalidate>
            <div class="form-field">
              <label for="offer-title-input" class="form-label">Skill Title *</label>
              <input
                id="offer-title-input"
                type="text"
                class="input"
                placeholder="e.g. TypeScript Generics & Type Guards"
                value="${escapeHtml(draft.title)}"
              />
            </div>

            <div class="form-grid-2">
              <div class="form-field">
                <label for="offer-category-select" class="form-label">Category *</label>
                <select id="offer-category-select" class="select">${categoryOpts}</select>
              </div>
              <div class="form-field">
                <label for="offer-difficulty-select" class="form-label">Difficulty *</label>
                <select id="offer-difficulty-select" class="select">${difficultyOpts}</select>
              </div>
            </div>

            <div class="form-grid-2">
              <div class="form-field">
                <label for="offer-duration-select" class="form-label">Duration *</label>
                <select id="offer-duration-select" class="select">
                  <option value="30" ${Number(draft.durationMinutes) === 30 ? 'selected' : ''}>30 minutes</option>
                  <option value="60" ${Number(draft.durationMinutes) === 60 ? 'selected' : ''}>60 minutes</option>
                </select>
              </div>
              <div class="form-field">
                <label for="offer-cost-input" class="form-label">Credit Cost (1–5) *</label>
                <input
                  id="offer-cost-input"
                  type="number"
                  min="1"
                  max="5"
                  step="1"
                  class="input"
                  value="${escapeHtml(draft.creditCost)}"
                />
              </div>
            </div>

            <div class="form-field">
              <label for="offer-desc-input" class="form-label">Short Description</label>
              <textarea
                id="offer-desc-input"
                rows="2"
                class="textarea"
                placeholder="Briefly describe what learners will practice..."
              >${escapeHtml(draft.description)}</textarea>
            </div>

            <div class="slot-builder-box">
              <span class="form-label">Available Time Slots * (Future dates only)</span>
              <div class="form-grid-2">
                <div class="form-field">
                  <label for="slot-date-input" class="sr-only">Slot Date</label>
                  <input id="slot-date-input" type="date" class="input" value="${escapeHtml(
                    draft.slotDate || defaultDateStr
                  )}" />
                </div>
                <div class="form-field">
                  <label for="slot-time-input" class="sr-only">Slot Time</label>
                  <input id="slot-time-input" type="time" class="input" value="${escapeHtml(
                    draft.slotTime || '14:00'
                  )}" />
                </div>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" id="add-slot-btn" class="btn btn-secondary btn-sm">
                  + Add Time Slot
                </button>
                <button type="button" class="btn btn-ghost btn-sm" data-quick-slot-days="1">+1d 10:00 AM</button>
                <button type="button" class="btn btn-ghost btn-sm" data-quick-slot-days="2">+2d 3:00 PM</button>
              </div>
              ${draftSlotChips}
            </div>

            <button type="submit" class="btn btn-primary">
              Publish Skill Offer
            </button>
          </form>
        </div>

        <div style="display:flex;flex-direction:column;gap:12px;">
          <div class="section-header">
            <div>
              <h3 style="margin:0;font-size:1.08rem;">Bookings on Your Offers</h3>
              <p style="margin:2px 0 0;font-size:0.83rem;color:var(--text-muted);">
                Sorted chronologically by scheduled session start time.
              </p>
            </div>
            <span class="badge badge-indigo">${mentorBookings.length} total</span>
          </div>
          ${bookingsHtml}
        </div>
      </section>

      <section style="display:flex;flex-direction:column;gap:12px;">
        <h3 style="margin:0;font-size:1.08rem;">Your Published Skill Offers (${myOffers.length})</h3>
        ${myOffersHtml}
      </section>
    `;
  }

  function renderBookingModal(state, offerId, selectedSlotId, errorMsg, now) {
    const offer = state.offers.find((o) => o.id === offerId);
    if (!offer) return '';
    const stats = Domain.getOfferStats(state, offer.id, now);
    const member = state.members.find((m) => m.id === state.activeMemberId) || state.members[0];
    const wallet = Domain.computeWalletSummary(state, member.id);
    const activeCount = state.bookings.filter(
      (b) => b.learnerId === member.id && b.status === 'Booked'
    ).length;

    const sortedSlots = (offer.slots || []).slice().sort((a, b) => a.startMs - b.startMs);
    const slotsHtml = sortedSlots
      .map((slot) => {
        const isPast = slot.startMs <= now;
        const disabled = slot.isBooked || isPast;
        const checked = !disabled && selectedSlotId === slot.id;
        const endMs = slot.startMs + offer.durationMinutes * 60 * 1000;
        const statusTag = slot.isBooked
          ? '<span class="badge badge-danger">Occupied</span>'
          : isPast
            ? '<span class="badge badge-neutral">Past</span>'
            : '<span class="badge badge-success">Available</span>';

        return `
          <label class="slot-radio-option ${disabled ? 'is-disabled' : ''}">
            <span class="slot-radio-left">
              <input
                type="radio"
                name="booking-slot-id"
                value="${escapeHtml(slot.id)}"
                ${disabled ? 'disabled' : ''}
                ${checked ? 'checked' : ''}
              />
              <span>
                <strong>${escapeHtml(formatDateTime(slot.startMs))}</strong>
                <span style="display:block;font-size:0.78rem;color:var(--text-muted);">
                  Ends ${escapeHtml(formatTimeOnly(endMs))} (${offer.durationMinutes} min) &bull; ${escapeHtml(
          formatRelativeTime(slot.startMs, now)
        )}
                </span>
              </span>
            </span>
            ${statusTag}
          </label>
        `;
      })
      .join('');

    return `
      <div class="modal-header">
        <div>
          <span class="badge badge-indigo" style="margin-bottom:6px;">Book Skill Session</span>
          <h2 id="modal-title" class="modal-title">${escapeHtml(offer.title)}</h2>
          <p style="margin:4px 0 0;font-size:0.86rem;color:var(--text-muted);">
            Mentor: <strong>${escapeHtml(offer.mentorName)}</strong> &bull; ${
      offer.durationMinutes
    } min &bull; <strong>${offer.creditCost} credits</strong>
          </p>
        </div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="Close modal">&times;</button>
      </div>

      <div class="alert alert-info">
        <div>
          <strong>Wallet &amp; Booking Status:</strong> You have <strong>${
            wallet.currentBalance
          } credits</strong> and <strong>${activeCount} / ${
      Domain.MAX_ACTIVE_BOOKINGS
    }</strong> active bookings.
        </div>
      </div>

      ${
        errorMsg
          ? `<div class="alert alert-error" id="booking-modal-error">${escapeHtml(errorMsg)}</div>`
          : ''
      }

      <form id="confirm-booking-form" data-offer-id="${escapeHtml(offer.id)}">
        <div class="form-field" style="margin-bottom:14px;">
          <span class="form-label">Select an Open Time Slot (${stats.openSlotsCount} available)</span>
          <div class="slot-radio-list">${slotsHtml}</div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button>
          <button type="submit" class="btn btn-primary" ${
            stats.isFullyBooked ? 'disabled' : ''
          }>
            Confirm Booking (-${offer.creditCost} cr)
          </button>
        </div>
      </form>
    `;
  }

  function renderCancelModal(state, bookingId, now) {
    const booking = state.bookings.find((b) => b.id === bookingId);
    if (!booking) return '';
    const calc = Domain.calculateCancellationRefund(booking, now);

    return `
      <div class="modal-header">
        <div>
          <span class="badge badge-warning" style="margin-bottom:6px;">Confirm Cancellation</span>
          <h2 id="modal-title" class="modal-title">${escapeHtml(booking.skillTitle)}</h2>
          <p style="margin:4px 0 0;font-size:0.85rem;color:var(--text-muted);">
            Booking <span class="mono">${escapeHtml(booking.id)}</span> &bull; Scheduled ${escapeHtml(
      formatDateTime(booking.slotStartMs)
    )}
          </p>
        </div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="Close modal">&times;</button>
      </div>

      <div class="alert ${calc.isFullRefund ? 'alert-info' : 'alert-warning'}">
        <div>
          <strong>${
            calc.isFullRefund
              ? '100% Refund Eligible (>= 2 hours before start)'
              : 'Late Cancellation Policy (< 2 hours before start)'
          }</strong>
          <p style="margin:4px 0 0;">
            You spent <strong>${booking.creditsSpent} credits</strong>. Cancelling now will refund
            <strong>${calc.refundAmount} ${calc.refundAmount === 1 ? 'credit' : 'credits'}</strong> (${
      calc.refundPercentage
    }%${calc.isLate ? ', rounded down' : ''}) and release this time slot for other learners.
          </p>
        </div>
      </div>

      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-action="close-modal">Keep Session</button>
        <button type="button" class="btn btn-danger-outline" data-action="confirm-cancel-booking" data-booking-id="${escapeHtml(
          booking.id
        )}">
          Cancel &amp; Refund +${calc.refundAmount} cr
        </button>
      </div>
    `;
  }

  function renderRatingModal(state, bookingId, selectedRating, reviewText) {
    const booking = state.bookings.find((b) => b.id === bookingId);
    if (!booking) return '';
    const ratingVal = selectedRating || 5;
    const reviewVal = typeof reviewText === 'string' ? reviewText : '';

    const starsHtml = [1, 2, 3, 4, 5]
      .map(
        (star) => `
        <button
          type="button"
          class="star-btn ${star <= ratingVal ? 'is-active' : ''}"
          data-action="select-star"
          data-star="${star}"
          aria-label="Rate ${star} out of 5 stars"
        >
          ${renderStarSvg(star <= ratingVal)}
        </button>
      `
      )
      .join('');

    return `
      <div class="modal-header">
        <div>
          <span class="badge badge-indigo" style="margin-bottom:6px;">Rate Completed Session</span>
          <h2 id="modal-title" class="modal-title">${escapeHtml(booking.skillTitle)}</h2>
          <p style="margin:4px 0 0;font-size:0.85rem;color:var(--text-muted);">
            Mentor: <strong>${escapeHtml(booking.mentorName)}</strong> &bull; Booking <span class="mono">${escapeHtml(
      booking.id
    )}</span>
          </p>
        </div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="Close modal">&times;</button>
      </div>

      <form id="confirm-rating-form" data-booking-id="${escapeHtml(
        booking.id
      )}" style="display:flex;flex-direction:column;gap:14px;">
        <div class="form-field">
          <span class="form-label">Your Star Rating (${ratingVal} / 5)</span>
          <div class="star-picker">${starsHtml}</div>
        </div>

        <div class="form-field">
          <label for="rating-review-input" class="form-label">Optional Feedback</label>
          <textarea
            id="rating-review-input"
            rows="3"
            class="textarea"
            maxlength="280"
            placeholder="What was most helpful in this session?"
          >${escapeHtml(reviewVal)}</textarea>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button>
          <button type="submit" class="btn btn-primary">Submit Rating</button>
        </div>
      </form>
    `;
  }

  root.SkillSwapUI = {
    escapeHtml,
    formatDateTime,
    formatRelativeTime,
    renderLandingView,
    renderMarketplaceView,
    renderWalletView,
    renderSessionsView,
    renderMentorDeskView,
    renderBookingModal,
    renderCancelModal,
    renderResetModal,
    toCsv,
    renderRatingModal,
  };
})(typeof self !== 'undefined' ? self : this);
