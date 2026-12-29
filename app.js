/* =========================================================
   BASTTIE · 첫걸음 (First Step) — Fan Hub Scripts
   - KST live clock + 07:00 countdown
   - Wake check streak (localStorage)
   - Wake / nap timer with Web Audio chime
   - Memo (localStorage)
   - Theme toggle · mobile nav · MV lazy embed
   ========================================================= */
(() => {
  'use strict';

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const pad2 = (n) => String(n).padStart(2, '0');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------------- Storage helpers ---------------- */
  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(key);
        return v === null ? fallback : v;
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
    }
  };

  /* ---------------- Toast ---------------- */
  const toastEl = $('#toast');
  let toastTimer = null;
  function toast(msg, ms = 2600) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
  }

  /* ---------------- Theme ---------------- */
  const root = document.documentElement;
  const themeToggle = $('#themeToggle');
  const metaTheme = $('meta[name="theme-color"]');
  const THEME_KEY = 'basttie_theme_v1';

  function applyTheme(theme, persist) {
    root.setAttribute('data-theme', theme);
    if (themeToggle) {
      themeToggle.setAttribute('aria-pressed', String(theme === 'light'));
      themeToggle.setAttribute('aria-label', theme === 'light' ? '다크 모드로 전환' : '라이트 모드로 전환');
    }
    if (metaTheme) metaTheme.setAttribute('content', theme === 'light' ? '#eef2fb' : '#04060f');
    if (persist) store.set(THEME_KEY, theme);
  }
  applyTheme(root.getAttribute('data-theme') === 'light' ? 'light' : 'dark', false);

  themeToggle?.addEventListener('click', () => {
    const next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    applyTheme(next, true);
    toast(next === 'light' ? '☀️ 라이트 모드로 전환했어요' : '🌙 다크 모드로 전환했어요', 1600);
  });

  /* ---------------- Mobile nav ---------------- */
  const menuToggle = $('#menuToggle');
  const nav = $('#primaryNav');
  function closeNav() {
    if (!nav) return;
    nav.classList.remove('open');
    menuToggle?.setAttribute('aria-expanded', 'false');
  }
  menuToggle?.addEventListener('click', () => {
    if (!nav) return;
    const open = nav.classList.toggle('open');
    menuToggle.setAttribute('aria-expanded', String(open));
  });
  $$('#primaryNav a').forEach((a) => a.addEventListener('click', closeNav));
  document.addEventListener('click', (e) => {
    if (!nav || !nav.classList.contains('open')) return;
    if (nav.contains(e.target) || menuToggle?.contains(e.target)) return;
    closeNav();
  });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeNav(); });

  /* ---------------- Reveal on scroll ---------------- */
  const revealEls = $$('.reveal');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add('is-visible');
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.06, rootMargin: '0px 0px -3% 0px' });
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  }

  /* =========================================================
     KST time helpers (Korea has no DST → fixed +09:00)
     ========================================================= */
  const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
  const WEEKDAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

  function kstParts(date = new Date()) {
    const d = new Date(date.getTime() + KST_OFFSET_MS);
    return {
      y: d.getUTCFullYear(),
      mo: d.getUTCMonth() + 1,
      d: d.getUTCDate(),
      h: d.getUTCHours(),
      mi: d.getUTCMinutes(),
      s: d.getUTCSeconds(),
      ms: d.getUTCMilliseconds(),
      wd: d.getUTCDay()
    };
  }

  function kstDateKey(date = new Date()) {
    const k = kstParts(date);
    return `${k.y}-${pad2(k.mo)}-${pad2(k.d)}`;
  }

  function keyToUTCms(key) {
    const [y, m, d] = key.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  }

  function shiftKey(key, deltaDays) {
    const d = new Date(keyToUTCms(key) + deltaDays * 86400000);
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  }

  function ddayLabel(targetKey, todayKey) {
    const diff = Math.round((keyToUTCms(targetKey) - keyToUTCms(todayKey)) / 86400000);
    if (diff === 0) return 'D-DAY';
    if (diff > 0) return `D-${diff}`;
    return `D+${-diff}`;
  }

  function nextWakeRemainingMs(date = new Date()) {
    const k = kstParts(date);
    const msIntoDay = ((k.h * 3600) + (k.mi * 60) + k.s) * 1000 + k.ms;
    let rem = 7 * 3600 * 1000 - msIntoDay;
    if (rem <= 0) rem += 24 * 3600 * 1000;
    return rem;
  }

  /* ---------------- Clock + countdown elements ---------------- */
  const elHeroCd = $('#heroCountdown');
  const elClock = $('#kstClock');
  const elDate = $('#kstDate');
  const elCdH = $('#cdH');
  const elCdM = $('#cdM');
  const elCdS = $('#cdS');
  const elWakeProg = $('#wakeProgress');
  const elRhythm7 = $('#rhythm7');
  const elDNewYear = $('#dNewYear');
  const elDBirthday = $('#dBirthday');

  let lastTodayKey = null;

  function tickClock() {
    const now = new Date();
    const k = kstParts(now);

    if (elClock) elClock.textContent = `${pad2(k.h)}:${pad2(k.mi)}:${pad2(k.s)}`;
    if (elDate) elDate.textContent = `${k.y}년 ${k.mo}월 ${k.d}일 ${WEEKDAYS[k.wd]} · KST`;

    const rem = nextWakeRemainingMs(now);
    const total = Math.ceil(rem / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const parts = [pad2(h), pad2(m), pad2(s)];
    if (elCdH) elCdH.textContent = parts[0];
    if (elCdM) elCdM.textContent = parts[1];
    if (elCdS) elCdS.textContent = parts[2];
    const text = parts.join(':');
    if (elHeroCd) elHeroCd.textContent = text;
    if (elRhythm7) elRhythm7.textContent = text;
    if (elWakeProg) elWakeProg.style.width = `${clamp((1 - rem / 86400000) * 100, 0, 100).toFixed(2)}%`;

    const today = kstDateKey(now);
    if (elDNewYear) elDNewYear.textContent = ddayLabel('2027-01-01', today);
    if (elDBirthday) elDBirthday.textContent = ddayLabel('2027-01-13', today);

    if (today !== lastTodayKey) {
      lastTodayKey = today;
      renderWake();
    }
  }

  /* =========================================================
     Wake check (localStorage)
     ========================================================= */
  const WAKE_KEY = 'basttie_wake_days_v1';
  const checkBtn = $('#wakeCheckBtn');
  const checkLabel = $('#wakeCheckLabel');
  const streakNum = $('#streakNum');
  const totalNum = $('#totalNum');
  const resetBtn = $('#wakeResetBtn');

  function loadWakeDays() {
    try {
      const raw = JSON.parse(store.get(WAKE_KEY, '[]'));
      if (!Array.isArray(raw)) return [];
      const valid = raw.filter((x) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x));
      return Array.from(new Set(valid)).sort();
    } catch (e) {
      return [];
    }
  }

  function saveWakeDays(days) {
    store.set(WAKE_KEY, JSON.stringify(days));
  }

  function calcStreak(days) {
    const set = new Set(days);
    let cursor = kstDateKey();
    if (!set.has(cursor)) cursor = shiftKey(cursor, -1);
    let n = 0;
    while (set.has(cursor)) {
      n += 1;
      cursor = shiftKey(cursor, -1);
    }
    return n;
  }

  function renderWake() {
    if (!checkBtn) return;
    const days = loadWakeDays();
    const today = kstDateKey();
    const done = days.includes(today);
    if (streakNum) streakNum.textContent = String(calcStreak(days));
    if (totalNum) totalNum.textContent = String(days.length);
    checkBtn.classList.toggle('is-done', done);
    checkBtn.setAttribute('aria-pressed', String(done));
    checkBtn.disabled = done;
    if (checkLabel) checkLabel.textContent = done ? '오늘 7시 기상 완료!' : '오늘 7시 기상 체크';
    if (resetBtn) resetBtn.hidden = days.length === 0;
  }

  let resetArmed = false;
  let wakeResetTimer = null;
  resetBtn?.addEventListener('click', () => {
    if (!resetArmed) {
      resetArmed = true;
      resetBtn.textContent = '한 번 더 누르면 초기화';
      resetBtn.classList.add('confirm');
      clearTimeout(wakeResetTimer);
      wakeResetTimer = setTimeout(() => {
        resetArmed = false;
        resetBtn.textContent = '기록 초기화';
        resetBtn.classList.remove('confirm');
      }, 3000);
      return;
    }
    resetArmed = false;
    resetBtn.textContent = '기록 초기화';
    resetBtn.classList.remove('confirm');
    saveWakeDays([]);
    renderWake();
    toast('기상 출석 기록을 초기화했어요', 2000);
  });

  checkBtn?.addEventListener('click', () => {
    if (checkBtn.disabled) return;
    const days = loadWakeDays();
    const today = kstDateKey();
    if (days.includes(today)) return;
    days.push(today);
    days.sort();
    saveWakeDays(days);
    renderWake();
    checkBtn.classList.remove('just-checked');
    void checkBtn.offsetWidth;
    checkBtn.classList.add('just-checked');
    const streak = calcStreak(days);
    toast(`☀️ 오늘 7시 기상 체크 완료! ${streak}일 연속 🔥`, 2800);
  });

  /* =========================================================
     Wake / nap timer + Web Audio chime
     ========================================================= */
  const timerCard = $('#timerCard');
  const timerDisplay = $('#timerDisplay');
  const timerStatus = $('#timerStatus');
  const timerStart = $('#timerStart');
  const timerStartLabel = $('#timerStartLabel');
  const timerReset = $('#timerReset');
  const chimeTest = $('#chimeTest');
  const customInput = $('#customMin');
  const customApply = $('#customApply');
  const presetChips = $$('.preset-chip');
  const modeButtons = $$('.seg-btn');

  const TIMER_DEFAULT_MIN = 15;
  const TIMER_MAX_MIN = 180;
  let timerMode = 'wake';
  let durationMs = TIMER_DEFAULT_MIN * 60000;
  let remainingMs = durationMs;
  let endAt = 0;
  let running = false;
  let ringing = false;
  let timerInterval = null;

  function formatTimer(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${pad2(m)}:${pad2(s)}`;
  }

  function modeWord() {
    return timerMode === 'wake' ? '☀️ 기상 타이머' : '😴 낮잠 타이머';
  }

  function doneMessage() {
    return timerMode === 'wake'
      ? '⏰ 기상 시간! 오늘도 한 걸음, ONE MORE STEP'
      : '🎵 낮잠 끝! 다시 한 걸음 내딛어요';
  }

  function idleStatus() {
    return `${modeWord()} · ${Math.round(durationMs / 60000)}분 후 차임이 울려요`;
  }

  function updateTimerUI() {
    if (!timerDisplay) return;
    timerDisplay.textContent = formatTimer(remainingMs);
    timerDisplay.classList.toggle('is-paused', !running && !ringing && remainingMs < durationMs && remainingMs > 0);
    if (running) {
      if (timerStartLabel) timerStartLabel.textContent = '일시정지';
      if (timerStatus) timerStatus.textContent = `${modeWord()} · ${formatTimer(remainingMs)} 남음`;
    } else if (ringing) {
      if (timerStartLabel) timerStartLabel.textContent = '다시 시작';
      if (timerStatus) timerStatus.textContent = doneMessage();
    } else if (remainingMs < durationMs && remainingMs > 0) {
      if (timerStartLabel) timerStartLabel.textContent = '계속';
      if (timerStatus) timerStatus.textContent = `⏸ 일시정지 · ${formatTimer(remainingMs)} 남음`;
    } else {
      if (timerStartLabel) timerStartLabel.textContent = '시작';
      if (timerStatus) timerStatus.textContent = idleStatus();
    }
  }

  function clearTimerTick() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function tickTimer() {
    remainingMs = Math.max(0, endAt - Date.now());
    if (remainingMs <= 0) {
      finishTimer();
      return;
    }
    updateTimerUI();
  }

  function startTimer() {
    if (running) return;
    ensureAudio();
    if (ringing) {
      ringing = false;
      timerCard?.classList.remove('is-ringing');
      remainingMs = durationMs;
    }
    if (remainingMs <= 0) remainingMs = durationMs;
    running = true;
    endAt = Date.now() + remainingMs;
    clearTimerTick();
    timerInterval = setInterval(tickTimer, 200);
    updateTimerUI();
  }

  function pauseTimer() {
    if (!running) return;
    remainingMs = Math.max(0, endAt - Date.now());
    running = false;
    clearTimerTick();
    updateTimerUI();
  }

  function resetTimer() {
    clearTimerTick();
    running = false;
    ringing = false;
    timerCard?.classList.remove('is-ringing');
    remainingMs = durationMs;
    updateTimerUI();
  }

  function finishTimer() {
    clearTimerTick();
    running = false;
    remainingMs = 0;
    ringing = true;
    timerCard?.classList.add('is-ringing');
    updateTimerUI();
    playChime();
    setTimeout(() => {
      if (ringing && !running) playChime();
    }, 2300);
    if (navigator.vibrate) {
      try { navigator.vibrate([220, 110, 220, 110, 440]); } catch (e) { /* ignore */ }
    }
    toast(doneMessage(), 5000);
  }

  function setDurationFromMin(min) {
    const m = clamp(Math.round(Number(min)), 1, TIMER_MAX_MIN);
    if (!Number.isFinite(m) || m < 1) return;
    durationMs = m * 60000;
    resetTimer();
    presetChips.forEach((c) => c.classList.toggle('is-active', Number(c.dataset.min) === m));
    if (customInput) customInput.value = '';
  }

  function applyCustom() {
    if (!customInput) return;
    const rawText = customInput.value.trim();
    const raw = Number(rawText);
    if (!rawText || !Number.isFinite(raw) || raw < 1) {
      toast('1분 이상의 숫자를 입력해 주세요', 2000);
      customInput.focus();
      return;
    }
    if (raw > TIMER_MAX_MIN) {
      toast(`최대 ${TIMER_MAX_MIN}분까지 설정할 수 있어요`, 2200);
      setDurationFromMin(TIMER_MAX_MIN);
      presetChips.forEach((c) => c.classList.remove('is-active'));
      return;
    }
    const m = Math.round(raw);
    setDurationFromMin(m);
    presetChips.forEach((c) => c.classList.remove('is-active'));
    toast(`${modeWord()} · ${m}분으로 설정했어요`, 1800);
  }

  timerStart?.addEventListener('click', () => {
    if (running) pauseTimer();
    else startTimer();
  });
  timerReset?.addEventListener('click', resetTimer);

  presetChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const m = Number(chip.dataset.min);
      setDurationFromMin(m);
      toast(`${modeWord()} · ${m}분으로 설정했어요`, 1600);
    });
  });

  customApply?.addEventListener('click', applyCustom);
  customInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyCustom();
    }
  });

  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.mode;
      if (next === timerMode) return;
      timerMode = next;
      modeButtons.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      resetTimer();
      toast(`${modeWord()}로 전환했어요`, 1600);
    });
  });

  /* ---------------- Audio ---------------- */
  let audioCtx = null;
  function ensureAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) {
      try { audioCtx = new AC(); } catch (e) { return null; }
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playChime() {
    const ctx = ensureAudio();
    if (!ctx) return;
    try {
      const t0 = ctx.currentTime + 0.04;
      const notes = [659.25, 783.99, 987.77, 1318.51, 987.77, 1318.51];
      notes.forEach((freq, i) => {
        const start = t0 + i * 0.17;
        const osc = ctx.createOscillator();
        const harm = ctx.createOscillator();
        const gain = ctx.createGain();
        const harmGain = ctx.createGain();
        osc.type = 'sine';
        harm.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        harm.frequency.setValueAtTime(freq * 2, start);
        harmGain.gain.setValueAtTime(0.07, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.72);
        harm.connect(harmGain);
        harmGain.connect(gain);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        harm.start(start);
        osc.stop(start + 0.78);
        harm.stop(start + 0.78);
      });
    } catch (e) { /* ignore audio errors */ }
  }

  chimeTest?.addEventListener('click', () => {
    playChime();
    toast('🔔 알림음 미리 듣기', 1400);
  });

  /* =========================================================
     Memo (localStorage)
     ========================================================= */
  const MEMO_KEY = 'basttie_memo_v1';
  const MEMO_MAX = 80;
  const memoInput = $('#memoInput');
  const memoCount = $('#memoCount');
  const memoStatus = $('#memoStatus');
  let memoSaveTimer = null;
  let memoResetTimer = null;

  function updateMemoMeta(state) {
    if (!memoInput) return;
    if (memoCount) memoCount.textContent = `${memoInput.value.length} / ${MEMO_MAX}`;
    if (!memoStatus) return;
    if (state === 'saving') {
      memoStatus.textContent = '저장 중…';
      memoStatus.classList.remove('saved');
    } else if (state === 'saved') {
      memoStatus.textContent = '저장됨 ✓';
      memoStatus.classList.add('saved');
    } else if (state === 'idle') {
      memoStatus.textContent = '이 브라우저에 자동 저장';
      memoStatus.classList.remove('saved');
    }
  }

  function initMemo() {
    if (!memoInput) return;
    const saved = store.get(MEMO_KEY, '') || '';
    memoInput.value = saved.slice(0, MEMO_MAX);
    updateMemoMeta(saved ? 'saved' : 'idle');
    if (saved) {
      clearTimeout(memoResetTimer);
      memoResetTimer = setTimeout(() => updateMemoMeta('idle'), 2200);
    }
  }

  memoInput?.addEventListener('input', () => {
    if (memoInput.value.length > MEMO_MAX) memoInput.value = memoInput.value.slice(0, MEMO_MAX);
    updateMemoMeta('saving');
    clearTimeout(memoSaveTimer);
    clearTimeout(memoResetTimer);
    memoSaveTimer = setTimeout(() => {
      store.set(MEMO_KEY, memoInput.value.slice(0, MEMO_MAX));
      updateMemoMeta('saved');
      memoResetTimer = setTimeout(() => updateMemoMeta('idle'), 2200);
    }, 300);
  });

  memoInput?.addEventListener('blur', () => {
    if (!memoInput) return;
    clearTimeout(memoSaveTimer);
    store.set(MEMO_KEY, memoInput.value.slice(0, MEMO_MAX));
    updateMemoMeta(memoInput.value ? 'saved' : 'idle');
    if (memoInput.value) {
      clearTimeout(memoResetTimer);
      memoResetTimer = setTimeout(() => updateMemoMeta('idle'), 2200);
    }
  });

  /* =========================================================
     Official MV — lazy YouTube embed
     ========================================================= */
  const MV_ID = 'pOKHcz1TM3M';
  const mvStage = $('#mvStage');
  const heroPlay = $('#heroPlay');
  const mvPlay = $('#mvPlay');
  const mvPlayBtn = $('#mvPlayBtn');
  let mvLoaded = false;

  function loadMV() {
    if (!mvStage || mvLoaded) return;
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube-nocookie.com/embed/${MV_ID}?rel=0&autoplay=1`;
    iframe.title = "BASTTIE(바스티) '첫걸음 (First Step)' Official MV";
    iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('loading', 'eager');
    mvStage.appendChild(iframe);
    const poster = $('#mvPoster');
    if (poster) poster.remove();
    mvLoaded = true;
    mvStage.dataset.loaded = 'true';
  }

  function openMV() {
    loadMV();
    const mvSection = $('#mv');
    if (mvSection && typeof mvSection.scrollIntoView === 'function') {
      mvSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  heroPlay?.addEventListener('click', openMV);
  mvPlay?.addEventListener('click', loadMV);
  mvPlayBtn?.addEventListener('click', loadMV);

  /* =========================================================
     Init
     ========================================================= */
  renderWake();
  initMemo();
  updateTimerUI();
  tickClock();
  setInterval(tickClock, 500);
})();
