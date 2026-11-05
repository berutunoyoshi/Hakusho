/* 白書ノート — 令和8年版 国土交通白書 学習アプリ（オフライン動作・依存ライブラリなし） */
(function () {
  'use strict';
  const D = window.HAKUSHO;
  const CH = D.chapters;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const view = $('#view');

  /* ---------- 保存（端末内） ---------- */
  const KEY = 'hakusho-r8:v1';
  let S = { read: {}, known: {}, weak: {}, fs: 17, last: null };
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) S = Object.assign(S, s); } catch (e) { /* 保存不可の環境 */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } };
  document.documentElement.style.setProperty('--fs', S.fs + 'px');

  /* ---------- 用語インデックス ---------- */
  const TERMS = [];
  CH.forEach(ch => ch.terms.forEach(t => TERMS.push(Object.assign({ ch: ch.id, chLabel: ch.label }, t))));
  const byKey = new Map();
  TERMS.forEach(t => { [t.t].concat(t.a || []).forEach(k => { if (!byKey.has(k)) byKey.set(k, t); }); });
  const keys = [...byKey.keys()].sort((a, b) => b.length - a.length);
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const TOKEN = new RegExp('(' + keys.map(reEsc).join('|') + ')|注(\\d{1,3})', 'g');
  const isKnown = t => !!S.known[t.t];

  const chById = id => CH.find(c => c.id === id);
  const secKey = (cid, i) => cid + ':' + i;

  /* 本文中の用語の用例（最大3件） */
  const excCache = new Map();
  function excerpts(term) {
    if (excCache.has(term.t)) return excCache.get(term.t);
    const keysT = [term.t].concat(term.a || []);
    const out = [];
    const order = [chById(term.ch)].concat(CH.filter(c => c.id !== term.ch));
    outer: for (const ch of order) {
      for (let si = 0; si < ch.sections.length; si++) {
        for (const b of ch.sections[si].blocks) {
          if (b[0] !== 'p' && b[0] !== 'cp') continue;
          const k = keysT.find(k => b[1].includes(k));
          if (!k) continue;
          const sent = b[1].split(/(?<=。)/).find(x => x.includes(k)) || b[1];
          out.push({ cid: ch.id, si, label: ch.label + '　' + ch.sections[si].title, text: sent.trim(), k });
          if (out.length >= 3) break outer;
          break;
        }
      }
    }
    excCache.set(term.t, out);
    return out;
  }

  /* ---------- 本文の描画 ---------- */
  function richText(text, notes) {
    let html = '', last = 0;
    text.replace(TOKEN, (m, kw, n, idx) => {
      html += esc(text.slice(last, idx));
      if (kw) {
        const t = byKey.get(kw);
        html += `<mark class="kw${isKnown(t) ? ' known' : ''}" data-term="${esc(t.t)}" tabindex="0">${esc(kw)}</mark>`;
      } else {
        const has = notes && notes.some(x => noteNo(x) === n);
        html += has ? `<sup class="note" data-note="${n}" tabindex="0" title="注${n}">注${n}</sup>` : esc(m);
      }
      last = idx + m.length;
      return m;
    });
    return html + esc(text.slice(last));
  }
  const noteNo = s => { const m = s.match(/^注\s*(\d+)/); return m ? m[1] : null; };

  function renderBlocks(sec) {
    const out = []; let inCol = false; let h = 0;
    const closeCol = () => { if (inCol) { out.push('</aside>'); inCol = false; } };
    sec.blocks.forEach(b => {
      const [type, text] = b;
      switch (type) {
        case 'h2': closeCol(); out.push(`<h3 class="h2" id="h-${h++}">${esc(text)}</h3>`); break;
        case 'h3': closeCol(); out.push(`<h4 class="h3" id="h-${h++}">${esc(text)}</h4>`); break;
        case 'h4': closeCol(); out.push(`<h5 class="h4">${esc(text)}</h5>`); break;
        case 'p': closeCol(); out.push(`<p class="body">${richText(text, sec.notes)}</p>`); break;
        case 'fig': out.push(`<div class="fig">${esc(text.replace(/^図表/, ''))}${b[2] ? `<span class="muted">（p.${b[2]}）</span>` : ''}</div>`); break;
        case 'ctitle': closeCol(); out.push(`<aside class="column"><h4 class="ctitle">${esc(text)}</h4>`); inCol = true; break;
        case 'ch': if (!inCol) { out.push('<aside class="column">'); inCol = true; } out.push(`<h5 class="ch">${esc(text)}</h5>`); break;
        case 'cp': if (!inCol) { out.push('<aside class="column">'); inCol = true; } out.push(`<p>${richText(text, sec.notes)}</p>`); break;
      }
    });
    closeCol();
    return out.join('');
  }

  /* ---------- ルーティング ---------- */
  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    const [name, a, b] = h.split('/').map(decodeURIComponent);
    document.querySelectorAll('.tabs a').forEach(x => x.removeAttribute('aria-current'));
    const tab = name === 'read' || !name ? 'home' : name;
    const cur = document.querySelector(`.tabs a[data-tab="${tab}"]`);
    if (cur) cur.setAttribute('aria-current', 'page');
    closeSheet();
    if (name === 'read') return renderReader(a, +b || 0);
    if (name === 'terms') return renderTerms(a);
    if (name === 'cards') return renderCards(a);
    if (name === 'quiz') return renderQuiz(a);
    if (name === 'search') return renderSearch(a);
    renderHome();
  }
  window.addEventListener('hashchange', route);
  const go = h => { location.hash = h; };
  const top = () => window.scrollTo(0, 0);

  /* ---------- 目次 ---------- */
  function chapterProgress(ch) {
    const r = (S.read[ch.id] || []).length;
    const k = ch.terms.filter(isKnown).length;
    return { r, rt: ch.sections.length, k, kt: ch.terms.length };
  }
  function renderHome() {
    const totalSec = CH.reduce((n, c) => n + c.sections.length, 0);
    const readSec = CH.reduce((n, c) => n + (S.read[c.id] || []).length, 0);
    const known = TERMS.filter(isKnown).length;
    const parts = [['序', 'はじめに'], ['Ⅰ', '第Ⅰ部　経済成長を牽引するハード・ソフトのインフラ'], ['Ⅱ', '第Ⅱ部　国土交通行政の動向']];
    let last = '';
    if (S.last) {
      const ch = chById(S.last.cid);
      if (ch && ch.sections[S.last.si]) last = `<a class="resume" href="#/read/${ch.id}/${S.last.si}"><span><small>前回の続きから読む</small>${esc(ch.label)}　${esc(ch.sections[S.last.si].title)}</span><span class="btn primary">再開</span></a>`;
    }
    view.innerHTML = `
      <section class="hero">
        <div><h1>国土交通白書を、章ごとに読む。</h1>
        <p>令和8年版 国土交通白書を節単位に区切って収録。本文中の重要語句はマーカー表示され、タップで解説が開きます。</p></div>
        <div class="stats">
          <div class="stat"><b>${readSec}<small>/${totalSec}</small></b><span>読了した節</span></div>
          <div class="stat"><b>${known}<small>/${TERMS.length}</small></b><span>覚えた用語</span></div>
        </div>
      </section>
      ${last}
      ${parts.map(([p, label]) => `
        <h2 class="part">${label}</h2>
        <ol class="chapters">${CH.filter(c => c.part === p).map(ch => {
          const g = chapterProgress(ch); const pct = Math.round(100 * g.r / g.rt);
          return `<li><a class="chap" href="#/read/${ch.id}/0">
            <span class="chap-no">${esc(ch.label.replace(/^第[ⅠⅡ]部 /, ''))}</span>
            <span class="chap-title">${esc(ch.title)}</span>
            <span class="chap-meta"><span class="staff" title="読了 ${pct}%"><i style="width:${pct}%"></i></span>
              <span>節 ${g.r}/${g.rt}</span>${g.kt ? `<span>用語 ${g.k}/${g.kt}</span>` : ''}<span>p.${ch.pages[0]}–${ch.pages[1]}</span></span>
          </a></li>`;
        }).join('')}</ol>`).join('')}
      <section class="settings">
        <p class="footer-note">出典：国土交通省「令和８年版 国土交通白書」。本文はPDFから自動抽出して節ごとに整形したもので、図表は表題のみ収録しています（図表の中身・正確な表記は原本PDFでご確認ください）。用語解説は試験対策用に本文を要約したものです。学習記録はこの端末のブラウザ内にのみ保存されます。</p>
        <button class="btn ghost small" id="reset">学習記録をリセット</button>
      </section>`;
    $('#reset').onclick = () => {
      if (confirm('読了・覚えた用語・苦手記録をすべて消去します。よろしいですか？')) { S = { read: {}, known: {}, weak: {}, fs: S.fs, last: null }; save(); renderHome(); toast('学習記録をリセットしました'); }
    };
    top();
  }

  /* ---------- 読書 ---------- */
  function renderReader(cid, si) {
    const ch = chById(cid); if (!ch) return renderHome();
    si = Math.max(0, Math.min(si, ch.sections.length - 1));
    const sec = ch.sections[si];
    S.last = { cid, si }; save();
    const done = (S.read[cid] || []).includes(si);
    const heads = sec.blocks.filter(b => b[0] === 'h2' || b[0] === 'h3');
    let hi = 0;
    const outline = heads.map(b => `<li class="${b[0] === 'h3' ? 'l3' : ''}"><a href="#" data-jump="h-${hi++}">${esc(b[1])}</a></li>`).join('');
    const summary = si === 0 && (ch.summary.length || ch.terms.length) ? `
      <section class="summary">
        <h3>この章の要点</h3>
        <ul>${ch.summary.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        ${ch.terms.length ? `<div class="chap-terms">${ch.terms.map(t => `<button class="chip${isKnown(t) ? ' known' : ''}" data-term="${esc(t.t)}">${esc(t.t)}</button>`).join('')}</div>` : ''}
      </section>` : '';
    const prev = si > 0 ? `#/read/${cid}/${si - 1}` : (CH.indexOf(ch) > 0 ? `#/read/${CH[CH.indexOf(ch) - 1].id}/${CH[CH.indexOf(ch) - 1].sections.length - 1}` : '');
    const nextCh = CH[CH.indexOf(ch) + 1];
    const next = si < ch.sections.length - 1 ? `#/read/${cid}/${si + 1}` : (nextCh ? `#/read/${nextCh.id}/0` : '');
    view.innerHTML = `
      <div class="reader-bar">
        <select id="secsel" aria-label="節を選ぶ">${ch.sections.map((s, i) => `<option value="${i}"${i === si ? ' selected' : ''}>${(S.read[cid] || []).includes(i) ? '✓ ' : ''}${esc(s.title)}</option>`).join('')}</select>
        ${heads.length ? '<button class="btn ghost" id="olbtn" aria-expanded="false">見出し</button>' : ''}
        <div class="fs-ctl"><button id="fsm" aria-label="文字を小さく">A-</button><button id="fsp" aria-label="文字を大きく">A+</button></div>
      </div>
      <div id="ol" hidden><ul class="outline">${outline}</ul></div>
      <article class="article">
        <p class="crumb"><a href="#/">目次</a>　›　${esc(ch.label)}　${esc(ch.title)}</p>
        <h2 class="sec-title">${esc(sec.title)}</h2>
        <p class="sec-page">原本 p.${sec.page}〜</p>
        ${summary}
        ${renderBlocks(sec)}
        ${sec.notes.length ? `<details class="notes"><summary>注（${sec.notes.length}件）</summary><ol>${sec.notes.map(n => `<li id="note-${noteNo(n)}">${esc(n)}</li>`).join('')}</ol></details>` : ''}
        <div class="sec-end">
          ${prev ? `<a class="btn ghost" href="${prev}">‹ 前へ</a>` : '<span></span>'}
          <button class="btn ${done ? 'done' : 'primary'}" id="markread">${done ? '✓ 読了済み' : '読了にする'}</button>
          ${next ? `<a class="btn ghost" href="${next}" id="nextbtn">次へ ›</a>` : '<span></span>'}
        </div>
      </article>`;
    $('#secsel').onchange = e => go(`#/read/${cid}/${e.target.value}`);
    const olb = $('#olbtn');
    if (olb) olb.onclick = () => { const o = $('#ol'); o.hidden = !o.hidden; olb.setAttribute('aria-expanded', String(!o.hidden)); };
    view.querySelectorAll('[data-jump]').forEach(a => a.onclick = e => { e.preventDefault(); const t = document.getElementById(a.dataset.jump); if (t) t.scrollIntoView({ behavior: 'smooth' }); $('#ol').hidden = true; });
    $('#fsm').onclick = () => setFs(-1); $('#fsp').onclick = () => setFs(1);
    $('#markread').onclick = () => {
      const arr = S.read[cid] = S.read[cid] || [];
      const i = arr.indexOf(si);
      if (i >= 0) arr.splice(i, 1); else arr.push(si);
      save();
      if (i < 0) { toast('読了にしました'); if (next) { go(next); return; } }
      renderReader(cid, si);
    };
    top();
  }
  function setFs(d) { S.fs = Math.max(14, Math.min(24, S.fs + d)); document.documentElement.style.setProperty('--fs', S.fs + 'px'); save(); }

  /* ---------- 用語ポップアップ ---------- */
  const sheet = $('#sheet'), sheetBody = $('#sheet-body');
  let lastFocus = null;
  function openSheet(html) {
    lastFocus = document.activeElement;
    sheetBody.innerHTML = html; sheet.hidden = false;
    const x = sheet.querySelector('.sheet-x'); if (x) x.focus();
  }
  function closeSheet() { if (!sheet.hidden) { sheet.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); } }
  sheet.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

  function showTerm(name) {
    const t = TERMS.find(x => x.t === name); if (!t) return;
    const ex = excerpts(t);
    openSheet(`
      <h2 id="sheet-title">${esc(t.t)}</h2>
      <p class="src">${esc(t.chLabel)}　${esc(chById(t.ch).title)}</p>
      <p>${esc(t.d)}</p>
      ${ex.length ? `<details><summary class="small muted">本文での使われ方</summary><ul class="excerpts">${ex.map(x => `<li>${hl(x.text, x.k)}<br><a href="#/read/${x.cid}/${x.si}">${esc(x.label)}</a></li>`).join('')}</ul></details>` : ''}
      <div class="row" style="margin-top:1rem">
        <label class="toggle"><input type="checkbox" id="sh-known" ${isKnown(t) ? 'checked' : ''}> 覚えた</label>
        <a class="btn ghost small" href="#/terms/${t.ch}">この章の用語一覧</a>
      </div>`);
    $('#sh-known').onchange = e => { setKnown(t, e.target.checked); document.querySelectorAll(`[data-term="${CSS.escape(t.t)}"]`).forEach(m => m.classList.toggle('known', e.target.checked)); };
  }
  function showNote(n) {
    const m = location.hash.match(/^#\/read\/([^/]+)\/(\d+)/); if (!m) return;
    const sec = chById(m[1]).sections[+m[2]];
    const note = sec.notes.find(x => noteNo(x) === n);
    if (note) openSheet(`<h2 id="sheet-title">注${esc(n)}</h2><p>${esc(note.replace(/^注\s*\d+\s*/, ''))}</p>`);
  }
  const hl = (text, k) => esc(text).split(esc(k)).join(`<mark class="hit">${esc(k)}</mark>`);
  function setKnown(t, v) { if (v) { S.known[t.t] = 1; delete S.weak[t.t]; } else delete S.known[t.t]; save(); }

  document.addEventListener('click', e => {
    const kw = e.target.closest('[data-term]');
    if (kw && !e.target.closest('.term') && !e.target.closest('#sheet')) { e.preventDefault(); showTerm(kw.dataset.term); return; }
    const nt = e.target.closest('[data-note]');
    if (nt) { showNote(nt.dataset.note); }
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const kw = e.target.closest && e.target.closest('mark[data-term]'); if (kw) { e.preventDefault(); showTerm(kw.dataset.term); }
    const nt = e.target.closest && e.target.closest('[data-note]'); if (nt) { e.preventDefault(); showNote(nt.dataset.note); }
  });

  /* ---------- 用語集 ---------- */
  const chOptions = (sel, allLabel = 'すべての章') => `<option value="">${allLabel}</option>` + CH.filter(c => c.terms.length).map(c => `<option value="${c.id}"${sel === c.id ? ' selected' : ''}>${esc(c.label)}　${esc(c.title)}</option>`).join('');
  function renderTerms(cid) {
    view.innerHTML = `
      <h1 class="page-h">重要語句</h1>
      <p class="muted small">全${TERMS.length}語。本文から用例を引けます。「覚えた」はカード・クイズの出題に反映されます。</p>
      <div class="toolbar">
        <select id="tch" aria-label="章で絞り込む">${chOptions(cid)}</select>
        <select id="tst" aria-label="状態で絞り込む"><option value="">すべて</option><option value="todo">まだ覚えていない</option><option value="weak">クイズで間違えた</option><option value="known">覚えた</option></select>
        <input type="search" id="tq" placeholder="用語・解説を検索" aria-label="用語を検索">
      </div>
      <ul class="term-list" id="tlist"></ul>`;
    const draw = () => {
      const c = $('#tch').value, st = $('#tst').value, q = $('#tq').value.trim();
      const list = TERMS.filter(t => (!c || t.ch === c) && (!q || t.t.includes(q) || t.d.includes(q) || (t.a || []).some(a => a.includes(q)))
        && (!st || (st === 'known' ? isKnown(t) : st === 'todo' ? !isKnown(t) : !!S.weak[t.t])));
      $('#tlist').innerHTML = list.length ? list.map((t, i) => `
        <li class="term${isKnown(t) ? ' known' : ''}" data-i="${i}">
          <div class="term-head"><h2 class="term-name">${esc(t.t)}</h2><span class="term-ch">${esc(t.chLabel)}</span></div>
          <p class="term-def">${esc(t.d)}</p>
          <div class="term-actions">
            <label class="toggle"><input type="checkbox" data-known="${esc(t.t)}" ${isKnown(t) ? 'checked' : ''}> 覚えた</label>
            <button class="linkish" data-ex="${esc(t.t)}" aria-expanded="false">本文の用例を見る</button>
            ${S.weak[t.t] ? `<span class="small" style="color:var(--red)">要復習 ×${S.weak[t.t]}</span>` : ''}
          </div>
          <ul class="excerpts" hidden></ul>
        </li>`).join('') : '<li class="empty">条件に合う用語はありません。絞り込みを変えてください。</li>';
    };
    $('#tch').onchange = () => { history.replaceState(null, '', '#/terms' + ($('#tch').value ? '/' + $('#tch').value : '')); draw(); };
    $('#tst').onchange = draw; $('#tq').oninput = draw;
    $('#tlist').addEventListener('change', e => {
      const k = e.target.dataset.known; if (!k) return;
      const t = TERMS.find(x => x.t === k); setKnown(t, e.target.checked);
      e.target.closest('.term').classList.toggle('known', e.target.checked);
    });
    $('#tlist').addEventListener('click', e => {
      const b = e.target.closest('[data-ex]'); if (!b) return;
      const ul = b.closest('.term').querySelector('.excerpts');
      if (ul.hidden && !ul.innerHTML) {
        const ex = excerpts(TERMS.find(x => x.t === b.dataset.ex));
        ul.innerHTML = ex.length ? ex.map(x => `<li>${hl(x.text, x.k)}<br><a href="#/read/${x.cid}/${x.si}">${esc(x.label)}</a></li>`).join('') : '<li>本文中の用例は見つかりませんでした。</li>';
      }
      ul.hidden = !ul.hidden; b.setAttribute('aria-expanded', String(!ul.hidden));
      b.textContent = ul.hidden ? '本文の用例を見る' : '用例を閉じる';
    });
    draw(); top();
  }

  /* ---------- 暗記カード ---------- */
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function renderCards(cid) {
    view.innerHTML = `
      <h1 class="page-h">暗記カード</h1>
      <div class="toolbar">
        <select id="cch" aria-label="章">${chOptions(cid)}</select>
        <select id="cmode" aria-label="出題範囲"><option value="todo">覚えていない用語</option><option value="weak">間違えた用語</option><option value="all">すべての用語</option></select>
        <select id="cdir" aria-label="出題の向き"><option value="t2d">用語 → 解説</option><option value="d2t">解説 → 用語</option></select>
      </div>
      <div id="cstage" class="card-stage"></div>`;
    let deck = [], idx = 0, flipped = false;
    const start = () => {
      const c = $('#cch').value, m = $('#cmode').value;
      deck = shuffle(TERMS.filter(t => (!c || t.ch === c) && (m === 'all' || (m === 'todo' ? !isKnown(t) : !!S.weak[t.t]))));
      idx = 0; draw();
    };
    const mask = t => { let d = t.d; [t.t].concat(t.a || []).forEach(k => { d = d.split(k).join('〇〇'); }); return d; };
    const draw = () => {
      const st = $('#cstage');
      if (!deck.length) { st.innerHTML = `<p class="empty">この条件で出題できるカードはありません。<br>出題範囲を「すべての用語」にするか、別の章を選んでください。</p>`; return; }
      if (idx >= deck.length) { st.innerHTML = `<p class="empty">${deck.length}枚すべて確認しました。</p><div class="row" style="justify-content:center"><button class="btn primary" id="again">もう一度シャッフル</button></div>`; $('#again').onclick = start; return; }
      const t = deck[idx]; flipped = false;
      const dir = $('#cdir').value;
      const front = dir === 't2d' ? `<div class="big">${esc(t.t)}</div>` : `<div class="def">${esc(mask(t))}</div>`;
      const back = dir === 't2d' ? `<div class="def">${esc(t.d)}</div>` : `<div class="big">${esc(t.t)}</div>`;
      st.innerHTML = `
        <div class="flash" id="flash" role="button" tabindex="0" aria-label="カードをめくる">
          <div class="flash-inner">
            <div class="face front"><span class="label">${esc(t.chLabel)}</span>${front}<span class="hint">タップでめくる</span></div>
            <div class="face back" aria-hidden="true"><span class="label">${dir === 't2d' ? '解説' : '用語'}</span>${back}</div>
          </div>
        </div>
        <p class="card-count">${idx + 1} / ${deck.length}</p>
        <div class="card-btns"><button class="btn again" id="cng">まだ</button><button class="btn primary" id="cok">覚えた</button></div>`;
      const f = $('#flash');
      const flip = () => { flipped = !flipped; f.classList.toggle('flipped', flipped); f.querySelector('.front').setAttribute('aria-hidden', String(flipped)); f.querySelector('.back').setAttribute('aria-hidden', String(!flipped)); };
      f.onclick = flip; f.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } };
      $('#cok').onclick = () => { setKnown(t, true); idx++; draw(); };
      $('#cng').onclick = () => { setKnown(t, false); idx++; draw(); };
    };
    ['#cch', '#cmode', '#cdir'].forEach(s => $(s).onchange = start);
    start(); top();
  }

  /* ---------- クイズ ---------- */
  function renderQuiz(cid) {
    view.innerHTML = `
      <h1 class="page-h">4択クイズ</h1>
      <p class="muted small">解説文から該当する用語を選びます。間違えた用語は「要復習」として記録されます。</p>
      <div class="toolbar">
        <select id="qch" aria-label="章">${chOptions(cid)}</select>
        <select id="qn" aria-label="問題数"><option value="10">10問</option><option value="20">20問</option><option value="0">全問</option></select>
        <button class="btn primary" id="qstart">はじめる</button>
      </div>
      <div id="qbox" class="quiz"></div>`;
    $('#qstart').onclick = () => startQuiz($('#qch').value, +$('#qn').value);
    top();
  }
  function startQuiz(c, n) {
    const pool = TERMS.filter(t => !c || t.ch === c);
    let qs = shuffle(pool); if (n) qs = qs.slice(0, n);
    let i = 0, score = 0; const wrong = [];
    const mask = t => { let d = t.d; [t.t].concat(t.a || []).forEach(k => { d = d.split(k).join('〇〇'); }); return d; };
    const box = $('#qbox');
    const ask = () => {
      if (i >= qs.length) return finish();
      const t = qs[i];
      const same = shuffle(pool.filter(x => x !== t)), others = shuffle(TERMS.filter(x => x !== t && !same.includes(x)));
      const opts = shuffle([t].concat(same.concat(others).slice(0, 3)));
      box.innerHTML = `
        <div class="q-progress"><i style="width:${100 * i / qs.length}%"></i></div>
        <p class="q-text"><small>第${i + 1}問 / ${qs.length}　${esc(t.chLabel)}</small>${esc(mask(t))}</p>
        <div class="opts">${opts.map((o, k) => `<button class="opt" data-k="${k}">${esc(o.t)}</button>`).join('')}</div>
        <div id="fb"></div>`;
      box.querySelectorAll('.opt').forEach(b => b.onclick = () => {
        const o = opts[+b.dataset.k], ok = o === t;
        box.querySelectorAll('.opt').forEach((x, k) => { x.disabled = true; if (opts[k] === t) x.classList.add('correct'); });
        if (ok) score++; else { b.classList.add('wrong'); wrong.push(t); S.weak[t.t] = (S.weak[t.t] || 0) + 1; delete S.known[t.t]; save(); }
        $('#fb').innerHTML = `<div class="feedback">${ok ? '正解。' : `不正解。正解は「${esc(t.t)}」。`}<br><span class="small">${esc(t.d)}</span></div>
          <div class="row"><button class="btn primary" id="qnext">${i + 1 < qs.length ? '次の問題' : '結果を見る'}</button>
          <button class="linkish" data-term="${esc(t.t)}">本文の用例</button></div>`;
        $('#qnext').onclick = () => { i++; ask(); };
        $('#qnext').focus();
      });
    };
    const finish = () => {
      box.innerHTML = `
        <div class="q-progress"><i style="width:100%"></i></div>
        <p class="score">${score} / ${qs.length}</p>
        <p class="muted" style="text-align:center">${score === qs.length ? '全問正解です。' : '間違えた用語は用語集の「クイズで間違えた」から復習できます。'}</p>
        ${wrong.length ? `<h2 class="small">間違えた用語</h2><ul class="review">${wrong.map(t => `<li><b>${esc(t.t)}</b><br><span class="small">${esc(t.d)}</span></li>`).join('')}</ul>` : ''}
        <div class="row" style="justify-content:center;margin-top:1rem"><button class="btn primary" id="qre">もう一度</button>
        ${wrong.length ? `<a class="btn" href="#/cards">間違えた用語をカードで復習</a>` : ''}</div>`;
      $('#qre').onclick = () => startQuiz(c, n);
    };
    if (!qs.length) { box.innerHTML = '<p class="empty">出題できる用語がありません。</p>'; return; }
    ask();
  }

  /* ---------- 全文検索 ---------- */
  function renderSearch(q0) {
    view.innerHTML = `
      <h1 class="page-h">本文検索</h1>
      <div class="toolbar"><input type="search" id="sq" placeholder="例：予防保全、交通空白、担い手" value="${esc(q0 || '')}" aria-label="本文を検索"></div>
      <p class="muted small" id="scount"></p>
      <ul class="results" id="sres"></ul>`;
    let timer;
    const run = () => {
      const q = $('#sq').value.trim();
      history.replaceState(null, '', '#/search' + (q ? '/' + encodeURIComponent(q) : ''));
      if (q.length < 2) { $('#sres').innerHTML = ''; $('#scount').textContent = '2文字以上入力してください。'; return; }
      const res = []; let total = 0;
      CH.forEach(ch => ch.sections.forEach((s, si) => {
        let n = 0, snip = '';
        s.blocks.forEach(b => {
          const txt = b[1]; let p = txt.indexOf(q);
          while (p >= 0) { n++; if (!snip) snip = txt.slice(Math.max(0, p - 50), p + q.length + 70); p = txt.indexOf(q, p + q.length); }
        });
        if (n) { total += n; res.push({ ch, si, s, n, snip }); }
      }));
      $('#scount').textContent = `${res.length}節で${total}件見つかりました。`;
      $('#sres').innerHTML = res.map(r => `<li><a href="#/read/${r.ch.id}/${r.si}"><span class="where">${esc(r.ch.label)}　${esc(r.s.title)}（${r.n}件）</span>
        <p class="snip">…${hl(r.snip, q)}…</p></a></li>`).join('') || '<li class="empty">見つかりませんでした。表記を変えて検索してください（例：「強靱」と「強靭」）。</li>';
    };
    $('#sq').oninput = () => { clearTimeout(timer); timer = setTimeout(run, 200); };
    if (q0) run(); else $('#sq').focus();
    top();
  }

  /* ---------- その他 ---------- */
  let tt;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 1600); }

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  }
  route();
})();
