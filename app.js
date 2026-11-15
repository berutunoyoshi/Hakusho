/* 白書ノート — 令和8年版 国土交通白書 読書アプリ（オフライン動作・依存ライブラリなし） */
(function () {
  'use strict';
  const D = window.HAKUSHO, CH = D.chapters;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const view = $('#view'), rail = $('#rail');
  const CPM = 500; // 1分あたりの読書文字数（目安）

  /* ---------- 保存（端末内） ---------- */
  const KEY = 'hakusho-r8:v2';
  let S = { read: {}, pos: null, secpos: {}, marks: [], neta: [], known: {}, weak: {}, fs: 17, skim: false, nums: false, kw: true, rate: 1.2 };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s) S = Object.assign(S, s);
    else { const o = JSON.parse(localStorage.getItem('hakusho-r8:v1') || 'null'); if (o) { S.read = o.read || {}; S.known = o.known || {}; S.weak = o.weak || {}; } }
  } catch (e) { }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } };
  const applyPrefs = () => {
    document.documentElement.style.setProperty('--fs', S.fs + 'px');
    document.body.classList.toggle('skim', S.skim);
    document.body.classList.toggle('nums', S.nums);
    document.body.classList.toggle('kwoff', !S.kw);
  };
  applyPrefs();

  /* ---------- データ前処理 ---------- */
  const short = id => id === 'intro' ? '序' : id.replace(/^p1c/, 'Ⅰ-').replace(/^p2c/, 'Ⅱ-');
  const chById = id => CH.find(c => c.id === id);
  const secKey = (cid, si) => cid + ':' + si;
  CH.forEach(ch => ch.sections.forEach(sec => {
    sec.paras = []; let n = 0;
    sec.blocks.forEach(b => { if (b[0] === 'p' || b[0] === 'cp') { b.pi = n++; sec.paras.push(b[1]); } });
    sec.chars = sec.blocks.reduce((a, b) => a + b[1].length, 0);
    sec.min = Math.max(1, Math.round(sec.chars / CPM));
  }));
  const TERMS = [];
  CH.forEach(ch => ch.terms.forEach(t => TERMS.push(Object.assign({ ch: ch.id, chLabel: ch.label }, t))));
  const byKey = new Map();
  TERMS.forEach(t => [t.t].concat(t.a || []).forEach(k => { if (!byKey.has(k)) byKey.set(k, t); }));
  const keys = [...byKey.keys()].sort((a, b) => b.length - a.length);
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const NUM = '(?:約|最大|最小|過去最高の)?[0-9０-９][0-9０-９,，.．]*(?:％|%|兆円|億円|万円|千円|円|万人|億人|千人|人|万件|件|万km|km|倍|割|か所|箇所|社|団体|水系|港|地域|事業者|万戸|戸|万トン|トン|万台|台|機関|計画|両|隻|便)';
  const TOKEN = new RegExp('(' + keys.map(reEsc).join('|') + ')|注(\\d{1,3})|(' + NUM + ')', 'g');
  const noteNo = s => { const m = s.match(/^注\s*(\d+)/); return m ? m[1] : null; };

  /* ---------- 本文の描画 ---------- */
  function rich(text, notes) {
    let html = '', last = 0;
    text.replace(TOKEN, (m, kw, n, num, idx) => {
      html += esc(text.slice(last, idx));
      if (kw) { const t = byKey.get(kw); html += `<mark class="kw" data-term="${esc(t.t)}">${esc(kw)}</mark>`; }
      else if (n) html += notes && notes.some(x => noteNo(x) === n) ? `<sup class="note" data-note="${n}" tabindex="0">注${n}</sup>` : esc(m);
      else html += `<span class="num">${esc(num)}</span>`;
      last = idx + m.length; return m;
    });
    return html + esc(text.slice(last));
  }
  function para(text, pi, sec, cid, si) {
    const m = text.match(/^[\s\S]*?。/);
    const lead = m ? m[0] : text, rest = text.slice(lead.length);
    const neta = S.neta.some(x => x.cid === cid && x.si === si && x.pi === pi);
    const rib = S.marks.filter(x => x.cid === cid && x.si === si && x.pi === pi)
      .map(x => `<span class="ribbon" data-mark="${x.id}" style="top:${(x.r * 100).toFixed(1)}%" title="しおり"></span>`).join('');
    return `<p class="body${neta ? ' has-neta' : ''}" data-pi="${pi}" id="p-${pi}"><span class="lead">${rich(lead, sec.notes)}</span>${rest ? `<span class="rest">${rich(rest, sec.notes)}</span><button class="more" data-more tabindex="-1">…続き</button>` : ''}${rib}</p>`;
  }
  function renderBlocks(sec, cid, si) {
    const out = []; let inCol = false, h = 0;
    const close = () => { if (inCol) { out.push('</aside>'); inCol = false; } };
    const open = () => { if (!inCol) { out.push('<aside class="column">'); inCol = true; } };
    sec.blocks.forEach(b => {
      const [type, text] = b;
      if (type === 'h2') { close(); out.push(`<h3 class="h2" id="h-${h++}">${esc(text)}</h3>`); }
      else if (type === 'h3') { close(); out.push(`<h4 class="h3" id="h-${h++}">${esc(text)}</h4>`); }
      else if (type === 'h4') { close(); out.push(`<h5 class="h4">${esc(text)}</h5>`); }
      else if (type === 'p') { close(); out.push(para(text, b.pi, sec, cid, si)); }
      else if (type === 'fig') { const m = text.match(/^(図表\S+)\s*(.*)$/); out.push(`<div class="fig"><b>${esc(m ? m[1] : '図表')}</b>${esc(m ? m[2] : text)}${b[2] ? `（原本p.${b[2]}）` : ''}</div>`); }
      else if (type === 'ctitle') { close(); out.push(`<aside class="column"><h4 class="ctitle">${esc(text)}</h4>`); inCol = true; }
      else if (type === 'ch') { open(); out.push(`<h5 class="ch">${esc(text)}</h5>`); }
      else if (type === 'cp') { open(); out.push(para(text, b.pi, sec, cid, si)); }
    });
    close(); return out.join('');
  }

  /* ---------- 左の章タブ ---------- */
  function renderRail(cid, si) {
    const total = CH.reduce((n, c) => n + c.sections.length, 0);
    const done = CH.reduce((n, c) => n + (S.read[c.id] || []).length, 0);
    const parts = [['序', ''], ['Ⅰ', '第Ⅰ部 経済成長を牽引するハード・ソフトのインフラ'], ['Ⅱ', '第Ⅱ部 国土交通行政の動向']];
    rail.innerHTML = `<div class="rail-stat">読了 <b>${done}</b> / ${total} 節</div>` + parts.map(([p, label]) =>
      (label ? `<div class="rpart">${label}</div>` : '') + CH.filter(c => c.part === p).map(ch => {
        const r = (S.read[ch.id] || []).length, pct = r / ch.sections.length;
        const cur = ch.id === cid;
        return `<a class="rtab" href="#/read/${ch.id}/${cur ? si : lastSec(ch.id)}" ${cur ? 'aria-current="true"' : ''} title="${esc(ch.label + ' ' + ch.title)}">
          <span class="rno">${short(ch.id)}</span><span class="rtitle">${esc(ch.title)}</span>
          <span class="rbar"><i style="width:${Math.round(pct * 100)}%"></i></span><span class="rdot ${pct >= 1 ? 'full' : pct > 0 ? 'half' : ''}"></span></a>
          ${cur ? `<ol class="rsecs">${ch.sections.map((s, i) => `<li><a href="#/read/${ch.id}/${i}" ${i === si ? 'aria-current="true"' : ''}>
            <span class="ck">${(S.read[ch.id] || []).includes(i) ? '✓' : ''}</span><span>${esc(s.title)}</span><span class="min">${s.min}分</span></a>${i === si ? subHeads(s) : ''}</li>`).join('')}</ol>` : ''}`;
      }).join('')).join('');
    const cur = $('.rtab[aria-current="true"]', rail);
    if (cur) { const r = cur.getBoundingClientRect(), rr = rail.getBoundingClientRect(); if (r.top < rr.top || r.bottom > rr.bottom) rail.scrollTop += r.top - rr.top - 60; }
  }
  function subHeads(sec) {
    let h = 0; const out = [];
    sec.blocks.forEach(b => { if (b[0] === 'h2') out.push(`<a class="rsub" href="#" data-jump="h-${h}">${esc(b[1])}</a>`); if (b[0] === 'h2' || b[0] === 'h3') h++; });
    return out.join('');
  }
  const lastSec = cid => { const k = Object.keys(S.secpos).filter(k => k.startsWith(cid + ':')).sort((a, b) => S.secpos[b].t - S.secpos[a].t)[0]; return k ? +k.split(':')[1] : 0; };

  /* ---------- ルーティング ---------- */
  const go = h => { location.hash = h; };
  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    const [name, a, b, c, d] = h.split('/').map(decodeURIComponent);
    $$('.tabs a').forEach(x => x.removeAttribute('aria-current'));
    const tab = !name || name === 'read' ? 'read' : name === 'quiz' ? 'terms' : name;
    const cur = $(`.tabs a[data-tab="${tab}"]`); if (cur) cur.setAttribute('aria-current', 'page');
    closeSheet(); hideAct();
    if (SP.on && !SP.cont) spStop();
    document.body.classList.toggle('reading', tab === 'read');
    if (name === 'read') return renderReader(a, +b || 0, c != null && c !== '' ? +c : null, d != null ? +d / 1000 : null);
    if (name === 'notes') return renderNotes(a);
    if (name === 'terms') return renderTerms(a);
    if (name === 'quiz') return renderQuiz(a);
    if (name === 'search') return renderSearch(a);
    const p = S.pos && chById(S.pos.cid) ? S.pos : { cid: 'intro', si: 0 };
    history.replaceState(null, '', `#/read/${p.cid}/${p.si}`);
    route();
  }
  window.addEventListener('hashchange', route);

  /* ---------- 読書ビュー ---------- */
  let R = null; // 現在の読書状態
  function renderReader(cid, si, pi, r) {
    const ch = chById(cid); if (!ch) return go('#/');
    si = Math.max(0, Math.min(si, ch.sections.length - 1));
    const sec = ch.sections[si], key = secKey(cid, si);
    const idx = CH.indexOf(ch);
    const prev = si > 0 ? `#/read/${cid}/${si - 1}` : idx > 0 ? `#/read/${CH[idx - 1].id}/${CH[idx - 1].sections.length - 1}` : '';
    const next = si < ch.sections.length - 1 ? `#/read/${cid}/${si + 1}` : CH[idx + 1] ? `#/read/${CH[idx + 1].id}/0` : '';
    const done = (S.read[cid] || []).includes(si);
    const heads = sec.blocks.filter(b => b[0] === 'h2' || b[0] === 'h3');
    view.innerHTML = `
      <div class="reader-bar">
        <div class="rb-row">
          <select id="secsel" aria-label="節を選ぶ">${ch.sections.map((s, i) => `<option value="${i}"${i === si ? ' selected' : ''}>${(S.read[cid] || []).includes(i) ? '✓ ' : ''}${esc(s.title)}（${s.min}分）</option>`).join('')}</select>
          <button class="btn ${S.skim ? 'on' : 'ghost'}" id="bskim" aria-pressed="${S.skim}" title="各段落の冒頭1文だけを表示">要点</button>
          ${'speechSynthesis' in window ? `<button class="btn ${SP.on ? 'on' : 'ghost'}" id="bspeak" aria-pressed="${SP.on}">${SP.on ? '停止' : '読上'}</button>` : ''}
          <button class="btn ghost" id="bopt" aria-label="表示設定">表示</button>
        </div>
        <div class="prog"><span class="bar"><i id="pbar"></i></span><span class="lbl" id="plbl"></span></div>
      </div>
      <article class="article" id="art">
        <p class="crumb">${esc(ch.label)}　${esc(ch.title)}</p>
        <h2 class="sec-title">${esc(sec.title)}</h2>
        <p class="sec-meta">原本 p.${sec.page}〜　約${sec.min}分　${heads.length ? `<button class="linkish" id="bol">見出し一覧</button>` : ''}</p>
        ${si === 0 && ch.summary.length ? `<section class="summary"><h3>この章の要点</h3><ul>${ch.summary.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''}
        ${!S.hintDone ? `<p class="hint-box">段落をタップすると「しおりを挟む」「ネタ帳に追加」「ここから読み上げ」ができます。読んだ位置は自動で記録されます。<button class="linkish" id="hintok">閉じる</button></p>` : ''}
        ${renderBlocks(sec, cid, si)}
        ${sec.notes.length ? `<details class="notes"><summary>注（${sec.notes.length}件）</summary><ol>${sec.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ol></details>` : ''}
        <div class="sec-end" id="secend">
          ${prev ? `<a class="btn ghost" href="${prev}">‹ 前の節</a>` : '<span></span>'}
          <button class="btn ${done ? 'done' : 'ghost'}" id="markread">${done ? '✓ 読了' : '読了にする'}</button>
          ${next ? `<a class="btn primary" href="${next}">次の節 ›</a>` : '<span></span>'}
        </div>
      </article>`;
    R = { cid, si, sec, ch, next, paras: $$('#art p.body'), user: false };
    renderRail(cid, si);
    $('#secsel').onchange = e => go(`#/read/${cid}/${e.target.value}`);
    $('#bskim').onclick = () => { const anchor = currentPara(); S.skim = !S.skim; save(); applyPrefs(); $('#bskim').classList.toggle('on', S.skim); $('#bskim').classList.toggle('ghost', !S.skim); $('#bskim').setAttribute('aria-pressed', S.skim); if (anchor) scrollToPara(anchor.pi, 0); toast(S.skim ? '要点読み：各段落の冒頭1文を表示' : '全文表示に戻しました'); };
    if ($('#bspeak')) $('#bspeak').onclick = () => SP.on ? spStop() : spStart(currentPara() ? currentPara().pi : null);
    $('#bopt').onclick = openOptions;
    if ($('#bol')) $('#bol').onclick = () => openSheet(`<h2 id="sheet-title">見出し一覧</h2><ul class="items">${heads.map((b, i) => `<li><a class="where" href="#" data-jump="h-${i}" style="${b[0] === 'h3' ? 'padding-left:1em;font-weight:400' : ''}">${esc(b[1])}</a></li>`).join('')}</ul>`);
    if ($('#hintok')) $('#hintok').onclick = () => { S.hintDone = true; save(); $('.hint-box').remove(); };
    $('#markread').onclick = () => { setRead(cid, si, !(S.read[cid] || []).includes(si)); renderReader(cid, si, currentPara() ? currentPara().pi : 0); };

    // 位置の復元
    requestAnimationFrame(() => {
      if (pi != null && R.paras[pi]) { scrollToPara(pi, r != null ? r : 0, true); }
      else if (S.secpos[key]) scrollToPara(S.secpos[key].pi, S.secpos[key].r);
      else window.scrollTo(0, 0);
      onScroll();
      if (SP.cont) { SP.cont = false; spStart(null); }
    });
  }
  const lineY = () => (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hh')) || 58) + ($('.reader-bar') ? $('.reader-bar').offsetHeight : 0) + 24;
  function scrollToPara(pi, r, flash) {
    const el = R && R.paras[pi]; if (!el) return;
    const rect = el.getBoundingClientRect();
    window.scrollTo(0, window.scrollY + rect.top + rect.height * (r || 0) - lineY());
    if (flash) { el.classList.remove('flash-target'); void el.offsetWidth; el.classList.add('flash-target'); }
  }
  function currentPara() {
    if (!R) return null;
    const y = lineY(); let best = null;
    for (const el of R.paras) {
      const rc = el.getBoundingClientRect();
      if (rc.height === 0) continue;
      if (rc.top <= y) best = { el, rc }; else break;
    }
    if (!best) { const el = R.paras.find(e => e.getBoundingClientRect().height); return el ? { pi: +el.dataset.pi, r: 0 } : null; }
    return { pi: +best.el.dataset.pi, r: Math.max(0, Math.min(1, (y - best.rc.top) / best.rc.height)) };
  }
  let saveT = 0, ticking = false;
  function onScroll() {
    if (!R || !document.body.classList.contains('reading')) return;
    const art = $('#art'); if (!art) return;
    const top = art.getBoundingClientRect().top + window.scrollY;
    const prog = Math.max(0, Math.min(1, (window.scrollY + innerHeight - top) / art.offsetHeight));
    const cp = currentPara();
    let left = 0;
    if (cp) { R.sec.paras.forEach((t, i) => { if (i > cp.pi) left += t.length; else if (i === cp.pi) left += t.length * (1 - cp.r); }); }
    $('#pbar').style.width = (prog * 100).toFixed(1) + '%';
    $('#plbl').textContent = `${Math.round(prog * 100)}%・残り約${Math.max(0, Math.ceil(left / CPM))}分`;
    if (cp && R.user) {
      clearTimeout(saveT);
      saveT = setTimeout(() => savePos(cp.pi, cp.r), 400);
    }
    if (R.user && prog > 0.985 && !(S.read[R.cid] || []).includes(R.si)) {
      setRead(R.cid, R.si, true); toast('この節を読了として記録しました');
      const b = $('#markread'); if (b) { b.textContent = '✓ 読了'; b.className = 'btn done'; }
      renderRail(R.cid, R.si);
    }
  }
  function savePos(pi, r) {
    if (!R) return;
    S.secpos[secKey(R.cid, R.si)] = { pi, r: +r.toFixed(3), t: Date.now() };
    S.pos = { cid: R.cid, si: R.si, pi, r: +r.toFixed(3), t: Date.now() };
    save();
  }
  function setRead(cid, si, v) {
    const arr = S.read[cid] = S.read[cid] || [];
    const i = arr.indexOf(si);
    if (v && i < 0) arr.push(si); if (!v && i >= 0) arr.splice(i, 1);
    save();
  }
  window.addEventListener('scroll', () => { if (!act.hidden && Math.abs(window.scrollY - actY) > 60) hideAct(); if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; onScroll(); }); } }, { passive: true });
  ['wheel', 'touchmove', 'keydown'].forEach(ev => window.addEventListener(ev, () => { if (R) R.user = true; }, { passive: true }));

  /* ---------- 段落アクション（しおり・ネタ帳・読み上げ） ---------- */
  const act = $('#act');
  let actCtx = null, actY = 0;
  function showAct(x, y, ctx) {
    actCtx = ctx; actY = window.scrollY;
    const hasMark = S.marks.find(m => m.cid === R.cid && m.si === R.si && m.pi === ctx.pi && Math.abs(m.r - ctx.r) < 0.12);
    act.innerHTML = `${hasMark ? `<button data-a="unmark" data-id="${hasMark.id}">しおりを外す</button>` : '<button data-a="mark">しおりを挟む</button>'}
      <button data-a="neta">${ctx.sel ? '選択部分を' : ''}ネタ帳へ</button>
      ${'speechSynthesis' in window ? '<button data-a="speak">ここから読上</button>' : ''}
      <button data-a="copy">コピー</button>`;
    act.hidden = false;
    const w = act.offsetWidth;
    act.style.left = Math.max(8, Math.min(x - w / 2, document.documentElement.clientWidth - w - 8)) + 'px';
    act.style.top = (y + 14) + 'px';
  }
  function hideAct() { if (!act.hidden) { act.hidden = true; actCtx = null; } }
  act.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !actCtx) return;
    const c = actCtx; hideAct();
    const text = c.sel || R.sec.paras[c.pi];
    if (b.dataset.a === 'mark') {
      S.marks.unshift({ id: Date.now().toString(36), cid: R.cid, si: R.si, pi: c.pi, r: +c.r.toFixed(3), snip: snipAt(R.sec.paras[c.pi], c.r), t: Date.now() });
      save(); refreshPara(c.pi); toast('しおりを挟みました');
    } else if (b.dataset.a === 'unmark') {
      S.marks = S.marks.filter(m => m.id !== b.dataset.id); save(); refreshPara(c.pi); toast('しおりを外しました');
    } else if (b.dataset.a === 'neta') openNetaEditor({ cid: R.cid, si: R.si, pi: c.pi, text });
    else if (b.dataset.a === 'speak') spStart(c.pi);
    else if (b.dataset.a === 'copy') copyText(`${text}\n（${srcLabel(R.cid, R.si)}）`);
  });
  const snipAt = (t, r) => { const i = Math.floor(t.length * r); return t.slice(Math.max(0, i - 15), i + 45); };
  function refreshPara(pi) {
    const el = R.paras[pi]; if (!el) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = para(R.sec.paras[pi], pi, R.sec, R.cid, R.si);
    const nu = tmp.firstChild; if (el.classList.contains('open')) nu.classList.add('open');
    el.replaceWith(nu); R.paras[pi] = nu;
  }
  const srcLabel = (cid, si) => { const ch = chById(cid), s = ch.sections[si]; return `${ch.label} ${s.title} 原本p.${s.page}〜`; };

  document.addEventListener('click', e => {
    if (e.target.closest('#act')) return;
    const kw = e.target.closest('mark.kw');
    if (kw && S.kw) { e.preventDefault(); hideAct(); return showTerm(kw.dataset.term); }
    const nt = e.target.closest('[data-note]'); if (nt) { hideAct(); return showNote(nt.dataset.note); }
    const mo = e.target.closest('[data-more]'); if (mo) { mo.closest('p').classList.add('open'); return; }
    const jp = e.target.closest('[data-jump]');
    if (jp) { e.preventDefault(); closeSheet(); const t = document.getElementById(jp.dataset.jump); if (t) window.scrollTo(0, window.scrollY + t.getBoundingClientRect().top - lineY() + 10); if (R) R.user = true; return; }
    const rib = e.target.closest('.ribbon');
    const p = e.target.closest('#art p.body');
    if (p && R) {
      const sel = String(window.getSelection() || '').trim();
      const rc = p.getBoundingClientRect();
      const r = rib ? (S.marks.find(m => m.id === rib.dataset.mark) || {}).r || 0 : Math.max(0, Math.min(1, (e.clientY - rc.top) / rc.height));
      if (act.hidden || sel) return showAct(e.pageX, e.pageY, { pi: +p.dataset.pi, r, sel: sel && p.contains(window.getSelection().anchorNode) ? sel : '' });
    }
    hideAct();
  });
  // スマホの長押し選択にも対応
  let selT, lastSel = '';
  document.addEventListener('selectionchange', () => {
    clearTimeout(selT);
    selT = setTimeout(() => {
      const s = window.getSelection(); if (!s || s.isCollapsed || !R || !sheet.hidden) return;
      const txt = String(s).trim(); if (txt.length < 4 || txt === lastSel) return;
      lastSel = txt;
      const node = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);
      const p = node && node.closest && node.closest('#art p.body'); if (!p) return;
      const rc = s.getRangeAt(0).getBoundingClientRect(), prc = p.getBoundingClientRect();
      showAct(rc.left + rc.width / 2 + window.scrollX, rc.bottom + window.scrollY, { pi: +p.dataset.pi, r: Math.max(0, Math.min(1, (rc.top - prc.top) / prc.height)), sel: txt });
    }, 500);
  });

  /* ---------- 読み上げ ---------- */
  const SP = { on: false, tok: 0, nodes: [], i: 0, cont: false };
  let VOICE = null;
  const pickVoice = () => { if (!('speechSynthesis' in window)) return; const vs = speechSynthesis.getVoices().filter(v => /^ja/i.test(v.lang)); VOICE = vs.find(v => /Kyoko|Otoya|Google|Nanami|Haruka/i.test(v.name)) || vs[0] || null; };
  if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  function spStart(pi) {
    if (!('speechSynthesis' in window)) return toast('この端末は読み上げに対応していません');
    spStop(true);
    SP.on = true; const tok = ++SP.tok;
    SP.nodes = $$('#art h3.h2, #art h4.h3, #art h5.h4, #art .ctitle, #art p.body');
    SP.i = 0;
    if (pi != null) { const k = SP.nodes.findIndex(n => n.dataset.pi == pi); if (k >= 0) SP.i = k; }
    spBtn(); spNext(tok);
  }
  function spNext(tok) {
    if (tok !== SP.tok || !SP.on) return;
    $$('.speaking').forEach(e => e.classList.remove('speaking'));
    if (SP.i >= SP.nodes.length) {
      if (R && R.next) { SP.cont = true; go(R.next); } else spStop();
      return;
    }
    const node = SP.nodes[SP.i];
    node.classList.add('speaking');
    if (node.classList.contains('body')) node.classList.add('open');
    const rc = node.getBoundingClientRect();
    if (rc.top < lineY() || rc.bottom > innerHeight - 80) window.scrollTo({ top: window.scrollY + rc.top - lineY(), behavior: 'smooth' });
    if (node.dataset.pi != null) savePos(+node.dataset.pi, 0);
    const raw = node.dataset.pi != null ? R.sec.paras[+node.dataset.pi] : node.textContent;
    const sents = raw.replace(/注\d+/g, '').split(/(?<=[。！？])/).map(s => s.trim()).filter(Boolean);
    let j = 0;
    const say = () => {
      if (tok !== SP.tok) return;
      if (j >= sents.length) { SP.i++; return spNext(tok); }
      const u = new SpeechSynthesisUtterance(sents[j++]);
      u.lang = 'ja-JP'; if (VOICE) u.voice = VOICE; u.rate = S.rate;
      u.onend = say;
      u.onerror = ev => { if (tok === SP.tok && ev.error !== 'interrupted' && ev.error !== 'canceled') say(); };
      speechSynthesis.speak(u);
    };
    say();
  }
  function spStop(silent) {
    SP.tok++; SP.on = false;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    $$('.speaking').forEach(e => e.classList.remove('speaking'));
    if (!silent) spBtn();
  }
  function spBtn() { const b = $('#bspeak'); if (!b) return; b.textContent = SP.on ? '停止' : '読上'; b.className = 'btn ' + (SP.on ? 'on' : 'ghost'); b.setAttribute('aria-pressed', SP.on); }

  /* ---------- 表示設定 ---------- */
  function openOptions() {
    openSheet(`<h2 id="sheet-title">表示設定</h2>
      <div class="opt-row"><span>要点読み<small>各段落の冒頭1文だけを表示。「…続き」で全文。白書は段落の冒頭に結論が来るため、短時間で全体像をつかめます。</small></span><input type="checkbox" class="switch" id="o-skim" ${S.skim ? 'checked' : ''}></div>
      <div class="opt-row"><span>数値を強調<small>％・兆円・万人などの数値を色付け。論文で使えるデータを拾うときに。</small></span><input type="checkbox" class="switch" id="o-nums" ${S.nums ? 'checked' : ''}></div>
      <div class="opt-row"><span>重要語句の下線<small>タップで解説を表示します。</small></span><input type="checkbox" class="switch" id="o-kw" ${S.kw ? 'checked' : ''}></div>
      <div class="opt-row"><span>文字サイズ</span><span class="row"><button class="btn ghost" id="o-fm">A-</button><b id="o-fs">${S.fs}</b><button class="btn ghost" id="o-fp">A+</button></span></div>
      ${'speechSynthesis' in window ? `<div class="opt-row"><span>読み上げ速度</span><select id="o-rate">${[0.9, 1, 1.2, 1.4, 1.6, 1.8, 2].map(v => `<option value="${v}"${v === S.rate ? ' selected' : ''}>${v}倍</option>`).join('')}</select></div>` : ''}`);
    const keep = currentPara();
    const re = () => { applyPrefs(); save(); if (keep) scrollToPara(keep.pi, keep.r); };
    $('#o-skim').onchange = e => { S.skim = e.target.checked; re(); const b = $('#bskim'); if (b) { b.className = 'btn ' + (S.skim ? 'on' : 'ghost'); } };
    $('#o-nums').onchange = e => { S.nums = e.target.checked; re(); };
    $('#o-kw').onchange = e => { S.kw = e.target.checked; re(); };
    $('#o-fm').onclick = () => { S.fs = Math.max(14, S.fs - 1); $('#o-fs').textContent = S.fs; re(); };
    $('#o-fp').onclick = () => { S.fs = Math.min(24, S.fs + 1); $('#o-fs').textContent = S.fs; re(); };
    if ($('#o-rate')) $('#o-rate').onchange = e => { S.rate = +e.target.value; save(); if (SP.on) { const n = SP.nodes[SP.i]; spStart(n && n.dataset.pi != null ? +n.dataset.pi : null); } };
  }

  /* ---------- シート ---------- */
  const sheet = $('#sheet'), sheetBody = $('#sheet-body');
  let lastFocus = null;
  function openSheet(html) { lastFocus = document.activeElement; sheetBody.innerHTML = html; sheet.hidden = false; const x = $('.sheet-x'); if (x) x.focus(); }
  function closeSheet() { if (!sheet.hidden) { sheet.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true }); } }
  sheet.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeSheet(); hideAct(); } });

  const hl = (text, k) => esc(text).split(esc(k)).join(`<mark class="hit">${esc(k)}</mark>`);
  function excerpts(term) {
    const ks = [term.t].concat(term.a || []), out = [];
    const order = [chById(term.ch)].concat(CH.filter(c => c.id !== term.ch));
    outer: for (const ch of order) for (let si = 0; si < ch.sections.length; si++) {
      const ps = ch.sections[si].paras;
      for (let pi = 0; pi < ps.length; pi++) {
        const k = ks.find(k => ps[pi].includes(k)); if (!k) continue;
        out.push({ cid: ch.id, si, pi, k, text: (ps[pi].split(/(?<=。)/).find(x => x.includes(k)) || ps[pi]).trim(), label: ch.label + '　' + ch.sections[si].title });
        if (out.length >= 3) break outer; break;
      }
    }
    return out;
  }
  function showTerm(name) {
    const t = TERMS.find(x => x.t === name); if (!t) return;
    const ex = excerpts(t);
    openSheet(`<h2 id="sheet-title">${esc(t.t)}</h2><p class="src">${esc(t.chLabel)}</p><p>${esc(t.d)}</p>
      ${ex.length ? `<details><summary class="small muted">本文での使われ方</summary><ul class="excerpts">${ex.map(x => `<li>${hl(x.text, x.k)}<br><a href="#/read/${x.cid}/${x.si}/${x.pi}">${esc(x.label)}</a></li>`).join('')}</ul></details>` : ''}`);
  }
  function showNote(n) {
    if (!R) return;
    const note = R.sec.notes.find(x => noteNo(x) === n);
    if (note) openSheet(`<h2 id="sheet-title">注${esc(n)}</h2><p>${esc(note.replace(/^注\s*\d+\s*/, ''))}</p>`);
  }

  /* ---------- ネタ帳 ---------- */
  const TAGS = ['現状・データ', '課題', '解決策・施策', 'リスク・留意点', 'キーワード', 'その他'];
  function openNetaEditor(item, existing) {
    const cur = existing || { tag: '課題', memo: '' };
    openSheet(`<h2 id="sheet-title">${existing ? 'ネタを編集' : 'ネタ帳に追加'}</h2>
      <p class="src">${esc(srcLabel(item.cid, item.si))}</p>
      <textarea id="n-text" aria-label="抜き書き">${esc(item.text)}</textarea>
      <div class="tags" role="radiogroup" aria-label="分類">${TAGS.map(t => `<label><input type="radio" name="ntag" value="${t}" ${t === cur.tag ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
      <textarea id="n-memo" placeholder="メモ（論文での使い方、自分の経験との関連など）" aria-label="メモ" style="min-height:3.5em">${esc(cur.memo || '')}</textarea>
      <div class="row" style="margin-top:.7rem"><button class="btn primary" id="n-save">保存</button>${existing ? '<button class="btn danger" id="n-del">削除</button>' : ''}</div>`);
    $('#n-save').onclick = () => {
      const rec = { cid: item.cid, si: item.si, pi: item.pi, text: $('#n-text').value.trim(), tag: ($('input[name=ntag]:checked') || {}).value || 'その他', memo: $('#n-memo').value.trim() };
      if (!rec.text) return toast('本文が空です');
      if (existing) Object.assign(existing, rec); else S.neta.unshift(Object.assign({ id: Date.now().toString(36), t: Date.now() }, rec));
      save(); closeSheet(); toast('ネタ帳に保存しました');
      if (R && document.body.classList.contains('reading') && R.cid === item.cid && R.si === item.si) refreshPara(item.pi);
      if (location.hash.startsWith('#/notes')) renderNotes('neta');
    };
    if ($('#n-del')) $('#n-del').onclick = () => { S.neta = S.neta.filter(x => x !== existing); save(); closeSheet(); renderNotes('neta'); };
  }
  function netaText(list) {
    const lines = ['令和8年版 国土交通白書　論文ネタ帳', `出力日：${new Date().toLocaleDateString('ja-JP')}`, ''];
    TAGS.forEach(tag => {
      const xs = list.filter(x => x.tag === tag); if (!xs.length) return;
      lines.push(`【${tag}】`);
      xs.forEach(x => { lines.push(`・${x.text}`); lines.push(`　（${srcLabel(x.cid, x.si)}）`); if (x.memo) lines.push(`　メモ：${x.memo}`); });
      lines.push('');
    });
    return lines.join('\n');
  }

  /* ---------- しおり・ネタ帳ページ ---------- */
  function renderNotes(tab) {
    tab = tab === 'neta' ? 'neta' : 'mark';
    const p = S.pos && chById(S.pos.cid) ? S.pos : null;
    view.innerHTML = `
      <h1 class="page-h">しおり・ネタ帳</h1>
      ${p ? `<a class="resume" href="#/read/${p.cid}/${p.si}/${p.pi}/${Math.round(p.r * 1000)}"><span><small>前回読んでいた位置（自動記録）</small>${esc(srcLabel(p.cid, p.si))}<br><span class="muted small">「${esc(snipAt(chById(p.cid).sections[p.si].paras[p.pi] || '', p.r))}…」</span></span><span class="btn primary">続きを読む</span></a>` : ''}
      <div class="seg" role="group"><button data-t="mark" aria-pressed="${tab === 'mark'}">しおり（${S.marks.length}）</button><button data-t="neta" aria-pressed="${tab === 'neta'}">ネタ帳（${S.neta.length}）</button></div>
      <div id="nbody"></div>`;
    $$('.seg button').forEach(b => b.onclick = () => { history.replaceState(null, '', '#/notes/' + b.dataset.t); renderNotes(b.dataset.t); });
    const body = $('#nbody');
    if (tab === 'mark') {
      body.innerHTML = S.marks.length ? `<ul class="items">${S.marks.map(m => `<li class="item">
          <a class="where" href="#/read/${m.cid}/${m.si}/${m.pi}/${Math.round(m.r * 1000)}">${esc(srcLabel(m.cid, m.si))}</a>
          <p class="txt">…${esc(m.snip)}…</p>
          <div class="row"><a class="btn ghost" href="#/read/${m.cid}/${m.si}/${m.pi}/${Math.round(m.r * 1000)}">この位置を開く</a><button class="linkish" data-del="${m.id}">外す</button><span class="small muted">${new Date(m.t).toLocaleDateString('ja-JP')}</span></div></li>`).join('')}</ul>`
        : '<p class="empty">しおりはまだありません。本文の段落をタップして「しおりを挟む」を選ぶと、その行の位置に挟めます。</p>';
      $$('[data-del]', body).forEach(b => b.onclick = () => { S.marks = S.marks.filter(m => m.id !== b.dataset.del); save(); renderNotes('mark'); });
    } else {
      const counts = TAGS.map(t => [t, S.neta.filter(x => x.tag === t).length]).filter(x => x[1]);
      body.innerHTML = `
        <p class="muted small">本文の段落をタップ（または文を選択）して「ネタ帳へ」で追加。分類ごとに集めた内容は、論文の「現状→課題→解決策→リスク」の骨子づくりにそのまま使えます。</p>
        ${S.neta.length ? `<div class="toolbar"><select id="nf" aria-label="分類で絞り込む"><option value="">すべて（${S.neta.length}）</option>${counts.map(([t, n]) => `<option value="${t}">${t}（${n}）</option>`).join('')}</select>
          <button class="btn" id="nexp">テキストで保存</button><button class="btn ghost" id="ncopy">コピー</button></div>` : ''}
        <ul class="items" id="nlist"></ul>`;
      const draw = () => {
        const f = $('#nf') ? $('#nf').value : '';
        const xs = S.neta.filter(x => !f || x.tag === f);
        $('#nlist').innerHTML = xs.length ? xs.map(x => `<li class="item n">
          <span class="tag">${esc(x.tag)}</span><a class="where" href="#/read/${x.cid}/${x.si}/${x.pi}">${esc(srcLabel(x.cid, x.si))}</a>
          <p class="txt">${esc(x.text)}</p>${x.memo ? `<p class="memo">${esc(x.memo)}</p>` : ''}
          <div class="row"><button class="linkish" data-edit="${x.id}">編集</button><a class="linkish" href="#/read/${x.cid}/${x.si}/${x.pi}">本文を開く</a></div></li>`).join('')
          : '<li class="empty">ネタはまだありません。</li>';
        $$('[data-edit]').forEach(b => b.onclick = () => { const x = S.neta.find(n => n.id === b.dataset.edit); openNetaEditor(x, x); });
      };
      if ($('#nf')) {
        $('#nf').onchange = draw;
        const list = () => S.neta.filter(x => !$('#nf').value || x.tag === $('#nf').value);
        $('#nexp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + netaText(list())], { type: 'text/plain' })); a.download = '白書ネタ帳.txt'; document.body.appendChild(a); a.click(); a.remove(); };
        $('#ncopy').onclick = () => copyText(netaText(list()));
      }
      draw();
    }
    window.scrollTo(0, 0);
  }

  /* ---------- 用語（補助機能） ---------- */
  function renderTerms(cid) {
    view.innerHTML = `
      <h1 class="page-h">重要語句</h1>
      <p class="muted small">本文中の点線の語句をタップしても解説を見られます。<a href="#/quiz" class="linkish">4択クイズで確認する</a></p>
      <div class="toolbar">
        <select id="tch" aria-label="章で絞り込む"><option value="">すべての章</option>${CH.filter(c => c.terms.length).map(c => `<option value="${c.id}"${cid === c.id ? ' selected' : ''}>${esc(c.label)}　${esc(c.title)}</option>`).join('')}</select>
        <input type="search" id="tq" placeholder="用語・解説を検索" aria-label="用語を検索">
      </div>
      <ul class="term-list" id="tlist"></ul>`;
    const draw = () => {
      const c = $('#tch').value, q = $('#tq').value.trim();
      const xs = TERMS.filter(t => (!c || t.ch === c) && (!q || t.t.includes(q) || t.d.includes(q)));
      $('#tlist').innerHTML = xs.map(t => `<li class="term"><div class="term-head"><h2 class="term-name">${esc(t.t)}</h2><span class="term-ch">${esc(t.chLabel)}</span></div>
        <p class="term-def">${esc(t.d)}</p><button class="linkish" data-ex="${esc(t.t)}">本文の用例</button><ul class="excerpts" hidden></ul></li>`).join('') || '<li class="empty">該当する用語はありません。</li>';
    };
    $('#tch').onchange = draw; $('#tq').oninput = draw;
    $('#tlist').onclick = e => {
      const b = e.target.closest('[data-ex]'); if (!b) return;
      const ul = b.nextElementSibling;
      if (!ul.innerHTML) { const ex = excerpts(TERMS.find(x => x.t === b.dataset.ex)); ul.innerHTML = ex.map(x => `<li>${hl(x.text, x.k)}<br><a href="#/read/${x.cid}/${x.si}/${x.pi}">${esc(x.label)}</a></li>`).join('') || '<li>用例は見つかりませんでした。</li>'; }
      ul.hidden = !ul.hidden;
    };
    draw(); window.scrollTo(0, 0);
  }
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function renderQuiz(cid) {
    view.innerHTML = `<h1 class="page-h">4択クイズ</h1><p class="muted small">解説文から該当する用語を選びます。</p>
      <div class="toolbar"><select id="qch"><option value="">すべての章</option>${CH.filter(c => c.terms.length).map(c => `<option value="${c.id}"${cid === c.id ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select>
      <select id="qn"><option value="10">10問</option><option value="20">20問</option></select><button class="btn primary" id="qs">はじめる</button></div><div id="qbox" class="quiz"></div>`;
    $('#qs').onclick = () => {
      const c = $('#qch').value, pool = TERMS.filter(t => !c || t.ch === c), qs = shuffle(pool).slice(0, +$('#qn').value);
      let i = 0, sc = 0; const box = $('#qbox');
      const mask = t => [t.t].concat(t.a || []).reduce((d, k) => d.split(k).join('〇〇'), t.d);
      const ask = () => {
        if (i >= qs.length) { box.innerHTML = `<p class="score">${sc} / ${qs.length}</p>`; return; }
        const t = qs[i], opts = shuffle([t].concat(shuffle(pool.filter(x => x !== t)).concat(shuffle(TERMS.filter(x => x.ch !== t.ch))).slice(0, 3)));
        box.innerHTML = `<div class="q-progress"><i style="width:${100 * i / qs.length}%"></i></div><p class="q-text"><small>第${i + 1}問　${esc(t.chLabel)}</small>${esc(mask(t))}</p>
          <div class="opts">${opts.map((o, k) => `<button class="opt" data-k="${k}">${esc(o.t)}</button>`).join('')}</div><div id="fb"></div>`;
        $$('.opt', box).forEach(b => b.onclick = () => {
          const ok = opts[+b.dataset.k] === t; if (ok) sc++; else b.classList.add('wrong');
          $$('.opt', box).forEach((x, k) => { x.disabled = true; if (opts[k] === t) x.classList.add('correct'); });
          $('#fb').innerHTML = `<div class="feedback">${ok ? '正解。' : `不正解。正解は「${esc(t.t)}」。`}</div><button class="btn primary" id="qn2">次へ</button>`;
          $('#qn2').onclick = () => { i++; ask(); }; $('#qn2').focus();
        });
      };
      ask();
    };
    window.scrollTo(0, 0);
  }

  /* ---------- 本文検索 ---------- */
  function renderSearch(q0) {
    view.innerHTML = `<h1 class="page-h">本文検索</h1>
      <div class="toolbar"><input type="search" id="sq" placeholder="例：予防保全、交通空白、担い手" value="${esc(q0 || '')}" aria-label="本文を検索"></div>
      <p class="muted small" id="scount"></p><ul class="results" id="sres"></ul>`;
    let tm;
    const run = () => {
      const q = $('#sq').value.trim();
      history.replaceState(null, '', '#/search' + (q ? '/' + encodeURIComponent(q) : ''));
      if (q.length < 2) { $('#sres').innerHTML = ''; $('#scount').textContent = '2文字以上入力してください。'; return; }
      const res = []; let total = 0;
      CH.forEach(ch => ch.sections.forEach((s, si) => s.paras.forEach((t, pi) => {
        let p = t.indexOf(q); if (p < 0) return;
        let n = 0; for (let k = p; k >= 0; k = t.indexOf(q, k + q.length)) n++;
        total += n; res.push({ ch, si, s, pi, snip: t.slice(Math.max(0, p - 45), p + q.length + 70) });
      })));
      $('#scount').textContent = `${total}件（${res.length}段落）見つかりました。`;
      $('#sres').innerHTML = res.slice(0, 300).map(r => `<li><a href="#/read/${r.ch.id}/${r.si}/${r.pi}"><span class="where">${esc(r.ch.label)}　${esc(r.s.title)}</span><p class="snip">…${hl(r.snip, q)}…</p></a></li>`).join('')
        || '<li class="empty">見つかりませんでした。表記を変えて検索してください（例：「強靱」と「強靭」）。</li>';
    };
    $('#sq').oninput = () => { clearTimeout(tm); tm = setTimeout(run, 200); };
    if (q0) run(); else $('#sq').focus();
    window.scrollTo(0, 0);
  }

  /* ---------- その他 ---------- */
  let tt;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 1800); }
  function copyText(s) {
    const done = () => toast('コピーしました');
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(s).then(done, fallback); else fallback();
    function fallback() { const ta = document.createElement('textarea'); ta.value = s; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { } ta.remove(); }
  }
  function measure() {
    const r = document.documentElement.style;
    r.setProperty('--hh', $('#cover').offsetHeight + 'px');
    const tabs = $('#tabs');
    r.setProperty('--bh', getComputedStyle(tabs).position === 'fixed' ? tabs.offsetHeight + 'px' : '0px');
  }
  window.addEventListener('resize', measure); measure();
  window.addEventListener('pagehide', () => { if (SP.on) spStop(); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  route();
})();
