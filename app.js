/* 白書ノート — 令和8年版 国土交通白書 読書アプリ（オフライン動作・依存ライブラリなし） */
(function () {
  'use strict';
  const D = window.HAKUSHO, CH = D.chapters;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const view = $('#view'), rail = $('#rail');
  const CPM = 500; // 1分あたりの読書文字数（目安）
  const VER = 4;

  /* ---------- データ前処理 ---------- */
  const short = id => id === 'intro' ? '序' : id.replace(/^p1c/, 'Ⅰ-').replace(/^p2c/, 'Ⅱ-');
  const chById = id => CH.find(c => c.id === id);
  const secKey = (cid, si) => cid + ':' + si;
  const FIGS = []; // 図表一覧
  let TOTAL = 0;
  CH.forEach(ch => ch.sections.forEach((sec, si) => {
    sec.paras = []; sec.ppg = []; sec.cols = [];
    let n = 0, pmax = sec.page;
    const walk = (arr, col) => arr.forEach(b => {
      const t = b[0];
      if (t === 'col') { b[1].ci = sec.cols.length; sec.cols.push(b[1]); walk(b[1].items, b[1]); return; }
      if (t === 'fig') {
        pmax = Math.max(pmax, b[3]);
        if (b[4]) FIGS.push({ id: b[4], num: b[1], title: b[2], pg: b[3], w: b[5], h: b[6], cid: ch.id, si, near: n });
        return;
      }
      if (typeof b[2] === 'number') pmax = Math.max(pmax, b[2]);
      if (t === 'p' || t === 'cp') {
        b.pi = n++; b.col = col; sec.paras.push(b[1]); sec.ppg.push(b[2]);
        (b[3] || []).forEach(x => { pmax = Math.max(pmax, x[1]); });
      }
    });
    walk(sec.blocks, null);
    sec.pend = pmax;
    sec.pcum = []; let acc = 0;
    sec.paras.forEach(t => { sec.pcum.push(acc); acc += t.length; });
    sec.ptotal = Math.max(1, acc);
    sec.min = Math.max(1, Math.round(acc / CPM));
    TOTAL += sec.ptotal;
  }));
  const pageRange = s => s.pend > s.page ? `p.${s.page}–${s.pend}` : `p.${s.page}`;

  /* ---------- 保存（端末内） ---------- */
  const KEY = 'hakusho-r8:v2';
  const defaults = () => ({ ver: VER, read: {}, pos: null, secpos: {}, secmax: {}, memos: [], myterms: {}, sum: {}, drafts: [], log: {}, showMemo: true, figs: true, known: {}, weak: {}, fs: 17, skim: false, nums: false, kw: true, rate: 1.2 });
  let S = defaults();
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s) S = Object.assign(S, s);
    else { const o = JSON.parse(localStorage.getItem('hakusho-r8:v1') || 'null'); if (o) { S.read = o.read || {}; S.known = o.known || {}; S.weak = o.weak || {}; } }
  } catch (e) { }
  const anchorOf = (cid, si, pi) => { const c = chById(cid); const s = c && c.sections[si]; return s && s.paras[pi] ? s.paras[pi].slice(0, 16) : ''; };
  // 段落の位置を、段落冒頭の文字列（アンカー）で補正する
  function reanchor(x, hint) {
    const c = chById(x.cid); const s = c && c.sections[x.si]; if (!s) return;
    if (x.a && s.paras[x.pi] && s.paras[x.pi].startsWith(x.a)) return;
    let k = -1;
    if (x.a) k = s.paras.findIndex(p => p.startsWith(x.a));
    if (k < 0 && hint) { const h = hint.replace(/^「|」$/g, '').slice(0, 20); if (h.length >= 6) k = s.paras.findIndex(p => p.includes(h)); }
    if (k >= 0) x.pi = k;
    x.pi = Math.max(0, Math.min(x.pi || 0, s.paras.length - 1));
    x.a = s.paras[x.pi] ? s.paras[x.pi].slice(0, 16) : '';
  }
  function migrate(x) {
    // 旧ネタ帳・旧メモ（抜き書き・分類つき）をシンプルな付箋へ
    const old = (x.memos || []).concat((x.neta || []).map(n => ({ id: n.id, cid: n.cid, si: n.si, pi: n.pi, quote: n.text, text: n.memo, t: n.t })));
    const seen = new Set();
    x.memos = old.filter(m => m && m.cid && !seen.has(m.id) && seen.add(m.id)).map(m => {
      const text = [m.quote ? `「${m.quote}」` : '', m.text || ''].filter(Boolean).join('\n');
      const r = { id: m.id, cid: m.cid, si: m.si, pi: m.pi || 0, a: m.a || '', text, t: m.t || Date.now() };
      if ((x.ver || 0) < VER) reanchor(r, m.quote || ''); else reanchor(r);
      return r;
    }).filter(m => m.text);
    delete x.neta; delete x.marks;
    if (x.pos) reanchor(x.pos);
    x.myterms = x.myterms || {}; x.secmax = x.secmax || {}; x.log = x.log || {};
    if ((x.ver || 0) < VER) { x.secpos = {}; }
    x.ver = VER;
    return x;
  }
  migrate(S);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } };
  save();
  const applyPrefs = () => {
    document.documentElement.style.setProperty('--fs', S.fs + 'px');
    document.body.classList.toggle('skim', S.skim);
    document.body.classList.toggle('nums', S.nums);
    document.body.classList.toggle('kwoff', !S.kw);
    document.body.classList.toggle('memooff', S.showMemo === false);
  };
  applyPrefs();

  /* ---------- 進捗 ---------- */
  const secFrac = (cid, si) => (S.read[cid] || []).includes(si) ? 1 : Math.min(1, (S.secmax || {})[secKey(cid, si)] || 0);
  function chapterFrac(ch) { let a = 0, t = 0; ch.sections.forEach((s, si) => { a += s.ptotal * secFrac(ch.id, si); t += s.ptotal; }); return t ? a / t : 0; }
  function overall() {
    let a = 0, secs = 0, done = 0;
    CH.forEach(ch => ch.sections.forEach((s, si) => { const f = secFrac(ch.id, si); a += s.ptotal * f; secs++; if (f >= 1) done++; }));
    return { frac: a / TOTAL, readChars: a, secs, done, leftMin: Math.round((TOTAL - a) / CPM) };
  }
  const pct = f => (Math.floor(f * 1000) / 10).toFixed(1) + '%';
  const hm = min => min >= 60 ? `${Math.floor(min / 60)}時間${min % 60 ? (min % 60) + '分' : ''}` : `${min}分`;
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function logAdd(sec, chars) {
    S.log = S.log || {}; const k = dayKey(); const e = S.log[k] = S.log[k] || { s: 0, c: 0 };
    e.s += sec || 0; e.c += Math.round(chars || 0);
    const ks = Object.keys(S.log).sort(); while (ks.length > 120) delete S.log[ks.shift()];
  }

  /* ---------- 用語 ---------- */
  const TERMS = [];
  CH.forEach(ch => ch.terms.forEach(t => TERMS.push(Object.assign({ ch: ch.id, chLabel: ch.label }, t))));
  const byKey = new Map();
  TERMS.forEach(t => [t.t].concat(t.a || []).forEach(k => { if (!byKey.has(k)) byKey.set(k, t); }));
  let keys = [], KWRE = /$^/g;
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const NUM = '(?:約|最大|最小|過去最高の)?[0-9０-９][0-9０-９,，.．]*(?:％|%|兆円|億円|万円|千円|円|万人|億人|千人|人|万件|件|万km|km|倍|割|か所|箇所|社|団体|水系|港|地域|事業者|万戸|戸|万トン|トン|万台|台|機関|計画|両|隻|便)';
  let TOKEN = null;
  function buildTokens() {
    const all = [...byKey.keys()].concat(Object.keys(S.myterms || {}));
    keys = [...new Set(all)].sort((a, b) => b.length - a.length);
    const alt = keys.map(reEsc).join('|') || '(?!)';
    KWRE = new RegExp(alt, 'g');
    TOKEN = new RegExp('(' + alt + ')|注(\\d{1,3})|(' + NUM + ')', 'g');
  }
  buildTokens();
  const noteNo = s => { const m = s.match(/^注\s*(\d+)/); return m ? m[1] : null; };

  /* ---------- 本文の描画 ---------- */
  function rich(text, notes, nk) {
    let html = '', last = 0;
    text.replace(TOKEN, (m, kw, n, num, idx) => {
      html += esc(text.slice(last, idx));
      if (kw) { const mine = !!(S.myterms || {})[kw]; html += `<mark class="kw${mine ? ' my' : ''}" data-term="${esc(kw)}" tabindex="-1">${esc(kw)}</mark>`; }
      else if (n) html += notes && notes.some(x => noteNo(x) === n) ? `<sup class="note" data-note="${nk || ''}${n}" tabindex="0">注${n}</sup>` : esc(m);
      else html += `<span class="num">${esc(num)}</span>`;
      last = idx + m.length; return m;
    });
    return html + esc(text.slice(last));
  }
  // text[a,b) を描画。ページの切れ目（pb）に原本ページ番号を差し込む
  function richSeg(text, a, b, notes, nk, pb, atStart) {
    let html = '', cur = a;
    (pb || []).forEach(([off, pg]) => {
      if ((off > a || (atStart && off === a)) && off < b) { html += rich(text.slice(cur, off), notes, nk) + `<span class="pgbr" title="ここから原本${pg}ページ">p.${pg}</span>`; cur = off; }
    });
    return html + rich(text.slice(cur, b), notes, nk);
  }
  let MARK = null; // 前回読んでいた位置（表示用）
  function memoHtml(cid, si, pi) {
    const ms = (S.memos || []).filter(x => x.cid === cid && x.si === si && x.pi === pi).sort((a, b) => a.t - b.t);
    return `<div class="memos" data-for="${pi}">${ms.map(x => `<div class="sticky" data-memo="${x.id}"><div class="st-text" role="button" tabindex="0" aria-label="付箋を編集">${esc(x.text)}</div><span class="st-date">${new Date(x.t).toLocaleDateString('ja-JP')}</span></div>`).join('')}</div>`;
  }
  function para(b, sec, cid, si) {
    const text = b[1], pi = b.pi, pb = b[3], col = b.col;
    const notes = col ? col.notes : sec.notes, nk = col ? `c${col.ci}:` : '';
    const m = text.match(/^[\s\S]*?。/);
    const L = m ? m[0].length : text.length;
    const rib = MARK && MARK.cid === cid && MARK.si === si && MARK.pi === pi
      ? `<span class="ribbon" style="top:${(MARK.r * 100).toFixed(1)}%" title="前回ここまで読みました"></span>` : '';
    const has = (S.memos || []).some(x => x.cid === cid && x.si === si && x.pi === pi);
    return `<p class="body${has ? ' has-memo' : ''}" data-pi="${pi}" id="p-${pi}"><span class="lead">${richSeg(text, 0, L, notes, nk, pb, false)}</span>${L < text.length ? `<span class="rest">${richSeg(text, L, text.length, notes, nk, pb, true)}</span><button class="more" data-more tabindex="-1">…続き</button>` : ''}${rib}</p>${memoHtml(cid, si, pi)}`;
  }
  function figHtml(b) {
    const [, num, title, pg, img, w, h] = b;
    const label = (num ? num + ' ' : '') + title;
    const cap = `<figcaption>${num ? `<b>${esc(num)}</b>` : ''}<span>${esc(title)}</span><span class="fpg">p.${pg}</span></figcaption>`;
    if (!img || S.figs === false) return `<figure class="fig noimg"${img ? ` id="fig-${img}"` : ''}>${cap}</figure>`;
    return `<figure class="fig" id="fig-${img}">${cap}<button class="fimg" data-figopen="${img}" aria-label="${esc(label)}を拡大"><img alt="${esc(label)}" width="${w}" height="${h}" style="max-width:min(100%,${Math.round(w * 0.85)}px)" data-src="${img}"></button></figure>`;
  }
  function renderBlocks(sec, cid, si) {
    const out = []; let h = 0, last = sec.page;
    const pgline = pg => { if (pg > last) { out.push(`<div class="pgline" aria-hidden="true"><span>p.${pg}</span></div>`); last = pg; } };
    sec.blocks.forEach(b => {
      const t = b[0];
      if (t === 'h2') { pgline(b[2]); out.push(`<h3 class="h2" id="h-${h++}">${esc(b[1])}</h3>`); }
      else if (t === 'h3') { pgline(b[2]); out.push(`<h4 class="h3" id="h-${h++}">${esc(b[1])}</h4>`); }
      else if (t === 'h4') { pgline(b[2]); out.push(`<h5 class="h4">${esc(b[1])}</h5>`); }
      else if (t === 'p') { pgline(b[2]); out.push(para(b, sec, cid, si)); (b[3] || []).forEach(x => { last = Math.max(last, x[1]); }); }
      else if (t === 'fig') { pgline(b[3]); out.push(figHtml(b)); }
      else if (t === 'col') {
        const c = b[1];
        pgline(c.pg);
        let cmax = c.pg;
        c.items.forEach(x => { cmax = Math.max(cmax, x[0] === 'fig' ? x[3] : x[2]); (x[3] && x[0] === 'cp' ? x[3] : []).forEach(y => { cmax = Math.max(cmax, y[1]); }); });
        out.push(`<aside class="column" id="col-${c.ci}"><div class="col-kind">${esc(c.kind || 'コラム')}<span>${cmax > c.pg ? `p.${c.pg}–${cmax}` : `p.${c.pg}`}</span></div>
          ${c.title ? `<h4 class="ctitle">${esc(c.title)}</h4>` : ''}${c.sub ? `<p class="csub">${esc(c.sub)}</p>` : ''}
          ${c.items.map(x => x[0] === 'ch' ? `<h5 class="ch">${esc(x[1])}</h5>` : x[0] === 'fig' ? figHtml(x) : para(x, sec, cid, si)).join('')}
          ${c.notes.length ? `<ol class="cnotes">${c.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ol>` : ''}</aside>`);
      }
    });
    return out.join('');
  }

  /* ---------- 図表の読み込み（章ごとのファイルを必要な時だけ） ---------- */
  const figLoad = {};
  function ensureFigs(cid) {
    const ch = chById(cid);
    if (!ch || !ch.figs) return Promise.resolve(false);
    if (figLoad[cid]) return figLoad[cid];
    return figLoad[cid] = new Promise(res => {
      const s = document.createElement('script');
      s.src = `figs-${cid}.js`; s.async = true;
      s.onload = () => res(true);
      s.onerror = () => { delete figLoad[cid]; res(false); };
      document.head.appendChild(s);
    });
  }
  const figSrc = id => (window.HFIG || {})[id];
  function fillFigs(root, cids) {
    const imgs = $$('img[data-src]', root); if (!imgs.length) return;
    Promise.all([...new Set(cids)].map(ensureFigs)).then(() => {
      imgs.forEach(im => {
        const d = figSrc(im.dataset.src);
        if (d) { im.src = d; im.removeAttribute('data-src'); }
        else { const f = im.closest('figure'); if (f) f.classList.add('missing'); }
      });
    });
  }
  // 拡大表示
  let figv = null;
  function openFig(id, opts) {
    const f = FIGS.find(x => x.id === id); if (!f) return;
    const list = (opts && opts.list) || FIGS.filter(x => x.cid === f.cid);
    const idx = list.findIndex(x => x.id === id);
    if (!figv) { figv = document.createElement('div'); figv.id = 'figv'; figv.className = 'figv'; figv.setAttribute('role', 'dialog'); figv.setAttribute('aria-modal', 'true'); document.body.appendChild(figv); }
    const lastF = document.activeElement;
    figv.innerHTML = `<div class="figv-bar">
        <button class="btn ghost" data-fv="close">閉じる</button>
        <span class="figv-cap"><b>${esc(f.num)}</b> ${esc(f.title)} <span class="muted">p.${f.pg}</span></span>
        <button class="btn ghost" data-fv="zoom" aria-pressed="false">拡大</button>
      </div>
      <div class="figv-body"><img alt="${esc(f.num + ' ' + f.title)}" src="${figSrc(id) || ''}"></div>
      <div class="figv-foot">
        ${idx > 0 ? '<button class="btn ghost" data-fv="prev">‹ 前の図表</button>' : '<span></span>'}
        ${opts && opts.link ? `<a class="btn" href="#/read/${f.cid}/${f.si}/fig-${f.id}">本文で読む</a>` : '<span></span>'}
        ${idx < list.length - 1 ? '<button class="btn ghost" data-fv="next">次の図表 ›</button>' : '<span></span>'}
      </div>`;
    figv.hidden = false; document.body.classList.add('figv-open');
    if (!figSrc(id)) ensureFigs(f.cid).then(() => { const im = $('.figv-body img', figv); if (im) im.src = figSrc(id) || ''; });
    const close = () => { figv.hidden = true; document.body.classList.remove('figv-open'); document.removeEventListener('keydown', key); if (lastF && lastF.focus) lastF.focus({ preventScroll: true }); };
    const key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight' && idx < list.length - 1) openFig(list[idx + 1].id, opts); if (e.key === 'ArrowLeft' && idx > 0) openFig(list[idx - 1].id, opts); };
    document.addEventListener('keydown', key);
    figv.onclick = e => {
      const b = e.target.closest('[data-fv]'); 
      if (e.target.closest('a')) { close(); return; }
      if (!b) { if (e.target === figv || e.target.classList.contains('figv-body')) close(); return; }
      const a = b.dataset.fv;
      if (a === 'close') close();
      if (a === 'zoom') { const z = figv.classList.toggle('zoom'); b.setAttribute('aria-pressed', String(z)); b.textContent = z ? '全体' : '拡大'; }
      if (a === 'prev') { document.removeEventListener('keydown', key); openFig(list[idx - 1].id, opts); }
      if (a === 'next') { document.removeEventListener('keydown', key); openFig(list[idx + 1].id, opts); }
    };
    $('[data-fv="close"]', figv).focus();
  }

  /* ---------- 左の章タブ ---------- */
  function renderRail(cid, si) {
    const o = overall();
    const parts = [['序', ''], ['Ⅰ', '第Ⅰ部 経済成長を牽引するハード・ソフトのインフラ'], ['Ⅱ', '第Ⅱ部 国土交通行政の動向']];
    rail.innerHTML = `<div class="rail-top">
        <a class="rail-prog" href="#/notes/prog" title="進捗を見る"><span>全体 <b>${pct(o.frac)}</b>　読了 ${o.done}/${o.secs}節</span><span class="pbar"><i style="width:${(o.frac * 100).toFixed(1)}%"></i></span></a>
        <button class="btn ghost rail-pinbtn" id="pinbtn" aria-pressed="${!!S.pin}">${S.pin ? '固定を外す' : '常に表示'}</button>
      </div>
      <a class="rail-link" href="#/figs">図表一覧（${FIGS.length}）</a>` + parts.map(([p, label]) =>
      (label ? `<div class="rpart">${label}</div>` : '') + CH.filter(c => c.part === p).map(ch => {
        const f = chapterFrac(ch);
        const cur = ch.id === cid;
        return `<a class="rtab" href="#/read/${ch.id}/${cur ? si : lastSec(ch.id)}" ${cur ? 'aria-current="true"' : ''} title="${esc(ch.label + ' ' + ch.title)}">
          <span class="rno">${short(ch.id)}</span><span class="rtitle">${esc(ch.title)}<small>p.${ch.pages[0]}–${ch.pages[1]}・${Math.round(f * 100)}%</small></span>
          <span class="rbar"><i style="width:${(f * 100).toFixed(1)}%"></i></span></a>
          ${cur ? `<ol class="rsecs">${ch.sections.map((s, i) => `<li><a href="#/read/${ch.id}/${i}" ${i === si ? 'aria-current="true"' : ''}>
            <span class="ck">${secFrac(ch.id, i) >= 1 ? '✓' : ''}</span><span>${esc(s.title)}<small>${pageRange(s)}</small></span><span class="min">${s.min}分</span></a>${i === si ? subHeads(s) : ''}</li>`).join('')}</ol>` : ''}`;
      }).join('')).join('');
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
    if (e.target.closest('a[href^="#/"],[data-jump]')) setTimeout(closeRail, 60);
  });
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
  let tx = null, ty = 0, tdone = false;
  document.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || !sheet.hidden || (figv && !figv.hidden) || e.target.closest('input,textarea,select,.act')) { tx = null; return; }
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
    document.body.classList.toggle('wide-page', name === 'draft' || name === 'figs');
    const tab = !name || name === 'read' ? 'read' : (name === 'quiz' || name === 'terms' || name === 'figs') ? 'search' : name;
    const cur = $(`.tabs a[data-tab="${tab}"]`); if (cur) cur.setAttribute('aria-current', 'page');
    closeSheet(); hideAct(); if (figv && !figv.hidden) { figv.hidden = true; document.body.classList.remove('figv-open'); }
    if (!pinned()) { document.body.classList.remove('rail-open'); handle.setAttribute('aria-expanded', 'false'); }
    if (SP.on && !SP.cont) spStop();
    document.body.classList.toggle('reading', tab === 'read'); applyPin();
    if (name === 'read') {
      const target = c === 'end' ? 'end' : (c && c.startsWith('fig-')) ? c : c != null && c !== '' ? +c : null;
      return renderReader(a, +b || 0, target, d != null ? +d / 1000 : null);
    }
    R = null;
    if (name === 'notes') return renderNotes(a);
    if (name === 'theme') return renderTheme(a || 'ninaite');
    if (name === 'draft') return renderDraft(a);
    if (name === 'terms') return renderTerms(a);
    if (name === 'quiz') return renderQuiz(a);
    if (name === 'search') return renderSearch(a);
    if (name === 'figs') return renderFigs(a);
    const p = S.pos && chById(S.pos.cid) ? S.pos : { cid: 'intro', si: 0 };
    history.replaceState(null, '', `#/read/${p.cid}/${p.si}`);
    route();
  }
  window.addEventListener('hashchange', route);

  /* ---------- 読書ビュー ---------- */
  let R = null;
  function renderReader(cid, si, target, r) {
    const ch = chById(cid); if (!ch) return go('#/');
    si = Math.max(0, Math.min(si, ch.sections.length - 1));
    const sec = ch.sections[si], key = secKey(cid, si);
    const idx = CH.indexOf(ch);
    const prev = si > 0 ? `#/read/${cid}/${si - 1}` : idx > 0 ? `#/read/${CH[idx - 1].id}/${CH[idx - 1].sections.length - 1}` : '';
    const next = si < ch.sections.length - 1 ? `#/read/${cid}/${si + 1}` : CH[idx + 1] ? `#/read/${CH[idx + 1].id}/0` : '';
    const done = (S.read[cid] || []).includes(si);
    const heads = sec.blocks.filter(b => b[0] === 'h2' || b[0] === 'h3');
    MARK = S.pos && S.pos.cid === cid && S.pos.si === si ? Object.assign({}, S.pos) : null;
    view.innerHTML = `
      <div class="reader-bar">
        <div class="rb-row">
          <button class="btn ghost" id="brail" aria-label="章の一覧を開く">目次</button>
          <select id="secsel" aria-label="節を選ぶ">${ch.sections.map((s, i) => `<option value="${i}"${i === si ? ' selected' : ''}>${secFrac(cid, i) >= 1 ? '✓ ' : ''}${esc(s.title)}（${pageRange(s)}）</option>`).join('')}</select>
          <button class="btn ${S.skim ? 'on' : 'ghost'}" id="bskim" aria-pressed="${S.skim}" title="各段落の冒頭1文だけを表示">要点</button>
          ${'speechSynthesis' in window ? `<button class="btn ${SP.on ? 'on' : 'ghost'}" id="bspeak" aria-pressed="${SP.on}">${SP.on ? '停止' : '読上'}</button>` : ''}
          <button class="btn ghost" id="bopt" aria-label="表示設定">表示</button>
        </div>
        <div class="prog"><span class="pgnow" id="pgnow">p.${sec.page}</span><span class="bar"><i id="pbar"></i></span><span class="lbl" id="plbl"></span></div>
      </div>
      <article class="article" id="art">
        <p class="crumb">${esc(ch.label)}　${esc(ch.title)}</p>
        <h2 class="sec-title">${esc(sec.title)}</h2>
        <p class="sec-meta">原本 ${pageRange(sec)}　約${sec.min}分　${heads.length ? `<button class="linkish" id="bol">見出し一覧</button>` : ''}</p>
        ${si === 0 && ch.summary.length ? `<section class="summary"><h3>この章の要点</h3><ul>${ch.summary.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''}
        ${!S.hint4 ? `<p class="hint-box">章の一覧は右へスワイプ（PCは画面左端へカーソル）。段落をタップすると「調べる」「付箋」「読み上げ」ができます。読んだ位置は自動で記録され、次回は赤いしおりの所から再開します。図表はタップで拡大できます。<button class="linkish" id="hintok">閉じる</button></p>` : ''}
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
    R = { cid, si, sec, ch, key, next, paras: $$('#art p.body'), user: false };
    renderRail(cid, si);
    fillFigs(view, [cid]);
    $('#brail').onclick = () => openRail(false);
    let sumT;
    $('#mysum').oninput = e => { clearTimeout(sumT); sumT = setTimeout(() => { S.sum = S.sum || {}; S.sum[key] = { text: e.target.value, t: Date.now() }; save(); $('#mysumst').textContent = '保存しました'; }, 500); };
    $('#secsel').onchange = e => go(`#/read/${cid}/${e.target.value}`);
    $('#bskim').onclick = () => { const anchor = currentPara(); S.skim = !S.skim; save(); applyPrefs(); $('#bskim').className = 'btn ' + (S.skim ? 'on' : 'ghost'); $('#bskim').setAttribute('aria-pressed', S.skim); if (anchor) scrollToPara(anchor.pi, 0); toast(S.skim ? '要点読み：各段落の冒頭1文を表示' : '全文表示に戻しました'); };
    if ($('#bspeak')) $('#bspeak').onclick = () => SP.on ? spStop() : spStart(currentPara() ? currentPara().pi : null);
    $('#bopt').onclick = openOptions;
    if ($('#bol')) $('#bol').onclick = () => openSheet(`<h2 id="sheet-title">見出し一覧</h2><ul class="items">${heads.map((b, i) => `<li><a class="where" href="#" data-jump="h-${i}" style="${b[0] === 'h3' ? 'padding-left:1em;font-weight:400' : ''}">${esc(b[1])}<span class="muted small">　p.${b[2]}</span></a></li>`).join('')}</ul>`);
    if ($('#hintok')) $('#hintok').onclick = () => { S.hint4 = true; save(); $('.hint-box').remove(); };
    $('#markread').onclick = () => { setRead(cid, si, !(S.read[cid] || []).includes(si)); const cp = currentPara(); renderReader(cid, si, cp ? cp.pi : 0, cp ? cp.r : 0); };

    requestAnimationFrame(() => {
      if (target === 'end') { const b = $('#mysumbox'); window.scrollTo(0, window.scrollY + b.getBoundingClientRect().top - lineY()); $('#mysum').focus({ preventScroll: true }); }
      else if (typeof target === 'string' && target.startsWith('fig-')) { const el = document.getElementById(target); if (el) { window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - lineY()); el.classList.add('flash-target'); } }
      else if (target != null && R.paras[target]) { scrollToPara(target, r != null ? r : 0, true); }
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
  function pageAt(pi, r) {
    const s = R.sec, b = findPara(s, pi);
    let pg = s.ppg[pi] || s.page;
    if (b && b[3]) { const off = s.paras[pi].length * r; b[3].forEach(([o, p]) => { if (o <= off) pg = p; }); }
    return pg;
  }
  function findPara(sec, pi) {
    let hit = null;
    const walk = arr => arr.forEach(b => { if (hit) return; if (b[0] === 'col') walk(b[1].items); else if (b.pi === pi) hit = b; });
    walk(sec.blocks); return hit;
  }
  let saveT = 0, ticking = false, lastActive = 0;
  function onScroll() {
    if (!R || !document.body.classList.contains('reading')) return;
    const art = $('#art'); if (!art) return;
    const s = R.sec, cp = currentPara();
    let frac = 0;
    if (cp) frac = Math.min(1, (s.pcum[cp.pi] + s.paras[cp.pi].length * cp.r) / s.ptotal);
    const top = art.getBoundingClientRect().top + window.scrollY;
    const atEnd = (window.scrollY + innerHeight - top) / art.offsetHeight > 0.985;
    if (atEnd) frac = 1;
    const left = Math.max(0, Math.ceil(s.ptotal * (1 - frac) / CPM));
    $('#pbar').style.width = (frac * 100).toFixed(1) + '%';
    const o = overall();
    $('#plbl').textContent = `この節 ${Math.round(frac * 100)}%・残り約${left}分　全体 ${pct(o.frac)}`;
    if (cp) $('#pgnow').textContent = 'p.' + pageAt(cp.pi, cp.r);
    if (cp && R.user) {
      clearTimeout(saveT);
      saveT = setTimeout(() => savePos(cp.pi, cp.r, frac), 400);
    }
    if (R.user && atEnd && !(S.read[R.cid] || []).includes(R.si)) {
      setRead(R.cid, R.si, true); toast('この節を読了として記録しました');
      const b = $('#markread'); if (b) { b.textContent = '✓ 読了'; b.className = 'btn done'; }
      renderRail(R.cid, R.si);
    }
  }
  function savePos(pi, r, frac) {
    if (!R) return;
    const a = anchorOf(R.cid, R.si, pi);
    S.secpos[R.key] = { pi, r: +r.toFixed(3), a, t: Date.now() };
    S.pos = { cid: R.cid, si: R.si, pi, r: +r.toFixed(3), a, t: Date.now() };
    const old = (S.secmax || {})[R.key] || 0;
    if (frac > old) { S.secmax[R.key] = +frac.toFixed(4); logAdd(0, (frac - old) * R.sec.ptotal); }
    save();
  }
  function setRead(cid, si, v) {
    const arr = S.read[cid] = S.read[cid] || [];
    const i = arr.indexOf(si);
    if (v && i < 0) { arr.push(si); const k = secKey(cid, si), s = chById(cid).sections[si], old = S.secmax[k] || 0; if (old < 1) { logAdd(0, (1 - old) * s.ptotal); S.secmax[k] = 1; } }
    if (!v && i >= 0) { arr.splice(i, 1); }
    save();
  }
  window.addEventListener('scroll', () => { if (!act.hidden && Math.abs(window.scrollY - actY) > 60) hideAct(); if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; onScroll(); }); } }, { passive: true });
  ['wheel', 'touchmove', 'keydown'].forEach(ev => window.addEventListener(ev, () => { if (R) { R.user = true; lastActive = Date.now(); } }, { passive: true }));
  // 読書時間（読書画面で操作がある間だけ数える）
  setInterval(() => {
    if (document.visibilityState !== 'visible' || !R || !document.body.classList.contains('reading')) return;
    if (Date.now() - lastActive < 90000 || SP.on) { logAdd(15, 0); save(); }
  }, 15000);

  /* ---------- 段落アクション（調べる・付箋・読み上げ） ---------- */
  const act = $('#act');
  let actCtx = null, actY = 0;
  function showAct(x, y, ctx) {
    actCtx = ctx; actY = window.scrollY;
    const lw = ctx.sel && ctx.sel.length <= 30 ? { word: ctx.sel.replace(/\s+/g, ''), alts: [] } : ctx.word;
    actCtx.look = lw;
    act.innerHTML = `${lw ? `<button data-a="look" class="look">調べる「${esc(lw.word.length > 12 ? lw.word.slice(0, 12) + '…' : lw.word)}」</button>` : ''}
      <button data-a="memo">付箋</button>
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
    if (b.dataset.a === 'look') return showLookup(c.look.word, c.look.alts);
    if (b.dataset.a === 'memo') return stickyNew(c.pi);
    if (b.dataset.a === 'speak') return spStart(c.pi);
    if (b.dataset.a === 'copy') copyText(`${text}\n（${srcLabel(R.cid, R.si)} p.${pageAt(c.pi, c.r)}）`);
  });
  const snipAt = (t, r) => { const i = Math.floor(t.length * r); return t.slice(Math.max(0, i - 15), i + 45); };
  function refreshPara(pi) {
    const el = R.paras[pi]; if (!el) return;
    const b = findPara(R.sec, pi); if (!b) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = para(b, R.sec, R.cid, R.si);
    const nu = tmp.querySelector('p'), nm = tmp.querySelector('.memos');
    if (el.classList.contains('open')) nu.classList.add('open');
    const old = el.nextElementSibling; if (old && old.classList.contains('memos')) old.replaceWith(nm); else el.after(nm);
    el.replaceWith(nu); R.paras[pi] = nu;
  }
  const srcLabel = (cid, si) => { const ch = chById(cid), s = ch.sections[si]; return `${ch.label} ${s.title}`; };

  /* ---------- 付箋（段落の下に貼る短いメモ） ---------- */
  function stickyEditor(box, memo) {
    if (S.showMemo === false) { S.showMemo = true; save(); applyPrefs(); }
    const ed = document.createElement('div');
    ed.className = 'sticky editing';
    ed.innerHTML = `<textarea class="st-input" rows="2" maxlength="400" aria-label="付箋のメモ" placeholder="気づき・疑問など（自動で保存）">${esc(memo ? memo.text : '')}</textarea>
      <div class="st-row">${memo ? '<button type="button" class="st-del">削除</button>' : ''}<span class="st-hint">枠の外をタップで保存</span><button type="button" class="st-ok">保存</button></div>`;
    if (memo) { const old = box.querySelector(`[data-memo="${memo.id}"]`); old.replaceWith(ed); } else box.appendChild(ed);
    const ta = $('textarea', ed); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    const pi = +box.dataset.for;
    let done = false;
    const finish = (del) => {
      if (done) return; done = true;
      const v = ta.value.trim();
      if (memo) {
        if (del || !v) { S.memos = S.memos.filter(x => x !== memo); toast('付箋を削除しました'); }
        else if (v !== memo.text) { memo.text = v; memo.t = Date.now(); }
      } else if (v && !del) {
        S.memos.push({ id: Date.now().toString(36), cid: R.cid, si: R.si, pi, a: anchorOf(R.cid, R.si, pi), text: v, t: Date.now() });
        toast('付箋を貼りました');
      }
      save(); refreshPara(pi);
    };
    $('.st-ok', ed).onclick = () => finish(false);
    if ($('.st-del', ed)) $('.st-del', ed).onmousedown = e => e.preventDefault();
    if ($('.st-del', ed)) $('.st-del', ed).onclick = () => finish(true);
    ta.addEventListener('blur', () => setTimeout(() => { if (!ed.contains(document.activeElement)) finish(false); }, 150));
    ta.addEventListener('keydown', e => { if (e.key === 'Escape') { ta.value = memo ? memo.text : ''; finish(false); } if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) finish(false); });
  }
  function stickyNew(pi) {
    const box = $(`.memos[data-for="${pi}"]`, view); if (!box) return;
    stickyEditor(box, null);
  }
  // 本文以外（テーマ横断など）から付箋を貼る
  function stickySheet(item) {
    openSheet(`<h2 id="sheet-title">付箋を貼る</h2><p class="src">${esc(srcLabel(item.cid, item.si))}</p>
      <p class="mq-big">${esc((chById(item.cid).sections[item.si].paras[item.pi] || '').slice(0, 80))}…</p>
      <textarea id="ss-text" rows="3" maxlength="400" placeholder="気づき・疑問など"></textarea>
      <div class="row" style="margin-top:.6rem"><button class="btn primary" id="ss-ok">貼る</button></div>`);
    setTimeout(() => $('#ss-text') && $('#ss-text').focus(), 50);
    $('#ss-ok').onclick = () => {
      const v = $('#ss-text').value.trim(); if (!v) return toast('メモが空です');
      S.memos.push({ id: Date.now().toString(36), cid: item.cid, si: item.si, pi: item.pi, a: anchorOf(item.cid, item.si, item.pi), text: v, t: Date.now() });
      save(); closeSheet(); toast('付箋を貼りました');
    };
  }
  const memoSorted = () => (S.memos || []).filter(x => chById(x.cid) && chById(x.cid).sections[x.si])
    .sort((a, b) => CH.indexOf(chById(a.cid)) - CH.indexOf(chById(b.cid)) || a.si - b.si || a.pi - b.pi || a.t - b.t);
  function memoText(list) {
    const lines = ['令和8年版 国土交通白書　付箋メモ', `出力日：${new Date().toLocaleDateString('ja-JP')}`, ''];
    let last = '';
    list.forEach(x => {
      const lab = srcLabel(x.cid, x.si); if (lab !== last) { lines.push(`■ ${lab}`); last = lab; }
      const s = chById(x.cid).sections[x.si];
      lines.push(`・${x.text.replace(/\n/g, ' ')}（p.${s.ppg[x.pi] || s.page}）`);
    });
    return lines.join('\n');
  }

  document.addEventListener('click', e => {
    if (e.target.closest('#act')) return;
    const fo = e.target.closest('[data-figopen]');
    if (fo) { e.preventDefault(); hideAct(); return openFig(fo.dataset.figopen); }
    const st = e.target.closest('.sticky:not(.editing) .st-text');
    if (st && R) { hideAct(); const id = st.closest('.sticky').dataset.memo; const m = S.memos.find(x => x.id === id); if (m) stickyEditor(st.closest('.memos'), m); return; }
    if (e.target.closest('.sticky')) return;
    const kw = e.target.closest('mark.kw');
    if (kw && S.kw && !String(window.getSelection() || '').trim()) { e.preventDefault(); hideAct(); return showLookup(kw.dataset.term, []); }
    const nt = e.target.closest('[data-note]'); if (nt) { hideAct(); return showNote(nt.dataset.note); }
    const mo = e.target.closest('[data-more]'); if (mo) { mo.closest('p').classList.add('open'); return; }
    const jp = e.target.closest('[data-jump]');
    if (jp) { e.preventDefault(); closeSheet(); const t = document.getElementById(jp.dataset.jump); if (t) window.scrollTo(0, window.scrollY + t.getBoundingClientRect().top - lineY() + 10); if (R) R.user = true; return; }
    const p = e.target.closest('#art p.body');
    if (p && R) {
      const sel = String(window.getSelection() || '').trim();
      const rc = p.getBoundingClientRect();
      const r = Math.max(0, Math.min(1, (e.clientY - rc.top) / rc.height));
      const pi = +p.dataset.pi, ci = caretIndex(p, e.clientX, e.clientY);
      if (act.hidden || sel) return showAct(e.pageX, e.pageY, { pi, r, sel: sel && p.contains(window.getSelection().anchorNode) ? sel : '', word: wordAt(R.sec.paras[pi], ci) });
    }
    hideAct();
  });
  let selT, lastSel = '';
  document.addEventListener('selectionchange', () => {
    clearTimeout(selT);
    selT = setTimeout(() => {
      const s = window.getSelection(); if (!s || s.isCollapsed || !R || !sheet.hidden) return;
      const txt = String(s).trim(); if (txt.length < 2 || txt === lastSel) return;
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
    if (node.dataset.pi != null) { const pi = +node.dataset.pi, s = R.sec; savePos(pi, 0, s.pcum[pi] / s.ptotal); }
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
      <div class="opt-row"><span>図表を表示<small>オフにすると図表は題名だけになり、通信量と画面の長さを抑えられます。</small></span><input type="checkbox" class="switch" id="o-figs" ${S.figs !== false ? 'checked' : ''}></div>
      <div class="opt-row"><span>付箋を表示<small>オフにすると付箋を隠し、付箋のある段落に印だけを付けます。</small></span><input type="checkbox" class="switch" id="o-memo" ${S.showMemo !== false ? 'checked' : ''}></div>
      <div class="opt-row"><span>数値を強調<small>％・兆円・万人などの数値を色付け。論文で使えるデータを拾うときに。</small></span><input type="checkbox" class="switch" id="o-nums" ${S.nums ? 'checked' : ''}></div>
      <div class="opt-row"><span>重要語句の下線<small>タップで解説を表示します。</small></span><input type="checkbox" class="switch" id="o-kw" ${S.kw ? 'checked' : ''}></div>
      <div class="opt-row"><span>文字サイズ</span><span class="row"><button class="btn ghost" id="o-fm">A-</button><b id="o-fs">${S.fs}</b><button class="btn ghost" id="o-fp">A+</button></span></div>
      ${'speechSynthesis' in window ? `<div class="opt-row"><span>読み上げ速度</span><select id="o-rate">${[0.9, 1, 1.2, 1.4, 1.6, 1.8, 2].map(v => `<option value="${v}"${v === S.rate ? ' selected' : ''}>${v}倍</option>`).join('')}</select></div>` : ''}`);
    const keep = currentPara();
    const re = () => { applyPrefs(); save(); if (keep) scrollToPara(keep.pi, keep.r); };
    $('#o-skim').onchange = e => { S.skim = e.target.checked; re(); const b = $('#bskim'); if (b) b.className = 'btn ' + (S.skim ? 'on' : 'ghost'); };
    $('#o-figs').onchange = e => { S.figs = e.target.checked; save(); closeSheet(); if (R) { const cp = currentPara(); renderReader(R.cid, R.si, cp ? cp.pi : null, cp ? cp.r : 0); } };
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
  function openSheet(html) { const keep = !sheet.hidden ? lastFocus : document.activeElement; lastFocus = keep; sheetBody.innerHTML = html; sheet.hidden = false; sheetBody.parentElement.scrollTop = 0; const x = $('.sheet-x'); if (x) x.focus(); }
  function closeSheet() { if (!sheet.hidden) { sheet.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true }); } }
  sheet.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeSheet(); hideAct(); closeRail(); } });
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && (e.target.classList.contains('st-text') || e.target.matches('mark.kw'))) { e.preventDefault(); e.target.click(); } });

  const hl = (text, k) => esc(text).split(esc(k)).join(`<mark class="hit">${esc(k)}</mark>`);
  function showNote(key) {
    if (!R) return;
    let notes = R.sec.notes, n = key;
    const m = String(key).match(/^c(\d+):(\d+)$/);
    if (m) { const c = R.sec.cols[+m[1]]; notes = c ? c.notes : []; n = m[2]; }
    const note = notes.find(x => noteNo(x) === n);
    if (note) openSheet(`<h2 id="sheet-title">注${esc(n)}</h2><p>${esc(note.replace(/^注\s*\d+\s*/, ''))}</p>`);
  }

  /* ---------- 語句を調べる ---------- */
  const TERMCH = /[\u4E00-\u9FFF々〆ヵヶ\u30A0-\u30FFー\uFF66-\uFF9FA-Za-z0-9０-９Ａ-Ｚａ-ｚ・\/\-－.．]/;
  const SEG = (window.Intl && Intl.Segmenter) ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;
  function caretIndex(p, x, y) {
    let node = null, off = 0;
    if (document.caretPositionFromPoint) { const c = document.caretPositionFromPoint(x, y); if (c) { node = c.offsetNode; off = c.offset; } }
    else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); if (r) { node = r.startContainer; off = r.startOffset; } }
    if (!node || !p.contains(node) || node.nodeType !== 3) return -1;
    const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('.more,.ribbon,.pgbr') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    let idx = 0, n;
    while ((n = w.nextNode())) { if (n === node) return idx + off; idx += n.length; }
    return -1;
  }
  function wordAt(text, i) {
    if (i < 0 || i >= text.length) return null;
    const cands = [];
    KWRE.lastIndex = 0; let m;
    while ((m = KWRE.exec(text))) { if (m.index <= i && i < m.index + m[0].length) cands.push(m[0]); if (m.index > i) break; }
    if (TERMCH.test(text[i])) {
      let a = i, b = i + 1;
      while (a > 0 && TERMCH.test(text[a - 1]) && i - a < 20) a--;
      while (b < text.length && TERMCH.test(text[b]) && b - i < 20) b++;
      let run = text.slice(a, b).replace(/^[・\/\-－.．]+|[・\/\-－.．]+$/g, '');
      const core = run.replace(/^(?:令和|平成|昭和)?[0-9０-９.．,]+(?:年度?|年代|月|日|か?月|％|%|倍|割|億|万|兆|千)*(?:[0-9０-９.．,]+(?:年度?|月|日))*/, '')
        .replace(/(?:以降|以前|以上|以下|未満|程度|前後|全体|全般|当たり|あたり|ごと|毎|等|など)$/, '');
      if (core.length >= 2 && core !== run && run.indexOf(core) <= i - a && i - a < run.indexOf(core) + core.length) cands.push(core);
      if (run.length >= 2 && !/^[0-9０-９.．,]+$/.test(run)) cands.push(run);
    }
    if (SEG) {
      for (const s of SEG.segment(text.slice(Math.max(0, i - 20), i + 20))) {
        const st = Math.max(0, i - 20) + s.index;
        if (st <= i && i < st + s.segment.length && s.isWordLike && s.segment.length >= 2) { cands.push(s.segment); break; }
      }
    }
    const uniq = [...new Set(cands)].filter(c => c.length >= 2);
    return uniq.length ? { word: uniq[0], alts: uniq.slice(1) } : null;
  }
  const ALLNOTES = [];
  CH.forEach(ch => ch.sections.forEach((s, si) => { s.notes.forEach(n => ALLNOTES.push({ cid: ch.id, si, text: n.replace(/^注\s*\d+\s*/, '') })); s.cols.forEach(c => c.notes.forEach(n => ALLNOTES.push({ cid: ch.id, si, text: n.replace(/^注\s*\d+\s*/, '') }))); }));
  function findDefs(w) {
    const out = [], seen = new Set(), we = reEsc(w);
    const pats = [
      [new RegExp(`${we}」?とは`), 10, '定義'], [new RegExp(`「${we}」（`), 8, '定義'], [new RegExp(`${we}\\s*[（(][^）)]{3,80}[）)]`), 6, '補足'],
      [new RegExp(`[（(]${we}[）)]`), 6, '略称'], [new RegExp(`${we}は、`), 3, '説明'], [new RegExp(`「${we}」`), 3, '用例'],
    ];
    ALLNOTES.forEach(n => {
      if (!n.text.includes(w)) return;
      let sc = n.text.startsWith(w) || n.text.startsWith('「' + w) ? 12 : 4;
      pats.forEach(([re, s]) => { if (re.test(n.text)) sc = Math.max(sc, s + 2); });
      out.push({ sc, kind: '注（白書の脚注）', text: n.text, cid: n.cid, si: n.si, pi: null });
    });
    CH.forEach(ch => ch.sections.forEach((s, si) => s.paras.forEach((t, pi) => {
      if (!t.includes(w)) return;
      t.split(/(?<=。)/).forEach(sent => {
        if (!sent.includes(w)) return;
        let best = 0, kind = '';
        pats.forEach(([re, sc, k]) => { if (sc > best && re.test(sent)) { best = sc; kind = k; } });
        if (best) out.push({ sc: best, kind: '本文（' + kind + '）', text: sent.trim(), cid: ch.id, si, pi });
      });
    })));
    return out.sort((a, b) => b.sc - a.sc).filter(x => { const k = x.text.slice(0, 40); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 4);
  }
  function countWord(w) {
    const per = []; let total = 0, secs = 0, first = null;
    CH.forEach(ch => {
      let n = 0;
      ch.sections.forEach((s, si) => {
        let ns = 0; s.paras.forEach((t, pi) => { for (let k = t.indexOf(w); k >= 0; k = t.indexOf(w, k + w.length)) { ns++; if (!first) first = { cid: ch.id, si, pi, text: (t.split(/(?<=。)/).find(x => x.includes(w)) || t).trim() }; } });
        if (ns) secs++; n += ns;
      });
      if (n) per.push([ch, n]); total += n;
    });
    return { per, total, secs, first };
  }
  const glossFor = w => byKey.get(w) || null;
  function showLookup(word, alts) {
    hideAct();
    const g = glossFor(word), my = (S.myterms || {})[word];
    const rel = keys.filter(k => k !== word && (k.includes(word) || (word.includes(k) && k.length >= 2))).slice(0, 4).map(k => byKey.get(k)).filter((t, i, a) => t && a.indexOf(t) === i && t !== g);
    const defs = findDefs(word), cnt = countWord(word);
    const q = encodeURIComponent(word);
    const pgOf = (cid, si, pi) => { const s = chById(cid).sections[si]; return pi != null ? (s.ppg[pi] || s.page) : s.page; };
    openSheet(`
      <h2 id="sheet-title" class="lk-title">${esc(word)}</h2>
      ${alts && alts.length ? `<div class="lk-alts"><span class="small muted">別の区切りで調べる：</span>${alts.map(a => `<button class="chip" data-lk="${esc(a)}">${esc(a)}</button>`).join('')}</div>` : ''}
      ${g ? `<section class="lk-sec"><h3>用語集 <span class="src">${esc(g.chLabel)}</span></h3><p>${esc(g.d)}</p></section>` : ''}
      ${my ? `<section class="lk-sec lk-my"><h3>自分の解説</h3><p style="white-space:pre-wrap">${esc(my.d)}</p></section>` : ''}
      ${rel.length ? `<section class="lk-sec"><h3>関連する登録語</h3><div class="lk-alts">${rel.map(t => `<button class="chip" data-lk="${esc(t.t)}">${esc(t.t)}</button>`).join('')}</div></section>` : ''}
      <section class="lk-sec"><h3>白書の中の説明${!g && !my && defs.length ? '（自動抽出）' : ''}</h3>
        ${defs.length ? `<ul class="excerpts">${defs.map(d => `<li><span class="lk-kind">${esc(d.kind)}</span>${hl(d.text, word)}<br><a href="#/read/${d.cid}/${d.si}${d.pi != null ? '/' + d.pi : ''}">${esc(srcLabel(d.cid, d.si))} p.${pgOf(d.cid, d.si, d.pi)}</a></li>`).join('')}</ul>`
          : cnt.first ? `<ul class="excerpts"><li><span class="lk-kind">最初の登場</span>${hl(cnt.first.text, word)}<br><a href="#/read/${cnt.first.cid}/${cnt.first.si}/${cnt.first.pi}">${esc(srcLabel(cnt.first.cid, cnt.first.si))} p.${pgOf(cnt.first.cid, cnt.first.si, cnt.first.pi)}</a></li></ul>` : '<p class="small muted">白書本文には見つかりませんでした。</p>'}
      </section>
      ${cnt.total ? `<section class="lk-sec"><h3>白書での登場　<span class="muted small">${cnt.total}回・${cnt.secs}節</span></h3>
        <div class="lk-alts">${cnt.per.map(([ch, n]) => `<span class="chip static">${short(ch.id)}　${n}</span>`).join('')}</div>
        <button class="linkish" id="lk-all">すべての用例を章ごとに読む</button></section>` : ''}
      <section class="lk-sec"><h3>ネットで調べる <span class="muted small">（通信が必要）</span></h3>
        <div class="lk-alts">
          <a class="chip" target="_blank" rel="noopener" href="https://www.google.com/search?q=${q}">Google</a>
          <a class="chip" target="_blank" rel="noopener" href="https://www.google.com/search?q=${q}+site%3Amlit.go.jp">国交省サイト内</a>
          <a class="chip" target="_blank" rel="noopener" href="https://kotobank.jp/search?q=${q}">コトバンク</a>
          <a class="chip" target="_blank" rel="noopener" href="https://ja.wikipedia.org/w/index.php?search=${q}">Wikipedia</a>
        </div></section>
      <section class="lk-sec"><h3>${my ? '自分の解説を編集' : '自分の用語集に登録'}</h3>
        <textarea id="lk-my" placeholder="調べた意味を自分の言葉で。登録すると本文中でこの語句に下線が付き、タップで表示されます。">${esc(my ? my.d : '')}</textarea>
        <div class="row" style="margin-top:.5rem"><button class="btn primary" id="lk-save">${my ? '更新' : '登録'}</button>${my ? '<button class="btn danger" id="lk-del">登録を外す</button>' : ''}</div></section>`);
    $$('[data-lk]', sheetBody).forEach(b => b.onclick = () => showLookup(b.dataset.lk, []));
    if ($('#lk-all')) $('#lk-all').onclick = () => { S.th = S.th || {}; S.th.custom = word; save(); closeSheet(); go('#/theme/custom'); };
    $('#lk-save').onclick = () => {
      const d = $('#lk-my').value.trim(); if (!d) return toast('解説が空です');
      S.myterms = S.myterms || {}; S.myterms[word] = { d, t: Date.now() }; save(); buildTokens(); rerenderReader(); toast('自分の用語集に登録しました'); showLookup(word, alts);
    };
    if ($('#lk-del')) $('#lk-del').onclick = () => { delete S.myterms[word]; save(); buildTokens(); rerenderReader(); toast('登録を外しました'); showLookup(word, alts); };
  }
  function rerenderReader() {
    if (!R || !document.body.classList.contains('reading')) return;
    R.paras.forEach((el, pi) => refreshPara(pi));
  }

  /* ---------- ノート（進捗・付箋・まとめ・引継ぎ） ---------- */
  const download = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  const today = () => dayKey().replace(/-/g, '');
  function sumList() {
    return Object.entries(S.sum || {}).filter(([, v]) => v && v.text && v.text.trim()).map(([k, v]) => { const [cid, si] = k.split(':'); return { cid, si: +si, text: v.text, t: v.t }; })
      .filter(x => chById(x.cid) && chById(x.cid).sections[x.si])
      .sort((a, b) => CH.indexOf(chById(a.cid)) - CH.indexOf(chById(b.cid)) || a.si - b.si);
  }
  function sumText() {
    const lines = ['令和8年版 国土交通白書　節ごとの3行まとめ', `出力日：${new Date().toLocaleDateString('ja-JP')}`, ''];
    sumList().forEach(x => { const s = chById(x.cid).sections[x.si]; lines.push(`■ ${srcLabel(x.cid, x.si)}（${pageRange(s)}）`); lines.push(x.text.trim()); lines.push(''); });
    return lines.join('\n');
  }
  function streak() {
    let n = 0; const d = new Date();
    if (!(S.log[dayKey(d)] && S.log[dayKey(d)].s >= 60)) d.setDate(d.getDate() - 1);
    while (S.log[dayKey(d)] && S.log[dayKey(d)].s >= 60) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function progHtml() {
    const o = overall();
    const t = S.log[dayKey()] || { s: 0, c: 0 };
    let wk = 0; const d = new Date(); for (let i = 0; i < 7; i++) { const e = S.log[dayKey(d)]; if (e) wk += e.s; d.setDate(d.getDate() - 1); }
    const days = []; const d2 = new Date(); d2.setDate(d2.getDate() - 13);
    for (let i = 0; i < 14; i++) { const e = S.log[dayKey(d2)]; days.push({ k: `${d2.getMonth() + 1}/${d2.getDate()}`, m: e ? Math.round(e.s / 60) : 0 }); d2.setDate(d2.getDate() + 1); }
    const mx = Math.max(10, ...days.map(x => x.m));
    const TP = CH.reduce((n, c) => n + c.pages[1] - c.pages[0] + 1, 0), pagesRead = Math.round(o.frac * TP);
    return `
      <section class="prog-hero">
        <div class="ph-main"><span class="ph-num">${pct(o.frac)}</span><span class="ph-lbl">白書全体の読了率（文字数ベース）</span></div>
        <div class="ph-bar"><i style="width:${(o.frac * 100).toFixed(1)}%"></i></div>
        <dl class="ph-stats">
          <div><dt>読了した節</dt><dd>${o.done}<small>/${o.secs}</small></dd></div>
          <div><dt>原本換算</dt><dd>約${pagesRead}<small>/${TP}ページ</small></dd></div>
          <div><dt>残りの目安</dt><dd>${hm(o.leftMin)}</dd></div>
          <div><dt>今日</dt><dd>${Math.round(t.s / 60)}<small>分</small></dd></div>
          <div><dt>この7日</dt><dd>${hm(Math.round(wk / 60))}</dd></div>
          <div><dt>連続</dt><dd>${streak()}<small>日</small></dd></div>
        </dl>
        <div class="ph-days" aria-label="直近14日の読書時間">${days.map(x => `<span title="${x.k} ${x.m}分"><i style="height:${Math.round(x.m / mx * 100)}%"></i><b>${x.k.split('/')[1]}</b></span>`).join('')}</div>
        <p class="small muted">読書時間は、読書画面を操作している間だけ数えます。残りの目安は1分${CPM}字で計算しています。</p>
      </section>
      <h2 class="mgroup">章ごとの進み具合</h2>
      <ul class="chprog">${CH.map(ch => {
        const f = chapterFrac(ch);
        return `<li><a href="#/read/${ch.id}/${lastSec(ch.id)}"><span class="cp-head"><span class="rno">${short(ch.id)}</span><span class="cp-t">${esc(ch.title)}<small>p.${ch.pages[0]}–${ch.pages[1]}</small></span><b>${Math.round(f * 100)}%</b></span>
          <span class="cp-secs">${ch.sections.map((s, i) => { const sf = secFrac(ch.id, i); return `<i style="flex:${s.ptotal}" title="${esc(s.title)} ${Math.round(sf * 100)}%"><u style="width:${(sf * 100).toFixed(0)}%"></u></i>`; }).join('')}</span></a></li>`;
      }).join('')}</ul>`;
  }
  function renderNotes(tab) {
    if (tab === 'neta' || tab === 'mark') tab = 'memo';
    tab = ['prog', 'memo', 'sum', 'data'].includes(tab) ? tab : 'prog';
    const p = S.pos && chById(S.pos.cid) ? S.pos : null;
    const sums = sumList();
    view.innerHTML = `
      <h1 class="page-h">ノート</h1>
      ${p ? `<a class="resume" href="#/read/${p.cid}/${p.si}/${p.pi}/${Math.round(p.r * 1000)}"><span><small>しおり（最後に読んでいた位置）</small>${esc(srcLabel(p.cid, p.si))}　p.${(chById(p.cid).sections[p.si].ppg[p.pi]) || ''}<br><span class="muted small">「${esc(snipAt(chById(p.cid).sections[p.si].paras[p.pi] || '', p.r))}…」</span></span><span class="btn primary">続きを読む</span></a>` : ''}
      <div class="seg" role="group">
        <button data-t="prog" aria-pressed="${tab === 'prog'}">進捗</button><button data-t="memo" aria-pressed="${tab === 'memo'}">付箋 ${(S.memos || []).length}</button><button data-t="sum" aria-pressed="${tab === 'sum'}">まとめ ${sums.length}</button><button data-t="data" aria-pressed="${tab === 'data'}">引継ぎ</button>
      </div>
      <div id="nbody"></div>`;
    $$('.seg button').forEach(b => b.onclick = () => { history.replaceState(null, '', '#/notes/' + b.dataset.t); renderNotes(b.dataset.t); });
    const body = $('#nbody');
    if (tab === 'prog') {
      body.innerHTML = progHtml();
    } else if (tab === 'memo') {
      const all = memoSorted();
      body.innerHTML = `<p class="muted small">本文の段落をタップ →「付箋」で、その段落の下に短いメモを貼れます。付箋をタップすると書き直し・削除ができます。</p>
        ${all.length ? `<div class="toolbar"><input type="search" id="mq" placeholder="付箋を検索" aria-label="付箋を検索"><button class="btn" id="mexp">テキストで保存</button><button class="btn ghost" id="mcopy">コピー</button></div>` : ''}
        <div id="mlist"></div>`;
      const list = () => { const q = $('#mq') ? $('#mq').value.trim() : ''; return all.filter(x => !q || x.text.includes(q)); };
      const draw = () => {
        let last = null, html = '';
        list().forEach(x => {
          const lab = srcLabel(x.cid, x.si), s = chById(x.cid).sections[x.si];
          if (lab !== last) { html += `${last !== null ? '</ul>' : ''}<h3 class="mgroup">${esc(lab)}</h3><ul class="items">`; last = lab; }
          html += `<li class="item memo-item"><p class="txt">${esc(x.text)}</p>
            <p class="ctx">${esc((s.paras[x.pi] || '').slice(0, 50))}…</p>
            <div class="row"><a class="linkish" href="#/read/${x.cid}/${x.si}/${x.pi}">本文の位置へ（p.${s.ppg[x.pi] || s.page}）</a><button class="linkish danger-link" data-mdel="${x.id}">削除</button><span class="small muted">${new Date(x.t).toLocaleDateString('ja-JP')}</span></div></li>`;
        });
        $('#mlist').innerHTML = html ? html + '</ul>' : '<p class="empty">付箋はまだありません。</p>';
        $$('[data-mdel]').forEach(b => b.onclick = () => { S.memos = S.memos.filter(m => m.id !== b.dataset.mdel); save(); toast('付箋を削除しました'); renderNotes('memo'); });
      };
      if ($('#mq')) {
        $('#mq').oninput = draw;
        $('#mexp').onclick = () => download('白書付箋メモ.txt', '\ufeff' + memoText(list()));
        $('#mcopy').onclick = () => copyText(memoText(list()));
      }
      draw();
    } else if (tab === 'sum') {
      body.innerHTML = `
        <p class="muted small">各節の最後にある「3行まとめ」欄に書いた内容の一覧です。自分の言葉で要約すると記憶に残り、論文の材料にもなります。</p>
        ${sums.length ? `<div class="toolbar"><button class="btn" id="sexp">テキストで保存</button><button class="btn ghost" id="scopy">コピー</button></div>
        <ul class="items">${sums.map(x => `<li class="item n"><a class="where" href="#/read/${x.cid}/${x.si}">${esc(srcLabel(x.cid, x.si))}（${pageRange(chById(x.cid).sections[x.si])}）</a><p class="txt" style="white-space:pre-wrap">${esc(x.text)}</p>
          <a class="linkish" href="#/read/${x.cid}/${x.si}/end">まとめを編集</a></li>`).join('')}</ul>` : '<p class="empty">まだまとめはありません。節を読み終えたら、最後の「3行まとめ」欄に書いてみてください。</p>'}`;
      if ($('#sexp')) { $('#sexp').onclick = () => download('白書3行まとめ.txt', '\ufeff' + sumText()); $('#scopy').onclick = () => copyText(sumText()); }
    } else {
      const n = { r: Object.values(S.read).reduce((a, x) => a + x.length, 0), mm: (S.memos || []).length, y: Object.keys(S.myterms || {}).length, s: sums.length, d: (S.drafts || []).length };
      body.innerHTML = `
        <section class="panel">
          <h2>データの書き出し</h2>
          <p class="small">読了記録 ${n.r}節・進捗・しおり・付箋 ${n.mm}件・自分の用語 ${n.y}語・まとめ ${n.s}件・論文下書き ${n.d}件などを1つのファイル（.json）に保存します。別の端末への移動や、ブラウザのデータ消去に備えたバックアップに使えます。</p>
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
      $('#dexp').onclick = () => download(`hakusho-note-backup-${today()}.json`, JSON.stringify({ app: 'hakusho-r8', v: VER, exported: new Date().toISOString(), data: S }), 'application/json');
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
      $('#dmerge').onclick = () => { if (!incoming) return; mergeData(incoming); save(); applyPrefs(); buildTokens(); toast('データを統合しました'); renderNotes('data'); };
      $('#dreplace').onclick = () => { if (!incoming || !confirm('今のデータを消して、ファイルの内容に置き換えます。よろしいですか？')) return; S = migrate(Object.assign(defaults(), JSON.parse(JSON.stringify(incoming)))); save(); applyPrefs(); buildTokens(); toast('データを置き換えました'); renderNotes('data'); };
      $('#dreset').onclick = () => { if (!confirm('この端末の学習データをすべて消去します。よろしいですか？')) return; S = defaults(); save(); applyPrefs(); buildTokens(); toast('消去しました'); renderNotes('data'); };
    }
    window.scrollTo(0, 0);
  }
  function mergeData(x) {
    x = migrate(JSON.parse(JSON.stringify(x)));
    Object.entries(x.read || {}).forEach(([k, v]) => { S.read[k] = [...new Set([...(S.read[k] || []), ...v])]; });
    const newer = (a, b) => (!a || (b && (b.t || 0) > (a.t || 0))) ? b : a;
    Object.entries(x.secpos || {}).forEach(([k, v]) => { S.secpos[k] = newer(S.secpos[k], v); });
    Object.entries(x.secmax || {}).forEach(([k, v]) => { S.secmax[k] = Math.max(S.secmax[k] || 0, v); });
    Object.entries(x.log || {}).forEach(([k, v]) => { const e = S.log[k]; S.log[k] = e ? { s: Math.max(e.s, v.s), c: Math.max(e.c, v.c) } : v; });
    S.pos = newer(S.pos, x.pos);
    S.sum = S.sum || {}; Object.entries(x.sum || {}).forEach(([k, v]) => { S.sum[k] = newer(S.sum[k], v); });
    const byId = (a, b) => { const m = new Map(a.map(i => [i.id, i])); (b || []).forEach(i => { m.set(i.id, newer(m.get(i.id), i)); }); return [...m.values()].sort((p, q) => (q.t || 0) - (p.t || 0)); };
    S.memos = byId(S.memos || [], x.memos); S.myterms = Object.assign({}, x.myterms, S.myterms); S.drafts = byId(S.drafts || [], x.drafts);
    Object.assign(S.known, x.known || {});
  }

  /* ---------- 図表一覧 ---------- */
  function renderFigs(cid) {
    const chs = CH.filter(c => FIGS.some(f => f.cid === c.id));
    if (!chById(cid) || !chs.includes(chById(cid))) cid = chs[0].id;
    const list = FIGS.filter(f => f.cid === cid);
    view.innerHTML = `
      <h1 class="page-h">図表一覧</h1>
      <p class="muted small">白書の図表を章ごとに一覧できます（原本から切り出した画像で、元の図とは解像度が異なります）。タップで拡大、「本文で読む」で該当箇所へ移動します。</p>
      <div class="chips" role="group" aria-label="章">${chs.map(c => `<a class="chip${c.id === cid ? ' on' : ''}" href="#/figs/${c.id}">${short(c.id)}（${FIGS.filter(f => f.cid === c.id).length}）</a>`).join('')}</div>
      <p class="small" style="margin:.4rem 0 .8rem"><b>${esc(chById(cid).label)}</b>　${esc(chById(cid).title)}</p>
      <ul class="figgrid">${list.map(f => `<li><button class="fcard" data-fopen="${f.id}"><span class="fthumb"><img alt="" width="${f.w}" height="${f.h}" data-src="${f.id}"></span>
        <span class="fcap"><b>${esc(f.num || '写真')}</b>${esc(f.title)}<small>p.${f.pg}</small></span></button></li>`).join('')}</ul>`;
    fillFigs(view, [cid]);
    $('.figgrid').onclick = e => { const b = e.target.closest('[data-fopen]'); if (b) openFig(b.dataset.fopen, { list, link: true }); };
    window.scrollTo(0, 0);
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
        items.push({ si, pi, t, n: hits.size, pg: s.ppg[pi] });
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
        return `<li class="item n tpara"><a class="where" href="#/read/${g.ch.id}/${x.si}/${x.pi}">${esc(g.ch.sections[x.si].title)}　p.${x.pg}</a>
          <p class="txt">${mark(shown)}</p>
          <div class="row"><a class="linkish" href="#/read/${g.ch.id}/${x.si}/${x.pi}">本文で前後を読む</a><button class="linkish" data-tmemo="${g.ch.id}|${x.si}|${x.pi}">付箋を貼る</button></div></li>`;
      }).join('');
    };
    $$('#tres details').forEach(d => { if (d.open) fill(d); d.addEventListener('toggle', () => { if (d.open) fill(d); }); });
    $('#tres').onclick = e => {
      const b = e.target.closest('[data-tmemo]'); if (!b) return;
      const [cid, si, pi] = b.dataset.tmemo.split('|');
      stickySheet({ cid, si: +si, pi: +pi });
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
        <button class="btn" id="dmemo">付箋から挿入</button>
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
      const p = Math.min(100, lines / max * 100);
      $('#meter').innerHTML = `<span class="mbar"><i style="width:${p}%" class="${lines > max ? 'over' : lines >= max * 0.9 ? 'near' : ''}"></i><b style="left:33.33%"></b><b style="left:66.66%"></b></span>
        <span class="mlbl">${chars}字・<strong>${lines}</strong>/${max}行（${(lines / ROWS).toFixed(1)}枚）${lines > max ? '　<em>超過</em>' : ''}</span>`;
    };
    let t1;
    const titleEl = $('#dtitle');
    const persist = () => { clearTimeout(t1); t1 = setTimeout(() => { d.text = ta.value; d.title = titleEl.value; d.t = Date.now(); save(); }, 400); };
    ta.oninput = () => { meter(); persist(); if (!$('#sheetview').hidden) drawSheet(); };
    titleEl.oninput = () => { persist(); const o = $(`#dsel option[value="${d.id}"]`); if (o) o.textContent = titleEl.value || '無題の下書き'; };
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
    $('#dmemo').onclick = () => {
      const all = memoSorted();
      if (!all.length) return toast('付箋がありません。本文の段落をタップして「付箋」で貼れます。');
      openSheet(`<h2 id="sheet-title">付箋から挿入</h2><p class="small muted">カーソル位置に入ります。</p><ul class="items" id="plist">${all.map(x => `<li class="item memo-item"><span class="where">${esc(short(x.cid))} ${esc(chById(x.cid).sections[x.si].title)}</span>
          <p class="txt">${esc(x.text)}</p><div class="row"><button class="btn" data-ins="${x.id}">付箋を挿入</button><button class="btn ghost" data-insp="${x.id}">元の段落を挿入</button></div></li>`).join('')}</ul>`);
      $('#plist').onclick = e => {
        const b = e.target.closest('[data-ins],[data-insp]'); if (!b) return;
        const x = S.memos.find(n => n.id === (b.dataset.ins || b.dataset.insp));
        closeSheet(); insert(b.dataset.ins ? x.text : chById(x.cid).sections[x.si].paras[x.pi]); toast('挿入しました');
      };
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
    $('#dsave').onclick = () => download(`${(d.title || '論文下書き').slice(0, 30)}.txt`, '\ufeff' + (titleEl.value ? `【${titleEl.value}】\n` : '') + ta.value);
    meter();
    window.scrollTo(0, 0);
  }

  /* ---------- 用語（補助機能） ---------- */
  function renderTerms(cid) {
    const mine = Object.entries(S.myterms || {}).sort((a, b) => b[1].t - a[1].t);
    view.innerHTML = `
      <h1 class="page-h">用語集</h1>
      <p class="muted small">登録語${TERMS.length}語＋自分の用語${mine.length}語。本文中のどの語句もタップ →「調べる」で、白書の中の説明・登場箇所・ネット検索をまとめて見られ、自分の用語集にも登録できます。<a href="#/quiz" class="linkish">4択クイズ</a></p>
      <div class="toolbar">
        <select id="tch" aria-label="絞り込み"><option value="">すべて</option><option value="my"${cid === 'my' ? ' selected' : ''}>自分の用語集</option>${CH.filter(c => c.terms.length).map(c => `<option value="${c.id}"${cid === c.id ? ' selected' : ''}>${esc(c.label)}　${esc(c.title)}</option>`).join('')}</select>
        <input type="search" id="tq" placeholder="用語・解説を検索（Enterで白書全体も調べる）" aria-label="用語を検索">
      </div>
      <ul class="term-list" id="tlist"></ul>`;
    const draw = () => {
      const c = $('#tch').value, q = $('#tq').value.trim();
      const my = (!c || c === 'my') ? mine.filter(([w, v]) => !q || w.includes(q) || v.d.includes(q)) : [];
      const xs = c === 'my' ? [] : TERMS.filter(t => (!c || t.ch === c) && (!q || t.t.includes(q) || t.d.includes(q) || (t.a || []).some(a => a.includes(q))));
      $('#tlist').innerHTML = my.map(([w, v]) => `<li class="term my"><div class="term-head"><h2 class="term-name">${esc(w)}</h2><span class="term-ch">自分の用語</span></div>
          <p class="term-def" style="white-space:pre-wrap">${esc(v.d)}</p><button class="linkish" data-lk="${esc(w)}">調べる・編集</button></li>`).join('')
        + xs.map(t => `<li class="term"><div class="term-head"><h2 class="term-name">${esc(t.t)}</h2><span class="term-ch">${esc(t.chLabel)}</span></div>
          <p class="term-def">${esc(t.d)}</p><button class="linkish" data-lk="${esc(t.t)}">白書の中の説明・用例</button></li>`).join('')
        || `<li class="empty">登録語には見つかりませんでした。${q.length >= 2 ? `<br><button class="btn" data-lk="${esc(q)}">「${esc(q)}」を白書全体で調べる</button>` : ''}</li>`;
    };
    $('#tch').onchange = draw; $('#tq').oninput = draw;
    $('#tq').onkeydown = e => { if (e.key === 'Enter' && $('#tq').value.trim().length >= 2) showLookup($('#tq').value.trim(), []); };
    $('#tlist').onclick = e => { const b = e.target.closest('[data-lk]'); if (b) showLookup(b.dataset.lk, []); };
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
    view.innerHTML = `<h1 class="page-h">本文検索</h1><p class="small"><a class="linkish" href="#/figs">図表一覧</a>　<a class="linkish" href="#/terms">重要語句の一覧</a>　<a class="linkish" href="#/quiz">4択クイズ</a></p>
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
      $('#sres').innerHTML = res.slice(0, 300).map(r => `<li><a href="#/read/${r.ch.id}/${r.si}/${r.pi}"><span class="where">${esc(r.ch.label)}　${esc(r.s.title)}　p.${r.s.ppg[r.pi]}</span><p class="snip">…${hl(r.snip, q)}…</p></a></li>`).join('')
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
  window.addEventListener('pagehide', () => { if (SP.on) spStop(); save(); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  route();
})();
