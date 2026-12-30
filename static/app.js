/* FolderFlow — Local File Manager (frontend) */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = (name, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  const KIND_ICON = { folder: 'folder', video: 'video', image: 'image', audio: 'music', doc: 'doc', archive: 'archive', code: 'code', file: 'file' };
  const KIND_LABEL = { folder: 'Folder', video: 'Video', image: 'Image', audio: 'Audio', doc: 'Document', archive: 'Archive', code: 'Code', file: 'File' };
  const FILTERS = [
    { key: 'all', label: 'All', color: '' },
    { key: 'video', label: 'Videos', color: 'var(--c-video)' },
    { key: 'image', label: 'Images', color: 'var(--c-image)' },
    { key: 'audio', label: 'Audio', color: 'var(--c-audio)' },
    { key: 'doc', label: 'Documents', color: 'var(--c-doc)' },
    { key: 'other', label: 'Other', color: 'var(--c-file)' },
  ];

  const state = {
    path: '/',
    entries: [],
    disk: null,
    rootName: '',
    loading: true,
    error: null,
    view: 'list',
    sortKey: 'name',
    sortDir: 'asc',
    filter: 'all',
    query: '',
    searchResults: null,
    searching: false,
    selected: new Set(),
    treeDirs: {},
    treeOpen: new Set(['/']),
    treeLoading: new Set(),
  };

  const mainEl = () => document.querySelector('.main');
  const dirSeq = { n: 0 };
  const searchSeq = { n: 0 };
  let searchTimer = null;
  let toastId = 0;

  /* ── small helpers ─────────────────────────────────────────────────── */
  const isRoot = (p) => !p || p === '/';
  const baseName = (p) => (isRoot(p) ? 'Home' : p.split('/').filter(Boolean).pop());
  const parentOf = (p) => {
    if (isRoot(p)) return '/';
    const i = p.replace(/\/+$/, '').lastIndexOf('/');
    return i <= 0 ? '/' : p.slice(0, i);
  };
  const normalizeClientPath = (p) => {
    const clean = String(p || '/').split('/').filter((s) => s && s !== '.').join('/');
    return clean ? '/' + clean : '/';
  };
  const fileUrl = (p) => '/api/file' + p.split('/').map(encodeURIComponent).join('/');
  const downloadUrl = (p) => fileUrl(p) + '?download=1';
  const uiUrl = (p) => (isRoot(p) ? '/' : '/?path=' + encodeURIComponent(p));

  function formatSize(bytes) {
    if (bytes === null || bytes === undefined) return '—';
    if (bytes < 1024) return `${bytes} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let v = bytes;
    let i = -1;
    do { v /= 1024; i++; } while (v >= 1024 && i < units.length - 1);
    return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
  }

  function formatDate(ts, long = false) {
    if (!ts) return '—';
    const d = new Date(ts * 1000);
    const now = new Date();
    if (long) {
      return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) +
        ', ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    }
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const that = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diff = Math.round((day - that) / 86400000);
    if (diff === 0) return 'Today, ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    if (diff === 1) return 'Yesterday';
    if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  const kindMatches = (entry, filter) => {
    if (filter === 'all') return true;
    if (entry.isDir) return false;
    if (filter === 'other') return ['archive', 'code', 'file'].includes(entry.kind);
    return entry.kind === filter;
  };

  const sourceEntries = () => (state.searchResults !== null ? state.searchResults : state.entries);
  const searchActive = () => state.query.trim().length > 0;

  function visibleEntries() {
    const list = sourceEntries().filter((e) => kindMatches(e, state.filter));
    const dir = state.sortDir === 'desc' ? -1 : 1;
    const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    return list.slice().sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      let r = 0;
      if (state.sortKey === 'name') r = byName(a, b);
      else if (state.sortKey === 'size') r = (a.size || 0) - (b.size || 0);
      else if (state.sortKey === 'mtime') r = (a.mtime || 0) - (b.mtime || 0);
      else if (state.sortKey === 'kind') r = (KIND_LABEL[a.kind] || '').localeCompare(KIND_LABEL[b.kind] || '');
      if (r === 0 && state.sortKey !== 'name') r = byName(a, b);
      return r * dir;
    });
  }

  /* ── theme ─────────────────────────────────────────────────────────── */
  function applyTheme(theme, persist = true) {
    document.documentElement.dataset.theme = theme;
    const use = document.querySelector('#themeIcon use');
    if (use) use.setAttribute('href', theme === 'dark' ? '#i-sun' : '#i-moon');
    $('themeBtn').setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    $('themeBtn').title = theme === 'dark' ? 'Light mode' : 'Dark mode';
    if (persist) localStorage.setItem('folderflow.theme', theme);
  }

  /* ── toasts ────────────────────────────────────────────────────────── */
  function toast(message, opts = {}) {
    const { type = '', icon = 'info', subtitle = '', duration = 3200 } = opts;
    const box = $('toasts');
    while (box.children.length >= 4) box.firstElementChild.remove();
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.dataset.toastId = String(++toastId);
    el.innerHTML = `<span class="toast-ic">${ic(icon)}</span><div class="toast-text">${esc(message)}${subtitle ? `<small>${esc(subtitle)}</small>` : ''}</div>`;
    box.appendChild(el);
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 280);
    }, duration);
  }

  /* ── routing / loading ─────────────────────────────────────────────── */
  async function loadInfo() {
    try {
      const res = await fetch('/api/info', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      state.rootName = data.name || '';
      if (data.disk) state.disk = data.disk;
      renderHeader();
      renderBreadcrumbs();
      renderStorage();
      updateTitle();
    } catch { /* non-critical */ }
  }

  async function loadDir(rawPath, { push = true } = {}) {
    const path = normalizeClientPath(rawPath);
    const seq = ++dirSeq.n;
    resetSearchUI();
    state.path = path;
    state.loading = true;
    state.error = null;
    state.entries = [];
    state.selected.clear();
    state.filter = 'all';
    if (push) {
      const url = uiUrl(path);
      if (location.pathname !== '/' || location.search !== (isRoot(path) ? '' : '?path=' + encodeURIComponent(path))) {
        history.pushState({ path }, '', url);
      }
    }
    closeSidebar();
    render();
    if (mainEl()) mainEl().scrollTo({ top: 0 });

    try {
      const res = await fetch('/api/list?path=' + encodeURIComponent(path), { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (seq !== dirSeq.n) return;
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      state.entries = Array.isArray(data.entries) ? data.entries : [];
      if (data.disk) state.disk = data.disk;
      state.loading = false;
      render();
      ensureTreePath(path);
    } catch (err) {
      if (seq !== dirSeq.n) return;
      state.loading = false;
      state.error = err && err.message ? err.message : 'Network error';
      render();
    }
  }

  /* ── search ────────────────────────────────────────────────────────── */
  function resetSearchUI() {
    clearTimeout(searchTimer);
    searchSeq.n++;
    const input = $('searchInput');
    input.value = '';
    $('searchWrap').classList.remove('has-value');
    $('searchClear').hidden = true;
    $('searchSpinner').hidden = true;
    $('searchKbd').hidden = false;
    state.query = '';
    state.searchResults = null;
    state.searching = false;
  }

  function setSpinner(on) {
    $('searchSpinner').hidden = !on;
  }

  function clearSearch() {
    resetSearchUI();
    state.selected.clear();
    renderSearchBanner();
    renderChips();
    renderListing();
    renderSelection();
    updateTitle();
  }

  function onSearchInput() {
    const q = $('searchInput').value;
    const hasText = q.length > 0;
    $('searchWrap').classList.toggle('has-value', hasText);
    $('searchClear').hidden = !hasText;
    $('searchKbd').hidden = hasText;
    clearTimeout(searchTimer);

    if (!q.trim()) {
      resetSearchUI();
      state.selected.clear();
      renderSearchBanner();
      renderChips();
      renderListing();
      renderSelection();
      updateTitle();
      return;
    }

    const seq = ++searchSeq.n;
    state.query = q.trim();
    state.searching = true;
    setSpinner(true);
    searchTimer = setTimeout(() => runSearch(state.query, seq), 230);
  }

  async function runSearch(q, seq) {
    if (seq !== searchSeq.n) return;
    const path = state.path;
    try {
      const res = await fetch('/api/search?path=' + encodeURIComponent(path) + '&q=' + encodeURIComponent(q), { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (seq !== searchSeq.n) return;
      if (!res.ok) throw new Error(data.error || 'Search failed');
      state.searchResults = Array.isArray(data.results) ? data.results : [];
      state.searching = false;
      setSpinner(false);
      state.selected.clear();
      renderSearchBanner();
      renderChips();
      renderListing();
      renderSelection();
      updateTitle();
    } catch (err) {
      if (seq !== searchSeq.n) return;
      state.searching = false;
      setSpinner(false);
      state.searchResults = [];
      toast('Search failed', { type: 'err', icon: 'alert', subtitle: err.message || '' });
      renderSearchBanner();
      renderListing();
    }
  }

  /* ── sorting / filters / view ──────────────────────────────────────── */
  function setSort(key, dir) {
    state.sortKey = key;
    state.sortDir = dir || state.sortDir;
    localStorage.setItem('folderflow.sortKey', state.sortKey);
    localStorage.setItem('folderflow.sortDir', state.sortDir);
    syncControls();
    renderListing();
  }

  function setFilter(filter) {
    state.filter = filter;
    const visible = new Set(visibleEntries().map((e) => e.path));
    for (const p of [...state.selected]) if (!visible.has(p)) state.selected.delete(p);
    renderChips();
    renderListing();
    renderSelection();
  }

  function setView(view) {
    state.view = view;
    localStorage.setItem('folderflow.view', view);
    syncControls();
    renderListing();
  }

  function syncControls() {
    $('sortSelect').value = state.sortKey;
    document.querySelectorAll('#listing [data-sort]').forEach((btn) => {
      const key = btn.dataset.sort;
      const active = key === state.sortKey;
      btn.classList.toggle('active', active);
      const use = btn.querySelector('use');
      if (use) use.setAttribute('href', active ? (state.sortDir === 'asc' ? '#i-arrow-up' : '#i-arrow-down') : '#i-arrow-down');
    });
    document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === state.view));
    const dirUse = document.querySelector('#sortDirIcon use');
    if (dirUse) dirUse.setAttribute('href', state.sortDir === 'asc' ? '#i-arrow-up' : '#i-arrow-down');
    $('sortDirBtn').title = state.sortDir === 'asc' ? 'Ascending — click for descending' : 'Descending — click for ascending';
    $('sortDirBtn').setAttribute('aria-label', 'Toggle sort direction, currently ' + (state.sortDir === 'asc' ? 'ascending' : 'descending'));
  }

  /* ── header / breadcrumbs / storage ────────────────────────────────── */
  function renderHeader() {
    const title = isRoot(state.path) ? 'Home' : baseName(state.path);
    $('folderName').textContent = title;
    const meta = $('folderMeta');
    if (state.loading) { meta.textContent = 'Loading…'; return; }
    if (state.error) { meta.textContent = 'Unavailable'; return; }
    const folders = state.entries.filter((e) => e.isDir).length;
    const files = state.entries.length - folders;
    const total = state.entries.reduce((s, e) => s + (e.isDir ? 0 : (e.size || 0)), 0);
    const parts = [];
    if (isRoot(state.path) && state.rootName) parts.push(`Shared folder: ${state.rootName}`);
    parts.push(`${folders} folder${folders === 1 ? '' : 's'}`);
    parts.push(`${files} file${files === 1 ? '' : 's'}`);
    if (total > 0) parts.push(formatSize(total));
    meta.textContent = parts.join('  •  ');
  }

  function renderBreadcrumbs() {
    const nav = $('breadcrumbs');
    const parts = state.path.split('/').filter(Boolean);
    const crumbs = [{ label: 'Home', path: '/', icon: 'home' }];
    let acc = '';
    for (const part of parts) {
      acc += '/' + part;
      crumbs.push({ label: part, path: acc });
    }
    nav.innerHTML = crumbs.map((c, i) => {
      const last = i === crumbs.length - 1;
      const sep = i > 0 ? ic('chevron-right', 'crumb-sep') : '';
      const inner = `${c.icon ? ic(c.icon) : ''}<span>${esc(c.label)}</span>`;
      if (last) return `${sep}<span class="crumb current" aria-current="page">${inner}</span>`;
      return `${sep}<a class="crumb" href="${esc(uiUrl(c.path))}" data-nav="${esc(c.path)}" title="${esc(c.label)}">${inner}</a>`;
    }).join('');
    nav.scrollLeft = nav.scrollWidth;
  }

  function renderStorage() {
    const disk = state.disk;
    if (!disk || !disk.total) {
      $('storagePct').textContent = '—';
      $('storageNote').textContent = 'Storage information unavailable';
      return;
    }
    const pct = Math.min(100, Math.max(0, (disk.used / disk.total) * 100));
    $('storagePct').textContent = `${Math.round(pct)}%`;
    const fill = $('storageFill');
    fill.style.width = `${pct}%`;
    fill.classList.toggle('warn', pct >= 90);
    $('storageNote').innerHTML = `<b>${esc(formatSize(disk.free))}</b> free of ${esc(formatSize(disk.total))}`;
  }

  function updateTitle() {
    document.title = searchActive()
      ? `${state.query} — Search · FolderFlow`
      : `${baseName(state.path)} — FolderFlow`;
  }

  /* ── chips / selection / banner ────────────────────────────────────── */
  function renderChips() {
    const box = $('chips');
    if (state.loading || state.error) { box.innerHTML = ''; return; }
    const source = sourceEntries();
    const counts = { all: source.length, video: 0, image: 0, audio: 0, doc: 0, other: 0 };
    for (const e of source) {
      if (e.isDir) continue;
      if (e.kind in counts) counts[e.kind]++;
      else counts.other++;
    }
    const keys = FILTERS.filter((f) => f.key === 'all' || f.key === state.filter || counts[f.key] > 0);
    box.innerHTML = keys.map((f) => {
      const active = state.filter === f.key;
      const dot = f.color ? `<span class="chip-dot" style="background:${active ? '#fff' : f.color}"></span>` : '';
      return `<button type="button" class="chip ${active ? 'active' : ''}" data-filter="${f.key}" aria-pressed="${active}">
        ${dot}<span>${esc(f.label)}</span><span class="chip-count">${counts[f.key] || 0}</span>
      </button>`;
    }).join('');
  }

  function renderSearchBanner() {
    const banner = $('searchBanner');
    if (!searchActive() || state.searchResults === null) {
      banner.hidden = true;
      banner.innerHTML = '';
      return;
    }
    const n = state.searchResults.length;
    const more = n >= 200 ? ' <span>(showing first 200)</span>' : '';
    const where = isRoot(state.path) ? 'Home' : `“${esc(baseName(state.path))}”`;
    banner.hidden = false;
    banner.innerHTML = `${ic('search')}
      <span class="sb-text"><b>${n}</b> result${n === 1 ? '' : 's'} for <b>“${esc(state.query)}”</b> in ${where}${more}</span>
      <button type="button" class="btn btn-sm btn-ghost" data-clear-search>Clear search</button>`;
  }

  function selectedVisibleEntries() {
    const sel = state.selected;
    return visibleEntries().filter((e) => sel.has(e.path));
  }

  function renderSelection() {
    const bar = $('selectionBar');
    const selected = selectedVisibleEntries();
    if (!selected.length) { bar.hidden = true; return; }
    bar.hidden = false;
    const files = selected.filter((e) => !e.isDir);
    const total = files.reduce((s, e) => s + (e.size || 0), 0);
    const folders = selected.length - files.length;
    const bits = [`${selected.length} selected`];
    if (folders) bits.push(`${folders} folder${folders === 1 ? '' : 's'}`);
    if (total) bits.push(formatSize(total));
    $('selectionCount').textContent = bits.join(' · ');
    const dl = $('downloadSelectedBtn');
    dl.disabled = files.length === 0;
    dl.title = files.length === 0 ? 'Folders cannot be downloaded' : 'Download selected files';
    dl.querySelector('span').textContent = files.length > 1 ? `Download (${files.length})` : 'Download';
    const visible = visibleEntries();
    const all = visible.length > 0 && visible.every((e) => state.selected.has(e.path));
    const allBtn = $('selectAllBtn');
    allBtn.textContent = all ? 'Deselect all' : 'Select all';
    allBtn.disabled = visible.length === 0;
  }

  function syncSelectionUI() {
    document.querySelectorAll('#listing [data-entry-path]').forEach((el) => {
      const on = state.selected.has(el.getAttribute('data-entry-path'));
      el.classList.toggle('selected', on);
      const cb = el.querySelector('.cbx');
      if (cb) cb.checked = on;
    });
    const visible = visibleEntries();
    const selCount = visible.filter((e) => state.selected.has(e.path)).length;
    const allCbx = document.getElementById('selectAllCbx');
    if (allCbx) {
      allCbx.checked = visible.length > 0 && selCount === visible.length;
      allCbx.indeterminate = selCount > 0 && selCount < visible.length;
    }
    renderSelection();
  }

  function toggleSelect(path, checked) {
    if (checked) state.selected.add(path);
    else state.selected.delete(path);
    syncSelectionUI();
  }

  function toggleSelectAll() {
    const visible = visibleEntries();
    if (!visible.length) return;
    const all = visible.every((e) => state.selected.has(e.path));
    if (all) state.selected.clear();
    else visible.forEach((e) => state.selected.add(e.path));
    syncSelectionUI();
  }

  /* ── downloads ─────────────────────────────────────────────────────── */
  function startDownload(entry) {
    const a = document.createElement('a');
    a.href = downloadUrl(entry.path);
    a.download = entry.name;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 1500);
  }

  function downloadEntries(entries) {
    const files = entries.filter((e) => !e.isDir);
    if (!files.length) return;
    const total = files.reduce((s, e) => s + (e.size || 0), 0);
    if (files.length === 1) {
      startDownload(files[0]);
      toast(files[0].name, { type: 'ok', icon: 'download', subtitle: `Download started · ${formatSize(files[0].size)}` });
      return;
    }
    toast(`${files.length} downloads started`, { type: 'ok', icon: 'download', subtitle: formatSize(total) });
    files.forEach((e, i) => setTimeout(() => startDownload(e), i * 420));
  }

  /* ── listing renderers ─────────────────────────────────────────────── */
  const subPathLabel = (entry) => {
    if (!searchActive()) return '';
    const parent = parentOf(entry.path);
    return parent === '/' ? 'Home' : parent;
  };

  function rowActionsHtml(e) {
    const openBtn = `<button type="button" class="btn btn-sm btn-soft" data-action="open" title="Open folder" aria-label="Open folder ${esc(e.name)}">${ic('folder-open')}<span class="btn-label">Open</span></button>`;
    const playBtn = `<button type="button" class="btn btn-sm btn-soft" data-action="play" title="Play ${esc(e.name)}" aria-label="Play ${esc(e.name)}">${ic('play')}<span class="btn-label">Play</span></button>`;
    const viewBtn = `<button type="button" class="btn btn-sm btn-soft" data-action="play" title="View ${esc(e.name)}" aria-label="View ${esc(e.name)}">${ic('eye')}<span class="btn-label">View</span></button>`;
    const dlBtn = `<button type="button" class="btn btn-sm btn-accent" data-action="download" title="Download ${esc(e.name)}" aria-label="Download ${esc(e.name)}">${ic('download')}<span class="btn-label">Download</span></button>`;
    const extBtn = `<a class="icon-btn" href="${esc(fileUrl(e.path))}" target="_blank" rel="noopener" title="Open in new tab" aria-label="Open ${esc(e.name)} in new tab">${ic('external')}</a>`;
    if (e.isDir) return openBtn;
    if (e.kind === 'video' || e.kind === 'audio') return playBtn + dlBtn;
    if (e.kind === 'image') return viewBtn + dlBtn;
    return extBtn + dlBtn;
  }

  function rowHtml(e) {
    const sub = subPathLabel(e);
    const icon = KIND_ICON[e.kind] || 'file';
    const size = e.isDir ? '—' : formatSize(e.size);
    const sizeTitle = e.isDir ? '' : ` title="${esc(formatSize(e.size))}"`;
    return `<tr class="file-row" data-entry-path="${esc(e.path)}">
      <td class="col-check"><input type="checkbox" class="cbx" data-check="1" aria-label="Select ${esc(e.name)}"></td>
      <td class="col-name">
        <div class="name-wrap">
          <span class="kind-tile k-${e.kind}">${ic(icon)}</span>
          <button type="button" class="name-btn" data-action="primary" title="${esc(e.name)}">
            <span class="fname">${esc(e.name)}</span>
            ${sub ? `<span class="fpath">${esc(sub)}</span>` : ''}
          </button>
        </div>
      </td>
      <td class="col-size"${sizeTitle}>${size}</td>
      <td class="col-date" title="${esc(formatDate(e.mtime, true))}">${esc(formatDate(e.mtime))}</td>
      <td class="col-actions"><div class="row-actions">${rowActionsHtml(e)}</div></td>
    </tr>`;
  }

  function tableHtml(entries) {
    const sortInd = (key) => {
      const active = state.sortKey === key;
      return `<svg class="ic sort-ind" aria-hidden="true"><use href="#i-${active ? (state.sortDir === 'asc' ? 'arrow-up' : 'arrow-down') : 'arrow-down'}"/></svg>`;
    };
    return `<table class="file-table">
      <thead>
        <tr>
          <th class="col-check"><input type="checkbox" class="cbx" id="selectAllCbx" aria-label="Select all visible items"></th>
          <th class="col-name"><button type="button" class="sort-btn ${state.sortKey === 'name' ? 'active' : ''}" data-sort="name">Name${sortInd('name')}</button></th>
          <th class="col-size"><button type="button" class="sort-btn ${state.sortKey === 'size' ? 'active' : ''}" data-sort="size">Size${sortInd('size')}</button></th>
          <th class="col-date"><button type="button" class="sort-btn ${state.sortKey === 'mtime' ? 'active' : ''}" data-sort="mtime">Modified${sortInd('mtime')}</button></th>
          <th class="col-actions">Actions</th>
        </tr>
      </thead>
      <tbody>${entries.map(rowHtml).join('')}</tbody>
    </table>`;
  }

  function cardPreviewHtml(e) {
    const icon = KIND_ICON[e.kind] || 'file';
    const glyph = `<span class="card-glyph kind-tile k-${e.kind}">${ic(icon)}</span>`;
    let media = glyph;
    if (e.kind === 'image') {
      media = `<img class="card-img" src="${esc(fileUrl(e.path))}" loading="lazy" decoding="async" alt="" onerror="this.parentElement.classList.add('thumb-failed'); this.remove();">${glyph}`;
    }
    let overlay = '';
    if (!e.isDir && ['video', 'audio'].includes(e.kind)) {
      overlay = `<span class="card-play" aria-hidden="true">${ic('play')}</span>`;
    }
    const badge = e.isDir ? '' : `<span class="card-badge">${esc((e.ext || '').replace('.', '') || 'file')}</span>`;
    return `<div class="card-preview p-${e.kind}" data-action="primary" role="button" tabindex="0" aria-label="Open ${esc(e.name)}">
      ${media}${overlay}
      <label class="card-check" title="Select">${'<input type="checkbox" class="cbx" data-check="1" aria-label="Select ' + esc(e.name) + '">'}</label>
      ${badge}
    </div>`;
  }

  function cardActionsHtml(e) {
    const dl = `<button type="button" class="btn btn-sm btn-accent btn-wide" data-action="download" title="Download ${esc(e.name)}" aria-label="Download ${esc(e.name)}">${ic('download')}<span class="btn-label">Download</span></button>`;
    if (e.isDir) {
      return `<button type="button" class="btn btn-sm btn-soft btn-wide" data-action="open">${ic('folder-open')}<span class="btn-label">Open folder</span></button>`;
    }
    const playIc = `<button type="button" class="icon-btn" data-action="play" title="Play ${esc(e.name)}" aria-label="Play ${esc(e.name)}">${ic('play')}</button>`;
    const viewIc = `<button type="button" class="icon-btn" data-action="play" title="View ${esc(e.name)}" aria-label="View ${esc(e.name)}">${ic('eye')}</button>`;
    const extIc = `<a class="icon-btn" href="${esc(fileUrl(e.path))}" target="_blank" rel="noopener" title="Open in new tab" aria-label="Open in new tab">${ic('external')}</a>`;
    if (e.kind === 'video' || e.kind === 'audio') return playIc + dl;
    if (e.kind === 'image') return viewIc + dl;
    return extIc + dl;
  }

  function cardHtml(e) {
    const sub = subPathLabel(e);
    const metaBits = [];
    if (!e.isDir) metaBits.push(formatSize(e.size));
    if (sub) metaBits.push(sub);
    else metaBits.push(formatDate(e.mtime));
    if (e.isDir) metaBits.unshift('Folder');
    const subTitle = e.isDir ? '' : `${formatSize(e.size)} · ${formatDate(e.mtime, true)}`;
    return `<article class="file-card" data-entry-path="${esc(e.path)}">
      ${cardPreviewHtml(e)}
      <div class="card-body">
        <button type="button" class="card-name" data-action="primary" title="${esc(e.name)}">${esc(e.name)}</button>
        <div class="card-sub" title="${esc(subTitle)}">${esc(metaBits.join(' · '))}</div>
        <div class="card-actions">${cardActionsHtml(e)}</div>
      </div>
    </article>`;
  }

  function skeletonHtml() {
    const row = `<div class="skel-row"><span class="sk sk-tile"></span><div class="sk sk-line sk-grow"></div><div class="sk sk-line sk-md"></div><div class="sk sk-line sk-lg"></div></div>`;
    return `<div class="skel-table" aria-label="Loading">${row.repeat(6)}</div>`;
  }

  function stateCardHtml({ icon, tone = '', title, text, actions = '' }) {
    return `<div class="state-card">
      <div class="state-ic ${tone}">${ic(icon)}</div>
      <h3>${esc(title)}</h3>
      <p>${esc(text)}</p>
      ${actions ? `<div class="state-actions">${actions}</div>` : ''}
    </div>`;
  }

  function emptyStateHtml() {
    if (searchActive()) {
      return stateCardHtml({
        icon: 'search', tone: 'accent',
        title: `No matches for “${state.query}”`,
        text: `Nothing in ${isRoot(state.path) ? 'Home' : '“' + baseName(state.path) + '”'} matches your search. Try another keyword.`,
        actions: `<button type="button" class="btn btn-sm btn-accent" data-clear-search>Clear search</button>`,
      });
    }
    if (state.filter !== 'all') {
      const f = FILTERS.find((x) => x.key === state.filter);
      return stateCardHtml({
        icon: 'search', tone: 'accent',
        title: `No ${f ? f.label.toLowerCase() : ''} here`,
        text: 'Nothing in this folder matches the selected filter.',
        actions: `<button type="button" class="btn btn-sm btn-accent" data-filter-all>Show all files</button>`,
      });
    }
    return stateCardHtml({
      icon: 'folder-open', tone: 'accent',
      title: 'This folder is empty',
      text: 'Add some files to this folder on your computer, then refresh to see them here.',
      actions: `<button type="button" class="btn btn-sm btn-soft" data-retry>${ic('refresh')}<span>Refresh</span></button>`,
    });
  }

  function renderListing() {
    const listing = $('listing');
    if (state.loading) { listing.innerHTML = skeletonHtml(); return; }
    if (state.error) {
      listing.innerHTML = stateCardHtml({
        icon: 'alert', tone: 'danger',
        title: "Couldn't open this folder",
        text: state.error,
        actions: `<button type="button" class="btn btn-sm btn-accent" data-nav="/">${ic('home')}<span>Go home</span></button>
                  <button type="button" class="btn btn-sm btn-soft" data-retry>${ic('refresh')}<span>Retry</span></button>`,
      });
      return;
    }
    if (searchActive() && state.searching && state.searchResults === null) {
      listing.innerHTML = skeletonHtml();
      return;
    }
    const entries = visibleEntries();
    if (!entries.length) { listing.innerHTML = emptyStateHtml(); return; }
    listing.innerHTML = state.view === 'grid'
      ? `<div class="file-grid">${entries.map(cardHtml).join('')}</div>`
      : tableHtml(entries);
    syncControls();
    syncSelectionUI();
  }

  /* ── sidebar tree ──────────────────────────────────────────────────── */
  async function loadTreeDirs(path) {
    if (state.treeDirs[path] !== undefined) return state.treeDirs[path];
    state.treeLoading.add(path);
    renderTree();
    try {
      const res = await fetch('/api/list?path=' + encodeURIComponent(path), { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      const dirs = (data.entries || []).filter((e) => e.isDir);
      state.treeDirs[path] = dirs;
    } catch {
      state.treeDirs[path] = [];
    }
    state.treeLoading.delete(path);
    renderTree();
    return state.treeDirs[path];
  }

  async function ensureTreePath(path) {
    if (state.treeDirs['/'] === undefined) await loadTreeDirs('/');
    const parts = path.split('/').filter(Boolean);
    let acc = '';
    for (let i = 0; i < parts.length - 1; i++) {
      acc += '/' + parts[i];
      if (state.treeDirs[acc] === undefined) await loadTreeDirs(acc);
      state.treeOpen.add(acc);
    }
    if (parts.length) state.treeOpen.add('/');
    renderTree();
  }

  async function toggleTree(path) {
    if (state.treeOpen.has(path)) {
      state.treeOpen.delete(path);
      renderTree();
      return;
    }
    state.treeOpen.add(path);
    renderTree();
    if (state.treeDirs[path] === undefined) await loadTreeDirs(path);
  }

  function treeRowHtml({ label, path, depth, icon, hasToggle, emptyHint }) {
    const active = state.path === path && !searchActive();
    const open = state.treeOpen.has(path);
    const loading = state.treeLoading.has(path);
    const toggle = hasToggle
      ? `<button type="button" class="tree-toggle ${open ? 'open' : ''}" data-tree-toggle="${esc(path)}" aria-label="${open ? 'Collapse' : 'Expand'} ${esc(label)}" aria-expanded="${open}">${ic('chevron-right')}</button>`
      : `<span class="tree-spacer"></span>`;
    return `<div class="tree-node">
      <div class="tree-row ${active ? 'active' : ''}" data-tree-path="${esc(path)}" style="padding-left:${6 + depth * 16}px">
        ${toggle}
        <a class="tree-label" href="${esc(uiUrl(path))}" data-nav="${esc(path)}" title="${esc(label)}">
          <span class="tree-folder-ic">${ic(icon)}</span><span class="tree-name">${esc(label)}</span>
        </a>
      </div>
      ${loading ? `<div class="tree-skel sk" style="margin-left:${30 + depth * 16}px"></div>` : ''}
      ${emptyHint || ''}
    </div>`;
  }

  function renderTreeChildren(path, depth) {
    const dirs = state.treeDirs[path];
    if (dirs === undefined) return '';
    if (!dirs.length) return `<div class="tree-empty" style="padding-left:${32 + depth * 16}px">No subfolders</div>`;
    const sorted = dirs.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    return sorted.map((d) => {
      const open = state.treeOpen.has(d.path);
      const hasToggle = true;
      const icon = open && state.treeDirs[d.path] && state.treeDirs[d.path].length ? 'folder-open' : 'folder';
      return treeRowHtml({
        label: d.name, path: d.path, depth: depth + 1, icon, hasToggle,
        emptyHint: open && state.treeDirs[d.path] !== undefined ? renderTreeChildren(d.path, depth + 1) : '',
      });
    }).join('');
  }

  function renderTree() {
    const tree = $('tree');
    const rootDirs = state.treeDirs['/'];
    if (rootDirs === undefined) {
      tree.innerHTML = `<div class="tree-skel sk"></div><div class="tree-skel sk" style="width:70%"></div><div class="tree-skel sk" style="width:82%"></div>`;
      return;
    }
    const rootOpen = state.treeOpen.has('/');
    tree.innerHTML = treeRowHtml({
      label: 'Home', path: '/', depth: 0, icon: 'home', hasToggle: false,
      emptyHint: rootOpen ? renderTreeChildren('/', 0) : '',
    });
  }

  /* ── media modal ───────────────────────────────────────────────────── */
  const modal = {
    entry: null,
    lastFocus: null,
    isOpen: false,
  };

  function stageErrorHtml(message) {
    const e = modal.entry;
    return `<div class="stage-error">${ic('alert')}
      <div><b>Couldn't play this file</b><br>${esc(message || 'Your browser may not support this format. Download it and open it in a desktop player instead.')}</div>
      <a class="btn btn-sm btn-accent" href="${esc(downloadUrl(e.path))}" download>${ic('download')}<span>Download file</span></a>
    </div>`;
  }

  function openMediaModal(entry) {
    modal.entry = entry;
    modal.lastFocus = document.activeElement;
    modal.isOpen = true;

    const panel = modal.querySelectorPanel || document.querySelector('#mediaModal .modal-panel');
    modal.querySelectorPanel = panel;
    panel.classList.remove('mode-video', 'mode-image', 'mode-audio');
    panel.classList.add('mode-' + entry.kind);

    const tile = $('mediaKindTile');
    tile.className = 'kind-tile k-' + entry.kind;
    tile.innerHTML = ic(KIND_ICON[entry.kind] || 'file');
    $('mediaTitle').textContent = entry.name;
    $('mediaTitle').title = entry.name;
    $('mediaMeta').textContent = `${KIND_LABEL[entry.kind] || 'File'} · ${formatSize(entry.size)} · ${formatDate(entry.mtime, true)}`;
    const dl = $('mediaDownload');
    dl.href = downloadUrl(entry.path);
    dl.setAttribute('download', entry.name);

    const stage = $('mediaStage');
    stage.innerHTML = '';
    const loader = document.createElement('div');
    loader.className = 'stage-loader';
    loader.innerHTML = '<span class="spinner"></span>';

    if (entry.kind === 'video') {
      const video = document.createElement('video');
      video.className = 'media-el';
      video.controls = true;
      video.autoplay = true;
      video.playsInline = true;
      video.preload = 'metadata';
      video.setAttribute('playsinline', '');
      const hide = () => { loader.hidden = true; };
      video.addEventListener('loadeddata', hide, { once: true });
      video.addEventListener('canplay', hide, { once: true });
      video.addEventListener('error', () => {
        if (!modal.isOpen || modal.entry !== entry) return;
        stage.innerHTML = stageErrorHtml('The video could not be streamed. Check that the file still exists, or download it instead.');
      });
      video.src = fileUrl(entry.path);
      stage.appendChild(video);
      stage.appendChild(loader);
      const p = video.play();
      if (p && p.catch) p.catch(() => {});
      setTimeout(() => { loader.hidden = true; }, 3500);
    } else if (entry.kind === 'audio') {
      stage.innerHTML = `<div class="audio-art">${ic('music')}</div>
        <div class="audio-name">${esc(entry.name)}</div>
        <audio class="media-el" controls autoplay preload="metadata"></audio>
        <div class="audio-hint">Streaming from your local library</div>`;
      const audio = stage.querySelector('audio');
      audio.src = fileUrl(entry.path);
      audio.addEventListener('error', () => {
        if (!modal.isOpen || modal.entry !== entry) return;
        stage.innerHTML = stageErrorHtml('This audio format may not be supported by your browser.');
      });
      const p = audio.play();
      if (p && p.catch) p.catch(() => {});
    } else if (entry.kind === 'image') {
      const img = new Image();
      img.className = 'media-el';
      img.alt = entry.name;
      img.addEventListener('load', () => loader.remove(), { once: true });
      img.addEventListener('error', () => {
        if (!modal.isOpen || modal.entry !== entry) return;
        stage.innerHTML = stageErrorHtml('The image could not be loaded.');
      });
      img.src = fileUrl(entry.path);
      stage.appendChild(img);
      stage.appendChild(loader);
    }

    $('mediaModal').hidden = false;
    document.body.classList.add('modal-open');
    const closeBtn = document.querySelector('#mediaModal [data-close="1"].icon-btn');
    if (closeBtn) closeBtn.focus();
  }

  function closeModal() {
    if (!modal.isOpen) return;
    modal.isOpen = false;
    const stage = $('mediaStage');
    stage.querySelectorAll('video, audio').forEach((m) => {
      try { m.pause(); m.removeAttribute('src'); m.load(); } catch { /* ignore */ }
    });
    stage.innerHTML = '';
    $('mediaModal').hidden = true;
    document.body.classList.remove('modal-open');
    const prev = modal.lastFocus;
    modal.entry = null;
    if (prev && typeof prev.focus === 'function') {
      try { prev.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
  }

  /* ── entry primary actions ─────────────────────────────────────────── */
  function openEntry(entry) {
    if (entry.isDir) { loadDir(entry.path, { push: true }); return; }
    if (entry.kind === 'video' || entry.kind === 'audio' || entry.kind === 'image') {
      openMediaModal(entry);
    } else {
      downloadEntries([entry]);
    }
  }

  /* ── sidebar open/close (mobile) ───────────────────────────────────── */
  function openSidebar() {
    $('sidebar').classList.add('open');
    $('scrim').hidden = false;
  }
  function closeSidebar() {
    $('sidebar').classList.remove('open');
    $('scrim').hidden = true;
  }

  /* ── top-level render ──────────────────────────────────────────────── */
  function render() {
    renderHeader();
    renderBreadcrumbs();
    renderChips();
    renderSearchBanner();
    renderListing();
    renderSelection();
    renderTree();
    renderStorage();
    updateTitle();
  }

  /* ── events ────────────────────────────────────────────────────────── */
  function bindEvents() {
    // theme
    $('themeBtn').addEventListener('click', () => {
      applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    });

    // sidebar
    $('menuBtn').addEventListener('click', openSidebar);
    $('scrim').addEventListener('click', closeSidebar);

    // search
    const input = $('searchInput');
    input.addEventListener('input', onSearchInput);
    input.addEventListener('focus', () => $('searchWrap').classList.add('has-value'));
    input.addEventListener('blur', () => { if (!input.value) $('searchWrap').classList.remove('has-value'); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (input.value) { input.value = ''; onSearchInput(); }
        input.blur();
      }
    });
    $('searchClear').addEventListener('click', () => {
      $('searchInput').value = '';
      clearSearch();
      $('searchInput').focus();
    });

    // folder toolbar
    $('sortSelect').addEventListener('change', (e) => setSort(e.target.value));
    $('sortDirBtn').addEventListener('click', () => {
      setSort(state.sortKey, state.sortDir === 'asc' ? 'desc' : 'asc');
    });
    document.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => setView(btn.dataset.view));
    });

    // chips
    $('chips').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip[data-filter]');
      if (chip) setFilter(chip.dataset.filter);
    });

    // selection bar
    $('selectAllBtn').addEventListener('click', toggleSelectAll);
    $('clearSelectionBtn').addEventListener('click', () => {
      state.selected.clear();
      syncSelectionUI();
    });
    $('downloadSelectedBtn').addEventListener('click', () => downloadEntries(selectedVisibleEntries()));

    // listing clicks
    $('listing').addEventListener('click', (e) => {
      if (e.target.closest('input.cbx, a[href], label')) return;
      const entryEl = e.target.closest('[data-entry-path]');
      if (!entryEl) return;
      const path = entryEl.getAttribute('data-entry-path');
      const entry = visibleEntries().find((x) => x.path === path) || sourceEntries().find((x) => x.path === path);
      if (!entry) return;
      const actionEl = e.target.closest('[data-action]');
      if (!actionEl) return;
      const action = actionEl.dataset.action;
      if (action === 'download') downloadEntries([entry]);
      else if (action === 'open') loadDir(entry.path, { push: true });
      else if (action === 'play' || action === 'primary') openEntry(entry);
    });

    // keyboard on fake card buttons
    $('listing').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const preview = e.target.closest('.card-preview[data-action]');
      if (!preview) return;
      e.preventDefault();
      const entryEl = preview.closest('[data-entry-path]');
      if (!entryEl) return;
      const entry = visibleEntries().find((x) => x.path === entryEl.getAttribute('data-entry-path'));
      if (entry) openEntry(entry);
    });

    // checkboxes
    $('listing').addEventListener('change', (e) => {
      const t = e.target;
      if (t.id === 'selectAllCbx') { toggleSelectAll(); return; }
      if (t.matches && t.matches('input.cbx[data-check]')) {
        const entryEl = t.closest('[data-entry-path]');
        if (entryEl) toggleSelect(entryEl.getAttribute('data-entry-path'), t.checked);
      }
    });

    // tree toggles
    $('tree').addEventListener('click', (e) => {
      const toggle = e.target.closest('[data-tree-toggle]');
      if (!toggle) return;
      e.preventDefault();
      e.stopPropagation();
      toggleTree(toggle.getAttribute('data-tree-toggle'));
    });

    // global delegated actions
    document.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-nav]');
      if (nav) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        const p = nav.getAttribute('data-nav') || '/';
        if (p === state.path && !searchActive()) { closeSidebar(); return; }
        loadDir(p, { push: true });
        return;
      }
      const clearBtn = e.target.closest('[data-clear-search]');
      if (clearBtn) {
        $('searchInput').value = '';
        clearSearch();
        return;
      }
      const allBtn = e.target.closest('[data-filter-all]');
      if (allBtn) { setFilter('all'); return; }
      const retry = e.target.closest('[data-retry]');
      if (retry) {
        if (searchActive()) {
          const seq = ++searchSeq.n;
          state.searching = true;
          setSpinner(true);
          runSearch(state.query, seq);
        } else {
          loadDir(state.path, { push: false });
        }
      }
    });

    // modal
    $('mediaModal').addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) closeModal();
    });

    // details/sort
    $('listing').addEventListener('click', (e) => {
      const sortBtn = e.target.closest('[data-sort]');
      if (!sortBtn) return;
      const key = sortBtn.dataset.sort;
      if (key === state.sortKey) setSort(key, state.sortDir === 'asc' ? 'desc' : 'asc');
      else setSort(key, 'asc');
    });

    // history
    window.addEventListener('popstate', () => {
      const p = new URLSearchParams(location.search).get('path') || '/';
      loadDir(p, { push: false });
    });

    // keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (modal.isOpen) { closeModal(); return; }
        if ($('sidebar').classList.contains('open')) { closeSidebar(); return; }
      }
      const tag = (e.target && e.target.tagName) || '';
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable);
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        $('searchInput').focus();
        $('searchInput').select();
      }
    });
  }

  /* ── boot ──────────────────────────────────────────────────────────── */
  function init() {
    const storedTheme = localStorage.getItem('folderflow.theme');
    const prefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
    applyTheme(storedTheme || (prefersLight ? 'light' : 'dark'), false);

    const storedView = localStorage.getItem('folderflow.view');
    state.view = storedView === 'grid' ? 'grid' : 'list';
    const storedKey = localStorage.getItem('folderflow.sortKey');
    state.sortKey = ['name', 'size', 'mtime', 'kind'].includes(storedKey) ? storedKey : 'name';
    state.sortDir = localStorage.getItem('folderflow.sortDir') === 'desc' ? 'desc' : 'asc';

    bindEvents();
    syncControls();
    renderTree();
    loadInfo();
    const initial = new URLSearchParams(location.search).get('path') || '/';
    loadDir(initial, { push: false });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
