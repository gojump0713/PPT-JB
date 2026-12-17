/* 인터랙티브 발표 엔진 — 하나의 교육청, 하나의 업무환경 */
(() => {
  const CFG = window.DECK_CONFIG, NOTES = window.DECK_NOTES || [];
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const params = new URLSearchParams(location.search);
  const isPresenter = params.has('presenter');
  const chan = ('BroadcastChannel' in window) ? new BroadcastChannel('vdi-deck') : null;
  const send = msg => { if (chan) chan.postMessage(msg); try { localStorage.setItem('vdi-deck-msg', JSON.stringify({ ...msg, t: Date.now() })); } catch (e) {} };
  const onMsg = fn => { if (chan) chan.onmessage = e => fn(e.data); window.addEventListener('storage', e => { if (e.key === 'vdi-deck-msg' && e.newValue) fn(JSON.parse(e.newValue)); }); };

  if (isPresenter) return presenter();

  const deck = $('#deck'), slides = $$('.slide');
  const maxStep = slides.map(s => Math.max(0, ...$$('[data-step]', s).map(e => +e.dataset.step), ...$$('[data-flip]', s).map(e => +e.dataset.flip), ...$$('[data-after]', s).map(e => +e.dataset.after), ...$$('[data-at]', s).map(e => +e.getAttribute('data-at'))));
  let mode = params.get('mode') || localStorage.getItem('vdi-mode') || CFG.defaultMode;
  if (!CFG.modes[mode]) mode = CFG.defaultMode;
  let videoOn = params.get('video') !== 'off';
  if (params.get('build') === 'off') document.body.classList.add('nobuild');
  let cur = 0, step = 0, startTime = null;

  /* 화면 맞춤 */
  function fit() { const s = Math.min(innerWidth / 1920, innerHeight / 1080); deck.style.transform = `scale(${s})`; }
  addEventListener('resize', fit); fit();

  const seq = () => slides.map((_, i) => i).filter(i => !CFG.modes[mode].includes(i));

  /* 배경영상 */
  const bgA = $('#bgA'), bgB = $('#bgB'), fb = $('#bg .fallback');
  let front = bgA; const missing = new Set();
  function setBg(n) {
    deck.style.setProperty('--h', CFG.hue[n] ?? 220);
    fb.style.setProperty('--h', CFG.hue[n] ?? 220);
    deck.dataset.dim = CFG.dim[n] || 'normal';
    const src = CFG.bgVideo(n);
    const back = front === bgA ? bgB : bgA;
    if (!videoOn || !src || missing.has(src)) { front.classList.remove('on'); back.classList.remove('on'); front.pause(); back.pause(); return; }
    if (front.dataset.src === src && front.classList.contains('on')) return;
    back.dataset.src = src; back.src = src; back.poster = CFG.bgPoster(n);
    back.onerror = () => { missing.add(src); back.classList.remove('on'); };
    back.oncanplay = () => { back.play().catch(() => {}); back.classList.add('on'); front.classList.remove('on'); const old = front; setTimeout(() => { if (!old.classList.contains('on')) old.pause(); }, 900); front = back; back.oncanplay = null; };
    back.load();
    // 다음 장 영상 미리 불러오기
    const s = seq(), k = s.indexOf(n); if (k >= 0 && s[k + 1] != null) { const nx = CFG.bgVideo(s[k + 1]); if (nx && !missing.has(nx)) { const l = document.createElement('link'); l.rel = 'preload'; l.as = 'video'; l.href = nx; document.head.appendChild(l); setTimeout(() => l.remove(), 4000); } }
  }

  /* 장·단계 표시 */
  function render(animate = true) {
    slides.forEach((s, i) => s.classList.toggle('active', i === cur));
    const s = slides[cur];
    $$('[data-step]', s).forEach(e => e.classList.toggle('in', +e.dataset.step <= step));
    $('#secLabel').textContent = s.dataset.sec || '';
    $('#source').textContent = s.dataset.src ? '출처: ' + s.dataset.src : '';
    const sq = seq(), pos = sq.indexOf(cur);
    $('#pageNo').textContent = `${cur} / ${slides.length - 1}`;
    $('#progress').style.width = ((pos < 0 ? cur / (slides.length - 1) : pos / Math.max(1, sq.length - 1)) * 100) + '%';
    const clip = CFG.news.find(c => c.slide === cur);
    $('#newsBtn').classList.toggle('show', !!(clip && clip.ok));
    setBg(cur);
    hooks(s, step);
    history.replaceState(null, '', `${location.pathname}${location.search}#/${cur}/${step}`);
    send({ type: 'state', cur, step, mode });
    if (!startTime && (cur > 0 || step > 0)) startTime = Date.now();
  }

  /* 장별 동작(카운트업, 뒤집기, 탭, 슬라이더 등) */
  function hooks(s, st) {
    $$('.count', s).forEach(el => {
      const visible = !el.closest('[data-step]') || el.closest('[data-step]').classList.contains('in');
      if (visible && !el.dataset.done) { el.dataset.done = 1; countUp(el); }
      if (!visible) { delete el.dataset.done; el.textContent = '0'; }
    });
    $$('.flip[data-flip]', s).forEach(f => f.classList.toggle('on', st >= +f.dataset.flip));
    $$('.bar[data-w]', s).forEach(b => { const vis = !b.closest('[data-step]') || b.closest('[data-step]').classList.contains('in'); b.style.width = vis ? b.dataset.w : '0'; });
    const tabs = $('.tabs', s);
    if (tabs) { const k = Math.min(Math.max(st - 1, 0), $$('.tab', tabs).length - 1); if (!tabs.dataset.manual || st === 0) selectTab(s, k); }
    const ba = $('.ba', s); if (ba && !ba.classList.contains('drag')) ba.style.setProperty('--cut', st >= +ba.dataset.after ? '0%' : '100%');
    $$('[data-doc]', s).forEach(d => d.classList.toggle('go', st >= +d.dataset.doc));
    $$('[data-at]', s).forEach(a => { const at = +a.getAttribute('data-at'); if (st >= at && !a._done) { a._done = 1; try { a.beginElement(); } catch (e) {} } if (st < at && a._done) { a._done = 0; try { a.endElement(); a.parentNode.removeAttribute('transform'); } catch (e) {} } });
  }
  function countUp(el) {
    const to = parseFloat(el.dataset.to), dec = +(el.dataset.dec || 0), dur = 1200, t0 = performance.now();
    const fmt = v => v.toLocaleString('ko-KR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    const tick = now => { const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(to * e); if (p < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  function selectTab(s, k) { $$('.tab', s).forEach((t, i) => t.classList.toggle('on', i === k)); $$('.panel', s).forEach((p, i) => p.classList.toggle('on', i === k)); }

  /* 이동 */
  /* 자동 진행: 장에 들어오면 뉴스 클립 → 단계별 연출을 1초 간격으로 자동 실행 */
  const AUTO_MS = CFG.autoStepMs || 1000;
  let autoT = null;
  function stopAuto() { clearInterval(autoT); autoT = null; }
  function startAuto() {
    stopAuto(); if (CFG.autoStep === false || 'noauto' in slides[cur].dataset || step >= maxStep[cur]) return;
    autoT = setInterval(() => {
      if (news.classList.contains('on') || toc.classList.contains('on') || $('#black').classList.contains('on')) return;
      if (slides[cur].querySelector(`[data-step="${step + 1}"][data-manual]`)) return stopAuto(); // 클릭으로만 여는 단계 앞에서 멈춤
      if (step < maxStep[cur]) { step++; render(); }
      if (step >= maxStep[cur]) stopAuto();
    }, AUTO_MS);
  }
  function enter() {
    const clip = CFG.autoNews === false ? null : CFG.news.find(c => c.slide === cur && c.ok);
    if (clip && step === 0) openNews(true); else startAuto();
  }
  function go(i, st = 0) { stopAuto(); cur = Math.max(0, Math.min(slides.length - 1, i)); step = Math.max(0, Math.min(maxStep[cur], st)); $$('.tabs', slides[cur]).forEach(t => delete t.dataset.manual); render(); if (step === 0) enter(); }
  function next(force) {
    if (!force && autoT) { stopAuto(); let t = step; while (t < maxStep[cur] && !slides[cur].querySelector(`[data-step="${t + 1}"][data-manual]`)) t++; step = t; return render(); }
    if (!force && step < maxStep[cur]) { const wasManual = !!slides[cur].querySelector(`[data-step="${step + 1}"][data-manual]`); step++; render(); if (wasManual) startAuto(); return; }
    const s = seq(), k = s.indexOf(cur); const n = k < 0 ? s.find(x => x > cur) : s[k + 1];
    if (n != null) go(n, 0);
  }
  function prev(force) {
    stopAuto();
    if (!force && step > 0) { step--; return render(); }
    const s = seq(), k = s.indexOf(cur); const p = k < 0 ? [...s].reverse().find(x => x < cur) : s[k - 1];
    if (p != null) go(p, maxStep[p]);
  }

  /* 목차 */
  const toc = $('#toc'); let tocSel = 0;
  function buildToc() {
    const groups = [];
    slides.forEach((s, i) => { const sec = s.dataset.sec || '표지'; let g = groups.find(x => x.sec === sec); if (!g) groups.push(g = { sec, items: [] }); g.items.push(i); });
    const skip = CFG.modes[mode];
    $('#tocCols').innerHTML = groups.map(g => `<div class="sec"><h3>${g.sec}</h3>${g.items.map(i => {
      const n = NOTES[i] || {}, clip = CFG.news.find(c => c.slide === i);
      return `<div class="it ${i === cur ? 'cur' : ''} ${skip.includes(i) ? 'skip' : ''}" data-i="${i}"><span class="no">${i}</span><span class="tt">${slides[i].dataset.title || n.title || ''}${clip && clip.ok ? ' ▶' : ''}</span>${i === cur ? '<span class="badge now">지금</span>' : ''}${skip.includes(i) ? `<span class="badge">${n.reserve ? '예비' : '선택'}</span>` : ''}<span class="tm">${n.time || ''}</span></div>`;
    }).join('')}</div>`).join('');
    $$('.it', toc).forEach(it => it.onclick = () => { closeAll(); go(+it.dataset.i); });
    $$('.modes button', toc).forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    const el = Math.floor((Date.now() - (startTime || Date.now())) / 1000);
    $('#tocMeta').textContent = `${Math.max(1, seq().indexOf(cur) + 1)} / ${seq().length}장 · 경과 ${Math.floor(el / 60)}:${String(el % 60).padStart(2, '0')} · ${mode === 'full' ? '전체' : mode + '분'} 모드`;
    tocSel = cur;
  }
  function openToc() { buildToc(); toc.classList.add('on'); }
  $$('.modes button').forEach(b => b.onclick = () => { mode = b.dataset.mode; localStorage.setItem('vdi-mode', mode); buildToc(); render(); toast(`${mode === 'full' ? '전체' : mode + '분'} 모드`); });

  /* 뉴스 플레이어 */
  const news = $('#news'), nv = $('#newsVideo');
  let clipNow = null, subsOn = true;
  CFG.news.forEach(c => { const v = document.createElement('video'); v.preload = 'metadata'; v.src = CFG.newsPath(c.id); v.onloadedmetadata = () => { c.ok = true; if (c.slide === cur) render(); }; v.onerror = () => { c.ok = false; if (c.yt && /^https?:$/.test(location.protocol)) { c.ok = true; c.mode = 'yt'; if (c.slide === cur) render(); } }; });
  let newsAuto = false;
  function openNews(auto) {
    newsAuto = !!auto;
    const c = CFG.news.find(x => x.slide === cur && x.ok); if (!c) return toast('이 장에는 재생할 뉴스 클립이 없습니다');
    clipNow = c;
    if (c.mode === 'yt') return openYT(c);
    nv.style.display = ''; nv.innerHTML = ''; nv.src = CFG.newsPath(c.id);
    [...nv.textTracks].forEach(t => t.mode = 'disabled');
    const vtt = (window.DECK_SUBS || {})[c.id];
    if (vtt && !c.noSub) {
      const tt = nv.addTextTrack('subtitles', '한국어', 'ko'); tt.mode = subsOn ? 'showing' : 'hidden';
      const ts = x => { const p = x.trim().split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; };
      vtt.split(/\n\s*\n/).forEach(b => { const L = b.split('\n'); const i = L.findIndex(l => l.includes('-->')); if (i < 0) return; const [a, z] = L[i].split('-->'); { const cu = new VTTCue(ts(a), ts(z.trim().split(' ')[0]), L.slice(i + 1).join('\n')); cu.snapToLines = true; cu.line = 1; tt.addCue(cu); } });
    }
    $('#newsCredit').textContent = '출처: ' + c.credit;
    news.classList.add('on');
    nv.currentTime = c.start || 0; nv.muted = false;
    nv.onloadedmetadata = () => { nv.currentTime = c.start || 0; nv.play().catch(() => {}); };
    nv.play().catch(() => {});
    $$('#bg video').forEach(v => v.pause());
  }
  /* 웹 버전: 로컬 클립이 없으면 YouTube 원본을 같은 구간으로 재생 (자막은 화면 위에 덧씌움) */
  let ytFrame = null, ytTimer = null, ytCues = [], ytPaused = false;
  const ytSub = document.createElement('div'); ytSub.id = 'ytSub'; news.appendChild(ytSub);
  const ytCmd = (func, args = []) => { try { ytFrame && ytFrame.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args }), '*'); } catch (e) {} };
  function parseVtt(v) {
    const ts = x => { const p = x.trim().split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; };
    const out = []; (v || '').split(/\n\s*\n/).forEach(b => { const L = b.split('\n'); const i = L.findIndex(l => l.includes('-->')); if (i < 0) return; const [a, z] = L[i].split('-->'); out.push({ s: ts(a), e: ts(z.trim().split(' ')[0]), t: L.slice(i + 1).join('<br>') }); }); return out;
  }
  function openYT(c) {
    nv.pause(); nv.removeAttribute('src'); nv.load(); nv.style.display = 'none';
    ytCues = c.noSub ? [] : parseVtt((window.DECK_SUBS || {})[c.id]); ytSub.innerHTML = ''; ytPaused = false;
    ytFrame = document.createElement('iframe'); ytFrame.id = 'ytFrame';
    ytFrame.allow = 'autoplay; encrypted-media; picture-in-picture'; ytFrame.setAttribute('frameborder', '0');
    ytFrame.src = `https://www.youtube.com/embed/${c.yt}?autoplay=1&start=${c.start || 0}&end=${c.end}&rel=0&playsinline=1&controls=0&disablekb=1&iv_load_policy=3&cc_load_policy=0&hl=ko&cc_lang_pref=ko&persist_hl=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
    ytFrame.onload = () => {
      try { ytFrame.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*'); } catch (e) {}
      // 유튜브 자체 자막 끄기(계정에서 '자막 항상 표시'여도) — 화면 자막은 우리 것만. 시작 직후 몇 차례 반복 전송
      [500, 1500, 3000, 5000, 8000].forEach(t => setTimeout(() => { ytCmd('setOption', ['captions', 'track', {}]); ytCmd('unloadModule', ['captions']); }, t));
    };
    news.insertBefore(ytFrame, news.firstChild);
    $('#newsCredit').textContent = '출처: ' + c.credit + ' (YouTube)';
    news.classList.add('on'); $$('#bg video').forEach(v => v.pause());
    clearTimeout(ytTimer); ytTimer = setTimeout(() => clipDone(), ((c.end || 30) - (c.start || 0) + 12) * 1000); // 안전장치
  }
  addEventListener('message', e => {
    if (!ytFrame || e.source !== ytFrame.contentWindow) return;
    let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (x) { return; }
    const info = d && d.info; if (!info) return;
    if (typeof info.currentTime === 'number') { const t = info.currentTime, q = ytCues.find(x => t >= x.s && t < x.e); ytSub.innerHTML = q && subsOn ? `<span>${q.t}</span>` : ''; if (clipNow && clipNow.end && t >= clipNow.end - 0.2) clipDone(); }
    if (info.playerState === 0) clipDone();
  });
  function closeYT() { clearTimeout(ytTimer); if (ytFrame) { ytFrame.remove(); ytFrame = null; } ytSub.innerHTML = ''; nv.style.display = ''; }
  const clipDone = () => { if (!clipNow) return; nv.pause(); if (ytFrame) ytCmd('pauseVideo'); setTimeout(() => { if (news.classList.contains('on')) closeNews(); }, 600); };
  nv.ontimeupdate = () => { if (clipNow && clipNow.end && nv.currentTime >= clipNow.end && !nv.paused) clipDone(); };
  nv.onended = clipDone;
  function closeNews() { closeYT(); nv.pause(); news.classList.remove('on'); clipNow = null; if (front.classList.contains('on')) front.play().catch(() => {}); if (step < maxStep[cur]) startAuto(); }
  $('#newsBtn').onclick = e => { e.stopPropagation(); stopAuto(); openNews(); };

  function closeAll() { toc.classList.remove('on'); $('#help').classList.remove('on'); if (news.classList.contains('on')) closeNews(); }
  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 1600); }

  /* 키보드 */
  let jumpBuf = '';
  addEventListener('keydown', e => {
    const k = e.key;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // 뉴스 재생 중
    if (news.classList.contains('on')) {
      if (k === 'Escape') closeNews();
      else if (ytFrame) { if (k === ' ' || k === 'k') { e.preventDefault(); ytPaused = !ytPaused; ytCmd(ytPaused ? 'pauseVideo' : 'playVideo'); } else if (k === 'c' || k === 'C') { subsOn = !subsOn; if (!subsOn) ytSub.innerHTML = ''; toast(ytCues.length ? (subsOn ? '자막 켬' : '자막 끔') : '이 클립은 화면에 자막이 포함되어 있습니다'); } }
      else if (k === ' ' || k === 'k') { e.preventDefault(); nv.paused ? nv.play() : nv.pause(); }
      else if (k === 'ArrowRight') nv.currentTime += 5;
      else if (k === 'ArrowLeft') nv.currentTime = Math.max(0, nv.currentTime - 5);
      else if (k === 'c' || k === 'C') { const t = [...nv.textTracks].reverse().find(x => x.mode !== 'disabled'); if (t) { subsOn = t.mode !== 'showing'; t.mode = subsOn ? 'showing' : 'hidden'; toast(subsOn ? '자막 켬' : '자막 끔'); } else toast('이 클립은 화면에 자막이 포함되어 있습니다'); }
      return;
    }
    if ($('#black').classList.contains('on')) { if (['b', 'B', '.', 'Escape'].includes(k)) $('#black').classList.remove('on'); return; }
    if (toc.classList.contains('on')) {
      const items = $$('.it', toc).map(x => +x.dataset.i);
      if (k === 'Escape' || k === 'o' || k === 'O') toc.classList.remove('on');
      else if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); let p = items.indexOf(tocSel) + (k === 'ArrowDown' ? 1 : -1); tocSel = items[Math.max(0, Math.min(items.length - 1, p))]; $$('.it', toc).forEach(x => x.classList.toggle('sel', +x.dataset.i === tocSel)); $(`.it[data-i="${tocSel}"]`, toc).scrollIntoView({ block: 'nearest' }); }
      else if (k === 'Enter') { toc.classList.remove('on'); go(tocSel); }
      return;
    }
    if ($('#help').classList.contains('on')) { $('#help').classList.remove('on'); return; }
    if (/^[0-9]$/.test(k)) { jumpBuf += k; $('#jump').textContent = jumpBuf + ' ↵'; $('#jump').classList.add('on'); return; }
    if (k === 'Enter' && jumpBuf) { go(+jumpBuf); jumpBuf = ''; $('#jump').classList.remove('on'); return; }
    if (jumpBuf && k === 'Escape') { jumpBuf = ''; $('#jump').classList.remove('on'); return; }
    switch (k) {
      case 'ArrowRight': case 'PageDown': case ' ': case 'Enter': e.preventDefault(); next(e.shiftKey); break;
      case 'ArrowLeft': case 'PageUp': case 'Backspace': e.preventDefault(); prev(e.shiftKey); break;
      case 'ArrowDown': next(true); break; case 'ArrowUp': prev(true); break;
      case 'Home': go(0); break; case 'End': go(slides.length - 1, maxStep[slides.length - 1]); break;
      case 'o': case 'O': openToc(); break;
      case 'f': case 'F': if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => toast('F11 키로 전체화면을 켜 주세요')); break;
      case 'F5': e.preventDefault(); document.documentElement.requestFullscreen().catch(() => {}); break;
      case 'b': case 'B': case '.': $('#black').classList.add('on'); break;
      case 'v': case 'V': stopAuto(); openNews(); break;
      case 'm': case 'M': videoOn = !videoOn; toast(videoOn ? '배경영상 켬' : '배경영상 끔'); setBg(cur); break;
      case 's': case 'S': window.open(location.pathname + '?presenter=1' + location.hash, 'vdi-presenter', 'width=1280,height=800'); break;
      case '?': $('#help').classList.add('on'); break;
      case 'Escape': closeAll(); break;
    }
  });

  /* 마우스·터치: 오른쪽 2/3 다음, 왼쪽 1/3 이전 (인터랙티브 요소 제외) */
  $('#stage').addEventListener('click', e => {
    if (e.target.closest('button, .opt, .tab, .flip, .ba, [data-click], a, video, .ov')) return;
    (e.clientX < innerWidth / 3) ? prev() : next();
  });
  let tx = null; addEventListener('touchstart', e => tx = e.touches[0].clientX, { passive: true });
  addEventListener('touchend', e => { if (tx == null) return; const d = e.changedTouches[0].clientX - tx; if (Math.abs(d) > 60) (d < 0 ? next() : prev()); tx = null; });

  /* 마우스 움직임 없으면 UI 흐리게 */
  let idleT; const wake = () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('idle'), 3000); };
  addEventListener('mousemove', wake); wake();
  $('#tocBtn').onclick = e => { e.stopPropagation(); openToc(); };

  /* 장별 인터랙션 바인딩 */
  $$('.opt').forEach(o => o.onclick = e => { e.stopPropagation(); o.classList.toggle('picked'); });
  $$('.flip').forEach(f => f.onclick = e => { e.stopPropagation(); f.classList.toggle('on'); });
  $$('.slide').forEach(s => $$('.tab', s).forEach((t, i) => t.onclick = e => { e.stopPropagation(); $('.tabs', s).dataset.manual = 1; selectTab(s, i); }));
  $$('.ba').forEach(ba => {
    const move = x => { const r = ba.getBoundingClientRect(); const p = Math.max(0, Math.min(1, (x - r.left) / r.width)); ba.style.setProperty('--cut', (p * 100) + '%'); };
    ba.addEventListener('pointerdown', e => { e.stopPropagation(); ba.classList.add('drag'); ba.setPointerCapture(e.pointerId); move(e.clientX); });
    ba.addEventListener('pointermove', e => { if (ba.classList.contains('drag')) move(e.clientX); });
    ba.addEventListener('pointerup', () => ba.classList.remove('drag'));
  });
  $$('[data-doc]').forEach(d => d.addEventListener('click', e => { e.stopPropagation(); d.classList.toggle('go'); }));

  /* 발표자 화면에서 오는 명령 */
  onMsg(m => { if (m.type === 'cmd') { if (m.cmd === 'next') next(); if (m.cmd === 'prev') prev(); if (m.cmd === 'hello') send({ type: 'state', cur, step, mode }); } });

  /* 시작 위치 */
  const h = location.hash.match(/#\/(\d+)(?:\/(\d+))?/);
  if (h) { cur = Math.min(+h[1], slides.length - 1); step = Math.min(+(h[2] || 0), maxStep[cur]); }
  render(); if (step === 0 && !CFG.news.some(c => c.slide === cur)) startAuto();
  addEventListener('hashchange', () => { const m = location.hash.match(/#\/(\d+)(?:\/(\d+))?/); if (m && (+m[1] !== cur || +(m[2] || 0) !== step)) go(+m[1], +(m[2] || 0)); });

  /* ── 발표자 화면 ── */
  function presenter() {
    document.body.classList.add('presenter');
    let st = { cur: 0, step: 0 }, t0 = Date.now(), slideT0 = Date.now();
    const pv = $('#pv');
    const toSec = t => { const [m, s] = (t || '0:00').split(':').map(Number); return m * 60 + s; };
    function draw() {
      const n = NOTES[st.cur] || {}, nx = NOTES[st.cur + 1] || {};
      pv.querySelector('.curT').textContent = `${st.cur}. ${n.title || ''}  (단계 ${st.step})`;
      pv.querySelector('.nxtT').textContent = nx.title ? `${st.cur + 1}. ${nx.title}` : '마지막 장';
      pv.querySelector('.notes').innerHTML = (n.bridge ? `<p><b>↪ ${n.bridge}</b></p>` : '') + (n.notes || []).map((p, i) => `<p class="${(n.cut || []).includes(i) ? 'cut' : ''}">${p}</p>`).join('') + (n.tip ? `<p class="cut">💡 ${n.tip}</p>` : '');
      pv.querySelector('.plan').textContent = `권장 ${n.time || ''}`;
    }
    setInterval(() => {
      const e = Math.floor((Date.now() - t0) / 1000), se = Math.floor((Date.now() - slideT0) / 1000);
      pv.querySelector('.timer').textContent = `${Math.floor(e / 60)}:${String(e % 60).padStart(2, '0')}`;
      const sl = pv.querySelector('.slideTimer'); sl.textContent = `이 장 ${Math.floor(se / 60)}:${String(se % 60).padStart(2, '0')}`;
      sl.classList.toggle('over', se > toSec((NOTES[st.cur] || {}).time));
    }, 500);
    onMsg(m => { if (m.type === 'state') { if (m.cur !== st.cur) slideT0 = Date.now(); st = m; draw(); } });
    pv.querySelector('.bNext').onclick = () => send({ type: 'cmd', cmd: 'next' });
    pv.querySelector('.bPrev').onclick = () => send({ type: 'cmd', cmd: 'prev' });
    pv.querySelector('.bReset').onclick = () => { t0 = Date.now(); };
    addEventListener('keydown', e => { if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); send({ type: 'cmd', cmd: 'next' }); } if (['ArrowLeft', 'PageUp'].includes(e.key)) send({ type: 'cmd', cmd: 'prev' }); });
    send({ type: 'cmd', cmd: 'hello' }); draw();
  }
})();
