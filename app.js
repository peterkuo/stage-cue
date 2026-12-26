'use strict';

const STORAGE_KEY = 'stage-cue.state.v1';
const LANG_KEY = 'stage-cue.language';
const DEFAULT_SETTINGS = Object.freeze({
  totalSec: 300,
  yellowSec: 60,
  redSec: 0,
  chime: false,
  wakeLock: true,
  pulse: true,
  showElapsed: false
});

const el = id => document.getElementById(id);
const language = el('language');
const helpDialog = el('helpDialog');
const settingsDialog = el('settingsDialog');

let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
try {
  choice = choice || matchLanguage(localStorage.getItem(LANG_KEY));
} catch {}

// Top-level variable read by site.js canApplyUpdate()
let cuePhase = 'idle'; // 'idle' | 'running' | 'paused'

let settings = { ...DEFAULT_SETTINGS };
let startedAtEpoch = 0;
let elapsedBeforePauseMs = 0;
let locked = false;
let chimeArmedAmber = true;
let chimeArmedRed = true;
let chimeArmedZero = true;
let lastRenderedCue = 'standby';
let tickTimer = null;
let toastTimer = null;
let undoSnapshot = null;
let wakeSentinel = null;
let wakeState = 'idle'; // 'idle' | 'active' | 'unsupported' | 'denied'
let audioCtx = null;
let audioSuspendTimer = null;
let holdRaf = null;
let holdStart = 0;
let holdingUnlock = false;
let ephemFromHash = false;
let chimeTouched = false;
let lastThresholdField = 'total';
const HOLD_DURATION_MS = 800;

const THEME_COLORS = {
  standby: '#181e1b',
  green: '#0c5435',
  amber: '#e0a008',
  red: '#a92017',
  overtime: '#a92017'
};

function currentLang() {
  return choice || detectLanguage(navigator.languages, navigator.language);
}

function t(key) {
  const dict = messages[currentLang()] || messages.en;
  return dict[key] ?? messages.en[key] ?? key;
}

function clampInt(val, min, max, fallback) {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizeThresholds(raw) {
  const totalSec = clampInt(raw.totalSec, 10, 10800, DEFAULT_SETTINGS.totalSec);
  const yellowSec = clampInt(raw.yellowSec, 0, totalSec - 1, Math.min(DEFAULT_SETTINGS.yellowSec, totalSec - 1));
  const redSec = clampInt(raw.redSec, 0, yellowSec, Math.min(DEFAULT_SETTINGS.redSec, yellowSec));
  return { totalSec, yellowSec, redSec };
}

function normalizeSettings(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
  const thresholds = normalizeThresholds(raw);
  return {
    ...thresholds,
    chime: typeof raw.chime === 'boolean' ? raw.chime : DEFAULT_SETTINGS.chime,
    wakeLock: typeof raw.wakeLock === 'boolean' ? raw.wakeLock : DEFAULT_SETTINGS.wakeLock,
    pulse: typeof raw.pulse === 'boolean' ? raw.pulse : DEFAULT_SETTINGS.pulse,
    showElapsed: typeof raw.showElapsed === 'boolean' ? raw.showElapsed : DEFAULT_SETTINGS.showElapsed
  };
}

function parseHashPreset() {
  const hash = location.hash ? location.hash.slice(1) : '';
  if (!hash) return null;
  const params = new URLSearchParams(hash);
  if (!params.has('t') && !params.has('y') && !params.has('r')) return null;
  const totalRaw = params.has('t') ? Number(params.get('t')) : DEFAULT_SETTINGS.totalSec;
  if (!Number.isFinite(totalRaw) || totalRaw < 10) return null;
  const totalSec = clampInt(totalRaw, 10, 10800, DEFAULT_SETTINGS.totalSec);
  const yellowRaw = params.has('y') ? Number(params.get('y')) : Math.min(60, totalSec - 1);
  const yellowSec = clampInt(yellowRaw, 0, totalSec - 1, Math.min(60, totalSec - 1));
  const redRaw = params.has('r') ? Number(params.get('r')) : 0;
  const redSec = clampInt(redRaw, 0, yellowSec, 0);
  const chime = params.has('c') ? params.get('c') === '1' : settings.chime;
  return { totalSec, yellowSec, redSec, chime };
}

function saveState() {
  try {
    let persistedSettings = settings;
    if (ephemFromHash) {
      const saved = loadSavedSettingsOnly();
      persistedSettings = {
        ...saved,
        wakeLock: settings.wakeLock,
        pulse: settings.pulse,
        showElapsed: settings.showElapsed,
        chime: chimeTouched ? settings.chime : saved.chime
      };
    }
    const payload = {
      schemaVersion: 1,
      settings: persistedSettings,
      run: {
        phase: cuePhase,
        startedAtEpoch: cuePhase === 'running' ? startedAtEpoch : 0,
        elapsedBeforePauseMs,
        chimeArmedAmber,
        chimeArmedRed,
        chimeArmedZero
      }
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {}
}

function loadSavedSettingsOnly() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.settings) {
      return normalizeSettings(parsed.settings);
    }
  } catch {}
  return { ...DEFAULT_SETTINGS };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    settings = normalizeSettings(parsed.settings);
    const run = parsed.run;
    if (run && typeof run === 'object') {
      const phase = run.phase === 'running' || run.phase === 'paused' ? run.phase : 'idle';
      const elapsed = Number(run.elapsedBeforePauseMs);
      const started = Number(run.startedAtEpoch);
      if (phase === 'paused' && Number.isFinite(elapsed) && elapsed >= 0) {
        cuePhase = 'paused';
        elapsedBeforePauseMs = elapsed;
        startedAtEpoch = 0;
      } else if (phase === 'running' && Number.isFinite(started) && started > 0 && Number.isFinite(elapsed) && elapsed >= 0) {
        const now = Date.now();
        // Guard against wildly corrupt future timestamps
        if (started <= now + 60000) {
          cuePhase = 'running';
          startedAtEpoch = Math.min(started, now);
          elapsedBeforePauseMs = elapsed;
        }
      }
      chimeArmedAmber = run.chimeArmedAmber !== false;
      chimeArmedRed = run.chimeArmedRed !== false;
      chimeArmedZero = run.chimeArmedZero !== false;
    }
  } catch {
    settings = { ...DEFAULT_SETTINGS };
    cuePhase = 'idle';
    startedAtEpoch = 0;
    elapsedBeforePauseMs = 0;
  }
}

function formatClock(totalSeconds) {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = n => String(n).padStart(2, '0');
  if (h > 0) return h + ':' + pad(m) + ':' + pad(s);
  return pad(m) + ':' + pad(s);
}

function formatCompact(totalSeconds) {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = n => String(n).padStart(2, '0');
  if (h > 0) return h + ':' + pad(m) + ':' + pad(s);
  return m + ':' + pad(s);
}

function currentElapsedMs() {
  if (cuePhase === 'running') {
    return elapsedBeforePauseMs + Math.max(0, Date.now() - startedAtEpoch);
  }
  return elapsedBeforePauseMs;
}

function evaluateCue(elapsedMs) {
  if (cuePhase === 'idle' && elapsedMs === 0) {
    return { cue: 'standby', stateKey: 'stateReady', remainingSec: settings.totalSec, isOvertime: false };
  }
  const totalMs = settings.totalSec * 1000;
  const remainingMs = totalMs - elapsedMs;
  if (remainingMs <= 0) {
    const overSec = Math.floor(Math.abs(remainingMs) / 1000);
    return { cue: 'overtime', stateKey: 'stateOvertime', remainingSec: -overSec, isOvertime: true };
  }
  const remCeilSec = Math.ceil(remainingMs / 1000);
  if (remCeilSec <= settings.redSec) {
    return { cue: 'red', stateKey: 'stateRed', remainingSec: remCeilSec, isOvertime: false };
  }
  if (remCeilSec <= settings.yellowSec) {
    return { cue: 'amber', stateKey: 'stateAmber', remainingSec: remCeilSec, isOvertime: false };
  }
  return { cue: 'green', stateKey: 'stateGreen', remainingSec: remCeilSec, isOvertime: false };
}

function hideToast() {
  const toast = el('toast');
  if (typeof toast.hidePopover === 'function') {
    try { toast.hidePopover(); } catch {}
  }
  toast.hidden = true;
}

function clearUndoToast() {
  if (!undoSnapshot) return;
  undoSnapshot = null;
  clearTimeout(toastTimer);
  hideToast();
}

function showToast(message, withUndo = false) {
  const toast = el('toast');
  el('toastText').textContent = message;
  el('undoBtn').hidden = !withUndo;
  toast.hidden = false;
  if (typeof toast.showPopover === 'function') {
    try { toast.showPopover(); } catch {}
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    hideToast();
    undoSnapshot = null;
  }, withUndo ? 5000 : 1900);
}

// Web Audio API gentle chime — zero silent/keep-alive audio!
function ensureAudioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function scheduleAudioSuspend(delayMs) {
  clearTimeout(audioSuspendTimer);
  audioSuspendTimer = setTimeout(() => {
    if (audioCtx && audioCtx.state === 'running') {
      audioCtx.suspend().catch(() => {});
    }
  }, delayMs);
}

function playBellTone(ctx, startOffset, freq, gainPeak, duration) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const harmonic = ctx.createOscillator();
  const gain = ctx.createGain();
  const hGain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);
  harmonic.type = 'triangle';
  harmonic.frequency.setValueAtTime(freq * 2, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  hGain.gain.setValueAtTime(gainPeak * 0.16, now);
  hGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.55);

  osc.connect(gain);
  harmonic.connect(hGain);
  hGain.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  harmonic.start(now);
  osc.stop(now + duration + 0.04);
  harmonic.stop(now + duration + 0.04);
}

function playChime(kind) {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  try {
    if (kind === 'amber') {
      playBellTone(ctx, 0, 523.25, 0.22, 0.85); // Soft C5 bell
      scheduleAudioSuspend(1200);
    } else if (kind === 'red' || kind === 'overtime') {
      playBellTone(ctx, 0, 659.25, 0.24, 0.72); // Soft E5
      playBellTone(ctx, 0.30, 523.25, 0.26, 0.95); // Resolving C5
      scheduleAudioSuspend(1600);
    }
  } catch {}
}

function closeAudioContext() {
  clearTimeout(audioSuspendTimer);
  if (audioCtx && audioCtx.state !== 'closed') {
    const ref = audioCtx;
    audioCtx = null;
    ref.close().catch(() => {});
  }
}

// Screen Wake Lock API (never uses silent audio fallback)
function renderWakeStatus() {
  const badge = el('awakeIndicator');
  const note = el('wakeStatusText');
  const active = wakeState === 'active' && Boolean(wakeSentinel);
  badge.hidden = !active;
  if (!('wakeLock' in navigator)) {
    note.textContent = t('wakeUnsupported');
  } else if (active) {
    note.textContent = t('wakeStatusActive');
  } else if (wakeState === 'denied') {
    note.textContent = t('wakeStatusDenied');
  } else {
    note.textContent = t('wakeStatusIdle');
  }
}

async function releaseWakeLock() {
  if (wakeSentinel) {
    const old = wakeSentinel;
    wakeSentinel = null;
    try { await old.release(); } catch {}
  }
  if (wakeState === 'active') wakeState = 'idle';
  renderWakeStatus();
}

async function syncWakeLock() {
  const needed = cuePhase === 'running' && settings.wakeLock && document.visibilityState === 'visible';
  if (!('wakeLock' in navigator)) {
    wakeState = 'unsupported';
    renderWakeStatus();
    return;
  }
  if (!needed) {
    await releaseWakeLock();
    return;
  }
  if (wakeSentinel) {
    renderWakeStatus();
    return;
  }
  try {
    const sentinel = await navigator.wakeLock.request('screen');
    // Re-check in case user paused while awaiting request
    if (cuePhase !== 'running' || !settings.wakeLock || document.visibilityState !== 'visible') {
      await sentinel.release().catch(() => {});
      return;
    }
    wakeSentinel = sentinel;
    wakeState = 'active';
    sentinel.addEventListener('release', () => {
      if (wakeSentinel === sentinel) {
        wakeSentinel = null;
        if (wakeState === 'active') wakeState = 'idle';
        renderWakeStatus();
      }
    });
  } catch {
    wakeSentinel = null;
    wakeState = 'denied';
  }
  renderWakeStatus();
}

function updateZoneBars() {
  const total = settings.totalSec;
  const gSec = Math.max(0, total - settings.yellowSec);
  const ySec = Math.max(0, settings.yellowSec - settings.redSec);
  const rSec = Math.max(0, settings.redSec);
  el('zoneGreen').style.flexGrow = String(gSec);
  el('zoneAmber').style.flexGrow = String(ySec);
  el('zoneRed').style.flexGrow = String(rSec);
  el('zoneAmber').hidden = ySec === 0;
  el('zoneRed').hidden = rSec === 0;
}

function renderSettingsControls() {
  el('totalMin').value = String(Math.floor(settings.totalSec / 60));
  el('totalSec').value = String(settings.totalSec % 60);
  el('yellowMin').value = String(Math.floor(settings.yellowSec / 60));
  el('yellowSec').value = String(settings.yellowSec % 60);
  el('redMin').value = String(Math.floor(settings.redSec / 60));
  el('redSec').value = String(settings.redSec % 60);
  el('chimeToggle').checked = settings.chime;
  el('wakeToggle').checked = settings.wakeLock;
  el('pulseToggle').checked = settings.pulse;
  el('showElapsedToggle').checked = settings.showElapsed;
  el('soundIndicator').hidden = !settings.chime;

  const sig = settings.totalSec + ',' + settings.yellowSec + ',' + settings.redSec;
  for (const chip of document.querySelectorAll('.preset-chip')) {
    chip.setAttribute('aria-pressed', String(chip.dataset.preset === sig));
  }
  el('thresholdSummary').textContent =
    formatCompact(settings.totalSec) + ' · ' +
    formatCompact(settings.yellowSec) + ' · ' +
    formatCompact(settings.redSec);
  updateZoneBars();
  renderWakeStatus();
}

function renderDisplay() {
  const elapsedMs = currentElapsedMs();
  const { cue, stateKey, remainingSec, isOvertime } = evaluateCue(elapsedMs);

  // Trigger soft audio cue exactly once per threshold crossing while running
  if (cuePhase === 'running' && settings.chime) {
    const remMs = settings.totalSec * 1000 - elapsedMs;
    if (chimeArmedAmber && settings.yellowSec > settings.redSec && remMs <= settings.yellowSec * 1000 && remMs > settings.redSec * 1000) {
      chimeArmedAmber = false;
      playChime('amber');
      saveState();
    }
    if (chimeArmedRed && settings.redSec > 0 && remMs <= settings.redSec * 1000 && remMs > 0) {
      chimeArmedRed = false;
      playChime('red');
      saveState();
    }
    if (chimeArmedZero && remMs <= 0) {
      chimeArmedAmber = false;
      chimeArmedRed = false;
      chimeArmedZero = false;
      playChime('overtime');
      saveState();
    }
  }

  const text = isOvertime
    ? '+' + formatClock(Math.abs(remainingSec))
    : formatClock(remainingSec);

  const readout = el('display');
  if (readout.textContent !== text) {
    readout.textContent = text;
    readout.classList.toggle('is-long', text.length >= 7);
  }

  const statusText = cuePhase === 'paused' ? t('statePaused') + ' · ' + t(stateKey) : t(stateKey);
  if (el('statusLabel').textContent !== statusText) {
    el('statusLabel').textContent = statusText;
  }

  document.body.dataset.phase = cuePhase;
  document.body.dataset.cue = cue;
  document.body.dataset.pulse = settings.pulse ? 'on' : 'off';
  document.body.dataset.locked = locked ? 'true' : 'false';
  document.documentElement.dataset.cue = cue;

  const theme = THEME_COLORS[cue] || THEME_COLORS.standby;
  const metaTheme = el('themeColor');
  if (metaTheme && metaTheme.content !== theme) metaTheme.content = theme;

  const progressPct = Math.max(0, Math.min(100, (elapsedMs / (settings.totalSec * 1000)) * 100));
  el('progressMarker').style.left = 'clamp(3px, ' + progressPct.toFixed(2) + '%, calc(100% - 3px))';

  const sub = el('subReadout');
  if (settings.showElapsed && (cuePhase !== 'idle' || elapsedMs > 0)) {
    sub.hidden = false;
    sub.textContent = t('elapsedShort') + ' ' + formatClock(elapsedMs / 1000);
  } else {
    sub.hidden = true;
  }

  const running = cuePhase === 'running';
  const canQuickEdit = !locked && !running;
  readout.dataset.editable = canQuickEdit ? 'true' : 'false';
  if (canQuickEdit) {
    readout.setAttribute('role', 'button');
    readout.setAttribute('tabindex', '0');
    readout.setAttribute('aria-haspopup', 'dialog');
    readout.setAttribute('aria-label', t('settingsTitle'));
  } else {
    readout.removeAttribute('role');
    readout.removeAttribute('tabindex');
    readout.removeAttribute('aria-haspopup');
    readout.removeAttribute('aria-label');
  }
  el('thresholdSummary').disabled = !canQuickEdit;

  el('playIcon').hidden = running;
  el('pauseIcon').hidden = !running;
  el('toggleLabel').textContent = running ? t('pause') : (cuePhase === 'paused' ? t('resume') : t('start'));
  el('resetBtn').disabled = cuePhase === 'idle' && elapsedMs === 0;
  el('controls').hidden = locked;
  el('unlockBtn').hidden = !locked;

  if (lastRenderedCue !== cue) {
    lastRenderedCue = cue;
  }
  updatePageTitle(text, cue);
}

function updatePageTitle(clockText, cue) {
  const base = t('appName');
  document.title = cue === 'standby' ? base : clockText + ' — ' + base;
}

function startTicker() {
  stopTicker();
  tickTimer = setInterval(renderDisplay, 200);
}

function stopTicker() {
  if (tickTimer !== null) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
}

function resetChimeArms() {
  const remMs = settings.totalSec * 1000 - currentElapsedMs();
  chimeArmedAmber = remMs > settings.yellowSec * 1000;
  chimeArmedRed = remMs > settings.redSec * 1000;
  chimeArmedZero = remMs > 0;
}

function startTimer() {
  clearUndoToast();
  if (settings.chime) ensureAudioContext();
  if (cuePhase === 'idle') {
    elapsedBeforePauseMs = 0;
    resetChimeArms();
  }
  startedAtEpoch = Date.now();
  cuePhase = 'running';
  startTicker();
  saveState();
  renderDisplay();
  syncWakeLock();
}

function pauseTimer() {
  if (cuePhase !== 'running') return;
  elapsedBeforePauseMs = currentElapsedMs();
  startedAtEpoch = 0;
  cuePhase = 'paused';
  stopTicker();
  saveState();
  renderDisplay();
  syncWakeLock();
}

function toggleRun() {
  if (locked) return;
  if (cuePhase === 'running') pauseTimer();
  else startTimer();
}

function resetTimer() {
  if (locked) return;
  const elapsed = currentElapsedMs();
  if (cuePhase === 'idle' && elapsed === 0) return;
  undoSnapshot = {
    phase: cuePhase,
    startedAtEpoch,
    elapsedBeforePauseMs,
    elapsedAtSnapshot: elapsed,
    chimeArmedAmber,
    chimeArmedRed,
    chimeArmedZero
  };
  cuePhase = 'idle';
  startedAtEpoch = 0;
  elapsedBeforePauseMs = 0;
  chimeArmedAmber = true;
  chimeArmedRed = true;
  chimeArmedZero = true;
  stopTicker();
  saveState();
  renderDisplay();
  syncWakeLock();
  showToast(t('resetDone'), true);
}

function undoReset() {
  if (!undoSnapshot) return;
  const snap = undoSnapshot;
  undoSnapshot = null;
  clearTimeout(toastTimer);
  hideToast();
  cuePhase = snap.phase;
  chimeArmedAmber = snap.chimeArmedAmber;
  chimeArmedRed = snap.chimeArmedRed;
  chimeArmedZero = snap.chimeArmedZero;
  if (snap.phase === 'running') {
    elapsedBeforePauseMs = snap.elapsedAtSnapshot;
    startedAtEpoch = Date.now();
    startTicker();
  } else {
    elapsedBeforePauseMs = snap.elapsedBeforePauseMs;
    startedAtEpoch = 0;
  }
  saveState();
  renderDisplay();
  syncWakeLock();
}

function setLocked(next) {
  locked = Boolean(next);
  cancelHoldUnlock();
  renderDisplay();
  if (locked) {
    el('unlockBtn').focus({ preventScroll: true });
    showToast(t('lockedNotice'), false);
  } else {
    el('lockBtn').focus({ preventScroll: true });
    showToast(t('unlockedNotice'), false);
  }
}

function cancelHoldUnlock() {
  holdingUnlock = false;
  if (holdRaf !== null) {
    cancelAnimationFrame(holdRaf);
    holdRaf = null;
  }
  el('unlockFill').style.width = '0%';
}

function beginHoldUnlock() {
  if (!locked || holdingUnlock) return;
  holdingUnlock = true;
  holdStart = performance.now();
  const step = now => {
    if (!holdingUnlock || !locked) {
      cancelHoldUnlock();
      return;
    }
    const pct = Math.min(100, ((now - holdStart) / HOLD_DURATION_MS) * 100);
    el('unlockFill').style.width = pct.toFixed(1) + '%';
    if (pct >= 100) {
      setLocked(false);
      return;
    }
    holdRaf = requestAnimationFrame(step);
  };
  holdRaf = requestAnimationFrame(step);
}

function applyThresholdsFromInputs(changedField) {
  const rawTotal = clampInt(el('totalMin').value, 0, 180, 0) * 60 + clampInt(el('totalSec').value, 0, 59, 0);
  const rawYellow = clampInt(el('yellowMin').value, 0, 179, 0) * 60 + clampInt(el('yellowSec').value, 0, 59, 0);
  const rawRed = clampInt(el('redMin').value, 0, 179, 0) * 60 + clampInt(el('redSec').value, 0, 59, 0);

  let totalSec = Math.max(10, Math.min(10800, rawTotal || 10));
  let yellowSec = rawYellow;
  let redSec = rawRed;
  let adjusted = false;

  if (changedField === 'red' && redSec >= totalSec) {
    redSec = totalSec - 1;
    adjusted = true;
  }
  if (yellowSec >= totalSec) {
    yellowSec = Math.max(0, totalSec - 1);
    adjusted = true;
  }
  if (changedField === 'red' && redSec > yellowSec) {
    yellowSec = Math.min(totalSec - 1, redSec);
    adjusted = true;
  } else if (redSec > yellowSec) {
    redSec = yellowSec;
    adjusted = true;
  }

  clearUndoToast();
  ephemFromHash = false;
  settings = { ...settings, totalSec, yellowSec, redSec };
  resetChimeArms();
  el('thresholdNotice').textContent = adjusted ? t('thresholdClamped') : t('thresholdHint');
  renderSettingsControls();
  saveState();
  renderDisplay();
}

function applyPreset(str) {
  const [tot, yel, red] = str.split(',').map(Number);
  if (!Number.isFinite(tot)) return;
  clearUndoToast();
  ephemFromHash = false;
  settings = { ...settings, ...normalizeThresholds({ totalSec: tot, yellowSec: yel, redSec: red }) };
  resetChimeArms();
  el('thresholdNotice').textContent = t('thresholdHint');
  renderSettingsControls();
  saveState();
  renderDisplay();
}

function syncPendingThresholdInputs() {
  const rawTotal = clampInt(el('totalMin').value, 0, 180, 0) * 60 + clampInt(el('totalSec').value, 0, 59, 0);
  const rawYellow = clampInt(el('yellowMin').value, 0, 179, 0) * 60 + clampInt(el('yellowSec').value, 0, 59, 0);
  const rawRed = clampInt(el('redMin').value, 0, 179, 0) * 60 + clampInt(el('redSec').value, 0, 59, 0);
  if (rawTotal !== settings.totalSec || rawYellow !== settings.yellowSec || rawRed !== settings.redSec) {
    applyThresholdsFromInputs(lastThresholdField);
  }
}

function buildShareUrl() {
  const base = location.protocol === 'file:'
    ? 'https://peterkuo.github.io/stage-cue/'
    : location.origin + location.pathname;
  const params = new URLSearchParams({
    t: String(settings.totalSec),
    y: String(settings.yellowSec),
    r: String(settings.redSec)
  });
  if (settings.chime) params.set('c', '1');
  return base + '#' + params.toString();
}

async function shareSetup() {
  const url = buildShareUrl();
  const status = el('shareStatus');
  status.hidden = false;
  const text = t('appName') + ' · ' + formatCompact(settings.totalSec) + ' / ' +
    formatCompact(settings.yellowSec) + ' / ' + formatCompact(settings.redSec);
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: t('appName'), text, url });
      status.textContent = t('sharedOk');
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') {
        status.hidden = true;
        return;
      }
    }
  }
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(url);
      status.textContent = t('copiedUrl');
      return;
    }
  } catch {}
  status.textContent = url;
}

function translate() {
  const code = currentLang();
  const dict = messages[code];
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  language.options[0].textContent = dict.auto;
  language.value = choice || 'auto';
  el('version').textContent = RELEASE + ' · Beta';

  for (const id of ['language', 'help', 'close']) el(id).setAttribute('aria-label', dict[id]);
  el('closeSettings').setAttribute('aria-label', dict.close);
  el('fullscreenBtn').setAttribute('aria-label', dict.fullscreen);
  el('fullscreenBtn').title = dict.fullscreen;
  el('controls').setAttribute('aria-label', dict.controlsLabel);
  el('unlockBtn').setAttribute('aria-label', dict.holdUnlock);

  el('totalMin').setAttribute('aria-label', dict.totalLabel + ' (min)');
  el('totalSec').setAttribute('aria-label', dict.totalLabel + ' (sec)');
  el('yellowMin').setAttribute('aria-label', dict.amberLabel + ' (min)');
  el('yellowSec').setAttribute('aria-label', dict.amberLabel + ' (sec)');
  el('redMin').setAttribute('aria-label', dict.redLabel + ' (min)');
  el('redSec').setAttribute('aria-label', dict.redLabel + ' (sec)');

  for (const node of document.querySelectorAll('[data-text]')) {
    const key = node.dataset.text;
    if (dict[key] !== undefined) node.textContent = dict[key];
  }

  const fb = el('feedback');
  if (fb) {
    const ver = typeof RELEASE === 'string' ? RELEASE : '';
    const params = new URLSearchParams({ app: 'stage-cue', v: ver, lang: code });
    fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
  }

  renderSettingsControls();
  renderDisplay();
}

// Language setup
language.add(new Option('', 'auto'));
for (const [code, text] of Object.entries(messages)) language.add(new Option(text.name, code));
language.onchange = () => {
  choice = matchLanguage(language.value);
  try {
    if (choice) localStorage.setItem(LANG_KEY, choice);
    else localStorage.removeItem(LANG_KEY);
  } catch {}
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
  translate();
};
window.addEventListener('languagechange', () => {
  if (!choice) translate();
});

function openSettingsDialog() {
  if (locked) return;
  el('thresholdNotice').textContent = t('thresholdHint');
  renderSettingsControls();
  settingsDialog.showModal();
}

// Wire controls
el('help').onclick = () => {
  el('shareStatus').hidden = true;
  helpDialog.showModal();
};
el('close').onclick = () => helpDialog.close();
el('settingsBtn').onclick = openSettingsDialog;
el('thresholdSummary').onclick = () => {
  if (!locked && cuePhase !== 'running') openSettingsDialog();
};
el('display').onclick = () => {
  if (!locked && cuePhase !== 'running') openSettingsDialog();
};
el('display').addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && !locked && cuePhase !== 'running') {
    e.preventDefault();
    openSettingsDialog();
  }
});
el('closeSettings').onclick = () => settingsDialog.close();
el('doneSettings').onclick = () => settingsDialog.close();
settingsDialog.addEventListener('close', syncPendingThresholdInputs);
for (const dlg of [helpDialog, settingsDialog]) {
  dlg.addEventListener('click', e => {
    if (e.target === dlg) dlg.close();
  });
}
el('toggleBtn').onclick = toggleRun;
el('resetBtn').onclick = resetTimer;
el('undoBtn').onclick = undoReset;
el('lockBtn').onclick = () => setLocked(true);
el('shareBtn').onclick = shareSetup;

const fsBtn = el('fullscreenBtn');
if (document.fullscreenEnabled) {
  fsBtn.hidden = false;
  fsBtn.onclick = () => {
    try {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {}
  };
}

// Long-press unlock (touch, mouse, keyboard accessible)
const unlockBtn = el('unlockBtn');
unlockBtn.addEventListener('pointerdown', e => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  beginHoldUnlock();
});
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) {
  unlockBtn.addEventListener(ev, cancelHoldUnlock);
}
unlockBtn.addEventListener('keydown', e => {
  if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
    e.preventDefault();
    beginHoldUnlock();
  }
});
unlockBtn.addEventListener('keyup', e => {
  if (e.key === ' ' || e.key === 'Enter') cancelHoldUnlock();
});

// Preset chips & threshold inputs
for (const chip of document.querySelectorAll('.preset-chip')) {
  chip.onclick = () => applyPreset(chip.dataset.preset);
}
for (const [id, field] of [
  ['totalMin', 'total'], ['totalSec', 'total'],
  ['yellowMin', 'yellow'], ['yellowSec', 'yellow'],
  ['redMin', 'red'], ['redSec', 'red']
]) {
  el(id).addEventListener('input', () => { lastThresholdField = field; });
  el(id).addEventListener('change', () => {
    lastThresholdField = field;
    applyThresholdsFromInputs(field);
  });
}

el('chimeToggle').onchange = () => {
  chimeTouched = true;
  settings.chime = el('chimeToggle').checked;
  if (settings.chime) ensureAudioContext();
  el('soundIndicator').hidden = !settings.chime;
  saveState();
};
el('testChimeBtn').onclick = () => playChime('red');
el('wakeToggle').onchange = () => {
  settings.wakeLock = el('wakeToggle').checked;
  saveState();
  syncWakeLock();
};
el('pulseToggle').onchange = () => {
  settings.pulse = el('pulseToggle').checked;
  saveState();
  renderDisplay();
};
el('showElapsedToggle').onchange = () => {
  settings.showElapsed = el('showElapsedToggle').checked;
  saveState();
  renderDisplay();
};

// Error escape hatch
el('errorReset').onclick = () => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
  settings = { ...DEFAULT_SETTINGS };
  cuePhase = 'idle';
  startedAtEpoch = 0;
  elapsedBeforePauseMs = 0;
  locked = false;
  stopTicker();
  el('errorBanner').hidden = true;
  renderSettingsControls();
  renderDisplay();
};
window.addEventListener('error', () => {
  el('errorBanner').hidden = false;
});
window.addEventListener('unhandledrejection', () => {
  el('errorBanner').hidden = false;
});

// Keyboard shortcuts
document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (helpDialog.open || settingsDialog.open) return;

  if (locked) {
    if (e.shiftKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      setLocked(false);
    }
    return;
  }
  if (e.key === ' ') {
    e.preventDefault();
    toggleRun();
  } else if (e.key.toLowerCase() === 'r') {
    e.preventDefault();
    resetTimer();
  } else if (e.key.toLowerCase() === 'l') {
    e.preventDefault();
    setLocked(true);
  } else if (e.key.toLowerCase() === 'f' && document.fullscreenEnabled) {
    e.preventDefault();
    fsBtn.click();
  } else if (e.key === '?') {
    e.preventDefault();
    el('help').click();
  }
});

// Visibility & cleanup
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    renderDisplay();
    if (cuePhase === 'running') {
      startTicker();
      syncWakeLock();
    }
  } else {
    stopTicker();
    releaseWakeLock();
  }
});
window.addEventListener('pagehide', () => {
  stopTicker();
  cancelHoldUnlock();
  releaseWakeLock();
  closeAudioContext();
});
window.addEventListener('pageshow', () => {
  renderDisplay();
  if (cuePhase === 'running') {
    startTicker();
    syncWakeLock();
  }
});

// Boot
loadState();
const hashPreset = parseHashPreset();
if (hashPreset) {
  ephemFromHash = true;
  cuePhase = 'idle';
  startedAtEpoch = 0;
  elapsedBeforePauseMs = 0;
  settings = { ...settings, ...hashPreset };
  resetChimeArms();
}
translate();
if (cuePhase === 'running') {
  startTicker();
  syncWakeLock();
}
