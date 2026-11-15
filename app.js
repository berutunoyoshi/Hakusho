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
  const defaults = () => ({ read: {}, pos: null, secpos: {}, marks: [], neta: [], memos: [], sum: {}, drafts: [], showMemo: true, known: {}, weak: {}, fs: 17, skim: false, nums: false, kw: true, rate: 1.2 });
  let S = defaults();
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
    document.body.classList.toggle('memooff', S.showMemo === false);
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
    const ms = (S.memos || []).filter(x => x.cid === cid && x.si === si && x.pi === pi).sort((a, b) => a.t - b.t);
    const memoHtml = `<div class="memos" data-for="${pi}">${ms.map(x => `<div class="memo-note" data-memo="${x.id}" role="button" tabindex="0" aria-label="メモを編集">
      ${x.quote ? `<span class="mq">「${esc(x.quote.length > 60 ? x.quote.slice(0, 60) + '…' : x.quote)}」</span>` : ''}<span class="mt">${esc(x.text)}</span><span class="md">${new Date(x.t).toLocaleDateString('ja-JP')}</span></div>`).join('')}</div>`;
    return `<p class="body${neta ? ' has-neta' : ''}${ms.length ? ' has-memo' : ''}" data-pi="${pi}" id="p-${pi}"><span class="lead">${rich(lead, sec.notes)}</span>${rest ? `<span class="rest">${rich(rest, sec.notes)}</span><button class="more" data-more tabindex="-1">…続き</button>` : ''}${rib}</p>${memoHtml}`;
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
    rail.innerHTML = `<div class="rail-top"><span>読了 <b>${done}</b> / ${total} 節</span><button class="btn ghost rail-pinbtn" id="pinbtn" aria-pressed="${!!S.pin}">${S.pin ? '固定を外す' : '常に表示'}</button></div>` + parts.map(([p, label]) =>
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

  /* ---------- 章タブの開閉（スワイプ／左端ホバー） ---------- */
  const handle = $('#railhandle'), railbg = $('#railbg');
  const wide = () => window.matchMedia('(min-width:1000px)').matches;
  const pinned = () => !!S.pin && wide();
  let railByHover = false, railCloseT = 0;
  function applyPin() { document.body.classList.toggle('rail-pin', pinned()); if (pinned()) document.body.classList.add('rail-open'); }
  function openRail(byHover) {
    if (!document.body.classList.contains('reading') || document.body.classList.contains('rail-open')) return;
    railByHover = byHover === true;
    document.body.classList.add('rail-open'); handle.setAttribute('aria-expanded', 'true');
    const cur = $('.rsecs a[aria-current="true"]', rail) || $('.rtab[aria-current="true"]', rail);
    if (cur) { const r = cur.getBoundingClientRect(), rr = rail.getBoundingClientRect(); if (r.top < rr.top || r.bottom > rr.bottom) rail.scrollTop += r.top - rr.top - rr.height / 3; if (byHover === false) setTimeout(() => cur.focus({ preventScroll: true }), 230); }
  }
  function closeRail() {
    if (pinned() || !document.body.classList.contains('rail-open')) return;
    document.body.classList.remove('rail-open'); handle.setAttribute('aria-expanded', 'false'); railByHover = false;
  }
  handle.onclick = () => openRail(false);
  railbg.onclick = closeRail;
  rail.addEventListener('click', e => {
    if (e.target.id === 'pinbtn') { S.pin = !S.pin; save(); applyPin(); if (!S.pin) closeRail(); renderRail(R ? R.cid : '', R ? R.si : 0); return; }
    if (e.target.closest('a[href^="#/read"],[data-jump]')) setTimeout(closeRail, 60);
  });
  // PC：カーソルを画面左端へ→開く／離れる→閉じる
  document.addEventListener('mousemove', e => {
    if (!document.body.classList.contains('reading') || pinned()) return;
    const open = document.body.classList.contains('rail-open');
    if (!open && e.clientX <= 6 && e.clientY > 60) { clearTimeout(railCloseT); railCloseT = setTimeout(() => openRail(true), 120); }
    else if (!open && e.clientX > 6) clearTimeout(railCloseT);
    else if (open && railByHover) {
      const w = rail.getBoundingClientRect().right;
      clearTimeout(railCloseT);
      if (e.clientX > w + 40) railCloseT = setTimeout(closeRail, 250);
    }
  });
  // スマホ：右へスワイプ→開く／左へスワイプ→閉じる
  let tx = null, ty = 0, tdone = false;
  document.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || !sheet.hidden || e.target.closest('input,textarea,select,.act')) { tx = null; return; }
    tx = e.touches[0].clientX; ty = e.touches[0].clientY; tdone = false;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (tx == null || tdone || !document.body.classList.contains('reading')) return;
    const dx = e.touches[0].clientX - tx, dy = e.touches[0].clientY - ty;
    if (Math.abs(dy) > 30 && Math.abs(dy) > Math.abs(dx)) { tx = null; return; }
    if (String(window.getSelection() || '').length) return;
    const open = document.body.classList.contains('rail-open');
    if (!open && dx > 70 && Math.abs(dy) < dx * 0.5) { tdone = true; openRail('swipe'); }
    else if (open && dx < -60 && Math.abs(dy) < -dx * 0.6) { tdone = true; closeRail(); }
  }, { passive: true });
  window.addEventListener('resize', applyPin);

  /* ---------- ルーティング ---------- */
  const go = h => { location.hash = h; };
  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    const [name, a, b, c, d] = h.split('/').map(decodeURIComponent);
    $$('.tabs a').forEach(x => x.removeAttribute('aria-current'));
    document.body.classList.toggle('wide-page', name === 'draft');
    const tab = !name || name === 'read' ? 'read' : (name === 'quiz' || name === 'terms') ? 'search' : name;
    const cur = $(`.tabs a[data-tab="${tab}"]`); if (cur) cur.setAttribute('aria-current', 'page');
    closeSheet(); hideAct(); if (!pinned()) { document.body.classList.remove('rail-open'); handle.setAttribute('aria-expanded', 'false'); }
    if (SP.on && !SP.cont) spStop();
    document.body.classList.toggle('reading', tab === 'read'); applyPin();
    if (name === 'read') return renderReader(a, +b || 0, c === 'end' ? 'end' : c != null && c !== '' ? +c : null, d != null ? +d / 1000 : null);
    if (name === 'notes') return renderNotes(a);
    if (name === 'theme') return renderTheme(a || 'ninaite');
    if (name === 'draft') return renderDraft(a);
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
          <button class="btn ghost" id="brail" aria-label="章の一覧を開く">目次</button>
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
        ${!S.hintDone ? `<p class="hint-box">章の一覧は、画面を右へスワイプ（PCはカーソルを画面左端へ）で開きます。段落をタップすると「しおり」「メモ」「ネタ帳」「読み上げ」ができ、読んだ位置は自動で記録されます。<button class="linkish" id="hintok">閉じる</button></p>` : ''}
        ${renderBlocks(sec, cid, si)}
        ${sec.notes.length ? `<details class="notes"><summary>注（${sec.notes.length}件）</summary><ol>${sec.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ol></details>` : ''}
        <section class="mysum" id="mysumbox">
          <h3>この節の3行まとめ <span class="small muted">（自分の言葉で）</span></h3>
          <textarea id="mysum" rows="3" placeholder="例）① 現状：〜　② 課題：〜　③ 対応・施策：〜">${esc(((S.sum || {})[key] || {}).text || '')}</textarea>
          <p class="small muted" id="mysumst">${((S.sum || {})[key] || {}).t ? '保存済み・' + new Date(S.sum[key].t).toLocaleDateString('ja-JP') : '入力すると自動で保存されます。一覧は「ノート」→「まとめ」。'}</p>
        </section>
        <div class="sec-end" id="secend">
          ${prev ? `<a class="btn ghost" href="${prev}">‹ 前の節</a>` : '<span></span>'}
          <button class="btn ${done ? 'done' : 'ghost'}" id="markread">${done ? '✓ 読了' : '読了にする'}</button>
          ${next ? `<a class="btn primary" href="${next}">次の節 ›</a>` : '<span></span>'}
        </div>
      </article>`;
    R = { cid, si, sec, ch, next, paras: $$('#art p.body'), user: false };
    renderRail(cid, si);
    $('#brail').onclick = () => openRail(false);
    let sumT;
    $('#mysum').oninput = e => { clearTimeout(sumT); sumT = setTimeout(() => { S.sum = S.sum || {}; S.sum[key] = { text: e.target.value, t: Date.now() }; save(); $('#mysumst').textContent = '保存しました'; }, 500); };
    $('#secsel').onchange = e => go(`#/read/${cid}/${e.target.value}`);
    $('#bskim').onclick = () => { const anchor = currentPara(); S.skim = !S.skim; save(); applyPrefs(); $('#bskim').classList.toggle('on', S.skim); $('#bskim').classList.toggle('ghost', !S.skim); $('#bskim').setAttribute('aria-pressed', S.skim); if (anchor) scrollToPara(anchor.pi, 0); toast(S.skim ? '要点読み：各段落の冒頭1文を表示' : '全文表示に戻しました'); };
    if ($('#bspeak')) $('#bspeak').onclick = () => SP.on ? spStop() : spStart(currentPara() ? currentPara().pi : null);
    $('#bopt').onclick = openOptions;
    if ($('#bol')) $('#bol').onclick = () => openSheet(`<h2 id="sheet-title">見出し一覧</h2><ul class="items">${heads.map((b, i) => `<li><a class="where" href="#" data-jump="h-${i}" style="${b[0] === 'h3' ? 'padding-left:1em;font-weight:400' : ''}">${esc(b[1])}</a></li>`).join('')}</ul>`);
    if ($('#hintok')) $('#hintok').onclick = () => { S.hintDone = true; save(); $('.hint-box').remove(); };
    $('#markread').onclick = () => { setRead(cid, si, !(S.read[cid] || []).includes(si)); renderReader(cid, si, currentPara() ? currentPara().pi : 0); };

    // 位置の復元
    requestAnimationFrame(() => {
      if (pi === 'end') { const b = $('#mysumbox'); window.scrollTo(0, window.scrollY + b.getBoundingClientRect().top - lineY()); $('#mysum').focus({ preventScroll: true }); }
      else if (pi != null && R.paras[pi]) { scrollToPara(pi, r != null ? r : 0, true); }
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
      <button data-a="memo">メモ</button>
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
    } else if (b.dataset.a === 'memo') openMemoEditor({ cid: R.cid, si: R.si, pi: c.pi, quote: c.sel || '' });
    else if (b.dataset.a === 'neta') openNetaEditor({ cid: R.cid, si: R.si, pi: c.pi, text });
    else if (b.dataset.a === 'speak') spStart(c.pi);
    else if (b.dataset.a === 'copy') copyText(`${text}\n（${srcLabel(R.cid, R.si)}）`);
  });
  const snipAt = (t, r) => { const i = Math.floor(t.length * r); return t.slice(Math.max(0, i - 15), i + 45); };
  function refreshPara(pi) {
    const el = R.paras[pi]; if (!el) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = para(R.sec.paras[pi], pi, R.sec, R.cid, R.si);
    const nu = tmp.querySelector('p'), nm = tmp.querySelector('.memos');
    if (el.classList.contains('open')) nu.classList.add('open');
    const old = el.nextElementSibling; if (old && old.classList.contains('memos')) old.replaceWith(nm); else el.after(nm);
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
    const mn = e.target.closest('.memo-note');
    if (mn) { hideAct(); const x = S.memos.find(m => m.id === mn.dataset.memo); if (x) openMemoEditor(x, x); return; }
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
      <div class="opt-row"><span>本文メモを表示<small>オフにすると付箋を隠し、メモのある段落に印だけを付けます。</small></span><input type="checkbox" class="switch" id="o-memo" ${S.showMemo !== false ? 'checked' : ''}></div>
      <div class="opt-row"><span>重要語句の下線<small>タップで解説を表示します。</small></span><input type="checkbox" class="switch" id="o-kw" ${S.kw ? 'checked' : ''}></div>
      <div class="opt-row"><span>文字サイズ</span><span class="row"><button class="btn ghost" id="o-fm">A-</button><b id="o-fs">${S.fs}</b><button class="btn ghost" id="o-fp">A+</button></span></div>
      ${'speechSynthesis' in window ? `<div class="opt-row"><span>読み上げ速度</span><select id="o-rate">${[0.9, 1, 1.2, 1.4, 1.6, 1.8, 2].map(v => `<option value="${v}"${v === S.rate ? ' selected' : ''}>${v}倍</option>`).join('')}</select></div>` : ''}`);
    const keep = currentPara();
    const re = () => { applyPrefs(); save(); if (keep) scrollToPara(keep.pi, keep.r); };
    $('#o-skim').onchange = e => { S.skim = e.target.checked; re(); const b = $('#bskim'); if (b) { b.className = 'btn ' + (S.skim ? 'on' : 'ghost'); } };
    $('#o-nums').onchange = e => { S.nums = e.target.checked; re(); };
    $('#o-kw').onchange = e => { S.kw = e.target.checked; re(); };
    $('#o-memo').onchange = e => { S.showMemo = e.target.checked; re(); };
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
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeSheet(); hideAct(); closeRail(); } });
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('memo-note')) { e.preventDefault(); e.target.click(); } });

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

  /* ---------- 本文メモ ---------- */
  function openMemoEditor(item, existing) {
    const quote = existing ? existing.quote : item.quote;
    openSheet(`<h2 id="sheet-title">${existing ? 'メモを編集' : '本文にメモ'}</h2>
      <p class="src">${esc(srcLabel(item.cid, item.si))}</p>
      ${quote ? `<p class="mq-big">「${esc(quote)}」</p>` : `<p class="mq-big">${esc(snipAt(chById(item.cid).sections[item.si].paras[item.pi] || '', 0))}…</p>`}
      <textarea id="m-text" placeholder="気づき・疑問・自分の業務との関連など" aria-label="メモ">${esc(existing ? existing.text : '')}</textarea>
      <div class="row" style="margin-top:.7rem"><button class="btn primary" id="m-save">保存</button>${existing ? '<button class="btn danger" id="m-del">削除</button>' : ''}${existing ? `<a class="linkish" href="#/read/${item.cid}/${item.si}/${item.pi}">本文の位置へ</a>` : ''}</div>`);
    setTimeout(() => { const t = $('#m-text'); if (t) t.focus(); }, 50);
    const after = () => {
      if (R && document.body.classList.contains('reading') && R.cid === item.cid && R.si === item.si) refreshPara(item.pi);
      if (location.hash.startsWith('#/notes')) renderNotes('memo');
    };
    $('#m-save').onclick = () => {
      const text = $('#m-text').value.trim(); if (!text) return toast('メモが空です');
      S.memos = S.memos || [];
      if (existing) { existing.text = text; existing.t = Date.now(); }
      else S.memos.push({ id: Date.now().toString(36), cid: item.cid, si: item.si, pi: item.pi, quote: quote || '', text, t: Date.now() });
      save(); closeSheet(); toast('メモを保存しました'); after();
    };
    if ($('#m-del')) $('#m-del').onclick = () => { S.memos = S.memos.filter(x => x !== existing); save(); closeSheet(); toast('メモを削除しました'); after(); };
  }
  function memoText(list) {
    const lines = ['令和8年版 国土交通白書　本文メモ', `出力日：${new Date().toLocaleDateString('ja-JP')}`, ''];
    let last = '';
    list.forEach(x => {
      const lab = srcLabel(x.cid, x.si); if (lab !== last) { lines.push(`■ ${lab}`); last = lab; }
      if (x.quote) lines.push(`　「${x.quote}」`);
      lines.push(`　・${x.text}`);
    });
    return lines.join('\n');
  }
  const memoSorted = () => (S.memos || []).filter(x => chById(x.cid) && chById(x.cid).sections[x.si])
    .sort((a, b) => CH.indexOf(chById(a.cid)) - CH.indexOf(chById(b.cid)) || a.si - b.si || a.pi - b.pi || a.t - b.t);

  /* ---------- ネタ帳 ---------- */
  const TAGS = ['現状・データ', '課題', '解決策・施策', 'リスク・留意点', 'キーワード', 'その他'];
  function openNetaEditor(item, existing) {
    const cur = existing || { tag: '課題', memo: '' };
    openSheet(`<h2 id="sheet-title">${existing ? 'ネタを編集' : 'ネタ帳に追加'}</h2>
      <p class="src">${esc(srcLabel(item.cid, item.si))}</p>
      <textarea id="n-text" aria-label="抜き書き">${esc(item.text.replace(/注\d+/g, ''))}</textarea>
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

  /* ---------- ノート（しおり・ネタ帳・まとめ・データ） ---------- */
  const download = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  const today = () => { const d = new Date(); return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); };
  function sumList() {
    return Object.entries(S.sum || {}).filter(([, v]) => v && v.text && v.text.trim()).map(([k, v]) => { const [cid, si] = k.split(':'); return { cid, si: +si, text: v.text, t: v.t }; })
      .filter(x => chById(x.cid) && chById(x.cid).sections[x.si])
      .sort((a, b) => CH.indexOf(chById(a.cid)) - CH.indexOf(chById(b.cid)) || a.si - b.si);
  }
  function sumText() {
    const lines = ['令和8年版 国土交通白書　節ごとの3行まとめ', `出力日：${new Date().toLocaleDateString('ja-JP')}`, ''];
    sumList().forEach(x => { lines.push(`■ ${srcLabel(x.cid, x.si)}`); lines.push(x.text.trim()); lines.push(''); });
    return lines.join('\n');
  }
  function renderNotes(tab) {
    tab = ['mark', 'memo', 'neta', 'sum', 'data'].includes(tab) ? tab : 'mark';
    const p = S.pos && chById(S.pos.cid) ? S.pos : null;
    const sums = sumList();
    view.innerHTML = `
      <h1 class="page-h">ノート</h1>
      ${p ? `<a class="resume" href="#/read/${p.cid}/${p.si}/${p.pi}/${Math.round(p.r * 1000)}"><span><small>前回読んでいた位置（自動記録）</small>${esc(srcLabel(p.cid, p.si))}<br><span class="muted small">「${esc(snipAt(chById(p.cid).sections[p.si].paras[p.pi] || '', p.r))}…」</span></span><span class="btn primary">続きを読む</span></a>` : ''}
      <div class="seg" role="group">
        <button data-t="mark" aria-pressed="${tab === 'mark'}">しおり ${S.marks.length}</button><button data-t="memo" aria-pressed="${tab === 'memo'}">メモ ${(S.memos || []).length}</button><button data-t="neta" aria-pressed="${tab === 'neta'}">ネタ帳 ${S.neta.length}</button><button data-t="sum" aria-pressed="${tab === 'sum'}">まとめ ${sums.length}</button><button data-t="data" aria-pressed="${tab === 'data'}">引継ぎ</button>
      </div>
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
    } else if (tab === 'neta') {
      const counts = TAGS.map(t => [t, S.neta.filter(x => x.tag === t).length]).filter(x => x[1]);
      body.innerHTML = `
        <p class="muted small">本文やテーマ横断読みの段落をタップ（または文を選択）して「ネタ帳へ」で追加。論文下書きエディタからそのまま差し込めます。</p>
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
        $('#nexp').onclick = () => download('白書ネタ帳.txt', '\ufeff' + netaText(list()));
        $('#ncopy').onclick = () => copyText(netaText(list()));
      }
      draw();
    } else if (tab === 'memo') {
      const all = memoSorted();
      body.innerHTML = `<p class="muted small">本文の段落をタップ（または文を選択）して「メモ」で追加。メモは本文中の段落の下に付箋として表示されます。</p>
        ${all.length ? `<div class="toolbar"><input type="search" id="mq" placeholder="メモを検索" aria-label="メモを検索"><button class="btn" id="mexp">テキストで保存</button><button class="btn ghost" id="mcopy">コピー</button></div>` : ''}
        <div id="mlist"></div>`;
      const draw = () => {
        const q = $('#mq') ? $('#mq').value.trim() : '';
        const xs = all.filter(x => !q || x.text.includes(q) || (x.quote || '').includes(q));
        let last = '', html = '';
        xs.forEach(x => {
          const lab = srcLabel(x.cid, x.si);
          if (lab !== last) { html += `${last ? '</ul>' : ''}<h3 class="mgroup">${esc(lab)}</h3><ul class="items">`; last = lab; }
          html += `<li class="item memo-item">${x.quote ? `<p class="mq">「${esc(x.quote)}」</p>` : ''}<p class="txt">${esc(x.text)}</p>
            <div class="row"><a class="linkish" href="#/read/${x.cid}/${x.si}/${x.pi}">本文の位置へ</a><button class="linkish" data-medit="${x.id}">編集</button><span class="small muted">${new Date(x.t).toLocaleDateString('ja-JP')}</span></div></li>`;
        });
        $('#mlist').innerHTML = html ? html + '</ul>' : '<p class="empty">メモはまだありません。</p>';
        $$('[data-medit]').forEach(b => b.onclick = () => { const x = S.memos.find(m => m.id === b.dataset.medit); openMemoEditor(x, x); });
      };
      if ($('#mq')) { $('#mq').oninput = draw; $('#mexp').onclick = () => download('白書本文メモ.txt', '\ufeff' + memoText(all)); $('#mcopy').onclick = () => copyText(memoText(all)); }
      draw();
    } else if (tab === 'sum') {
      body.innerHTML = `
        <p class="muted small">各節の最後にある「3行まとめ」欄に書いた内容の一覧です。自分の言葉で要約すると記憶に残り、論文の材料にもなります。</p>
        ${sums.length ? `<div class="toolbar"><button class="btn" id="sexp">テキストで保存</button><button class="btn ghost" id="scopy">コピー</button></div>
        <ul class="items">${sums.map(x => `<li class="item n"><a class="where" href="#/read/${x.cid}/${x.si}">${esc(srcLabel(x.cid, x.si))}</a><p class="txt" style="white-space:pre-wrap">${esc(x.text)}</p>
          <a class="linkish" href="#/read/${x.cid}/${x.si}/end">まとめを編集</a></li>`).join('')}</ul>` : '<p class="empty">まだまとめはありません。節を読み終えたら、最後の「3行まとめ」欄に書いてみてください。</p>'}`;
      if ($('#sexp')) { $('#sexp').onclick = () => download('白書3行まとめ.txt', '\ufeff' + sumText()); $('#scopy').onclick = () => copyText(sumText()); }
    } else {
      const n = { r: Object.values(S.read).reduce((a, x) => a + x.length, 0), m: S.marks.length, mm: (S.memos || []).length, k: S.neta.length, s: sums.length, d: (S.drafts || []).length };
      body.innerHTML = `
        <section class="panel">
          <h2>データの書き出し</h2>
          <p class="small">読了記録 ${n.r}節・しおり ${n.m}件・メモ ${n.mm}件・ネタ ${n.k}件・まとめ ${n.s}件・論文下書き ${n.d}件 などを1つのファイル（.json）に保存します。別の端末への移動や、ブラウザのデータ消去に備えたバックアップに使えます。</p>
          <button class="btn primary" id="dexp">バックアップを書き出す</button>
        </section>
        <section class="panel">
          <h2>データの読み込み</h2>
          <p class="small">書き出したファイルを選びます。「統合」は今のデータに追加（同じ項目は新しい方を採用）、「置き換え」は今のデータを消してファイルの内容にします。</p>
          <div class="row"><label class="btn" for="dfile">ファイルを選ぶ</label><input type="file" id="dfile" accept=".json,application/json" hidden><span class="small muted" id="dname"></span></div>
          <div class="row" style="margin-top:.6rem"><button class="btn" id="dmerge" disabled>統合する</button><button class="btn danger" id="dreplace" disabled>置き換える</button></div>
        </section>
        <section class="panel">
          <h2>記録の消去</h2>
          <p class="small">この端末の学習データをすべて消します。先にバックアップを書き出してください。</p>
          <button class="btn danger" id="dreset">すべて消去</button>
        </section>`;
      $('#dexp').onclick = () => download(`hakusho-note-backup-${today()}.json`, JSON.stringify({ app: 'hakusho-r8', v: 3, exported: new Date().toISOString(), data: S }), 'application/json');
      let incoming = null;
      $('#dfile').onchange = e => {
        const f = e.target.files[0]; if (!f) return;
        const rd = new FileReader();
        rd.onload = () => {
          try {
            const j = JSON.parse(rd.result);
            if (!j || j.app !== 'hakusho-r8' || !j.data) throw new Error('形式');
            incoming = j.data; $('#dname').textContent = `${f.name}（${new Date(j.exported).toLocaleString('ja-JP')} 書き出し）`;
            $('#dmerge').disabled = $('#dreplace').disabled = false;
          } catch (err) { incoming = null; $('#dname').textContent = 'このアプリのバックアップファイルではないようです。'; }
        };
        rd.readAsText(f);
      };
      $('#dmerge').onclick = () => { if (!incoming) return; mergeData(incoming); save(); applyPrefs(); toast('データを統合しました'); renderNotes('data'); };
      $('#dreplace').onclick = () => { if (!incoming || !confirm('今のデータを消して、ファイルの内容に置き換えます。よろしいですか？')) return; S = Object.assign(defaults(), incoming); save(); applyPrefs(); toast('データを置き換えました'); renderNotes('data'); };
      $('#dreset').onclick = () => { if (!confirm('この端末の学習データをすべて消去します。よろしいですか？')) return; S = defaults(); save(); applyPrefs(); toast('消去しました'); renderNotes('data'); };
    }
    window.scrollTo(0, 0);
  }
  function mergeData(x) {
    Object.entries(x.read || {}).forEach(([k, v]) => { S.read[k] = [...new Set([...(S.read[k] || []), ...v])]; });
    const newer = (a, b) => (!a || (b && (b.t || 0) > (a.t || 0))) ? b : a;
    Object.entries(x.secpos || {}).forEach(([k, v]) => { S.secpos[k] = newer(S.secpos[k], v); });
    S.pos = newer(S.pos, x.pos);
    S.sum = S.sum || {}; Object.entries(x.sum || {}).forEach(([k, v]) => { S.sum[k] = newer(S.sum[k], v); });
    const byId = (a, b) => { const m = new Map(a.map(i => [i.id, i])); (b || []).forEach(i => { m.set(i.id, newer(m.get(i.id), i)); }); return [...m.values()].sort((p, q) => (q.t || 0) - (p.t || 0)); };
    S.marks = byId(S.marks, x.marks); S.memos = byId(S.memos || [], x.memos); S.neta = byId(S.neta, x.neta); S.drafts = byId(S.drafts || [], x.drafts);
    Object.assign(S.known, x.known || {});
  }

  /* ---------- テーマ横断読み ---------- */
  const THEMES = [
    { id: 'ninaite', name: '担い手・働き方改革', kw: ['担い手', '人手不足', '労働力不足', '働き方改革', '処遇改善', '週休２日', '技能者', '人材確保', '人材育成', '生産年齢人口', '外国人材'] },
    { id: 'dx', name: '生産性向上・DX', kw: ['DX', 'デジタル', 'i-Construction', 'BIM/CIM', '省人化', '自動化', '自動施工', '遠隔', 'ICT', 'AI', 'データ連携', '生産性向上'] },
    { id: 'kyojin', name: '国土強靱化・防災減災', kw: ['国土強靱化', '強靱化', '防災', '減災', '流域治水', '事前防災', '耐震', '南海トラフ', '首都直下', '豪雨', '激甚化', 'TEC-FORCE'] },
    { id: 'rokyu', name: 'インフラ老朽化・メンテナンス', kw: ['老朽化', 'メンテナンス', '予防保全', '長寿命化', '維持管理', '更新', '点検', '群マネ', '地域インフラ群再生戦略マネジメント', '集約・再編'] },
    { id: 'gx', name: 'GX・カーボンニュートラル', kw: ['カーボンニュートラル', '脱炭素', 'GX', '温室効果ガス', '再生可能エネルギー', '洋上風力', '水素', '省エネ', 'CO2', 'ZEH', 'ZEB', 'SAF'] },
    { id: 'chiho', name: '人口減少・地方創生', kw: ['人口減少', '地方創生', '地域活性化', '過疎', 'コンパクト', '地域生活圏', '二地域居住', '地域未来', '関係人口', '空き家'] },
    { id: 'kotsu', name: '地域交通・物流', kw: ['交通空白', '地域公共交通', '地域交通', '物流', 'モーダルシフト', '2024年問題', 'ライドシェア', '自動運転', 'MaaS', 'トラック'] },
    { id: 'keizai', name: '経済成長・投資', kw: ['潜在成長率', 'ストック効果', '民間投資', '国内投資', '成長投資', '危機管理投資', '経済安全保障', 'サプライチェーン', '全要素生産性', 'TFP'] },
    { id: 'kankyo', name: '環境・グリーンインフラ', kw: ['グリーンインフラ', '生物多様性', 'ネイチャー', '循環', 'リサイクル', '水循環', 'ブルーインフラ', '緑地'] },
    { id: 'kokusai', name: '国際展開', kw: ['海外展開', 'インフラシステム', '国際標準', '質の高いインフラ', '海外市場', 'ODA', 'JOIN'] },
  ];
  function renderTheme(id, extra) {
    S.th = S.th || { strict: false, full: false };
    const custom = id === 'custom';
    const th = custom ? { id: 'custom', name: '自分のキーワード', kw: (extra || S.th.custom || '').split(/[、,，\s]+/).map(x => x.trim()).filter(x => x.length >= 2) } : (THEMES.find(t => t.id === id) || THEMES[0]);
    view.innerHTML = `
      <h1 class="page-h">テーマ横断読み</h1>
      <p class="muted small">論文の頻出テーマに関わる記述を、章をまたいで集めて読めます。白書では同じテーマが複数の章に分かれて書かれています。</p>
      <div class="chips" role="group" aria-label="テーマ">${THEMES.map(t => `<a class="chip${t.id === th.id ? ' on' : ''}" href="#/theme/${t.id}">${esc(t.name)}</a>`).join('')}<a class="chip${custom ? ' on' : ''}" href="#/theme/custom">＋自分で指定</a></div>
      ${custom ? `<div class="toolbar"><input type="text" id="ckw" placeholder="キーワードを「、」区切りで（例：盛土、液状化、地盤）" value="${esc(th.kw.join('、'))}" aria-label="キーワード"><button class="btn primary" id="cgo">集める</button></div>` : `<p class="small muted">キーワード：${th.kw.map(esc).join('・')}</p>`}
      <div class="row small">
        <label class="toggle"><input type="checkbox" id="tstrict" ${S.th.strict ? 'checked' : ''}> 2語以上含む段落に絞る</label>
        <label class="toggle"><input type="checkbox" id="tfull" ${S.th.full ? 'checked' : ''}> 段落全体を表示（オフ：該当する文だけ）</label>
      </div>
      <p class="small" id="tcount"></p>
      <div id="tres"></div>`;
    if (custom) {
      const run = () => { S.th.custom = $('#ckw').value; save(); renderTheme('custom'); };
      $('#cgo').onclick = run; $('#ckw').onkeydown = e => { if (e.key === 'Enter') run(); };
    }
    $('#tstrict').onchange = e => { S.th.strict = e.target.checked; save(); renderTheme(th.id); };
    $('#tfull').onchange = e => { S.th.full = e.target.checked; save(); renderTheme(th.id); };
    if (!th.kw.length) { $('#tres').innerHTML = '<p class="empty">キーワードを入力してください（2文字以上）。</p>'; return; }
    const re = new RegExp(th.kw.map(reEsc).join('|'), 'g');
    const mark = t => { let o = '', l = 0; t.replace(re, (m, i) => { o += esc(t.slice(l, i)) + `<mark class="hit">${esc(m)}</mark>`; l = i + m.length; return m; }); return o + esc(t.slice(l)); };
    let total = 0;
    const groups = CH.map(ch => {
      const items = [];
      ch.sections.forEach((s, si) => s.paras.forEach((t, pi) => {
        const hits = new Set(t.match(re) || []);
        if (!hits.size || (S.th.strict && hits.size < 2)) return;
        items.push({ si, pi, t, n: hits.size });
      }));
      total += items.length;
      return { ch, items };
    }).filter(g => g.items.length);
    $('#tcount').textContent = `${groups.length}章・${total}段落が該当しました。`;
    $('#tres').innerHTML = groups.map((g, gi) => `<details class="tgroup"${gi === 0 ? ' open' : ''} data-g="${gi}"><summary><span class="rno">${short(g.ch.id)}</span> ${esc(g.ch.title)}<span class="cnt">${g.items.length}</span></summary><ul class="items"></ul></details>`).join('') || '<p class="empty">該当する段落はありません。</p>';
    const fill = (det) => {
      const ul = $('ul', det); if (ul.dataset.done) return; ul.dataset.done = 1;
      const g = groups[+det.dataset.g];
      ul.innerHTML = g.items.map(x => {
        const shown = S.th.full ? x.t : x.t.split(/(?<=。)/).filter(s => { re.lastIndex = 0; return re.test(s); }).join('');
        re.lastIndex = 0;
        return `<li class="item n tpara"><a class="where" href="#/read/${g.ch.id}/${x.si}/${x.pi}">${esc(g.ch.sections[x.si].title)}</a>
          <p class="txt">${mark(shown)}</p>
          <div class="row"><a class="linkish" href="#/read/${g.ch.id}/${x.si}/${x.pi}">本文で前後を読む</a><button class="linkish" data-tneta="${g.ch.id}|${x.si}|${x.pi}">ネタ帳へ</button></div></li>`;
      }).join('');
    };
    $$('#tres details').forEach(d => { if (d.open) fill(d); d.addEventListener('toggle', () => { if (d.open) fill(d); }); });
    $('#tres').onclick = e => {
      const b = e.target.closest('[data-tneta]'); if (!b) return;
      const [cid, si, pi] = b.dataset.tneta.split('|'); const s = chById(cid).sections[+si];
      const sel = String(window.getSelection() || '').trim();
      openNetaEditor({ cid, si: +si, pi: +pi, text: sel && s.paras[+pi].includes(sel) ? sel : s.paras[+pi] });
    };
    window.scrollTo(0, 0);
  }

  /* ---------- 論文下書きエディタ ---------- */
  const COLS = 24, ROWS = 25, SHEETS = 3;
  const TEMPLATE = `1．多面的な観点からの課題抽出
（1）〇〇の観点からの課題
（2）〇〇の観点からの課題
（3）〇〇の観点からの課題
2．最も重要と考える課題と解決策
　最も重要な課題は（　）である。その理由は
（1）解決策①
（2）解決策②
（3）解決策③
3．新たに生じうるリスクと対策
（1）波及効果・懸念事項
（2）対策
4．業務遂行に必要な要件
（1）技術者倫理の観点
（2）社会の持続性の観点
以上`;
  const lineCount = t => t.split('\n').reduce((a, l) => a + Math.max(1, Math.ceil([...l].length / COLS)), 0);
  function renderDraft(id) {
    S.drafts = S.drafts || [];
    let d = S.drafts.find(x => x.id === id) || S.drafts[0];
    if (!d) { d = { id: Date.now().toString(36), title: '', text: '', t: Date.now() }; S.drafts.unshift(d); save(); }
    view.innerHTML = `
      <h1 class="page-h">論文下書き</h1>
      <p class="muted small">答案用紙（${COLS}字×${ROWS}行×${SHEETS}枚＝${COLS * ROWS * SHEETS}字）の想定で行数を数えます。半角英数字も1マスとして計算します。</p>
      <div class="toolbar">
        <select id="dsel" aria-label="下書きを選ぶ">${S.drafts.map(x => `<option value="${x.id}"${x.id === d.id ? ' selected' : ''}>${esc(x.title || '無題の下書き')}</option>`).join('')}</select>
        <button class="btn ghost" id="dnew">新規</button><button class="btn ghost" id="ddel">削除</button>
      </div>
      <input type="text" id="dtitle" class="wide" placeholder="問題のテーマ（例：担い手確保に向けた建設分野の生産性向上）" value="${esc(d.title)}" aria-label="問題のテーマ">
      <div class="draft-tools">
        <button class="btn" id="dtpl">骨子テンプレートを挿入</button>
        <button class="btn" id="dneta">ネタ帳から挿入</button>
        <button class="btn ghost" id="dprev" aria-pressed="false">答案用紙で表示</button>
        <button class="btn ghost" id="dsave">テキストで保存</button>
      </div>
      <div class="meter" id="meter"></div>
      <div class="draft-wrap" id="dwrap"><textarea id="dtext" class="draft" spellcheck="false" aria-label="本文" placeholder="ここに論文を書きます。「骨子テンプレートを挿入」で必須科目Ⅰの一般的な設問構成の見出しが入ります。">${esc(d.text)}</textarea>
      <div id="sheetview" class="sheetview" hidden></div></div>
      <p class="footer-note">設問構成は年度・部門により異なる場合があります。実際の問題文の指示に合わせて見出しを調整してください。</p>`;
    const ta = $('#dtext');
    const meter = () => {
      const t = ta.value, chars = [...t.replace(/\n/g, '')].length, lines = lineCount(t), max = ROWS * SHEETS;
      const pct = Math.min(100, lines / max * 100);
      $('#meter').innerHTML = `<span class="mbar"><i style="width:${pct}%" class="${lines > max ? 'over' : lines >= max * 0.9 ? 'near' : ''}"></i><b style="left:33.33%"></b><b style="left:66.66%"></b></span>
        <span class="mlbl">${chars}字・<strong>${lines}</strong>/${max}行（${(lines / ROWS).toFixed(1)}枚）${lines > max ? '　<em>超過</em>' : ''}</span>`;
    };
    let t1;
    const persist = () => { clearTimeout(t1); t1 = setTimeout(() => { d.text = ta.value; d.title = $('#dtitle').value; d.t = Date.now(); save(); }, 400); };
    ta.oninput = () => { meter(); persist(); if (!$('#sheetview').hidden) drawSheet(); };
    $('#dtitle').oninput = () => { persist(); const o = $(`#dsel option[value="${d.id}"]`); if (o) o.textContent = $('#dtitle').value || '無題の下書き'; };
    $('#dsel').onchange = e => go('#/draft/' + e.target.value);
    $('#dnew').onclick = () => { const n = { id: Date.now().toString(36), title: '', text: '', t: Date.now() }; S.drafts.unshift(n); save(); go('#/draft/' + n.id); };
    $('#ddel').onclick = () => { if (!confirm('この下書きを削除しますか？')) return; S.drafts = S.drafts.filter(x => x !== d); save(); go('#/draft/' + (S.drafts[0] ? S.drafts[0].id : '')); if (!S.drafts.length) renderDraft(); };
    const insert = s => {
      s = s.replace(/注\d+/g, '');
      const a = ta.selectionStart, b = ta.selectionEnd, v = ta.value;
      const pre = a > 0 && v[a - 1] !== '\n' ? '\n' : '';
      ta.value = v.slice(0, a) + pre + s + v.slice(b);
      ta.selectionStart = ta.selectionEnd = a + pre.length + s.length; ta.focus(); ta.oninput();
    };
    $('#dtpl').onclick = () => insert(TEMPLATE);
    $('#dneta').onclick = () => {
      if (!S.neta.length) return toast('ネタ帳が空です。本文の段落をタップして追加できます。');
      const tags = TAGS.filter(t => S.neta.some(x => x.tag === t));
      openSheet(`<h2 id="sheet-title">ネタ帳から挿入</h2><p class="small muted">挿入はカーソル位置に入ります。そのまま使わず、自分の言葉に書き換えるのがおすすめです。</p>
        <div class="toolbar"><select id="pf"><option value="">すべて</option>${tags.map(t => `<option>${t}</option>`).join('')}</select></div><ul class="items" id="plist"></ul>`);
      const draw = () => {
        const f = $('#pf').value;
        $('#plist').innerHTML = S.neta.filter(x => !f || x.tag === f).map(x => `<li class="item n"><span class="tag">${esc(x.tag)}</span><span class="where">${esc(short(x.cid))} ${esc(chById(x.cid).sections[x.si].title)}</span>
          <p class="txt">${esc(x.text)}</p>${x.memo ? `<p class="memo">${esc(x.memo)}</p>` : ''}<button class="btn" data-ins="${x.id}">挿入</button></li>`).join('');
      };
      $('#pf').onchange = draw; draw();
      $('#plist').onclick = e => { const b = e.target.closest('[data-ins]'); if (!b) return; const x = S.neta.find(n => n.id === b.dataset.ins); closeSheet(); insert(x.text); toast('挿入しました'); };
    };
    const drawSheet = () => {
      const rows = [];
      ta.value.split('\n').forEach(l => { const cs = [...l]; if (!cs.length) rows.push([]); for (let i = 0; i < cs.length; i += COLS) rows.push(cs.slice(i, i + COLS)); });
      const total = Math.max(ROWS * SHEETS, Math.ceil(rows.length / ROWS) * ROWS);
      let html = '';
      for (let r = 0; r < total; r++) {
        if (r % ROWS === 0) html += `${r ? '</div>' : ''}<div class="sheet-page"><div class="sheet-h">${r / ROWS + 1}枚目${r >= ROWS * SHEETS ? '（超過）' : ''}</div>`;
        const cells = rows[r] || [];
        html += `<div class="gl${r >= ROWS * SHEETS ? ' over' : ''}"><span class="ln">${r % ROWS + 1}</span>${Array.from({ length: COLS }, (_, i) => `<span class="cell">${esc(cells[i] || '')}</span>`).join('')}</div>`;
      }
      $('#sheetview').innerHTML = html + '</div>';
    };
    const setPv = on => { const sv = $('#sheetview'); sv.hidden = !on; $('#dwrap').classList.toggle('pv', on); $('#dprev').setAttribute('aria-pressed', String(on)); $('#dprev').className = 'btn ' + (on ? 'on' : 'ghost'); $('#dprev').textContent = on ? '答案用紙を閉じる' : '答案用紙で表示'; if (on) drawSheet(); S.pv = on; save(); };
    $('#dprev').onclick = () => setPv($('#sheetview').hidden);
    if (S.pv) setPv(true);
    $('#dsave').onclick = () => download(`${(d.title || '論文下書き').slice(0, 30)}.txt`, '\ufeff' + (d.title ? `【${$('#dtitle').value}】\n` : '') + ta.value);
    meter();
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
    view.innerHTML = `<h1 class="page-h">本文検索</h1><p class="small"><a class="linkish" href="#/terms">重要語句の一覧</a>　<a class="linkish" href="#/quiz">4択クイズ</a></p>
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
