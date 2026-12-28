(() => {
  const DATA = window.GAIT_DATA;
  const STORAGE_KEY = 'gait_shoe_names_v2';
  const CENTER_IDX = Number.isInteger(DATA.seq_center) ? DATA.seq_center : 2;
  const MAX_IDX_SEQ = (DATA.seq_offsets ? DATA.seq_offsets.length : 5) - 1;

  function fmtDt(pick, phIdx) {
    const dt = (pick.seq_dt_s && pick.seq_dt_s[phIdx] !== undefined)
      ? pick.seq_dt_s[phIdx]
      : ((phIdx - CENTER_IDX) / 30);
    if (phIdx === CENTER_IDX) return '0.00s · MAX';
    const sign = dt > 0 ? '+' : '−';
    return `${sign}${Math.abs(dt).toFixed(2)}s`;
  }
  function fmtAbs(shoe, pick, phIdx) {
    return (pick.seq_frames[phIdx] / shoe.fps).toFixed(2) + 's';
  }
  function preloadPick(pick, crop) {
    const arr = crop === 'zoom' ? pick.seq_zoom : pick.seq_wide;
    arr.forEach(src => { const i = new Image(); i.src = src; });
  }

  const state = {
    view: 'overview',          // 'overview' | 'compare' | shoe.id
    foot: 'ALL',               // 'ALL' | 'SX' | 'DX'
    crop: 'zoom',              // 'zoom' | 'wide'
    compareA: 'V4_rosse',
    compareB: 'V5_bianche_suola_gialla',
    compareSide: 'SX',
    compareIdx: 0,             // 0..2 for SX (3 picks), 0..1 for DX (2 picks)
    comparePhase: CENTER_IDX,  // default = EXACT MAX SHOCK (0.00s)
    customNames: loadNames(),
  };

  let lbList = [];
  let lbIndex = 0;
  let lbPhase = CENTER_IDX;
  let lbCrop = 'zoom';
  let playTimer = null;
  let cmpPlayTimer = null;
  function stopCmpPlay() {
    if (cmpPlayTimer) { clearInterval(cmpPlayTimer); cmpPlayTimer = null; }
    const b = document.getElementById('cmp-play');
    if (b) b.textContent = '▶ Play sync';
  }

  function loadNames() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch { return {}; }
  }
  function saveNames(obj) {
    state.customNames = obj;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(obj)); } catch {}
  }
  function shoeName(shoe) {
    return (state.customNames[shoe.id] || '').trim() || shoe.name;
  }
  function shortShoeName(shoe) {
    return shoeName(shoe).replace(/\s*\(da confermare\)\s*/i, '');
  }
  function tabShoeName(shoe) {
    if (state.customNames[shoe.id]) return shortShoeName(shoe);
    return shoe.short_name || shortShoeName(shoe).replace(/^Scarpa\s+/i, '').replace(/^Nike\s+/i, '');
  }
  function rankClass(rank) {
    if (rank <= 2) return 'rank-ok';
    if (rank === 3) return 'rank-ok';
    if (rank === 4) return 'rank-warn';
    return 'rank-bad';
  }
  function verdictBadge(rank) {
    if (rank === 1) return ['badge-ok', '#1 più stabile SX'];
    if (rank === 2) return ['badge-ok', '#2 molto dritta SX'];
    if (rank === 3) return ['badge-ok', '#3 ok / toe-out lieve'];
    if (rank === 4) return ['badge-warn', '#4 morbida (~650 km)'];
    return ['badge-bad', '#5 cede verso interno'];
  }
  function escHtml(s) {
    return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }
  function orderedShoes() {
    return [...DATA.shoes].sort((a, b) => a.rank_sx - b.rank_sx);
  }
  function getPick(shoe, side, idxInSide) {
    const arr = shoe.picks.filter(p => p.side === side);
    return arr[Math.min(idxInSide, arr.length - 1)];
  }
  function filteredPicks(shoe) {
    if (state.foot === 'ALL') return shoe.picks;
    return shoe.picks.filter(p => p.side === state.foot);
  }

  // Render nav tabs
  function renderTabs() {
    const wrap = document.getElementById('shoe-tabs');
    wrap.innerHTML = DATA.shoes.map((s, i) => `
      <button type="button" class="tab-btn ${state.view === s.id ? 'is-active' : ''}" data-view="${s.id}">
        <span class="dot" style="background:${s.accent}"></span>
        V${i + 1} · ${escHtml(tabShoeName(s))}
      </button>
    `).join('');

    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.view === state.view);
      btn.onclick = () => {
        state.view = btn.dataset.view;
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
    });
    document.querySelectorAll('[data-foot]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.foot === state.foot);
    });
    document.querySelectorAll('[data-crop]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.crop === state.crop);
    });
  }

  // View 1: Overview (Side-by-side 5 shoes MAX SHOCK + Clean Summary Table)
  function renderOverview(main) {
    const ordered = orderedShoes();
    const showSX = state.foot === 'ALL' || state.foot === 'SX';
    const showDX = state.foot === 'ALL' || state.foot === 'DX';

    const buildRow = (side) => {
      const idxSide = side === 'SX' ? 2 : 0; // Pick #3 SX (most dramatic/sharpest max shock!) and #1 DX
      const cards = ordered.map((s) => {
        const p = getPick(s, side, side === 'SX' ? (s.id === 'V1_arancioni' ? 0 : 1) : 0);
        const img = state.crop === 'zoom' ? p.max_zoom : p.max_wide;
        return `
          <article class="mini-card">
            <button type="button" class="mini-card-img-btn" data-open-shoe="${s.id}" data-open-sn="${p.strike_num}" aria-label="Ingrandisci ${escHtml(shortShoeName(s))} ${side}">
              <img src="${img}" alt="${escHtml(shortShoeName(s))} ${side} max shock" loading="eager" />
              ${side === 'SX' ? `<span class="rank-pill ${rankClass(s.rank_sx)}">#${s.rank_sx} SX</span>` : `<span class="rank-pill" style="background:#334155">DX</span>`}
            </button>
            <div class="mini-card-body">
              <div class="mini-card-title">
                <span class="dot" style="background:${s.accent}"></span>
                <span>${escHtml(shortShoeName(s))}</span>
              </div>
              <div class="mini-card-meta">${side === 'SX' ? 'SX ★' : 'DX'} • appoggio #${p.strike_num} • frame ${p.frame}</div>
              <button type="button" class="mini-card-link" data-jump-shoe="${s.id}">Vedi tutti i 5 appoggi →</button>
            </div>
          </article>
        `;
      }).join('');
      return `
        <div class="strip-row-label ${side === 'SX' ? 'sx' : 'dx'}">
          ${side === 'SX' ? '★ PIEDE SINISTRO (SX — focus principale)' : 'PIEDE DESTRO (DX — confronto)'}
        </div>
        <div class="five-grid">${cards}</div>
      `;
    };

    const tableRows = ordered.map((s) => {
      const [bCls, bTxt] = verdictBadge(s.rank_sx);
      return `
        <tr>
          <td><span class="badge ${bCls}">${bTxt}</span></td>
          <td>
            <div style="display:flex;align-items:center;gap:8px;font-weight:700">
              <span class="dot" style="background:${s.accent}"></span>
              ${escHtml(shoeName(s))}
            </div>
            <div style="font-size:12px;color:#64748b;margin-top:2px">${escHtml(s.subtitle)}</div>
          </td>
          <td style="color:#334155;max-width:440px">${escHtml(s.summary)}</td>
          <td style="white-space:nowrap">
            <button type="button" class="btn-outline btn-sm" data-jump-shoe="${s.id}">5 foto</button>
            <a class="btn-ghost btn-sm" href="${s.video_url}" target="_blank" rel="noopener">Video</a>
          </td>
        </tr>
      `;
    }).join('');

    main.innerHTML = `
      <section class="panel">
        <div class="section-head">
          <div>
            <h2>Confronto diretto al <em>Max Shock</em> (foto pure, zero assi)</h2>
            <p>Ordinate da sinistra a destra per stabilità visiva sul <strong>piede sinistro (SX ★)</strong>. Clicca qualsiasi foto per ingrandirla e scorrere i 13 frame consecutivi (±0.20s) al rallentatore.</p>
          </div>
          <button type="button" class="btn-primary" id="cta-compare">Apri Confronto 1 vs 1 →</button>
        </div>
        ${showSX ? buildRow('SX') : ''}
        ${showDX ? buildRow('DX') : ''}
      </section>

      <section class="panel">
        <div class="section-head">
          <div>
            <h2>Riassunto delle 5 scarpe</h2>
            <p>Solo osservazioni visive pulite ricavate dai fotogrammi al massimo carico (<em>Max Shock</em>). Per modificare i nomi (es. il modello esatto della New Balance verde lime o della Brooks &ldquo;Spinta&rdquo;) usa <strong>Rinomina scarpe</strong> in alto.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="summary-table">
            <thead>
              <tr>
                <th>Esito SX ★</th>
                <th>Scarpa</th>
                <th>Cosa si vede al Max Shock</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>${tableRows}</tbody>
          </table>
        </div>
      </section>
    `;

    main.querySelector('#cta-compare').onclick = () => {
      state.view = 'compare';
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    bindCommonActions(main);
  }

  // View 2: 1 vs 1 Giant Side-by-Side Comparison
  function renderCompare(main) {
    const sA = DATA.shoes.find(s => s.id === state.compareA) || DATA.shoes[0];
    const sB = DATA.shoes.find(s => s.id === state.compareB) || DATA.shoes[4];
    const side = state.compareSide;
    const maxIdx = side === 'SX' ? 2 : 1;
    if (state.compareIdx > maxIdx) state.compareIdx = 0;

    const pA = getPick(sA, side, state.compareIdx);
    const pB = getPick(sB, side, state.compareIdx);
    const ph = state.comparePhase;
    const imgA = state.crop === 'zoom' ? pA.seq_zoom[ph] : pA.seq_wide[ph];
    const imgB = state.crop === 'zoom' ? pB.seq_zoom[ph] : pB.seq_wide[ph];

    const opts = (selectedId) => DATA.shoes.map((s, i) =>
      `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>V${i + 1} · ${escHtml(shortShoeName(s))}</option>`
    ).join('');

    const pickCount = side === 'SX' ? 3 : 2;
    const pickButtons = Array.from({ length: pickCount }, (_, i) =>
      `<button type="button" class="seg-btn ${state.compareIdx === i ? 'is-active' : ''}" data-cidx="${i}">Ripresa ${i + 1}</button>`
    ).join('');

    main.innerHTML = `
      <section class="panel">
        <div class="compare-toolbar">
          <div class="compare-selectors">
            <label class="sel-group">Scarpa A
              <select id="cmp-a">${opts(sA.id)}</select>
            </label>
            <span style="font-weight:800;color:#94a3b8">vs</span>
            <label class="sel-group">Scarpa B
              <select id="cmp-b">${opts(sB.id)}</select>
            </label>
          </div>
          <div class="compare-selectors">
            <div class="segmented" role="group" aria-label="Piede confronto">
              <button type="button" class="seg-btn ${side === 'SX' ? 'is-active' : ''}" data-cside="SX">SX ★ (3 riprese)</button>
              <button type="button" class="seg-btn ${side === 'DX' ? 'is-active' : ''}" data-cside="DX">DX (2 riprese)</button>
            </div>
            <div class="segmented" role="group" aria-label="Ripresa confronto">${pickButtons}</div>
          </div>
        </div>

        <div class="compare-grid">
          <article class="compare-card">
            <div class="compare-card-head">
              <h3><span class="dot" style="display:inline-block;margin-right:6px;background:${sA.accent}"></span>${escHtml(shortShoeName(sA))}</h3>
              <span class="badge ${side === 'SX' ? 'badge-sx' : 'badge-dx'}" id="cmp-badge-a">${side === 'SX' ? 'SX ★' : 'DX'} #${pA.strike_num} • ${fmtAbs(sA, pA, ph)}</span>
            </div>
            <button type="button" class="compare-img-wrap ${state.crop === 'wide' ? 'is-wide' : ''}" data-open-shoe="${sA.id}" data-open-sn="${pA.strike_num}">
              <img id="cmp-img-a" src="${imgA}" alt="${escHtml(shortShoeName(sA))}" />
            </button>
            <div class="compare-card-foot">${escHtml(pA.note)}</div>
          </article>

          <article class="compare-card">
            <div class="compare-card-head">
              <h3><span class="dot" style="display:inline-block;margin-right:6px;background:${sB.accent}"></span>${escHtml(shortShoeName(sB))}</h3>
              <span class="badge ${side === 'SX' ? 'badge-sx' : 'badge-dx'}" id="cmp-badge-b">${side === 'SX' ? 'SX ★' : 'DX'} #${pB.strike_num} • ${fmtAbs(sB, pB, ph)}</span>
            </div>
            <button type="button" class="compare-img-wrap ${state.crop === 'wide' ? 'is-wide' : ''}" data-open-shoe="${sB.id}" data-open-sn="${pB.strike_num}">
              <img id="cmp-img-b" src="${imgB}" alt="${escHtml(shortShoeName(sB))}" />
            </button>
            <div class="compare-card-foot">${escHtml(pB.note)}</div>
          </article>
        </div>

        <div class="sync-bar">
          <button type="button" class="btn-ghost btn-sm" id="cmp-play">${cmpPlayTimer ? '⏸ Stop' : '▶ Play sync'}</button>
          <button type="button" class="btn-outline btn-sm" id="cmp-prev">‹ −0.03s</button>
          <span class="phase-tag ${ph === CENTER_IDX ? 'is-max' : ''}" id="cmp-phase-lbl">${fmtDt(pA, ph)}</span>
          <input type="range" id="cmp-slider" min="0" max="${MAX_IDX_SEQ}" step="1" value="${ph}" aria-label="Scorri il tempo in secondi su entrambe le scarpe" />
          <button type="button" class="btn-outline btn-sm" id="cmp-next">+0.03s ›</button>
          <button type="button" class="btn-primary btn-sm" id="cmp-reset">Torna a 0.00s MAX</button>
        </div>
      </section>
    `;

    preloadPick(pA, state.crop);
    preloadPick(pB, state.crop);

    function applyCmpPhase(nextPh) {
      state.comparePhase = Math.max(0, Math.min(MAX_IDX_SEQ, nextPh));
      const cur = state.comparePhase;
      main.querySelector('#cmp-img-a').src = state.crop === 'zoom' ? pA.seq_zoom[cur] : pA.seq_wide[cur];
      main.querySelector('#cmp-img-b').src = state.crop === 'zoom' ? pB.seq_zoom[cur] : pB.seq_wide[cur];
      main.querySelector('#cmp-badge-a').textContent = `${side === 'SX' ? 'SX ★' : 'DX'} #${pA.strike_num} • ${fmtAbs(sA, pA, cur)}`;
      main.querySelector('#cmp-badge-b').textContent = `${side === 'SX' ? 'SX ★' : 'DX'} #${pB.strike_num} • ${fmtAbs(sB, pB, cur)}`;
      const lbl = main.querySelector('#cmp-phase-lbl');
      lbl.textContent = fmtDt(pA, cur);
      lbl.classList.toggle('is-max', cur === CENTER_IDX);
      main.querySelector('#cmp-slider').value = String(cur);
    }

    main.querySelector('#cmp-a').onchange = e => { stopCmpPlay(); state.compareA = e.target.value; renderCompare(main); };
    main.querySelector('#cmp-b').onchange = e => { stopCmpPlay(); state.compareB = e.target.value; renderCompare(main); };
    main.querySelectorAll('[data-cside]').forEach(b => b.onclick = () => { stopCmpPlay(); state.compareSide = b.dataset.cside; state.compareIdx = 0; renderCompare(main); });
    main.querySelectorAll('[data-cidx]').forEach(b => b.onclick = () => { stopCmpPlay(); state.compareIdx = Number(b.dataset.cidx); renderCompare(main); });
    main.querySelector('#cmp-slider').oninput = e => { stopCmpPlay(); applyCmpPhase(Number(e.target.value)); };
    main.querySelector('#cmp-prev').onclick = () => { stopCmpPlay(); applyCmpPhase(state.comparePhase - 1); };
    main.querySelector('#cmp-next').onclick = () => { stopCmpPlay(); applyCmpPhase(state.comparePhase + 1); };
    main.querySelector('#cmp-reset').onclick = () => { stopCmpPlay(); applyCmpPhase(CENTER_IDX); };
    main.querySelector('#cmp-play').onclick = () => {
      if (cmpPlayTimer) { stopCmpPlay(); return; }
      main.querySelector('#cmp-play').textContent = '⏸ Stop';
      cmpPlayTimer = setInterval(() => applyCmpPhase((state.comparePhase + 1) % (MAX_IDX_SEQ + 1)), 220);
    };
    bindCommonActions(main);
  }

  // View 3..7: Individual Shoe (EXACTLY 5 clean MAX SHOCK picks!)
  function renderShoe(main, shoe) {
    const picks = filteredPicks(shoe);
    const [bCls, bTxt] = verdictBadge(shoe.rank_sx);

    const cards = picks.map((p, idx) => {
      const img = state.crop === 'zoom' ? p.max_zoom : p.max_wide;
      return `
        <article class="pick-card ${idx >= 3 ? 'is-deferred' : ''}">
          <div class="pick-head">
            <span class="pick-title">${escHtml(p.label)}</span>
            <span class="badge ${p.side === 'SX' ? 'badge-sx' : 'badge-dx'}">${p.side === 'SX' ? 'SX ★' : 'DX'} • f${p.frame}</span>
          </div>
          <button type="button" class="pick-img-wrap ${state.crop === 'wide' ? 'is-wide' : ''}" data-open-shoe="${shoe.id}" data-open-sn="${p.strike_num}" aria-label="Apri a schermo intero ${escHtml(p.label)}">
            <img id="card-img-${p.strike_num}" src="${img}" alt="${escHtml(shoeName(shoe))} — ${escHtml(p.label)}" ${idx < 3 ? 'loading="eager"' : 'loading="lazy"'} />
          </button>
          <div class="pick-foot">
            <div class="card-slowmo">
              <button type="button" class="card-step-btn" data-card-step="-1" data-sn="${p.strike_num}" aria-label="Frame precedente">‹</button>
              <span class="phase-tag is-max" id="card-ph-${p.strike_num}">0.00s · MAX</span>
              <input type="range" min="0" max="${MAX_IDX_SEQ}" step="1" value="${CENTER_IDX}" data-card-slider="${p.strike_num}" data-shoe="${shoe.id}" aria-label="Scorri il tempo in secondi attorno al max shock" />
              <button type="button" class="card-step-btn" data-card-step="1" data-sn="${p.strike_num}" aria-label="Frame successivo">›</button>
              <span class="abs-time" id="card-ts-${p.strike_num}">${p.time_s.toFixed(2)}s</span>
            </div>
            <p class="pick-note">${escHtml(p.note)}</p>
          </div>
        </article>
      `;
    }).join('');

    main.innerHTML = `
      <section class="shoe-hero">
        <div>
          <span class="badge ${bCls}">${bTxt}</span>
          <h2><span class="dot" style="display:inline-block;margin-right:8px;background:${shoe.accent}"></span>${escHtml(shoeName(shoe))}</h2>
          <p>${escHtml(shoe.summary)}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn-outline" id="sh-cmp">Confronta con un'altra</button>
          <a class="btn-primary" href="${shoe.video_url}" target="_blank" rel="noopener">▶ Apri video su Drive</a>
        </div>
      </section>

      <section class="picks-grid">${cards}</section>
    `;

    main.querySelector('#sh-cmp').onclick = () => {
      state.compareA = shoe.id;
      if (state.compareB === shoe.id) {
        state.compareB = shoe.id === 'V5_bianche_suola_gialla' ? 'V4_rosse' : 'V5_bianche_suola_gialla';
      }
      state.view = 'compare';
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    function setCardPhase(sn, ph) {
      const clamped = Math.max(0, Math.min(MAX_IDX_SEQ, ph));
      const p = shoe.picks.find(x => x.strike_num === sn);
      const sl = main.querySelector(`[data-card-slider="${sn}"]`);
      if (sl) sl.value = String(clamped);
      document.getElementById(`card-img-${sn}`).src = state.crop === 'zoom' ? p.seq_zoom[clamped] : p.seq_wide[clamped];
      const phEl = document.getElementById(`card-ph-${sn}`);
      phEl.textContent = fmtDt(p, clamped);
      phEl.classList.toggle('is-max', clamped === CENTER_IDX);
      document.getElementById(`card-ts-${sn}`).textContent = fmtAbs(shoe, p, clamped);
    }

    main.querySelectorAll('[data-card-slider]').forEach(sl => {
      sl.addEventListener('pointerdown', (e) => {
        const p = shoe.picks.find(x => x.strike_num === Number(e.target.dataset.cardSlider));
        if (p) preloadPick(p, state.crop);
      }, { once: true });
      sl.oninput = (e) => setCardPhase(Number(e.target.dataset.cardSlider), Number(e.target.value));
    });
    main.querySelectorAll('[data-card-step]').forEach(btn => {
      btn.onclick = () => {
        const sn = Number(btn.dataset.sn);
        const delta = Number(btn.dataset.cardStep);
        const sl = main.querySelector(`[data-card-slider="${sn}"]`);
        setCardPhase(sn, Number(sl.value) + delta);
      };
    });
    bindCommonActions(main);
  }

  function bindCommonActions(root) {
    root.querySelectorAll('[data-jump-shoe]').forEach(b => {
      b.onclick = () => {
        state.view = b.dataset.jumpShoe;
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
    });
    root.querySelectorAll('[data-open-shoe]').forEach(b => {
      b.onclick = () => openLightbox(b.dataset.openShoe, Number(b.dataset.openSn));
    });
  }

  // Lightbox (native <dialog closedby="any">)
  const lb = document.getElementById('lightbox');
  function buildFlatList(startShoeId) {
    const shoe = DATA.shoes.find(s => s.id === startShoeId);
    const list = shoe ? filteredPicks(shoe).map(p => ({ shoe, pick: p })) : [];
    return list;
  }
  function openLightbox(shoeId, sn) {
    lbList = buildFlatList(shoeId);
    if (!lbList.length) {
      const s = DATA.shoes.find(x => x.id === shoeId);
      lbList = s.picks.map(p => ({ shoe: s, pick: p }));
    }
    lbIndex = Math.max(0, lbList.findIndex(item => item.pick.strike_num === sn));
    lbPhase = CENTER_IDX;
    lbCrop = state.crop;
    preloadPick(lbList[lbIndex].pick, lbCrop);
    updateLightbox();
    lb.showModal();
  }
  function stopPlay() {
    if (playTimer) { clearInterval(playTimer); playTimer = null; }
    document.getElementById('lb-play').textContent = '▶ Rallentatore';
  }
  function updateLightbox() {
    const { shoe, pick } = lbList[lbIndex];
    document.getElementById('lb-title').textContent = `${shortShoeName(shoe)} — ${pick.label}`;
    document.getElementById('lb-sub').textContent = `${pick.side === 'SX' ? 'Piede Sinistro (SX ★)' : 'Piede Destro (DX)'} • frame ${pick.seq_frames[lbPhase]} • ${fmtAbs(shoe, pick, lbPhase)} • ${lbIndex + 1}/${lbList.length}`;
    document.getElementById('lb-img').src = lbCrop === 'zoom' ? pick.seq_zoom[lbPhase] : pick.seq_wide[lbPhase];
    const sl = document.getElementById('lb-slider');
    sl.max = String(MAX_IDX_SEQ);
    sl.value = String(lbPhase);
    document.getElementById('lb-phase').textContent = fmtDt(pick, lbPhase);
    document.getElementById('lb-note').textContent = pick.note;
    document.getElementById('lb-video').href = shoe.video_url;
    document.getElementById('lb-crop-zoom').classList.toggle('is-active', lbCrop === 'zoom');
    document.getElementById('lb-crop-wide').classList.toggle('is-active', lbCrop === 'wide');
  }
  document.getElementById('lb-prev').onclick = () => { stopPlay(); lbIndex = (lbIndex - 1 + lbList.length) % lbList.length; lbPhase = CENTER_IDX; preloadPick(lbList[lbIndex].pick, lbCrop); updateLightbox(); };
  document.getElementById('lb-next').onclick = () => { stopPlay(); lbIndex = (lbIndex + 1) % lbList.length; lbPhase = CENTER_IDX; preloadPick(lbList[lbIndex].pick, lbCrop); updateLightbox(); };
  document.getElementById('lb-step-back').onclick = () => { stopPlay(); lbPhase = Math.max(0, lbPhase - 1); updateLightbox(); };
  document.getElementById('lb-step-fwd').onclick = () => { stopPlay(); lbPhase = Math.min(MAX_IDX_SEQ, lbPhase + 1); updateLightbox(); };
  document.getElementById('lb-slider').oninput = e => { stopPlay(); lbPhase = Number(e.target.value); updateLightbox(); };
  document.getElementById('lb-crop-zoom').onclick = () => { lbCrop = 'zoom'; preloadPick(lbList[lbIndex].pick, lbCrop); updateLightbox(); };
  document.getElementById('lb-crop-wide').onclick = () => { lbCrop = 'wide'; preloadPick(lbList[lbIndex].pick, lbCrop); updateLightbox(); };
  document.getElementById('lb-play').onclick = () => {
    if (playTimer) { stopPlay(); return; }
    document.getElementById('lb-play').textContent = '⏸ Stop';
    lbPhase = 0;
    updateLightbox();
    playTimer = setInterval(() => {
      lbPhase = (lbPhase + 1) % (MAX_IDX_SEQ + 1);
      updateLightbox();
    }, 220);
  };
  lb.addEventListener('close', () => { stopPlay(); lb.returnValue = ''; });
  document.addEventListener('keydown', (e) => {
    if (!lb.open) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); document.getElementById('lb-prev').click(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); document.getElementById('lb-next').click(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); lbPhase = Math.min(MAX_IDX_SEQ, lbPhase + 1); updateLightbox(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); lbPhase = Math.max(0, lbPhase - 1); updateLightbox(); }
  });

  // Rename Dialog (native <dialog closedby="any">)
  const rnDlg = document.getElementById('rename-dialog');
  const rnFields = document.getElementById('rn-fields');
  document.getElementById('btn-rename').onclick = () => {
    rnFields.innerHTML = DATA.shoes.map((s, i) => `
      <div class="rn-row">
        <label for="rn-${s.id}"><span class="dot" style="background:${s.accent}"></span> V${i + 1} (${escHtml(s.file)})</label>
        <input id="rn-${s.id}" name="${s.id}" type="text" value="${escHtml(shoeName(s))}" />
      </div>
    `).join('');
    rnDlg.showModal();
  };
  document.getElementById('rn-reset').onclick = () => {
    saveNames({});
    rnDlg.close('reset');
    render();
  };
  rnDlg.addEventListener('close', () => {
    if (rnDlg.returnValue === 'save') {
      const next = {};
      DATA.shoes.forEach(s => {
        const val = rnFields.querySelector(`[name="${s.id}"]`)?.value.trim();
        if (val && val !== s.name) next[s.id] = val;
      });
      saveNames(next);
      render();
    }
    rnDlg.returnValue = '';
  });

  // Fallback light-dismiss for Safari (modern-web-guidance)
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, d) => {
      const r = d.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach(d => {
      let downOut = false;
      d.addEventListener('pointerdown', e => { downOut = outside(e, d); });
      d.addEventListener('pointerup', e => { if (downOut && outside(e, d)) d.close(); });
    });
  }

  // Global controls
  document.querySelectorAll('[data-foot]').forEach(btn => {
    btn.onclick = () => { state.foot = btn.dataset.foot; render(); };
  });
  document.querySelectorAll('[data-crop]').forEach(btn => {
    btn.onclick = () => { state.crop = btn.dataset.crop; render(); };
  });

  function render() {
    stopCmpPlay();
    renderTabs();
    const main = document.getElementById('app-main');
    if (state.view === 'overview') {
      renderOverview(main);
    } else if (state.view === 'compare') {
      renderCompare(main);
    } else {
      const shoe = DATA.shoes.find(s => s.id === state.view) || DATA.shoes[0];
      renderShoe(main, shoe);
    }
  }

  render();
})();
