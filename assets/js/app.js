// ==================== PENGHUBUNG TOMBOL (tanpa handler inline) ====================
// Agar aman dengan Content-Security-Policy, tombol tidak lagi memakai onclick="..." langsung.
// Atribut data-onclick / data-onchange / data-oninput berisi panggilan fungsi sederhana,
// misalnya: fungsiA('teks', true); fungsiB(this.dataset.key, this.value)
// Panggilan itu dibaca oleh pengurai kecil di bawah ini (TANPA eval), lalu dijalankan.
const INLINE_ACTION_CACHE = new Map();

function splitInlineArgs(src) {
  const out = [];
  let cur = '';
  let quote = null;
  let depth = 0;
  for (const ch of src) {
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      cur += ch;
    } else if (ch === '[') {
      depth++;
      cur += ch;
    } else if (ch === ']') {
      depth--;
      cur += ch;
    } else if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function parseInlineArg(token) {
  // Daftar sederhana, mis. ['main', 'dataset']
  if (/^\[[\s\S]*\]$/.test(token)) {
    const items = splitInlineArgs(token.slice(1, -1)).map(parseInlineArg);
    return (el, e) => items.map(fn => fn(el, e));
  }
  if (/^'.*'$/.test(token) || /^".*"$/.test(token)) {
    const lit = token.slice(1, -1);
    return () => lit;
  }
  if (token === 'true') return () => true;
  if (token === 'false') return () => false;
  if (/^-?\d+(\.\d+)?$/.test(token)) {
    const num = Number(token);
    return () => num;
  }
  if (token === 'event') return (el, e) => e;
  if (token === 'this') return (el) => el;
  if (token === 'this.value') return (el) => el.value;
  if (token === 'this.checked') return (el) => el.checked;
  const ds = token.match(/^this\.dataset\.([A-Za-z_$][\w$]*)$/);
  if (ds) return (el) => el.dataset[ds[1]];
  throw new Error('Argumen tidak dikenal: ' + token);
}

function parseInlineAction(src) {
  if (INLINE_ACTION_CACHE.has(src)) return INLINE_ACTION_CACHE.get(src);
  const steps = src.split(';').map(t => t.trim()).filter(Boolean).map(stmt => {
    let selfOnly = false;
    const cond = stmt.match(/^if\s*\(\s*event\.target\s*===\s*this\s*\)\s*(.+)$/);
    if (cond) {
      selfOnly = true;
      stmt = cond[1].trim();
    }
    if (stmt === 'event.stopPropagation()') return { stop: true, selfOnly };
    const call = stmt.match(/^([A-Za-z_$][\w$]*)\s*\(([\s\S]*)\)$/);
    if (!call) throw new Error('Aksi tidak dikenal: ' + stmt);
    return { fn: call[1], args: splitInlineArgs(call[2]).map(parseInlineArg), selfOnly };
  });
  INLINE_ACTION_CACHE.set(src, steps);
  return steps;
}

// Menjalankan aksi; mengembalikan true jika aksi meminta event berhenti merambat ke atas
function runInlineAction(src, el, e) {
  let stopped = false;
  let steps;
  try {
    steps = parseInlineAction(src);
  } catch (err) {
    console.error(err);
    return false;
  }
  for (const step of steps) {
    if (step.selfOnly && e.target !== el) continue;
    if (step.stop) { stopped = true; continue; }
    const fn = window[step.fn];
    if (typeof fn !== 'function') {
      console.error('Fungsi tidak ditemukan:', step.fn);
      continue;
    }
    fn.apply(el, step.args.map(a => a(el, e)));
  }
  return stopped;
}

['click', 'change', 'input'].forEach(type => {
  const attr = 'data-on' + type;
  document.addEventListener(type, (e) => {
    let node = e.target instanceof Element ? e.target : (e.target && e.target.parentElement);
    while (node && node !== document.documentElement) {
      if (node.hasAttribute(attr)) {
        if (runInlineAction(node.getAttribute(attr), node, e)) break;
      }
      node = node.parentElement;
    }
  });
});

// ==================== DUKUNGAN PWA & MODAL INSTALL HP ====================
let deferredInstallPrompt = null;
const pwaIconCache = {
  192: '',
  512: ''
};

function generatePwaPngDataUrl(size) {
  if (pwaIconCache[size]) return pwaIconCache[size];

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const radius = Math.round(size * 0.22);
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#143326');
  grad.addColorStop(0.55, '#116947');
  grad.addColorStop(1, '#22a46d');

  ctx.beginPath();
  ctx.moveTo(radius, 0);
  ctx.lineTo(size - radius, 0);
  ctx.quadraticCurveTo(size, 0, size, radius);
  ctx.lineTo(size, size - radius);
  ctx.quadraticCurveTo(size, size, size - radius, size);
  ctx.lineTo(radius, size);
  ctx.quadraticCurveTo(0, size, 0, size - radius);
  ctx.lineTo(0, radius);
  ctx.quadraticCurveTo(0, 0, radius, 0);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(size * 0.82, size * 0.18, size * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.restore();

  const bx = size * 0.18;
  const by = size * 0.21;
  const bw = size * 0.64;
  const bh = size * 0.50;
  const br = size * 0.12;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
  ctx.shadowBlur = size * 0.05;
  ctx.shadowOffsetY = size * 0.025;

  ctx.beginPath();
  ctx.moveTo(bx + br, by);
  ctx.lineTo(bx + bw - br, by);
  ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + br);
  ctx.lineTo(bx + bw, by + bh - br);
  ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - br, by + bh);
  ctx.lineTo(bx + size * 0.22, by + bh);
  ctx.lineTo(bx + size * 0.08, by + bh + size * 0.11);
  ctx.lineTo(bx + size * 0.11, by + bh);
  ctx.lineTo(bx + br, by + bh);
  ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - br);
  ctx.lineTo(bx, by + br);
  ctx.quadraticCurveTo(bx, by, bx + br, by);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#116947';
  ctx.font = `700 ${Math.round(size * 0.23)}px Inter, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PG', size * 0.47, by + bh * 0.52);

  const cx = size * 0.74;
  const cy = size * 0.68;
  const cr = size * 0.13;

  ctx.beginPath();
  ctx.arc(cx, cy, cr, 0, Math.PI * 2);
  ctx.fillStyle = '#facc15';
  ctx.fill();
  ctx.lineWidth = Math.max(2, size * 0.02);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - cr * 0.42, cy + cr * 0.04);
  ctx.lineTo(cx - cr * 0.1, cy + cr * 0.36);
  ctx.lineTo(cx + cr * 0.48, cy - cr * 0.32);
  ctx.lineWidth = Math.max(2.5, size * 0.026);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#143326';
  ctx.stroke();

  const dataUrl = canvas.toDataURL('image/png');
  pwaIconCache[size] = dataUrl;
  return dataUrl;
}

async function initPwaSupport() {
  const isHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';

  // Favicon tab memakai ikon PWA yang sama (icon-192.png). Jika dibuka lokal (file://),
  // gunakan ikon yang digambar di canvas sebagai cadangan.
  const icon192Url = isHttp ? './icon-192.png?v=3' : generatePwaPngDataUrl(192);
  const favEl = document.getElementById('favicon-link');
  const appleEl = document.getElementById('apple-touch-icon-link');
  if (favEl) favEl.href = icon192Url;
  if (appleEl) appleEl.href = icon192Url;
  if (isHttp && 'serviceWorker' in navigator) {
    try {
      const swCheck = await fetch('./sw.js', { method: 'HEAD', cache: 'no-store' });
      if (swCheck.ok) {
        const reg = await navigator.serviceWorker.register('./sw.js');
        watchServiceWorkerUpdates(reg);
      }
    } catch (err) {
      // Abaikan jika sw.js belum ditambahkan di repository
    }
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    refreshInstallBannerState();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    refreshInstallBannerState();
    showToast('Aplikasi berhasil terpasang di layar utama perangkat Anda!', 'success');
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeInstallModal();
      closeSecurityModal();
      closeFeedbackModal();
      closePerbaikanPanel();
      closePacingSettings();
      closePreviewSheet();
      if (!document.getElementById('pacing-pause-modal')?.classList.contains('hidden')) closePacingPauseModal();
      document.getElementById('update-whatsnew')?.classList.add('hidden');
    }
  });

  // Otomatis pilih tab Safari jika dibuka dari iPhone / iPad
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua) && !window.MSStream) {
    switchInstallGuideTab('safari');
  }
  refreshInstallBannerState();
}

function refreshInstallBannerState() {
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const nativeBtn = document.getElementById('btn-trigger-native-install');
  const titleEl = document.getElementById('pwa-banner-title');
  const descEl = document.getElementById('pwa-banner-desc');
  if (!nativeBtn || !titleEl || !descEl) return;

  if (isStandalone) {
    nativeBtn.classList.add('hidden');
    titleEl.textContent = 'Aplikasi Sudah Terpasang';
    descEl.textContent = 'Anda sedang menjalankan aplikasi dalam mode layar utama (Standalone).';
  } else if (deferredInstallPrompt) {
    nativeBtn.classList.remove('hidden');
    titleEl.textContent = 'Instalasi Otomatis Tersedia!';
    descEl.textContent = 'Browser Anda mendukung pemasangan langsung 1-klik ke layar utama.';
  } else {
    nativeBtn.classList.add('hidden');
    titleEl.textContent = 'Pasang Seperti Aplikasi Asli';
    descEl.textContent = 'Ikuti panduan singkat di bawah sesuai browser HP Anda (Chrome atau Safari).';
  }
}

function openInstallModal() {
  refreshInstallBannerState();
  const modal = document.getElementById('install-pwa-modal');
  if (modal) modal.classList.remove('hidden');
}

function closeInstallModal() {
  const modal = document.getElementById('install-pwa-modal');
  if (modal) modal.classList.add('hidden');
}

function switchInstallGuideTab(browser) {
  const tabChrome = document.getElementById('guide-tab-chrome');
  const tabSafari = document.getElementById('guide-tab-safari');
  const panelChrome = document.getElementById('guide-panel-chrome');
  const panelSafari = document.getElementById('guide-panel-safari');
  if (!tabChrome || !tabSafari || !panelChrome || !panelSafari) return;

  if (browser === 'safari') {
    tabSafari.className = 'flex-1 py-2 px-3 text-xs font-bold rounded-lg bg-white text-pegadaian-800 shadow-sm transition cursor-pointer';
    tabChrome.className = 'flex-1 py-2 px-3 text-xs font-bold rounded-lg text-slate-600 hover:text-slate-900 transition cursor-pointer';
    panelSafari.classList.remove('hidden');
    panelChrome.classList.add('hidden');
  } else {
    tabChrome.className = 'flex-1 py-2 px-3 text-xs font-bold rounded-lg bg-white text-pegadaian-800 shadow-sm transition cursor-pointer';
    tabSafari.className = 'flex-1 py-2 px-3 text-xs font-bold rounded-lg text-slate-600 hover:text-slate-900 transition cursor-pointer';
    panelChrome.classList.remove('hidden');
    panelSafari.classList.add('hidden');
  }
}

async function triggerNativePwaInstall() {
  if (!deferredInstallPrompt) {
    showToast('Gunakan menu browser (Chrome/Safari) sesuai panduan di bawah.', 'info');
    return;
  }
  deferredInstallPrompt.prompt();
  const choiceResult = await deferredInstallPrompt.userChoice;
  if (choiceResult && choiceResult.outcome === 'accepted') {
    deferredInstallPrompt = null;
    refreshInstallBannerState();
    closeInstallModal();
  }
}

// ==================== PENYIMPANAN LOKAL (INDEXEDDB) ====================
const IDB_NAME = 'PegadaianWATrackerDB';
const IDB_STORE = 'sessions';

let idbConn = null; // sambungan dipakai ulang, supaya penulisan bisa langsung dimulai saat tombol ditekan

function openLocalIndexedDB() {
  if (idbConn) return Promise.resolve(idbConn);
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const idb = e.target.result;
      if (!idb.objectStoreNames.contains(IDB_STORE)) {
        idb.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      idbConn = req.result;
      idbConn.onclose = () => { idbConn = null; };
      idbConn.onversionchange = () => { idbConn.close(); idbConn = null; };
      resolve(idbConn);
    };
    req.onerror = () => reject(req.error);
  });
}

// entries: { bagian: isi }. Semua bagian ditulis dalam satu transaksi: tersimpan semua atau tidak sama sekali.
let idbWriteCount = 0;
function idbPut(entries) {
  idbWriteCount++;
  const tulis = (idb) => new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    Object.entries(entries).forEach(([key, val]) => store.put(val, key));
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
    if (tx.commit) tx.commit(); // tidak menunggu, supaya tetap tersimpan walau aplikasi langsung ditutup
    announceSaved();
  });
  if (!idbConn) return openLocalIndexedDB().then(tulis);
  return tulis(idbConn).catch((err) => {
    if (!err || err.name !== 'InvalidStateError') throw err;
    idbConn = null; // sambungan ditutup browser: buka lagi
    return openLocalIndexedDB().then(tulis);
  });
}

async function idbGetAll() {
  const idb = await openLocalIndexedDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const result = {};
    const req = store.openCursor();
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        result[cursor.key] = cursor.value;
        cursor.continue();
      } else {
        resolve(result);
      }
    };
    req.onerror = () => reject(req.error);
  });
}

const AppStorage = {
  ready: true,
  saveSection(sectionKey, payload) {
    return idbPut({ [sectionKey]: payload });
  },
  saveSections(entries) {
    return idbPut(entries);
  },
  async loadAllSections() {
    return await idbGetAll();
  }
};

// ==================== SELARAS ANTAR TAB ====================
// Aplikasi bisa terbuka di beberapa tab sekaligus (misalnya tab browser dan aplikasi terpasang).
// Setiap kali satu tab menyimpan, penanda di localStorage berubah dan tab lain memuat ulang datanya,
// supaya tab yang isinya lama tidak menimpa tanda kirim atau memunculkan lagi data yang sudah dihapus.
const SAVE_STAMP_KEY = 'kawal-tempo-simpan-v1'; // hanya penanda waktu, tanpa data nasabah
const TAB_ID = Math.random().toString(36).slice(2);
let seenSaveStamp = '';
let tabSyncNeeded = false;
let tabSyncRunning = null;

function readSaveStamp() {
  try { return localStorage.getItem(SAVE_STAMP_KEY) || ''; } catch (e) { return seenSaveStamp; }
}

function announceSaved() {
  if (readSaveStamp() !== seenSaveStamp) tabSyncNeeded = true;
  seenSaveStamp = `${TAB_ID}|${Date.now()}|${idbWriteCount}`;
  try { localStorage.setItem(SAVE_STAMP_KEY, seenSaveStamp); } catch (e) { /* penyimpanan diblokir: hanya tab ini */ }
}

function syncFromOtherTabs() {
  if (readSaveStamp() !== seenSaveStamp) tabSyncNeeded = true;
  if (!tabSyncNeeded || !appBootstrapped || tourState.active) return Promise.resolve();
  if (!tabSyncRunning) tabSyncRunning = pullFromOtherTabs().finally(() => { tabSyncRunning = null; });
  return tabSyncRunning;
}

async function pullFromOtherTabs() {
  try {
    while (tabSyncNeeded) {
      tabSyncNeeded = false;
      seenSaveStamp = readSaveStamp();
      const before = idbWriteCount;
      const saved = await AppStorage.loadAllSections();
      // Petugas menekan sesuatu di tab ini selagi membaca: baca sekali lagi
      if (idbWriteCount !== before) { tabSyncNeeded = true; continue; }
      applySavedSections(saved);
    }
  } catch (err) {
    console.error('Gagal menyelaraskan dengan tab lain:', err);
  }
}

window.addEventListener('storage', (e) => {
  if (e.key === SAVE_STAMP_KEY && e.newValue) syncFromOtherTabs();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') syncFromOtherTabs();
  else flushWorkspaceSave();
});
window.addEventListener('pagehide', () => flushWorkspaceSave());

// ==================== NOTIFIKASI "VERSI BARU TERSEDIA" ====================
// Service worker versi baru tidak langsung aktif. Ia menunggu sampai petugas menekan
// "Muat ulang sekarang", agar pekerjaan yang sedang berjalan tidak berubah tiba-tiba.
let waitingServiceWorker = null;
let updateReloadRequested = false;

function watchServiceWorkerUpdates(reg) {
  if (!reg) return;
  // Halaman pertama kali dibuka (belum ada service worker): tidak perlu notifikasi.
  const hadController = !!navigator.serviceWorker.controller;

  const offerUpdate = (worker) => {
    if (!worker || !navigator.serviceWorker.controller) return;
    waitingServiceWorker = worker;
    showUpdateBanner(worker);
  };

  if (reg.waiting) offerUpdate(reg.waiting);

  reg.addEventListener('updatefound', () => {
    const incoming = reg.installing;
    if (!incoming) return;
    incoming.addEventListener('statechange', () => {
      if (incoming.state === 'installed') offerUpdate(incoming);
    });
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Muat ulang hanya bila petugas meminta (atau tab lain sudah memasang versi baru),
    // bukan saat service worker pertama kali dipasang.
    if (!hadController && !updateReloadRequested) return;
    if (window.__swReloading) return;
    window.__swReloading = true;
    window.location.reload();
  });

  // Periksa pembaruan saat aplikasi dibuka lagi dan setiap 1 jam selama terbuka
  const checkUpdate = () => { reg.update().catch(() => {}); };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkUpdate();
  });
  setInterval(checkUpdate, 60 * 60 * 1000);
}

function askServiceWorkerInfo(worker) {
  return new Promise((resolve) => {
    try {
      const channel = new MessageChannel();
      const timer = setTimeout(() => resolve(null), 1500);
      channel.port1.onmessage = (ev) => { clearTimeout(timer); resolve(ev.data || null); };
      worker.postMessage({ type: 'GET_INFO' }, [channel.port2]);
    } catch (e) {
      resolve(null);
    }
  });
}

async function showUpdateBanner(worker) {
  const banner = document.getElementById('update-banner');
  if (!banner) return;
  const info = await askServiceWorkerInfo(worker);
  const titleEl = document.getElementById('update-banner-title');
  const listEl = document.getElementById('update-whatsnew-list');
  const linkEl = document.getElementById('update-whatsnew-link');
  const titleMobEl = document.getElementById('update-toast-title');
  const versionTxt = info && info.version ? ` (Versi ${info.version})` : '';
  if (titleEl) titleEl.textContent = `Versi baru tersedia${versionTxt}.`;
  if (titleMobEl) titleMobEl.textContent = `Versi baru tersedia${versionTxt}`;

  const items = (info && Array.isArray(info.whatsNew)) ? info.whatsNew : [];
  if (listEl) {
    listEl.innerHTML = items.map(t => `<li class="flex gap-2"><span class="text-pegadaian-600 shrink-0">✓</span><span>${escapeHtml(t)}</span></li>`).join('');
  }
  const whatsNewTitle = document.getElementById('update-whatsnew-title');
  if (whatsNewTitle) whatsNewTitle.textContent = info && info.version ? `Apa yang baru di Versi ${info.version}` : 'Apa yang baru';
  if (linkEl) linkEl.classList.toggle('hidden', items.length === 0);

  banner.classList.remove('hidden');
  document.getElementById('update-toast')?.classList.remove('hidden');
}

function toggleWhatsNew() {
  document.getElementById('update-whatsnew')?.classList.toggle('hidden');
}

function dismissUpdateBanner() {
  document.getElementById('update-banner')?.classList.add('hidden');
  document.getElementById('update-toast')?.classList.add('hidden');
  document.getElementById('update-whatsnew')?.classList.add('hidden');
  showToast('Pembaruan akan ditawarkan lagi saat aplikasi dibuka berikutnya.', 'info');
}

function applyAppUpdate() {
  if (!waitingServiceWorker) {
    window.location.reload();
    return;
  }
  updateReloadRequested = true;
  document.querySelectorAll('.update-apply-btn').forEach(b => {
    b.disabled = true;
    b.textContent = 'Memuat ulang...';
  });
  // Beri waktu penyimpanan otomatis (jeda 300 md) selesai sebelum halaman dimuat ulang
  setTimeout(() => {
    waitingServiceWorker.postMessage({ type: 'SKIP_WAITING' });
    // Cadangan: bila controllerchange tidak terpicu, muat ulang manual
    setTimeout(() => { if (!window.__swReloading) window.location.reload(); }, 3000);
  }, 600);
}

// ==================== PDF.JS WORKER SAFE INIT ====================
const PDFJS_WORKER_URL = './assets/vendor/pdf.worker.min.js';
let pdfWorkerReady = false;

async function initPdfJsWorkerSafely() {
  if (typeof pdfjsLib === 'undefined') return;
  try {
    const resp = await fetch(PDFJS_WORKER_URL);
    if (resp.ok) {
      const workerCode = await resp.text();
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
      pdfWorkerReady = true;
      return;
    }
  } catch (e) {
    // Fallback tanpa worker jika dibuka secara offline / file://
  }
  pdfWorkerReady = false;
}
initPdfJsWorkerSafely();

// ==================== 3 PRESET TEMPLATE PRODUK ====================
const PRESET_CONFIGS = {
  kca: {
    label: 'Gadai KCA',
    productText: 'Gadai KCA',
    hasBatasAkhir: true,
    defaultBatasDays: 3,
    template:
`Selamat {Sapaan} Bapak/Ibu *{Nama}*

Kami dari {Unit} mau menginformasikan dan mengingatkan bahwa kredit {Produk} bapak/ibu {StatusJT} *{JatuhTempo}*.

{DaftarKredit}

Mohon segera dilakukan pembayaran atau perpanjangan. Batas akhir pembayaran online *{BatasAkhir}*. Jika tidak ada pembayaran atau perpanjangan, barang jaminan dapat diproses lelang sesuai ketentuan.

Terima kasih.

_Abaikan jika sudah melakukan pembayaran_`
  },
  fleksi: {
    label: 'Gadai Fleksi',
    productText: 'Gadai Fleksi',
    hasBatasAkhir: true,
    defaultBatasDays: 15,
    template:
`Selamat {Sapaan} Bapak/Ibu *{Nama}*

Kami dari {Unit} mau menginformasikan dan mengingatkan bahwa kredit {Produk} bapak/ibu {StatusJT} *{JatuhTempo}*.

{DaftarKredit}

Mohon segera dilakukan pembayaran atau perpanjangan. Batas akhir pembayaran online *{BatasAkhir}*. Jika tidak ada pembayaran atau perpanjangan, barang jaminan dapat diproses lelang sesuai ketentuan.

Terima kasih.

_Abaikan jika sudah melakukan pembayaran_`
  },
  emas: {
    label: 'Gadai Tabungan Emas',
    productText: 'Gadai Tabungan Emas',
    hasBatasAkhir: true,
    defaultBatasDays: 3,
    template:
`Selamat {Sapaan} Bapak/Ibu *{Nama}*

Kami dari {Unit} menginformasikan dan mengingatkan bahwa kredit Gadai Tabungan Emas Bapak/Ibu {StatusJT} *{JatuhTempo}*.

{DaftarKredit}

Mohon segera dilakukan pembayaran atau perpanjangan. Batas akhir pembayaran online *{BatasAkhir}*. Jika tidak ada pembayaran atau perpanjangan, saldo tabungan emas dapat diproses lelang sesuai ketentuan.

Bila ada pertanyaan, silakan balas pesan ini.

Terima kasih.

_Abaikan jika sudah melakukan pembayaran_`
  }
};

// Bunyi template bawaan sampai Versi 16. Bila perangkat masih menyimpannya (tidak pernah diubah petugas),
// template diganti ke bunyi terbaru. Template yang sudah diubah sendiri tidak disentuh.
const OLD_DEFAULT_TEMPLATES = [
`Selamat {Sapaan} Bapak/Ibu *{Nama}*

Kami dari {Unit} mau menginformasikan dan mengingatkan bahwa kredit {Produk} bapak/ibu {StatusJT} *{JatuhTempo}*.

{DaftarKredit}

Mohon segera dilakukan pembayaran atau perpanjang. Batas akhir pembayaran online *{BatasAkhir}*, jika tidak ada konfirmasi maka kami anggap barang bersedia dilelang.

Terima kasih.

_Abaikan jika sudah melakukan pembayaran_`,
`Selamat {Sapaan} Bapak/Ibu *{Nama}*

Kami dari {Unit} menginformasikan dan mengingatkan bahwa kredit Gadai Tabungan Emas bapak/ibu {StatusJT} *{JatuhTempo}*.

{DaftarKredit}

Mohon untuk segera dilakukan pembayaran atau perpanjang sebelum tanggal jatuh tempo. Jika tidak ada konfirmasi maka kami anggap saldo tabungan emas bersedia dilelang.

Terima kasih.

_Abaikan jika sudah melakukan pembayaran_`,
// Tabungan Emas sampai versi 2.03.01, sebelum memakai batas akhir pembayaran online
`Selamat {Sapaan} Bapak/Ibu *{Nama}*

Kami dari {Unit} menginformasikan dan mengingatkan bahwa kredit Gadai Tabungan Emas Bapak/Ibu {StatusJT} *{JatuhTempo}*.

{DaftarKredit}

Mohon segera dilakukan pembayaran atau perpanjangan. Jika tidak ada pembayaran atau perpanjangan, saldo tabungan emas dapat diproses lelang sesuai ketentuan.

Bila ada pertanyaan, silakan balas pesan ini.

Terima kasih.

_Abaikan jika sudah melakukan pembayaran_`
];

function upgradeDefaultTemplate(text) {
  const i = OLD_DEFAULT_TEMPLATES.indexOf(String(text || '').replace(/\r\n/g, '\n').trim());
  if (i < 0) return text;
  return i >= 1 ? PRESET_CONFIGS.emas.template : PRESET_CONFIGS.kca.template;
}

// ==================== APPLICATION STATE ====================
let state = {
  activeMainTab: 'converter',
  activeSourceSubTab: 'pdf',
  converter: {
    targetType: 'kca', // 'kca' | 'fleksi' | 'emas'
    fileNames: [],
    rows: []
  },
  importedSheetHeaders: [],
  importedSheetRows: [],
  sourceLabel: '',
  detectedPreset: null,
  rawHeaders: [],
  rawRows: [],
  importMapping: {},      // susunan kolom file Excel/CSV di Data laporan, terpisah dari daftar di Kirim pesan
  mapping: {
    noSbg: -1,
    rubrik: -1,
    nama: -1,
    alamat: -1,
    telp: -1,
    tglKredit: -1,
    jatuhTempo: -1,
    barangJaminan: -1,
    taksiran: -1,
    pinjaman: -1,
    sm: -1,
    batasAkhir: -1,
    pakaiHp2: -1,
    checklist: -1
  },
  groupedItems: [],
  phoneChoiceMap: {},     // groupKey -> 0 atau 1
  batasOverrideMap: {},   // groupKey -> 'dd-mm-yyyy'
  sentStatusMap: {},      // groupKey -> timestamp string
  noWaMap: {},            // nomor WA (62...) -> tanggal ditandai "Tidak ada WA" (disimpan terpisah, dihapus lewat Keamanan data)
  goneRows: [],           // baris yang tidak ada lagi di laporan terbaru (sudah bayar / sudah cut off)
  reportMeta: { loaded: {}, files: '', matched: false },  // kapan tiap baris dimuat & laporan terakhir
  selectedGroupKey: null,
  activePreset: 'kca'
};

let saveTimer = null;
let pendingSections = new Set();
let saveQueued = false;
let appBootstrapped = false;
let clearSenderConfirmPending = false;
let clearSenderConfirmTimer = null;

// ==================== TOAST & CLIPBOARD HELPERS ====================
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  let colors = 'bg-slate-800 text-white border-slate-700';
  if (type === 'error') colors = 'bg-rose-600 text-white border-rose-500';
  if (type === 'warning') colors = 'bg-amber-600 text-white border-amber-500';
  if (type === 'info') colors = 'bg-pegadaian-700 text-white border-pegadaian-600';

  toast.className = `pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-lg border text-xs font-medium transition-all duration-300 transform translate-y-2 opacity-0 ${colors}`;
  toast.innerHTML = `<span class="leading-snug">${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.remove('translate-y-2', 'opacity-0');
  });

  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

function copyTextToClipboard(text, successMsg = 'Teks berhasil disalin ke clipboard!') {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  try {
    document.execCommand('copy');
    showToast(successMsg, 'success');
  } catch (err) {
    showToast('Gagal menyalin teks.', 'error');
  }
  document.body.removeChild(textarea);
}

// ==================== UTILITY FORMATTING & DATE HELPERS ====================
const BULAN_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseRupiahNumber(val) {
  if (typeof val === 'number') return isNaN(val) ? 0 : Math.round(val);
  if (val === null || val === undefined) return 0;

  let s = String(val).trim().replace(/[^0-9,.-]/g, '');
  if (!s) return 0;

  const hasDot = s.includes('.');
  const hasComma = s.includes(',');

  if (hasDot && hasComma) {
    if (s.lastIndexOf('.') > s.lastIndexOf(',')) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(/\./g, '').replace(',', '.');
    }
  } else if (hasComma) {
    const commaCount = (s.match(/,/g) || []).length;
    if (commaCount > 1 || /^-?\d{1,3},\d{3}$/.test(s)) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(',', '.');
    }
  } else if (hasDot) {
    const dotCount = (s.match(/\./g) || []).length;
    if (dotCount > 1 || /^-?\d{1,3}\.\d{3}$/.test(s)) {
      s = s.replace(/\./g, '');
    }
  }

  const num = parseFloat(s);
  return isNaN(num) ? 0 : Math.round(num);
}

function formatRupiah(num) {
  const n = parseRupiahNumber(num);
  return 'Rp ' + n.toLocaleString('id-ID');
}

function formatThousands(num) {
  const n = parseRupiahNumber(num);
  return n.toLocaleString('id-ID');
}

function parseFlexibleDate(val) {
  if (!val && val !== 0) return null;
  if (val instanceof Date && !isNaN(val.getTime())) {
    return new Date(val.getFullYear(), val.getMonth(), val.getDate());
  }
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    const utcDays = Math.floor(val - 25569);
    const utcValue = utcDays * 86400;
    const dateInfo = new Date(utcValue * 1000);
    return new Date(dateInfo.getUTCFullYear(), dateInfo.getUTCMonth(), dateInfo.getUTCDate());
  }
  const s = String(val).trim().replace(/[ T]\d{1,2}[:.]\d{2}([:.]\d{2}(\.\d+)?)?Z?$/, '');
  if (!s) return null;

  // Tanggal yang tidak ada di kalender (31-02, bulan ke-25) ditolak, tidak digeser ke tanggal lain
  const make = (year, month, day) => {
    const d = new Date(year < 100 ? year + 2000 : year, month, day);
    return d.getMonth() === month && d.getDate() === day ? d : null;
  };

  // Format DD-MM-YYYY atau DD/MM/YYYY atau DD.MM.YYYY
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/);
  if (dmy) return make(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));

  // Format YYYY-MM-DD
  const ymd = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymd) return make(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));

  // Format "2 Desember 2026" atau "2-Des-26"
  const textMonth = s.match(/^(\d{1,2})[\s-]+([a-zA-Z]{3,})[\s-]+(\d{4}|\d{2})$/);
  const month = textMonth ? BULAN_LAPORAN[textMonth[2].slice(0, 3).toLowerCase()] : undefined;
  return month === undefined ? null : make(Number(textMonth[3]), month, Number(textMonth[1]));
}

// Terisi tetapi bukan tanggal yang benar
function isBadDate(val) {
  const s = String(val ?? '').trim();
  return s !== '' && s !== '-' && !parseFlexibleDate(val);
}

function formatDateID(dateObj) {
  if (!dateObj || !(dateObj instanceof Date) || isNaN(dateObj.getTime())) return '';
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const yyyy = dateObj.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function formatDateLongID(val) {
  if (!val) return '';
  const dateObj = (val instanceof Date && !isNaN(val.getTime()))
    ? val
    : parseFlexibleDate(val);
  if (!dateObj || isNaN(dateObj.getTime())) {
    return String(val).trim();
  }
  const day = dateObj.getDate();
  const monthName = BULAN_ID[dateObj.getMonth()] || '';
  const year = dateObj.getFullYear();
  return `${day} ${monthName} ${year}`;
}

function addDaysToDateStr(dateStr, daysToAdd) {
  const d = parseFlexibleDate(dateStr);
  if (!d) return '';
  const res = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (parseInt(daysToAdd, 10) || 0));
  return formatDateID(res);
}

function getAutoSapaan() {
  const mode = document.getElementById('setting-sapaan')?.value || 'auto';
  if (mode !== 'auto') return mode;
  const hr = new Date().getHours();
  if (hr < 11) return 'pagi';
  if (hr < 15) return 'siang';
  return 'sore';
}

function extractPhoneNumbers(rawTelp) {
  if (!rawTelp) return [];
  const parts = String(rawTelp)
    .split(/[/,;|\\\n]+/)
    .map(p => p.trim())
    .filter(Boolean)
    // Dua nomor yang hanya dipisah spasi (mis. "0812xxx 0813xxx") dipecah,
    // tanpa memecah satu nomor yang ditulis berspasi (mis. "0812 3456 7890").
    .flatMap(p => {
      if (p.replace(/\D/g, '').length <= 15) return [p];
      const chunks = p.split(/\s+/).filter(Boolean);
      const allLookLikePhones = chunks.length > 1 && chunks.every(c => c.replace(/\D/g, '').length >= 9);
      return allLookLikePhones ? chunks : [p];
    });

  const results = [];
  for (const part of parts) {
    const digits = part.replace(/\D/g, '');
    if (!digits || digits.length < 7) continue;

    const info = classifyIndonesianPhone(digits);
    if (!results.some(r => r.wa === info.wa)) {
      results.push({
        raw: part,
        wa: info.wa,
        display: info.local ? ('0' + info.local) : part,
        isMobile: !info.issue,
        issue: info.issue,
        warn: info.warn
      });
    }
  }
  return results;
}

// ==================== VALIDASI NOMOR HP INDONESIA ====================
// Awalan seluler yang dikenal (3 digit setelah angka 0): Telkomsel, Indosat, XL, Axis, Tri, Smartfren, Net1.
// Nomor dengan awalan lain tetap bisa dikirim, hanya diberi peringatan.
const KNOWN_MOBILE_PREFIXES = new Set([
  '811', '812', '813', '821', '822', '823', '851', '852', '853',
  '814', '815', '816', '855', '856', '857', '858',
  '817', '818', '819', '859', '877', '878',
  '831', '832', '833', '838',
  '895', '896', '897', '898', '899',
  '881', '882', '883', '884', '885', '886', '887', '888', '889',
  '828'
]);

function hasSequentialRun(str, runLen) {
  let up = 1;
  let down = 1;
  for (let i = 1; i < str.length; i++) {
    const diff = Number(str[i]) - Number(str[i - 1]);
    up = diff === 1 ? up + 1 : 1;
    down = diff === -1 ? down + 1 : 1;
    if (up >= runLen || down >= runLen) return true;
  }
  return false;
}

// Mengembalikan { wa, local, issue, warn }.
// issue = alasan nomor tidak bisa dikirim (null jika format HP valid); warn = peringatan ringan.
function classifyIndonesianPhone(digits) {
  let local;
  if (digits.startsWith('62')) local = digits.slice(2);
  else if (digits.startsWith('0')) local = digits.slice(1);
  else local = digits;

  if (!local.startsWith('8')) {
    const looksLocal = digits.startsWith('0') || digits.startsWith('62');
    return {
      wa: digits,
      local: null,
      issue: looksLocal ? 'Telp rumah/kantor (bukan HP)' : 'Format nomor tidak dikenal',
      warn: null
    };
  }

  const wa = '62' + local;
  // Nomor HP Indonesia: 10–13 digit jika ditulis dengan awalan 0 (08xx...)
  const totalLen = local.length + 1;
  if (totalLen < 10 || totalLen > 13) {
    return { wa, local, issue: `Panjang nomor tidak wajar (${totalLen} digit)`, warn: null };
  }
  if (local.startsWith('80')) {
    return { wa, local, issue: 'Nomor bebas pulsa / layanan (bukan HP)', warn: null };
  }
  const afterPrefix = local.slice(3);
  if (/(\d)\1{5,}/.test(local) || hasSequentialRun(afterPrefix, 7)) {
    return { wa, local, issue: 'Nomor contoh / tidak wajar', warn: null };
  }

  const prefix = local.slice(0, 3);
  const warn = KNOWN_MOBILE_PREFIXES.has(prefix) ? null : `Awalan 0${prefix} tidak dikenal`;
  return { wa, local, issue: null, warn };
}

// Nomor fiktif untuk "Muat Contoh": lolos validasi, tetapi tombol Kirim tidak membuka WhatsApp
const DEMO_PHONES = new Set(['6281290001001', '6285790002002', '6281390003003', '6287890004004']);
function isDemoGroup(grp) {
  return Boolean(grp && grp.activePhone && DEMO_PHONES.has(grp.activePhone.wa) &&
    String(grp.nama || '').toUpperCase().startsWith('NASABAH SIMULASI'));
}

function isPhoneSendable(phone) {
  return Boolean(phone && phone.isMobile && !state.noWaMap[phone.wa]);
}

function describePhoneStatus(phones) {
  const primary = phones.find(isPhoneSendable) || phones[0] || null;
  if (!primary) return { ok: false, label: 'Nomor kosong' };
  if (primary.isMobile && state.noWaMap[primary.wa]) return { ok: false, label: 'Tidak ada WA' };
  if (primary.issue) return { ok: false, label: primary.issue };
  return { ok: true, label: 'Siap Kirim' };
}

// Parsing struktur Nomor Kredit:
// 5 digit pertama (0..4) = kode outlet
// 2 digit berikutnya (5..6) = kode tahun
// 2 digit berikutnya (7..8) = kode produk ('01' = Gadai KCA, '12' = Gadai Fleksi, '32' = Gadai Tabungan Emas)
function parseCreditNumberInfo(noSurat) {
  const digits = String(noSurat || '').replace(/\D/g, '');
  if (digits.length < 9) {
    return {
      outletCode: '',
      yearCode: '',
      productCode: '',
      productKey: 'unknown',
      productLabel: ''
    };
  }
  const outletCode = digits.slice(0, 5);
  const yearCode = digits.slice(5, 7);
  const productCode = digits.slice(7, 9);

  let productKey = 'unknown';
  let productLabel = `Kode ${productCode}`;
  if (productCode === '01') {
    productKey = 'kca';
    productLabel = 'Gadai KCA';
  } else if (productCode === '12') {
    productKey = 'fleksi';
    productLabel = 'Gadai Fleksi';
  } else if (productCode === '32') {
    productKey = 'emas';
    productLabel = 'Gadai Tabungan Emas';
  }

  return {
    outletCode,
    yearCode,
    productCode,
    productKey,
    productLabel
  };
}

// Nama produk yang dikenal nasabah, dibaca dari kolom Rubrik dan Barang Jaminan di laporan.
//   KT = emas dan perhiasan, EL = elektronik. BG = barang gudang yang isinya beragam (HP dan tablet
//   juga ada di sini), jadi dibaca dari uraian barangnya. Kosong bila data tidak memuat keduanya.
const RE_BARANG_ELEKTRONIK = /\b(HP|HANDPHONE|SMARTPHONE|PONSEL|TABLET|IPAD|IPHONE|LAPTOP|NOTEBOOK|MACBOOK|KOMPUTER|PC|KAMERA|CAMERA|TV|TELEVISI|SPEAKER|PLAYSTATION|KONSOL)\b/;
const RE_BARANG_KENDARAAN = /\b(SEPEDA MOTOR|MOTOR|MOBIL|BPKB|STNK)\b/;
const RE_BARANG_EMAS = /\b(PERHIASAN|LOGAM MULIA|EMAS|KARAT|BERLIAN)\b/;

function customerProductName(rubrik, barang, productKey) {
  if (productKey === 'emas') return 'Gadai Tabungan Emas';
  const kode = String(rubrik || '').toUpperCase().split('-').pop().trim();
  const isi = String(barang || '').toUpperCase();
  if (kode === 'KT') return 'Gadai Emas';
  if (kode === 'EL') return 'Gadai Elektronik';
  if (RE_BARANG_KENDARAAN.test(isi)) return 'Gadai Kendaraan';
  if (RE_BARANG_ELEKTRONIK.test(isi)) return 'Gadai Elektronik';
  if (kode === 'BG') return 'Gadai Non Emas'; // misalnya sepeda; "warna emas" bukan berarti emas
  return RE_BARANG_EMAS.test(isi) ? 'Gadai Emas' : '';
}

// Satu pesan bisa memuat beberapa kredit, misalnya "Gadai Emas dan Gadai Elektronik"
function groupCustomerProductText(grp, fallback) {
  const names = grp.credits.map(c => customerProductName(c.rubrik, c.barang, grp.productKey));
  if (names.some(n => !n)) return fallback;
  return [...new Set(names)].join(' dan ');
}

// ==================== AUTO-SAVE WORKSPACE ====================
function updateSaveStatusBadge(status, detailText = '') {
  let dotColor = 'bg-emerald-300';
  let label = detailText ? `Tersimpan ${detailText.replace(':', '.')}` : 'Tersimpan otomatis';
  if (status === 'saving') { dotColor = 'bg-amber-300 animate-ping'; label = 'Menyimpan...'; }
  else if (status === 'error') { dotColor = 'bg-rose-400'; label = 'Gagal menyimpan'; }
  document.querySelectorAll('.save-status-dot').forEach(d => { d.className = `save-status-dot w-2 h-2 rounded-full ${dotColor}`; });
  document.querySelectorAll('.save-status-text').forEach(t => { t.textContent = label; });
}

// Tersimpan begitu tombol ditekan. Hanya ketikan yang ditunda sebentar (delay) agar tidak menyimpan tiap huruf.
function scheduleSaveWorkspace(sections = ['main'], delay = 0) {
  if (!appBootstrapped) return;
  sections.forEach(s => pendingSections.add(s));
  updateSaveStatusBadge('saving');
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  if (delay) saveTimer = setTimeout(flushWorkspaceSave, delay);
  else if (!saveQueued) {
    saveQueued = true;
    queueMicrotask(flushWorkspaceSave); // setelah semua perubahan pada ketukan yang sama selesai
  }
}

async function flushWorkspaceSave() {
  saveQueued = false;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  if (!appBootstrapped || !pendingSections.size) return;
  const entries = {};
  if (pendingSections.has('main')) {
    entries.main = {
      cabang: document.getElementById('input-cabang').value,
      activePreset: state.activePreset,
      template: document.getElementById('template-editor').value,
      templateCutoff: document.getElementById('template-editor-cutoff').value,
      cutoffDate: document.getElementById('setting-cutoff-date').value,
      cutoffJt: document.getElementById('setting-cutoff-jt').value,
      cutoffProduk: document.getElementById('setting-cutoff-semua').checked ? 'semua' : '',
      sapaanMode: document.getElementById('setting-sapaan').value,
      batasMode: document.getElementById('setting-batas-mode').value,
      batasDays: document.getElementById('setting-batas-days').value,
      batasDate: document.getElementById('setting-batas-date').value,
      mergeCredits: document.getElementById('setting-merge-credits').checked,
      activeMainTab: state.activeMainTab,
      sortMode: document.getElementById('sort-jatuh-tempo')?.value || 'jt_asc',
      produkFilter: document.getElementById('filter-produk')?.value || 'all',
      sourceLabel: state.sourceLabel || '',
      detectedPreset: state.detectedPreset || '',
      mapping: state.mapping,
      sentStatusMap: state.sentStatusMap,
      phoneChoiceMap: state.phoneChoiceMap,
      batasOverrideMap: state.batasOverrideMap,
      selectedGroupKey: state.selectedGroupKey || '',
      updatedAt: Date.now()
    };
  }
  if (pendingSections.has('dataset')) {
    entries.dataset = {
      hasDataset: state.rawRows.length + state.goneRows.length > 0,
      rawHeadersJson: JSON.stringify(state.rawHeaders),
      rawRowsJson: JSON.stringify(state.rawRows),
      goneRowsJson: JSON.stringify(state.goneRows),
      reportMetaJson: JSON.stringify(state.reportMeta),
      updatedAt: Date.now()
    };
  }
  if (pendingSections.has('nowa')) {
    entries.nowa = { map: state.noWaMap, updatedAt: Date.now() };
  }
  if (pendingSections.has('converter')) {
    entries.converter = {
      activeSourceSubTab: state.activeSourceSubTab,
      targetType: state.converter.targetType,
      fileNames: state.converter.fileNames,
      scopesJson: JSON.stringify(state.converter.scopes || []),
      rowsJson: JSON.stringify(state.converter.rows),
      importedHeadersJson: JSON.stringify(state.importedSheetHeaders),
      importMappingJson: JSON.stringify(state.importMapping),
      importedRowsJson: JSON.stringify(state.importedSheetRows),
      updatedAt: Date.now()
    };
  }
  pendingSections.clear();

  try {
    await AppStorage.saveSections(entries);
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    updateSaveStatusBadge('saved', timeStr);
  } catch (err) {
    console.error('Gagal menyimpan sesi:', err);
    updateSaveStatusBadge('error');
  }
}

function saveSettingsToStorage() {
  scheduleSaveWorkspace(['main'], 300);
}

function saveSentToStorage() {
  scheduleSaveWorkspace(['main']);
}

// ==================== PERBAIKAN DATA NASABAH ====================
// Catatan nasabah yang nomornya tidak bisa dikirimi WA, untuk diperbaiki saat nasabah datang ke outlet.
// Satu catatan = satu orang: nama DAN nomor HP yang sama digabung, walau jatuh tempo atau produknya berbeda.
// Nomor kosong tidak digabung berdasarkan nama saja, karena bisa jadi dua orang yang namanya sama.
// Disimpan di IndexedDB (bagian 'perbaikan') dan HANYA berisi data seperlunya:
// nama, No. Surat, produk, tanggal jatuh tempo, nomor lama, alasan, nomor baru, dan status Passion.
// Tidak disimpan: alamat, uang pinjaman/taksiran/sewa modal, barang jaminan, isi pesan.
const PERBAIKAN_KEEP_PASSION_DAYS = 30;  // sudah diperbarui di Passion -> hapus setelah 30 hari
const PERBAIKAN_KEEP_OPEN_DAYS = 90;     // belum diperbarui di Passion -> hapus setelah 90 hari
const PERBAIKAN_CATEGORIES = [
  { key: 'semua', label: 'Semua' },
  { key: 'nowa', label: 'Tidak ada WA' },
  { key: 'bukanhp', label: 'Bukan HP' },
  { key: 'invalid', label: 'Tidak valid' },
  { key: 'kosong', label: 'Kosong' },
  { key: 'selesai', label: 'Selesai' }
];
const perbaikanStore = { records: {} };
const perbaikanUi = { filter: 'semua', editingId: null, error: '' };
let perbaikanSaveQueued = false;
const perbaikanSeen = new Set();
let wipePerbaikanPending = false;
let wipePerbaikanTimer = null;

function savePerbaikanStore() {
  if (perbaikanSaveQueued) return;
  perbaikanSaveQueued = true;
  queueMicrotask(() => {
    perbaikanSaveQueued = false;
    AppStorage.saveSection('perbaikan', { records: perbaikanStore.records })
      .catch(err => console.error('Gagal menyimpan catatan perbaikan:', err));
  });
}

function currentSourceSig() {
  return `${state.sourceLabel || ''}|${state.rawRows.length}`;
}

function perbaikanCategory(reason) {
  const r = String(reason || '').toLowerCase();
  if (r.startsWith('tidak terdaftar wa') || r === 'tidak ada wa') return 'nowa';
  if (r.includes('telp rumah') || r.includes('bukan hp')) return 'bukanhp';
  if (r.includes('kosong')) return 'kosong';
  return 'invalid';
}

function perbaikanReasonLabel(reason) {
  const r = String(reason || '');
  return r.toLowerCase().startsWith('tidak terdaftar wa') ? 'Tidak ada WA' : r;
}

function getGroupSuratList(grp) {
  return grp.credits.map(c => String(c.noSbg || '').trim()).filter(s => s && s !== '-');
}

function normNama(nama) {
  return String(nama || '').toUpperCase().replace(/\s+/g, ' ').trim();
}

function phoneDigitsKey(raw) {
  return String(raw || '').replace(/\D/g, '').replace(/^(?:62|0)+/, '');
}

// Kunci orang: nama + nomor. Kosong bila nomornya kosong (tidak bisa dipastikan orang yang sama).
function perbaikanPersonKey(nama, phone) {
  const d = phoneDigitsKey(phone);
  return d ? `${normNama(nama)}|${d}` : '';
}

function perbaikanRecordKey(rec) {
  return perbaikanPersonKey(rec.nama, rec.oldPhoneWa || rec.oldPhone);
}

function perbaikanIdForGroup(grp) {
  const list = getGroupSuratList(grp);
  if (list.length) return list[0];
  return `${normNama(grp.nama)}|${(grp.activePhone && phoneDigitsKey(grp.activePhone.wa)) || grp.jtFormatted}`;
}

// Cari catatan dari No. Surat, lalu dari nama + nomor (phones: nomor yang ikut dicocokkan)
function findPerbaikanRecord(grp, phones) {
  const recs = perbaikanStore.records;
  const all = Object.values(recs);
  const list = getGroupSuratList(grp);
  const bySurat = list.length && all.find(r => (r.suratList || []).some(sn => list.includes(sn)));
  if (bySurat) return bySurat;
  const keys = (phones || (grp.activePhone ? [grp.activePhone] : []))
    .map(p => perbaikanPersonKey(grp.nama, p.wa || p.display)).filter(Boolean);
  const byPerson = keys.length && all.find(r => keys.includes(perbaikanRecordKey(r)));
  if (byPerson) return byPerson;
  return list.length ? null : recs[perbaikanIdForGroup(grp)] || null;
}

// Daftar kredit milik satu catatan. Catatan dari versi lama belum punya rincian per kredit.
function perbaikanCredits(rec) {
  return Array.isArray(rec.credits) ? rec.credits
    : (rec.suratList || []).map(surat => ({ surat, jt: rec.jt || '', product: rec.productLabel || '' }));
}

function setPerbaikanCredits(rec, credits) {
  const map = new Map();
  credits.forEach(c => { if (c.surat) map.set(c.surat, { surat: c.surat, jt: c.jt || '', product: c.product || '' }); });
  const time = (c) => parseFlexibleDate(c.jt)?.getTime() || Number.MAX_SAFE_INTEGER;
  const next = [...map.values()].sort((a, b) => time(a) - time(b) || a.surat.localeCompare(b.surat));
  const changed = JSON.stringify(next) !== JSON.stringify(rec.credits);
  rec.credits = next;
  rec.suratList = next.map(c => c.surat);
  if (next.length) {
    rec.jt = next[0].jt;
    rec.productLabel = next[0].product;
  }
  return changed;
}

function groupPerbaikanCredits(grp) {
  return getGroupSuratList(grp).map(surat => ({ surat, jt: grp.jtFormatted || '', product: grp.productLabel || '' }));
}

// Gabungkan catatan milik orang yang sama. Yang dipakai: nomor baru terakhir, lalu yang masih perlu diperbaiki.
function mergePerbaikanRecords() {
  const rank = { updated: 0, open: 1, resolved: 2 };
  const byKey = {};
  let merged = 0;
  Object.values(perbaikanStore.records).forEach(r => {
    const k = perbaikanRecordKey(r);
    if (k) (byKey[k] = byKey[k] || []).push(r);
  });
  Object.values(byKey).filter(l => l.length > 1).forEach(l => {
    l.sort((a, b) => (rank[a.status] ?? 1) - (rank[b.status] ?? 1) || (b.updatedAt || 0) - (a.updatedAt || 0));
    const [base, ...rest] = l;
    setPerbaikanCredits(base, [...rest.flatMap(perbaikanCredits), ...perbaikanCredits(base)]);
    rest.forEach(r => {
      if (perbaikanUi.editingId === r.id) perbaikanUi.editingId = base.id;
      delete perbaikanStore.records[r.id];
      merged++;
    });
  });
  return merged;
}

// Dipanggil di recomputeAndRender sebelum nomor aktif dipilih.
// Mengembalikan true bila nomor baru dari catatan harus dipakai (memaksa nomor pertama).
function applyPerbaikanToGroup(grp) {
  grp.perbaikanNote = null;
  if (isSimulationGroup(grp)) return false;
  grp.perbaikanRecId = null;
  const rec = findPerbaikanRecord(grp, grp.phones);
  if (!rec || rec.status !== 'updated' || !rec.newPhoneWa) return false;
  grp.perbaikanRecId = rec.id;

  const reportWas = grp.phones.map(p => p.wa);
  const sameReport = rec.savedOnSource === currentSourceSig();
  // Satu catatan bisa dipakai beberapa baris: tanda "belum sesuai" direset sekali per hitungan
  if (!perbaikanSeen.has(rec.id)) {
    perbaikanSeen.add(rec.id);
    rec.passionMismatch = false;
  }

  if (reportWas.includes(rec.newPhoneWa)) {
    // Laporan sudah memuat nomor baru (Passion sudah diperbarui)
    if (!sameReport) rec.reportSyncedAt = rec.reportSyncedAt || Date.now();
    const idx = reportWas.indexOf(rec.newPhoneWa);
    if (idx > 0) grp.phones.unshift(grp.phones.splice(idx, 1)[0]);
    return idx > 0;
  }

  let useNew = false;
  if (!rec.passion || sameReport) {
    useNew = true;
    grp.perbaikanNote = { tone: 'ok', text: `Nomor baru dari Perbaikan Data (${formatDateID(new Date(rec.updatedAt))})` };
  } else {
    const stillOld = grp.phones.length === 0 || (rec.oldPhoneWa && reportWas.includes(rec.oldPhoneWa));
    if (stillOld) {
      useNew = true;
      rec.passionMismatch = true;
      grp.perbaikanNote = { tone: 'warn', text: 'Belum sesuai di Passion: laporan masih memuat nomor lama' };
    }
    // Jika laporan berisi nomor lain yang baru, Passion dianggap benar -> pakai nomor laporan.
  }
  if (useNew) {
    const newObj = extractPhoneNumbers(rec.newPhone)[0];
    if (newObj) {
      grp.phones = [newObj, ...grp.phones.filter(p => p.wa !== newObj.wa)];
      return true;
    }
  }
  return false;
}

// Sinkronisasi ditunda sebentar agar hanya memakai hasil akhir (bukan keadaan sementara
// saat data laporan baru sedang dipindahkan/dipetakan).
let perbaikanSyncTimer = null;
function schedulePerbaikanSync() {
  if (perbaikanSyncTimer) clearTimeout(perbaikanSyncTimer);
  perbaikanSyncTimer = setTimeout(() => {
    perbaikanSyncTimer = null;
    syncPerbaikanFromGroups(state.groupedItems);
  }, 400);
}

// Buat/perbarui catatan untuk nomor bermasalah berdasarkan grup yang sedang tampil.
function syncPerbaikanFromGroups(groups) {
  const now = Date.now();
  const recs = perbaikanStore.records;
  const sig = currentSourceSig();
  const matched = new Map();   // id catatan -> { bad: [], good: [] }
  let changed = false;

  const setProblem = (rec, grp) => {
    const next = {
      reason: grp.phoneProblem || rec.reason || 'Nomor bermasalah',
      oldPhone: grp.activePhone ? grp.activePhone.display : '',
      oldPhoneWa: grp.activePhone ? grp.activePhone.wa : ''
    };
    if (Object.keys(next).every(k => rec[k] === next[k])) return;
    Object.assign(rec, next);
    changed = true;
  };

  groups.forEach(grp => {
    if (isSimulationGroup(grp)) return;
    let rec = (grp.perbaikanRecId && recs[grp.perbaikanRecId]) || findPerbaikanRecord(grp);
    if (!rec) {
      if (grp.isValidMobile) return;
      const id = perbaikanIdForGroup(grp);
      rec = recs[id] = {
        id, nama: grp.nama, suratList: [], credits: [], productLabel: grp.productLabel || '', jt: grp.jtFormatted || '',
        oldPhone: '', oldPhoneWa: '', reason: '', newPhone: '', newPhoneWa: '',
        passion: false, status: 'open', createdOnSource: sig, createdAt: now, updatedAt: now
      };
      changed = true;
    }
    if (setPerbaikanCredits(rec, [...perbaikanCredits(rec), ...groupPerbaikanCredits(grp)])) changed = true;
    const m = matched.get(rec.id) || { bad: [], good: [] };
    (grp.isValidMobile ? m.good : m.bad).push(grp);
    matched.set(rec.id, m);
  });

  matched.forEach((m, id) => {
    const rec = recs[id];
    if (m.bad.length) {
      if (rec.status === 'resolved') {
        // Pernah benar di laporan, sekarang bermasalah lagi: masuk daftar kembali
        Object.assign(rec, {
          status: 'open', newPhone: '', newPhoneWa: '', passion: false, passionAt: null,
          createdOnSource: sig, createdAt: now, updatedAt: now
        });
        changed = true;
      }
      if (rec.status === 'open') setProblem(rec, m.bad[0]);
      return;
    }
    if (rec.status !== 'open' || m.good.some(g => g.perbaikanNote)) return;
    if (rec.createdOnSource === sig) {
      // Masih laporan yang sama (mis. tanda "Tidak ada WA" dibatalkan): catatan tidak diperlukan lagi
      delete recs[id];
    } else {
      // Laporan terbaru sudah memuat nomor yang benar -> selesai dengan sendirinya
      const p = m.good[0].activePhone;
      Object.assign(rec, {
        status: 'resolved', newPhone: p ? p.display : '', newPhoneWa: p ? p.wa : '',
        passion: true, passionAt: now, updatedAt: now
      });
    }
    changed = true;
  });

  if (mergePerbaikanRecords()) changed = true;
  if (changed) savePerbaikanStore();
  renderPerbaikanBadge();
  if (isPerbaikanPanelOpen()) renderPerbaikanPanel();
}

function purgeExpiredPerbaikan(save = true) {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  let removed = 0;
  Object.values(perbaikanStore.records).forEach(r => {
    // Tanpa satu huruf pun berarti bukan nama: catatan keliru dari versi yang salah membaca kolom Excel
    const expired = !/\p{L}/u.test(r.nama || '') ? true : r.passion
      ? now - (r.passionAt || r.updatedAt || r.createdAt) > PERBAIKAN_KEEP_PASSION_DAYS * day
      : now - (r.createdAt || now) > PERBAIKAN_KEEP_OPEN_DAYS * day;
    if (expired) {
      delete perbaikanStore.records[r.id];
      removed++;
    }
  });
  if (removed && save) savePerbaikanStore();
  return removed;
}

function perbaikanCounts() {
  const all = Object.values(perbaikanStore.records);
  return {
    total: all.length,
    open: all.filter(r => r.status === 'open').length,
    done: all.filter(r => r.status !== 'open').length,
    notPassion: all.filter(r => r.status === 'updated' && !r.passion).length
  };
}

function renderPerbaikanBadge() {
  renderNotif();
  const n = perbaikanCounts().open;
  document.querySelectorAll('.perbaikan-badge').forEach(badge => {
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.classList.toggle('hidden', n === 0);
  });
}

function isPerbaikanPanelOpen() {
  const el = document.getElementById('perbaikan-panel');
  return !!el && !el.classList.contains('hidden');
}

function openPerbaikanPanel() {
  purgeExpiredPerbaikan();
  perbaikanUi.editingId = null;
  perbaikanUi.error = '';
  renderPerbaikanPanel();
  document.getElementById('perbaikan-panel')?.classList.remove('hidden');
}

// Dari tautan "Perbaiki nomor": panel langsung menampilkan nasabah tersebut
function openPerbaikanFor(key = state.selectedGroupKey) {
  const grp = state.groupedItems.find(g => g.key === key);
  closePreviewSheet();
  syncPerbaikanFromGroups(state.groupedItems);
  perbaikanUi.filter = 'semua';
  const search = document.getElementById('pd-search');
  const known = grp && Object.values(perbaikanStore.records).some(r => normNama(r.nama) === normNama(grp.nama));
  if (search) search.value = known ? grp.nama : '';
  if (grp && !known) showToast(isSimulationGroup(grp) ? 'Data contoh tidak dicatat di Perbaikan data.' : 'Nasabah ini belum tercatat di Perbaikan data.', 'info');
  openPerbaikanPanel();
}

function closePerbaikanPanel() {
  document.getElementById('perbaikan-panel')?.classList.add('hidden');
  perbaikanUi.editingId = null;
}

function setPerbaikanFilter(key) {
  perbaikanUi.filter = PERBAIKAN_CATEGORIES.some(c => c.key === key) ? key : 'semua';
  renderPerbaikanPanel();
}

function comparePerbaikanPerson(a, b) {
  return normNama(a.nama).localeCompare(normNama(b.nama)) || phoneDigitsKey(a.oldPhone).localeCompare(phoneDigitsKey(b.oldPhone));
}

function perbaikanMatches(rec, q) {
  if (!q) return true;
  const hay = `${rec.nama} ${(rec.suratList || []).join(' ')} ${rec.oldPhone || ''} ${rec.newPhone || ''}`.toLowerCase();
  if (q.split(/\s+/).every(tok => hay.includes(tok))) return true;
  // Nomor HP boleh diketik dengan spasi, strip, atau awalan +62
  const digits = /^[\d\s+().-]+$/.test(q) ? phoneDigitsKey(q) : '';
  return digits.length >= 3 && [rec.oldPhone, rec.newPhone].some(p => phoneDigitsKey(p).includes(digits));
}

function renderPerbaikanPanel() {
  const list = document.getElementById('pd-list');
  if (!list) return;
  const counts = perbaikanCounts();
  document.getElementById('pd-stat-open').textContent = counts.open;
  document.getElementById('pd-stat-done').textContent = counts.done;
  document.getElementById('pd-stat-passion').textContent = counts.notPassion;

  const all = Object.values(perbaikanStore.records);
  const catCount = { semua: all.length, selesai: counts.done };
  all.forEach(r => {
    if (r.status !== 'open') return;
    const c = perbaikanCategory(r.reason);
    catCount[c] = (catCount[c] || 0) + 1;
  });
  document.getElementById('pd-chips').innerHTML = PERBAIKAN_CATEGORIES.map(c => {
    const on = perbaikanUi.filter === c.key;
    return `<button type="button" data-key="${c.key}" data-onclick="setPerbaikanFilter(this.dataset.key)" class="shrink-0 text-[11.5px] font-semibold rounded-full px-3 py-1 whitespace-nowrap cursor-pointer ${on ? 'bg-pegadaian-700 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-pegadaian-300'}">${c.label} <span class="${on ? 'text-pegadaian-100' : 'text-slate-400'}">${catCount[c.key] || 0}</span></button>`;
  }).join('');

  const q = (document.getElementById('pd-search')?.value || '').trim().toLowerCase();
  const rows = all
    .filter(r => {
      if (perbaikanUi.filter === 'semua') return true;
      if (perbaikanUi.filter === 'selesai') return r.status !== 'open';
      return r.status === 'open' && perbaikanCategory(r.reason) === perbaikanUi.filter;
    })
    .filter(r => perbaikanMatches(r, q))
    .sort((a, b) => {
      const ao = a.status === 'open' ? 0 : 1;
      const bo = b.status === 'open' ? 0 : 1;
      return ao - bo || comparePerbaikanPerson(a, b);
    });

  if (!rows.length) {
    list.innerHTML = `<div class="px-6 py-14 text-center text-[13px] text-slate-500">${all.length
      ? 'Tidak ada catatan yang cocok dengan pencarian/filter.'
      : 'Belum ada nasabah dengan nomor bermasalah. Catatan dibuat otomatis saat laporan masuk ke Kirim pesan.'}</div>`;
    return;
  }
  list.innerHTML = rows.map(renderPerbaikanRow).join('');
  if (perbaikanUi.editingId) {
    const input = document.getElementById('pd-new-phone');
    if (input && document.activeElement !== input) input.focus();
  }
}

function perbaikanReasonChip(reason) {
  const cat = perbaikanCategory(reason);
  const cls = cat === 'nowa' ? 'bg-rose-50 text-rose-700 border-rose-200'
    : cat === 'bukanhp' ? 'bg-amber-50 text-amber-800 border-amber-200'
      : cat === 'kosong' ? 'bg-slate-100 text-slate-600 border-slate-200'
        : 'bg-orange-50 text-orange-700 border-orange-200';
  return `<span class="text-[11px] font-semibold border rounded-md px-2 py-0.5 ${cls}">${escapeHtml(perbaikanReasonLabel(reason))}</span>`;
}

function perbaikanProductChip(label) {
  const l = String(label || '');
  if (!l) return '';
  const cls = /fleksi/i.test(l) ? 'bg-violet-50 text-violet-700 border-violet-200'
    : /emas/i.test(l) ? 'bg-amber-50 text-amber-700 border-amber-200'
      : 'bg-sky-50 text-sky-700 border-sky-200';
  const short = /fleksi/i.test(l) ? 'Fleksi' : /emas/i.test(l) ? 'Emas' : /kca/i.test(l) ? 'KCA' : l;
  return `<span class="text-[10.5px] font-semibold border rounded px-1.5 ${cls}">${escapeHtml(short)}</span>`;
}

function renderPerbaikanRow(rec) {
  const id = escapeHtml(rec.id);
  const done = rec.status !== 'open';
  const editing = perbaikanUi.editingId === rec.id;
  const credits = perbaikanCredits(rec);
  const shown = credits.length > 4 ? credits.slice(0, 3) : credits;
  const creditsHtml = shown.map(c => `<div class="flex items-center gap-1.5 flex-wrap"><span class="font-mono text-[11px] text-slate-500">${escapeHtml(c.surat)}</span>${perbaikanProductChip(c.product)}${c.jt ? `<span class="text-[11px] text-slate-500">JT ${escapeHtml(c.jt)}</span>` : ''}</div>`).join('') +
    (credits.length > shown.length ? `<div class="text-[11px] text-slate-500">dan ${credits.length - shown.length} kredit lain</div>` : '');
  let nomor = `<span class="font-mono text-[12.5px] ${done ? 'line-through text-slate-400' : 'text-slate-700'}">${escapeHtml(rec.oldPhone || '—')}</span>`;
  if (done && rec.newPhone) nomor += `<span class="font-mono text-[12.5px] text-pegadaian-700 font-semibold">→ ${escapeHtml(rec.newPhone)}</span>`;

  let action = '';
  if (!editing) {
    if (rec.status === 'open') {
      action = `<button type="button" data-id="${id}" data-onclick="startPerbaikanEdit(this.dataset.id)" class="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 text-[12px] font-semibold text-white bg-pegadaian-700 hover:bg-pegadaian-800 rounded-lg px-3 py-2 sm:py-1.5 whitespace-nowrap cursor-pointer">
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>Catat nomor baru</button>`;
    } else {
      action = `<div class="flex sm:flex-col items-center sm:items-end gap-2">
        <span class="inline-flex items-center gap-1 text-[11.5px] font-semibold text-pegadaian-700 bg-pegadaian-100 rounded-lg px-2.5 py-1.5 whitespace-nowrap">✓ ${rec.status === 'resolved' ? 'Sudah benar di laporan' : 'Sudah diperbarui'}</span>
        ${rec.status === 'updated' ? `<button type="button" data-id="${id}" data-onclick="startPerbaikanEdit(this.dataset.id)" class="text-[11.5px] font-semibold text-slate-500 hover:text-pegadaian-700 underline underline-offset-2 cursor-pointer">Ubah</button>` : ''}
      </div>`;
    }
  }

  let passionLine = '';
  if (rec.status === 'updated' && !editing) {
    passionLine = `<label class="mt-2 inline-flex items-center gap-2 text-[11.5px] ${rec.passion ? 'text-pegadaian-800' : 'text-amber-800'} cursor-pointer">
      <input type="checkbox" data-id="${id}" data-onchange="togglePerbaikanPassion(this.dataset.id, this.checked)" ${rec.passion ? 'checked' : ''} class="w-4 h-4 text-pegadaian-600 rounded border-slate-300 focus:ring-pegadaian-500" />
      ${rec.passion ? 'Sudah diperbarui juga di Passion' : 'Belum diperbarui di Passion — nomor baru dipakai otomatis di laporan berikutnya'}</label>
      ${rec.passionMismatch ? '<div class="mt-1 text-[11.5px] font-semibold text-rose-600">⚠ Belum sesuai di Passion: laporan terbaru masih memuat nomor lama</div>' : ''}`;
  }

  let editForm = '';
  if (editing) {
    editForm = `<div class="mt-3 rounded-xl border border-pegadaian-200 bg-pegadaian-50/60 p-3">
      <label for="pd-new-phone" class="block text-[11.5px] font-semibold text-pegadaian-800 mb-1.5">Nomor HP baru (dari nasabah di loket)</label>
      <div class="flex gap-2">
        <input id="pd-new-phone" type="tel" inputmode="tel" autocomplete="off" value="${escapeHtml(rec.newPhone || '')}" placeholder="08xx-xxxx-xxxx" class="flex-1 min-w-0 bg-white border-2 border-pegadaian-500 rounded-lg px-3 py-2 font-mono text-[13px] text-slate-800 focus:outline-none" />
        <button type="button" data-onclick="cancelPerbaikanEdit()" class="text-[12px] font-semibold text-slate-600 px-2.5 cursor-pointer">Batal</button>
        <button type="button" data-id="${id}" data-onclick="savePerbaikanEdit(this.dataset.id)" class="text-[12px] font-bold text-white bg-pegadaian-700 hover:bg-pegadaian-800 rounded-lg px-3.5 cursor-pointer">Simpan</button>
      </div>
      ${perbaikanUi.error ? `<div class="mt-1.5 text-[11.5px] font-semibold text-rose-600">${escapeHtml(perbaikanUi.error)}</div>` : ''}
      <label class="flex items-center gap-2 mt-2 text-[11.5px] text-slate-600 cursor-pointer">
        <input id="pd-passion" type="checkbox" ${rec.passion ? 'checked' : ''} class="w-4 h-4 text-pegadaian-600 rounded border-slate-300 focus:ring-pegadaian-500" />
        Sudah diperbarui juga di Passion</label>
    </div>`;
  }

  return `<div class="px-4 sm:px-5 py-3.5 border-b border-slate-100 ${done ? 'bg-pegadaian-50/40' : ''}">
    <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
      <div class="min-w-0">
        <div class="flex items-center gap-2 flex-wrap"><span class="font-semibold text-[13.5px] text-slate-800 ${done ? 'line-through decoration-slate-400' : ''}">${escapeHtml(rec.nama)}</span>${credits.length > 1 ? `<span class="text-[10.5px] font-semibold text-slate-600 bg-slate-100 rounded-full px-2 py-0.5">${credits.length} kredit</span>` : ''}</div>
        <div class="flex items-center gap-2 mt-0.5 flex-wrap">${nomor}${perbaikanReasonChip(rec.reason)}</div>
        ${creditsHtml ? `<div class="mt-1.5 space-y-0.5">${creditsHtml}</div>` : ''}
        ${passionLine}
      </div>
      ${action ? `<div class="shrink-0 sm:pt-0.5">${action}</div>` : ''}
    </div>${editForm}</div>`;
}

function startPerbaikanEdit(id) {
  if (!perbaikanStore.records[id]) return;
  perbaikanUi.editingId = id;
  perbaikanUi.error = '';
  renderPerbaikanPanel();
}

function cancelPerbaikanEdit() {
  perbaikanUi.editingId = null;
  perbaikanUi.error = '';
  renderPerbaikanPanel();
}

function savePerbaikanEdit(id) {
  const rec = perbaikanStore.records[id];
  if (!rec) return;
  const raw = document.getElementById('pd-new-phone')?.value || '';
  const passion = !!document.getElementById('pd-passion')?.checked;
  const digits = raw.replace(/\D/g, '');
  const info = digits.length >= 7 ? classifyIndonesianPhone(digits) : null;
  if (!info || info.issue) {
    perbaikanUi.error = !digits ? 'Isi nomor HP baru dulu.' : `Nomor belum benar: ${info ? info.issue : 'terlalu pendek'}.`;
    renderPerbaikanPanel();
    const input = document.getElementById('pd-new-phone');
    if (input) input.value = raw;
    return;
  }
  if (state.noWaMap[info.wa]) {
    perbaikanUi.error = 'Nomor ini sebelumnya ditandai "Tidak ada WA". Pastikan nomornya benar.';
    renderPerbaikanPanel();
    const input = document.getElementById('pd-new-phone');
    if (input) input.value = raw;
    return;
  }
  const now = Date.now();
  rec.newPhone = '0' + info.local;
  rec.newPhoneWa = info.wa;
  rec.status = 'updated';
  if (passion && !rec.passion) rec.passionAt = now;
  rec.passion = passion;
  if (!passion) rec.passionAt = null;
  rec.passionMismatch = false;
  rec.savedOnSource = currentSourceSig();
  rec.updatedAt = now;
  perbaikanUi.editingId = null;
  perbaikanUi.error = '';
  savePerbaikanStore();
  recomputeAndRender();
  renderPerbaikanPanel();
  showToast(`Nomor baru ${rec.newPhone} disimpan untuk ${rec.nama}.`);
}

function togglePerbaikanPassion(id, checked) {
  const rec = perbaikanStore.records[id];
  if (!rec) return;
  rec.passion = !!checked;
  rec.passionAt = checked ? Date.now() : null;
  if (!checked) rec.passionMismatch = false;
  rec.updatedAt = Date.now();
  savePerbaikanStore();
  recomputeAndRender();
  renderPerbaikanPanel();
}

function perbaikanColumn(rec, key, sep) {
  return perbaikanCredits(rec).map(c => c[key] || '-').join(sep);
}

function perbaikanRowsForExport(onlyOpen) {
  return Object.values(perbaikanStore.records)
    .filter(r => !onlyOpen || r.status === 'open')
    .sort(comparePerbaikanPerson);
}

function exportPerbaikanExcel() {
  if (typeof XLSX === 'undefined') {
    showToast('Library Excel belum siap.', 'error');
    return;
  }
  const rows = perbaikanRowsForExport(false);
  if (!rows.length) {
    showToast('Belum ada catatan perbaikan untuk diekspor.', 'info');
    return;
  }
  const statusText = r => r.status === 'open' ? 'Perlu diperbaiki' : r.status === 'resolved' ? 'Sudah benar di laporan' : 'Sudah diperbarui';
  const matrix = [['No', 'Nama Nasabah', 'Nomor Lama', 'Jumlah Kredit', 'No. Surat', 'Produk', 'Jatuh Tempo', 'Masalah', 'Nomor Baru', 'Status', 'Sudah di Passion', 'Dicatat', 'Diperbarui']];
  rows.forEach((r, i) => matrix.push([
    i + 1, r.nama, r.oldPhone || '', perbaikanCredits(r).length, perbaikanColumn(r, 'surat', ', '),
    perbaikanColumn(r, 'product', ', '), perbaikanColumn(r, 'jt', ', '),
    perbaikanReasonLabel(r.reason), r.newPhone || '', statusText(r),
    r.status === 'open' ? '' : (r.passion ? 'Ya' : 'Belum'),
    r.createdAt ? formatDateID(new Date(r.createdAt)) : '', r.status === 'open' ? '' : formatDateID(new Date(r.updatedAt))
  ]));
  const ws = XLSX.utils.aoa_to_sheet(matrix);
  ws['!cols'] = [5, 24, 15, 12, 34, 26, 24, 30, 15, 22, 15, 11, 11].map(wch => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Perbaikan Data');
  XLSX.writeFile(wb, `Perbaikan_Data_Nasabah_${formatDateID(new Date())}.xlsx`);
  showToast('Daftar Perbaikan Data diekspor ke Excel.');
}

function printPerbaikanList() {
  const rows = perbaikanRowsForExport(true);
  if (!rows.length) {
    showToast('Tidak ada nasabah yang perlu diperbaiki untuk dicetak.', 'info');
    return;
  }
  const unit = document.getElementById('input-cabang')?.value.trim() || 'Pegadaian';
  const area = document.getElementById('print-area');
  area.innerHTML = `<h1 style="font-size:16pt;margin:0 0 2px">Daftar Perbaikan Data Nasabah</h1>
    <div style="font-size:10pt;color:#475569;margin-bottom:10px">${escapeHtml(unit)} · dicetak ${formatDateID(new Date())} · ${rows.length} nasabah · Mohon minta nomor HP/WA terbaru saat nasabah datang.</div>
    <table><thead><tr><th style="width:4%">No</th><th style="width:16%">Nama</th><th style="width:12%">Nomor Lama</th><th style="width:15%">No. Surat</th><th style="width:12%">Produk</th><th style="width:9%">Jatuh Tempo</th><th style="width:13%">Masalah</th><th style="width:13%">Nomor HP Baru</th><th style="width:6%">Paraf</th></tr></thead>
    <tbody>${rows.map((r, i) => `<tr><td>${i + 1}</td><td>${escapeHtml(r.nama)}</td><td>${escapeHtml(r.oldPhone || '-')}</td>${['surat', 'product', 'jt'].map(k => `<td>${perbaikanCredits(r).map(c => `<span style="white-space:nowrap">${escapeHtml(String(c[k] || '-').replace(/^Gadai /, ''))}</span>`).join('<br>')}</td>`).join('')}<td>${escapeHtml(perbaikanReasonLabel(r.reason))}</td><td></td><td></td></tr>`).join('')}</tbody></table>
    <div class="print-sign"><span>Petugas: ______________________</span><span>Tanggal input ke Passion: ______________</span></div>`;
  document.body.classList.add('printing-perbaikan');
  const cleanup = () => {
    document.body.classList.remove('printing-perbaikan');
    area.innerHTML = '';
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(() => { if (document.body.classList.contains('printing-perbaikan')) cleanup(); }, 60000);
}

// Tombol Hapus di Keamanan data: tekan pertama meminta konfirmasi, tekan kedua menghapus
function tandaiTombolHapus(id, yakin) {
  const btn = document.getElementById(id);
  btn.querySelector('span').textContent = yakin ? 'Yakin? Hapus' : 'Hapus';
  btn.classList.toggle('yakin', yakin);
}

function resetWipePerbaikanButton() {
  wipePerbaikanPending = false;
  if (wipePerbaikanTimer) clearTimeout(wipePerbaikanTimer);
  tandaiTombolHapus('btn-wipe-perbaikan', false);
}

function wipePerbaikanConfirm() {
  if (!wipePerbaikanPending) {
    wipePerbaikanPending = true;
    tandaiTombolHapus('btn-wipe-perbaikan', true);
    if (wipePerbaikanTimer) clearTimeout(wipePerbaikanTimer);
    wipePerbaikanTimer = setTimeout(resetWipePerbaikanButton, 3500);
    return;
  }
  resetWipePerbaikanButton();
  perbaikanStore.records = {};
  savePerbaikanStore();
  recomputeAndRender();
  renderSecuritySummary();
  showToast('Semua catatan Perbaikan Data telah dihapus.');
}

// ==================== BERI MASUKAN (GOOGLE FORM) ====================
// Aplikasi tidak mengirim data apa pun sendiri: hanya membuka Google Form di tab baru
// dengan rating, jenis masukan, perangkat, dan versi yang sudah terisi.
const FEEDBACK_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSdycHEm_OupS9kJqGHE9iy46DfMBEqQmqVKd73IgSE97YdRJg/viewform';
const FEEDBACK_ENTRY = {
  rating: 'entry.289432326',
  type: 'entry.635148333',
  device: 'entry.778084917',
  version: 'entry.1932155031'
};
const FEEDBACK_RATING_LABELS = ['', 'Tidak membantu', 'Kurang membantu', 'Cukup membantu', 'Membantu', 'Sangat membantu'];
const FEEDBACK_TYPES = ['Ada kendala', 'Usul fitur', 'Tampilan', 'Lainnya'];
const feedbackState = { rating: 0, type: '' };

function detectFeedbackDevice() {
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'HP Android';
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'iPhone';
  return 'Komputer/Laptop';
}

function getAppVersionLabel() {
  const txt = document.getElementById('app-version-text')?.textContent || '';
  const m = txt.match(/(\d+(?:\.\d+)*)/);
  return m ? `v${m[1]}` : '';
}

function renderFeedbackModal() {
  document.querySelectorAll('.feedback-star').forEach((btn, i) => {
    const on = i < feedbackState.rating;
    btn.classList.toggle('text-amber-400', on);
    btn.classList.toggle('text-slate-200', !on);
  });
  const label = document.getElementById('feedback-rating-label');
  if (label) label.textContent = FEEDBACK_RATING_LABELS[feedbackState.rating] || '';
  document.querySelectorAll('.feedback-type').forEach(btn => {
    const on = btn.dataset.type === feedbackState.type;
    btn.classList.toggle('bg-pegadaian-700', on);
    btn.classList.toggle('text-white', on);
    btn.classList.toggle('border-pegadaian-700', on);
    btn.classList.toggle('bg-white', !on);
    btn.classList.toggle('text-slate-600', !on);
    btn.classList.toggle('border-slate-200', !on);
  });
  const ready = feedbackState.rating > 0 && !!feedbackState.type;
  const cont = document.getElementById('btn-feedback-continue');
  if (cont) cont.disabled = !ready;
  const hint = document.getElementById('feedback-hint');
  if (hint) hint.textContent = ready
    ? 'Google Form terbuka di tab baru; jawaban masuk ke rekap admin.'
    : 'Pilih bintang dan jenis masukan dulu.';
}

function openFeedbackModal() {
  feedbackState.rating = 0;
  feedbackState.type = '';
  const dev = document.getElementById('feedback-device');
  if (dev) dev.textContent = detectFeedbackDevice();
  const ver = document.getElementById('feedback-version');
  if (ver) ver.textContent = getAppVersionLabel() || '-';
  renderFeedbackModal();
  document.getElementById('feedback-modal')?.classList.remove('hidden');
}

function closeFeedbackModal() {
  document.getElementById('feedback-modal')?.classList.add('hidden');
}

function setFeedbackRating(n) {
  const v = Number(n);
  feedbackState.rating = (v >= 1 && v <= 5) ? v : 0;
  renderFeedbackModal();
}

function setFeedbackType(t) {
  feedbackState.type = FEEDBACK_TYPES.includes(t) ? t : '';
  renderFeedbackModal();
}

function buildFeedbackUrl() {
  const params = new URLSearchParams({ usp: 'pp_url' });
  params.set(FEEDBACK_ENTRY.rating, String(feedbackState.rating));
  params.set(FEEDBACK_ENTRY.type, feedbackState.type);
  params.set(FEEDBACK_ENTRY.device, detectFeedbackDevice());
  const version = getAppVersionLabel();
  if (version) params.set(FEEDBACK_ENTRY.version, version);
  return `${FEEDBACK_FORM_URL}?${params.toString()}`;
}

function openFeedbackForm() {
  if (!(feedbackState.rating > 0 && feedbackState.type)) return;
  const url = buildFeedbackUrl();
  // Pakai tautan sementara (bukan window.open) agar tab baru tidak diblokir dan
  // halaman aplikasi tetap terbuka; rel=noopener mencegah formulir mengakses aplikasi.
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
  closeFeedbackModal();
  showToast('Formulir masukan dibuka di tab baru. Terima kasih!');
}

// ==================== KEAMANAN DATA DI PERANGKAT ====================
// Pengaturan disimpan di IndexedDB (bagian 'security'), terpisah dari data nasabah.
const SECURITY_DEFAULTS = { autoDeleteDays: 30, cutOffDeleteDays: 7, remindClear: true, lastActiveAt: 0 };
const AUTO_DELETE_CHOICES = [0, 7, 15, 30];
const CUTOFF_DELETE_CHOICES = [0, 1, 3, 7];
let securitySettings = { ...SECURITY_DEFAULTS };
let wipeConfirmPending = false;
let wipeConfirmTimer = null;
let lastClearPromptSig = '';

function saveSecuritySettings() {
  AppStorage.saveSection('security', { ...securitySettings }).catch(err => console.error('Gagal menyimpan pengaturan keamanan:', err));
}

function touchLastActive() {
  securitySettings.lastActiveAt = Date.now();
  saveSecuritySettings();
}

function isAutoDeleteDue(lastActive) {
  const days = Number(securitySettings.autoDeleteDays) || 0;
  if (days <= 0 || !lastActive) return false;
  return (Date.now() - lastActive) > days * 24 * 60 * 60 * 1000;
}

function savedSectionsHaveCustomerData(dataset, converter, main) {
  const hasDataset = !!(dataset && ((dataset.rawRowsJson && dataset.rawRowsJson !== '[]') ||
    (dataset.goneRowsJson && dataset.goneRowsJson !== '[]')));
  const hasConverter = !!(converter && ((converter.rowsJson && converter.rowsJson !== '[]') ||
    (converter.importedRowsJson && converter.importedRowsJson !== '[]')));
  const hasSent = !!(main && main.sentStatusMap && Object.keys(main.sentStatusMap).length);
  return hasDataset || hasConverter || hasSent;
}

// Data contoh "Muat Contoh" (nama diawali NASABAH SIMULASI) tidak dihitung sebagai data nasabah asli
function isSimulationGroup(g) {
  return String((g && g.nama) || '').toUpperCase().startsWith('NASABAH SIMULASI');
}

function currentCustomerDataCounts() {
  const realGroups = state.groupedItems.filter(g => !isSimulationGroup(g));
  return {
    page1: state.converter.rows.length,
    page2: realGroups.length,
    gone: state.goneRows.length,
    demo: state.groupedItems.length - realGroups.length
  };
}

function renderSecuritySummary() {
  const el = document.getElementById('sec-data-summary');
  if (!el) return;
  // Tombol Hapus hanya tampil bila memang ada yang bisa dihapus
  const isi = (id, btn, teks) => {
    document.getElementById(id).textContent = teks || 'Kosong';
    document.getElementById(btn).classList.toggle('hidden', !teks);
  };
  const c = currentCustomerDataCounts();
  const parts = [];
  if (c.page2) parts.push(`${c.page2} nasabah`);
  if (c.page1) parts.push(`${c.page1} surat di Data laporan`);
  if (c.gone) parts.push(`${c.gone} tidak ada lagi di laporan`);
  if (c.demo && !c.page2) parts.push(`${c.demo} nasabah contoh`);
  isi('sec-data-summary', 'btn-wipe-customer-data', parts.join(', '));

  const lewat = countLewatCutOff();
  isi('sec-lewat-summary', 'btn-wipe-lewat', lewat ? `${lewat} surat` : '');
  document.getElementById('sec-baris-lewat').classList.toggle('hidden', !lewat);

  const pd = perbaikanCounts();
  isi('sec-perbaikan-summary', 'btn-wipe-perbaikan', pd.total ? `${pd.total} catatan${pd.open ? `, ${pd.open} perlu diperbaiki` : ''}` : '');

  const nowa = Object.keys(state.noWaMap).length;
  isi('sec-nowa-summary', 'btn-wipe-nowa', nowa ? `${nowa} nomor` : '');
  document.getElementById('sec-baris-nowa').classList.toggle('hidden', !nowa);

  const n = Object.keys(riwayatStore.records).length;
  isi('sec-riwayat-summary', 'btn-wipe-riwayat', n ? `${n} surat` : '');
}

function openSecurityModal() {
  const sel = document.getElementById('sec-auto-delete');
  const chk = document.getElementById('sec-remind-clear');
  const days = Number(securitySettings.autoDeleteDays);
  if (sel) sel.value = String(AUTO_DELETE_CHOICES.includes(days) ? days : SECURITY_DEFAULTS.autoDeleteDays);
  if (chk) chk.checked = !!securitySettings.remindClear;
  const selCut = document.getElementById('sec-cutoff-delete');
  const cutDays = Number(securitySettings.cutOffDeleteDays);
  if (selCut) selCut.value = String(CUTOFF_DELETE_CHOICES.includes(cutDays) ? cutDays : SECURITY_DEFAULTS.cutOffDeleteDays);
  resetWipeLewatButton();
  resetWipeConfirmButton();
  resetWipePerbaikanButton();
  resetWipeRiwayatButton();
  resetWipeNoWaButton();
  renderSecuritySummary();
  document.getElementById('security-modal')?.classList.remove('hidden');
}

function closeSecurityModal() {
  document.getElementById('security-modal')?.classList.add('hidden');
  resetWipeConfirmButton();
}

function updateSecuritySetting(changed) {
  const days = Number(document.getElementById('sec-auto-delete')?.value);
  securitySettings.autoDeleteDays = AUTO_DELETE_CHOICES.includes(days) ? days : SECURITY_DEFAULTS.autoDeleteDays;
  securitySettings.remindClear = !!document.getElementById('sec-remind-clear')?.checked;
  const cutDays = Number(document.getElementById('sec-cutoff-delete')?.value);
  securitySettings.cutOffDeleteDays = CUTOFF_DELETE_CHOICES.includes(cutDays) ? cutDays : SECURITY_DEFAULTS.cutOffDeleteDays;
  saveSecuritySettings();
  if (changed === 'cutoff') {
    hapusLewatDitunda = true;
    showToast(cutDays
      ? `Nasabah dihapus otomatis ${cutDays} hari setelah cut off-nya. Berlaku saat aplikasi dibuka berikutnya.`
      : 'Nasabah yang lewat cut off tidak dihapus otomatis.', 'info');
  } else if (changed === 'remind') {
    showToast(securitySettings.remindClear
      ? 'Pengingat kosongkan data diaktifkan.'
      : 'Pengingat kosongkan data dinonaktifkan.', 'info');
  } else {
    showToast(securitySettings.autoDeleteDays
      ? `Data nasabah akan dihapus otomatis setelah ${securitySettings.autoDeleteDays} hari aplikasi tidak dibuka.`
      : 'Hapus otomatis dinonaktifkan.', 'info');
  }
}

// Hapus semua data nasabah (Halaman 1 & 2). Template, unit, pengaturan, dan daftar "Tidak ada WA" tetap.
function wipeCustomerData() {
  state.rawHeaders = [];
  state.rawRows = [];
  state.sourceLabel = '';
  state.detectedPreset = null;
  state.groupedItems = [];
  state.goneRows = [];
  state.reportMeta = emptyReportMeta();
  state.phoneChoiceMap = {};
  state.batasOverrideMap = {};
  state.sentStatusMap = {};
  state.selectedGroupKey = null;
  clearConverterStagingUI(true);
  recomputeAndRender();
  scheduleSaveWorkspace(['main', 'dataset', 'converter']);
  lastClearPromptSig = '';
  hideClearPrompt();
}

function resetWipeConfirmButton() {
  wipeConfirmPending = false;
  if (wipeConfirmTimer) clearTimeout(wipeConfirmTimer);
  tandaiTombolHapus('btn-wipe-customer-data', false);
}

function wipeCustomerDataConfirm() {
  if (!wipeConfirmPending) {
    wipeConfirmPending = true;
    tandaiTombolHapus('btn-wipe-customer-data', true);
    if (wipeConfirmTimer) clearTimeout(wipeConfirmTimer);
    wipeConfirmTimer = setTimeout(resetWipeConfirmButton, 3500);
    return;
  }
  resetWipeConfirmButton();
  wipeCustomerData();
  renderSecuritySummary();
  showToast('Data nasabah di perangkat ini telah dihapus.');
}

// ---- Hapus nasabah yang sudah lewat cut off ----
// Hanya surat yang cut off-nya sudah lewat; nasabah lain tetap ada. Surat yang sudah lewat cut off tidak muncul lagi
// di laporan Passion, jadi tidak bisa dimuat ulang. Karena itu mengubah pilihan tidak langsung menghapus:
// hapus otomatis baru berjalan saat aplikasi dibuka berikutnya, setelah jadwal terbaru (info.json) terbaca.
let hapusLewatDitunda = false;
let wipeLewatPending = false;
let wipeLewatTimer = null;

// Berapa hari cut off surat ini sudah lewat; 0 bila belum lewat atau tidak diketahui
function hariLewatCutOff(noSbg, nama, tglKredit, tglJatuhTempo) {
  if (String(nama || '').toUpperCase().startsWith('NASABAH SIMULASI')) return 0;
  const { productKey } = parseCreditNumberInfo(noSbg);
  if (!NAMA_PASSION[productKey]) return 0; // produk lain belum tentu memakai cut off tanggal 3 dan 18
  let cutOff = getCutOffDate(tglKredit, productKey, tglJatuhTempo);
  if (!cutOff) return 0;
  // Jadwal khusus yang diisi petugas: ikuti tanggal yang lebih akhir
  const manual = readManualCutOff();
  const jt = parseFlexibleDate(tglJatuhTempo);
  if (manual.date && manual.until && !manual.terbalik && jt && dayDiff(jt, manual.until) <= 0 && dayDiff(manual.date, cutOff) > 0) cutOff = manual.date;
  return Math.max(0, dayDiff(todayMidnightDate(), cutOff));
}

const hariLewatBaris = (r) => hariLewatCutOff(r[1], r[4], r[7], r[8]);
const hariLewatLaporan = (r) => hariLewatCutOff(r.noSbg, r.nama, r.tglKredit, r.tglJatuhTempo);

function countLewatCutOff() {
  const surat = new Set();
  [...state.rawRows, ...state.goneRows].forEach(r => { if (hariLewatBaris(r) > 0) surat.add(String(r[1])); });
  state.converter.rows.forEach(r => { if (hariLewatLaporan(r) > 0) surat.add(String(r.noSbg)); });
  return surat.size;
}

// Hapus surat yang cut off-nya sudah lewat sekurangnya `hari` hari. Mengembalikan jumlah surat yang dihapus.
function hapusLewatCutOff(hari) {
  const surat = new Set();
  const sisa = (rows, lewat, no) => rows.filter(r => {
    if (lewat(r) < hari) return true;
    surat.add(String(no(r)));
    return false;
  });
  const keyLama = state.groupedItems.map(g => g.key);
  const laporan = sisa(state.converter.rows, hariLewatLaporan, r => r.noSbg);
  const adaLaporan = laporan.length !== state.converter.rows.length;
  state.rawRows = sisa(state.rawRows, hariLewatBaris, r => r[1]);
  state.goneRows = sisa(state.goneRows, hariLewatBaris, r => r[1]);
  if (!surat.size) return 0;

  if (!state.rawRows.length && !state.goneRows.length && !laporan.length) {
    wipeCustomerData();
    return surat.size;
  }
  if (adaLaporan) {
    state.converter.rows = laporan;
    renderConverterTable();
  }
  if (!state.rawRows.length) {
    state.sourceLabel = '';
    if (!state.goneRows.length) state.reportMeta = emptyReportMeta();
  }
  const terpakai = new Set([...state.rawRows, ...state.goneRows].map(rowKeyOf));
  Object.keys(state.reportMeta.loaded).forEach(k => { if (!terpakai.has(k)) delete state.reportMeta.loaded[k]; });
  recomputeAndRender();
  // Tanda kirim, pilihan nomor, dan batas akhir milik nasabah yang sudah dihapus ikut dibuang
  const keyBaru = new Set(state.groupedItems.map(g => g.key));
  keyLama.filter(k => !keyBaru.has(k)).forEach(k => {
    delete state.sentStatusMap[k];
    delete state.phoneChoiceMap[k];
    delete state.batasOverrideMap[k];
  });
  scheduleSaveWorkspace(['main', 'dataset', 'converter']);
  return surat.size;
}

// Dipanggil setelah jadwal terbaru terbaca (fetchAppInfo), supaya pengunduran dari pusat ikut diperhitungkan
function hapusLewatOtomatis() {
  const hari = Number(securitySettings.cutOffDeleteDays) || 0;
  if (hari <= 0 || hapusLewatDitunda || tourState.active || !appBootstrapped || !navigator.onLine) return;
  const n = hapusLewatCutOff(hari);
  if (n) showToast(`${n} surat yang sudah lewat cut off dihapus otomatis.`, 'info');
}

function resetWipeLewatButton() {
  wipeLewatPending = false;
  if (wipeLewatTimer) clearTimeout(wipeLewatTimer);
  tandaiTombolHapus('btn-wipe-lewat', false);
}

function wipeLewatConfirm() {
  if (!wipeLewatPending) {
    wipeLewatPending = true;
    tandaiTombolHapus('btn-wipe-lewat', true);
    if (wipeLewatTimer) clearTimeout(wipeLewatTimer);
    wipeLewatTimer = setTimeout(resetWipeLewatButton, 3500);
    return;
  }
  resetWipeLewatButton();
  const n = hapusLewatCutOff(1);
  renderSecuritySummary();
  showToast(`${n} surat yang sudah lewat cut off dihapus.`);
}

// ---- Pengingat setelah semua pesan terkirim ----
function maybeShowClearPrompt() {
  if (!securitySettings.remindClear) return;
  const groups = state.groupedItems.filter(g => !isSimulationGroup(g));
  if (!groups.length) return;
  const sendable = groups.filter(g => g.isValidMobile);
  if (!sendable.length) return;
  const sentCount = sendable.filter(isGroupSent).length;
  if (sentCount < sendable.length) return;

  const sig = `${state.sourceLabel}|${groups.length}|${sendable.length}`;
  if (sig === lastClearPromptSig) return;
  lastClearPromptSig = sig;

  const title = document.getElementById('clear-prompt-title');
  if (title) title.textContent = `Semua pesan terkirim (${sentCount}/${sendable.length}).`;
  const note = document.getElementById('clear-prompt-note');
  const skipped = groups.length - sendable.length;
  if (note) {
    note.textContent = skipped ? `${skipped} nasabah tanpa nomor WA valid tercatat di laporan.` : '';
    note.classList.toggle('hidden', !skipped);
  }
  document.getElementById('clear-prompt')?.classList.remove('hidden');
}

function hideClearPrompt() {
  document.getElementById('clear-prompt')?.classList.add('hidden');
}

function dismissClearPrompt() {
  hideClearPrompt();
}

function exportAndClearCustomerData() {
  if (typeof XLSX === 'undefined') {
    showToast('Library Excel belum siap, data tidak dikosongkan.', 'error');
    return;
  }
  try {
    exportExcelBlast();
  } catch (err) {
    console.error(err);
    showToast('Ekspor laporan gagal, data tidak dikosongkan.', 'error');
    return;
  }
  wipeCustomerData();
  showToast('Laporan diunduh dan data nasabah dikosongkan dari perangkat ini.');
}

// Bila aplikasi dibiarkan terbuka berhari-hari lalu dibuka lagi, terapkan hapus otomatis juga
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !appBootstrapped) return;
  await syncFromOtherTabs(); // aplikasi mungkin baru saja dipakai di tab lain
  const c = currentCustomerDataCounts();
  if (isAutoDeleteDue(securitySettings.lastActiveAt) && c.page1 + c.page2 + c.gone > 0) {
    const days = securitySettings.autoDeleteDays;
    wipeCustomerData();
    showToast(`Data nasabah lama dihapus otomatis karena aplikasi tidak dibuka lebih dari ${days} hari.`, 'info');
  }
  touchLastActive();
});

// ==================== RIWAYAT KIRIM & PENGINGAT 2 (AKAN CUT OFF) ====================
// Laporan Daftar Jatuh Tempo hanya memuat nasabah yang belum membayar saat laporan diunduh.
// Setiap laporan baru dicocokkan dengan riwayat kirim berdasarkan No. Surat:
//   - belum pernah dikirimi                      -> Pengingat 1 (jatuh tempo)
//   - sudah dikirimi, belum mendekati cut off    -> belum perlu dikirimi lagi
//   - sudah dikirimi di hari lain, mulai H-4     -> Pengingat 2 (akan cut off)
//   - tidak ada lagi di laporan terbaru          -> sudah membayar / sudah cut off, tidak dikirimi
// Riwayat disimpan di IndexedDB (bagian 'riwayat'), terpisah dari data nasabah, dan hanya berisi
// No. Surat, tanggal jatuh tempo, waktu kirim, serta tanggal cut off (bila aturannya sudah ada).

// ATURAN TANGGAL CUT OFF (KCA, Fleksi, dan Gadai Tabungan Emas)
//   Kelompok I : tanggal kredit 1 s.d. 15           -> dihitung dari tanggal 15
//   Kelompok II: tanggal kredit 16 s.d. akhir bulan -> dihitung dari tanggal akhir bulan
//   Jatuh tempo kelompok = tanggal acuan + tenor - 1. Karena jatuh tempo nasabah = tanggal kredit + tenor - 1,
//   jatuh tempo kelompok = jatuh tempo nasabah + (tanggal acuan - tanggal kredit), jadi tenor tidak perlu dibaca.
//   Cut off = tanggal 3 atau 18 terdekat setelah jatuh tempo kelompok terlewati.
// Pengunduran jadwal dari pusat dicatat di info.json dan diterapkan sesudahnya oleh geserCutOff().
const CUTOFF_DATES = [3, 18];
let cutOffRule = (tglKredit, productKey, tglJatuhTempo) => {
  if (!tglJatuhTempo || dayDiff(tglJatuhTempo, tglKredit) < 0) return null;
  const y = tglKredit.getFullYear(), m = tglKredit.getMonth();
  const acuan = tglKredit.getDate() <= 15 ? new Date(y, m, 15) : new Date(y, m + 1, 0);
  let d = shiftDate(tglJatuhTempo, dayDiff(acuan, tglKredit) + 1);
  while (!CUTOFF_DATES.includes(d.getDate())) d = shiftDate(d, 1);
  return d;
};

const CUTOFF_REMIND_DAYS = 4;   // Pengingat 2 mulai H-4 sebelum cut off
const CUTOFF_ONLINE_DAYS = 3;   // Batas akhir pembayaran online: H-3 sebelum cut off
const RIWAYAT_KEEP_DAYS = 60;   // Bila tanggal cut off belum diketahui: hapus 60 hari setelah jatuh tempo
// Hari libur nasional & cuti bersama (SKB 3 Menteri). Perbarui setiap tahun.
const HARI_LIBUR = new Set([
  '2026-12-25',
  '2027-01-01', '2027-01-05', '2027-02-05', '2027-02-06', '2027-03-08', '2027-03-09', '2027-03-10',
  '2027-03-11', '2027-03-12', '2027-03-15', '2027-03-25', '2027-03-26', '2027-03-28', '2027-05-01',
  '2027-05-06', '2027-05-17', '2027-05-18', '2027-05-19', '2027-05-20', '2027-06-01', '2027-06-06',
  '2027-08-15', '2027-08-17', '2027-12-24', '2027-12-25', '2027-12-26'
]);

const DEFAULT_TEMPLATE_CUTOFF =
`Selamat {Sapaan} Bapak/Ibu *{Nama}*

Kami dari {Unit} mengingatkan bahwa kredit {Produk} Bapak/Ibu {StatusJT} *{JatuhTempo}*.

{DaftarKredit}

Masih ada kesempatan untuk membayar atau memperpanjang *paling lambat {CutOff}*. {InfoBayar}

{SetelahCutOff}

Mohon segera dibayar atau diperpanjang agar tidak masuk daftar lelang. Bila ada kendala pembayaran, silakan sampaikan kepada kami.

Terima kasih.

*{Unit}*

_Abaikan jika sudah melakukan pembayaran_`;

const riwayatStore = { records: {} };   // No. Surat -> { jt, p1, p2, co }
let riwayatSaveQueued = false;
let wipeRiwayatPending = false;
let wipeRiwayatTimer = null;
let reminderFilter = 'all';             // all | cutoff | first | done | gone
let reminderDayKey = '';
let usedSapaan = '';                    // sapaan yang sedang tertulis di semua pesan

function isoDay(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function todayMidnightDate() {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
}

function shiftDate(d, days) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

function dayDiff(a, b) {
  return Math.round((a.getTime() - b.getTime()) / 86400000);
}

function nowClock() {
  const n = new Date();
  return `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
}

// Outlet libur hanya di hari Minggu, tanggal merah, dan cuti bersama. Sabtu tetap buka.
function isHariLibur(d) {
  return d.getDay() === 0 || HARI_LIBUR.has(isoDay(d));
}

function isCutOffRuleReady() {
  return typeof cutOffRule === 'function';
}

function getCutOffDate(tglKredit, productKey, tglJatuhTempo) {
  if (!isCutOffRuleReady()) return null;
  const d = parseFlexibleDate(tglKredit);
  if (!d) return null;
  try {
    const res = cutOffRule(d, productKey, parseFlexibleDate(tglJatuhTempo));
    return res instanceof Date && !isNaN(res.getTime())
      ? geserCutOff(new Date(res.getFullYear(), res.getMonth(), res.getDate()))
      : null;
  } catch (err) {
    console.error('Aturan cut off gagal dihitung:', err);
    return null;
  }
}

// Hari terakhir membayar di outlet: hari cut off, atau hari buka sebelumnya bila cut off jatuh di hari libur
function lastOpenDay(cutOff) {
  let d = cutOff;
  for (let i = 0; i < 14 && isHariLibur(d); i++) d = shiftDate(d, -1);
  return d;
}

// Hari pertama Pengingat 2 muncul: H-4, maju ke hari kerja sebelumnya bila jatuh di hari libur
function cutOffRemindStart(cutOff) {
  let d = shiftDate(cutOff, -CUTOFF_REMIND_DAYS);
  for (let i = 0; i < 14 && isHariLibur(d); i++) d = shiftDate(d, -1);
  return d;
}

function saveRiwayat() {
  if (riwayatSaveQueued) return;
  riwayatSaveQueued = true;
  queueMicrotask(() => {
    riwayatSaveQueued = false;
    AppStorage.saveSection('riwayat', { records: riwayatStore.records })
      .catch(err => console.error('Gagal menyimpan riwayat kirim:', err));
  });
}

function purgeExpiredRiwayat() {
  const today = todayMidnightDate();
  let removed = 0;
  Object.entries(riwayatStore.records).forEach(([surat, r]) => {
    const co = parseFlexibleDate(r.co);
    const jt = parseFlexibleDate(r.jt);
    const last = [r.p1, r.p2].map(v => parseFlexibleDate(String(v || '').slice(0, 10))).filter(Boolean)
      .sort((a, b) => b - a)[0];
    const expired = co ? dayDiff(today, co) > 0 : (jt || last) ? dayDiff(today, jt || last) > RIWAYAT_KEEP_DAYS : false;
    if (expired) {
      delete riwayatStore.records[surat];
      removed++;
    }
  });
  if (removed) saveRiwayat();
  return removed;
}

// Riwayat satu baris nasabah. Pengingat dianggap terkirim bila semua No. Surat di pesannya sudah tercatat.
// Jatuh tempo ikut dicocokkan: kredit yang diperpanjang (jatuh tempo baru) dianggap siklus baru.
function groupRiwayat(grp) {
  const list = getGroupSuratList(grp);
  if (!list.length) return { p1: '', p2: '' };
  const recs = list.map(sn => riwayatStore.records[sn]).map(r => (r && r.jt === grp.jtFormatted ? r : null));
  const pick = (k) => recs.every(r => r && r[k]) ? recs.map(r => r[k]).sort()[0] : '';
  return { p1: pick('p1'), p2: pick('p2') };
}

function writeGroupRiwayat(grp, type, value) {
  if (!grp || isSimulationGroup(grp)) return;
  getGroupSuratList(grp).forEach(sn => {
    let r = riwayatStore.records[sn];
    if (!r || r.jt !== grp.jtFormatted) r = riwayatStore.records[sn] = { jt: grp.jtFormatted };
    if (value) r[type] = value;
    else delete r[type];
    if (grp.cutOff) r.co = formatDateID(grp.cutOff);
    if (!r.p1 && !r.p2) delete riwayatStore.records[sn];
  });
  saveRiwayat();
}

// Menentukan tahap pengingat satu nasabah: first | cutoff | done
function applyReminderStage(grp) {
  const h = groupRiwayat(grp);
  const mark = state.sentStatusMap[grp.key];
  const today = todayMidnightDate();
  const todayKey = isoDay(today);
  if (mark && !h.p1 && !h.p2 && !isSimulationGroup(grp)) h.p1 = 'lama';
  if (mark && isSimulationGroup(grp)) h.p1 = `${todayKey}T${mark}`;
  grp.riwayat = h;
  grp.cutOffDays = grp.cutOff ? dayDiff(grp.cutOff, today) : null;
  grp.bayarAkhir = grp.cutOff ? lastOpenDay(grp.cutOff) : null;
  const due = Boolean(grp.cutOff) && getGroupSuratList(grp).length > 0 && dayDiff(grp.bayarAkhir, today) >= 0 &&
    dayDiff(today, cutOffRemindStart(grp.cutOff)) >= 0;
  if (h.p2) {
    grp.stage = 'done';
    grp.reminderType = 'p2';
  } else if (h.p1) {
    const sentToday = h.p1.slice(0, 10) === todayKey;
    grp.stage = due && !sentToday ? 'cutoff' : 'done';
    grp.reminderType = grp.stage === 'cutoff' ? 'p2' : 'p1';
  } else {
    // Belum pernah dikirimi tetapi cut off sudah dekat: langsung template cut off,
    // agar pesannya tidak menyebut batas pembayaran online yang sudah lewat
    grp.stage = due ? 'cutoff' : 'first';
    grp.reminderType = grp.stage === 'cutoff' ? 'p2' : 'p1';
  }
  const last = h[grp.reminderType] || '';
  // Terkirim hari ini masih boleh "Kirim Ulang"; terkirim hari lain berarti belum perlu dikirimi lagi
  grp.sentEarlier = grp.stage === 'done' && last !== 'lama' && last.slice(0, 10) !== todayKey;
}

function isGroupSent(grp) {
  return grp.stage === 'done';
}

function formatRiwayatTime(v) {
  if (!v || v === 'lama') return '';
  const d = parseFlexibleDate(v.slice(0, 10));
  if (!d) return '';
  return `${d.getDate()} ${(BULAN_ID[d.getMonth()] || '').slice(0, 3)}, ${v.slice(11, 16).replace(':', '.')}`;
}

function groupSentLabel(grp) {
  const v = (grp.riwayat && grp.riwayat[grp.reminderType]) || '';
  if (!v) return '';
  if (v === 'lama') return state.sentStatusMap[grp.key] || 'Terkirim';
  return grp.sentEarlier ? formatRiwayatTime(v).split(',')[0] : v.slice(11, 16);
}

function markGroupSent(grp) {
  if (!grp) return;
  const clock = nowClock();
  const type = grp.reminderType;
  state.sentStatusMap[grp.key] = clock;
  // Tanda lama tanpa tanggal ikut dicatat sebagai Pengingat 1 agar tidak hilang
  if (type === 'p2' && grp.riwayat && grp.riwayat.p1 === 'lama') writeGroupRiwayat(grp, 'p1', 'lama');
  writeGroupRiwayat(grp, type, `${isoDay(new Date())}T${clock}`);
  applyReminderStage(grp);
}

// Membatalkan tanda kirim yang terakhir (Pengingat 2 lebih dulu, lalu Pengingat 1)
function unmarkGroupSent(grp) {
  if (!grp || !isGroupSent(grp)) return;
  delete state.sentStatusMap[grp.key];
  writeGroupRiwayat(grp, grp.reminderType, '');
  applyReminderStage(grp);
}

// Menyalin tanda ceklis tanpa riwayat (dari versi lama atau file Excel) ke riwayat kirim
function adoptLegacyMarks() {
  state.groupedItems.forEach(g => {
    if (isSimulationGroup(g) || !g.riwayat || g.riwayat.p1 !== 'lama') return;
    if (!groupRiwayat(g).p1) writeGroupRiwayat(g, 'p1', 'lama');
  });
}

// Pembayaran online ditutup H-3, tetapi outlet masih menerima pembayaran sampai hari cut off.
function buildInfoBayar(grp) {
  const outlet = 'outlet Pegadaian Konvensional mana pun';
  const batas = parseFlexibleDate(grp.batasAkhir);
  if (!batas) return `Bisa dilakukan di ${outlet}.`;
  if (dayDiff(todayMidnightDate(), batas) > 0) return `Silakan datang ke ${outlet}, karena pembayaran online sudah ditutup.`;
  return `Pembayaran online masih bisa sampai *${formatDateHariID(batas)}*. Setelah itu, silakan datang ke ${outlet}.`;
}

// Gadai Tabungan Emas tidak dikenai biaya tambahan dan tidak memiliki surat gadai, jadi bagian ini dikosongkan
function buildSetelahCutOff(grp, cabang) {
  if (grp.productKey === 'emas') return '';
  const batas = grp.cutOff ? `*${formatDateLongID(lastOpenDay(grp.cutOff))}*` : 'tanggal tersebut';
  return `Lewat dari ${batas}:\n• Dikenakan biaya tambahan\n• Pelunasan dan perpanjangan hanya bisa di ${cabang}\n• Wajib membawa surat gadai asli dan kartu identitas (KTP) yang masih berlaku`;
}

function formatDateHariID(d) {
  return `${['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'][d.getDay()]}, ${formatDateLongID(d)}`;
}

function formatCutOffText(d) {
  return `${dayDiff(d, todayMidnightDate()) === 0 ? 'hari ini, ' : ''}${formatDateHariID(d)}`;
}

// ---- Tanggal cut off yang diisi petugas ----
// Hanya untuk jadwal khusus dari pusat yang belum ada di info.json. Berlaku untuk semua produk dengan
// jatuh tempo sampai tanggal yang ditentukan, mulai H-4 seperti biasa.
function readManualCutOff() {
  const semua = Boolean(document.getElementById('setting-cutoff-semua')?.checked);
  const date = semua ? parseFlexibleDate(document.getElementById('setting-cutoff-date')?.value || '') : null;
  const until = semua ? parseFlexibleDate(document.getElementById('setting-cutoff-jt')?.value || '') : null;
  const terbalik = Boolean(date && until && dayDiff(until, date) > 0); // jatuh tempo tidak mungkin setelah cut off
  return { date, until, semua, terbalik, active: Boolean(date && until && !terbalik && dayDiff(date, todayMidnightDate()) >= 0) };
}

function handleCutOffDateChange() {
  recomputeAndRender();
  scheduleSaveWorkspace(['main']);
}

function clearManualCutOff() {
  document.getElementById('setting-cutoff-date').value = '';
  document.getElementById('setting-cutoff-jt').value = '';
  document.getElementById('setting-cutoff-semua').checked = false;
  handleCutOffDateChange();
}

// ---- Mencocokkan laporan baru dengan daftar di Halaman 2 ----
function rowKeyOf(row) {
  const surat = String(row[1] ?? '').trim();
  const d = parseFlexibleDate(row[8]);
  return `${surat}|${d ? formatDateID(d) : String(row[8] ?? '').trim()}`;
}

function emptyReportMeta() {
  return { loaded: {}, files: '', time: 0, matched: false };
}

// existing: baris yang sudah ada di Halaman 2; incoming: baris laporan PDF yang baru.
// Baris lama yang tidak ada di laporan baru dikeluarkan bila berasal dari hari sebelumnya, atau bila
// laporan baru jelas versi terbaru dari laporan yang sama (memuat sedikitnya separuh nasabahnya).
// Laporan berbeda yang dimuat di hari yang sama tetap digabung seperti biasa.
// scopes: saringan tiap laporan (produk, tanggal kredit, jatuh tempo). Nasabah di luar saringan memang tidak mungkin
// muncul di laporan itu, jadi tidak dianggap sudah membayar. Tanpa saringan yang terbaca, semua dianggap tercakup.
function mergeReportRows(existing, incoming, scopes = []) {
  const dalam = (v, r) => !r || Boolean(v && v >= r[0] && v <= r[1]);
  const tercakup = (r) => {
    if (!scopes.length || scopes.some(x => !x)) return true;
    const key = parseCreditNumberInfo(r[1]).productKey;
    const kredit = parseFlexibleDate(r[7]);
    const jt = parseFlexibleDate(r[8]);
    return scopes.some(x => x.products.includes(key) && dalam(kredit && isoDay(kredit), x.kredit) && dalam(jt && isoDay(jt), x.jt));
  };
  const lewatCutOff = (r) => {
    const d = getCutOffDate(r[7], parseCreditNumberInfo(r[1]).productKey, r[8]);
    return Boolean(d) && dayDiff(d, todayMidnightDate()) < 0;
  };
  const today = isoDay(new Date());
  const loaded = state.reportMeta.loaded;
  const incomingMap = new Map(incoming.map(r => [rowKeyOf(r), r]));
  const batches = {};
  existing.forEach(r => {
    const b = loaded[rowKeyOf(r)] || '';
    batches[b] = batches[b] || { total: 0, same: 0 };
    batches[b].total++;
    if (incomingMap.has(rowKeyOf(r))) batches[b].same++;
  });
  const isReplaced = (b) => b.slice(0, 10) !== today || batches[b].same * 2 >= batches[b].total;
  const rows = [];
  const gone = [];
  const used = new Set();
  existing.forEach(r => {
    const k = rowKeyOf(r);
    if (incomingMap.has(k)) {
      if (!used.has(k)) rows.push(incomingMap.get(k));
      used.add(k);
    } else if (isReplaced(loaded[k] || '') && (tercakup(r) || lewatCutOff(r))) {
      gone.push(r);
    } else {
      rows.push(r);
    }
  });
  let added = 0;
  incomingMap.forEach((r, k) => {
    if (used.has(k)) return;
    rows.push(r);
    added++;
  });
  return { rows, gone, added, kept: used.size };
}

function stampLoadedRows(incoming) {
  const id = `${isoDay(new Date())}#${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  incoming.forEach(r => { state.reportMeta.loaded[rowKeyOf(r)] = id; });
}

function pruneLoadedStamps() {
  const keep = new Set(state.rawRows.map(rowKeyOf));
  Object.keys(state.reportMeta.loaded).forEach(k => { if (!keep.has(k)) delete state.reportMeta.loaded[k]; });
}

function restoreGoneRows() {
  if (!state.goneRows.length) return;
  const n = state.goneRows.length;
  const have = new Set(state.rawRows.map(rowKeyOf));
  const back = state.goneRows.filter(r => !have.has(rowKeyOf(r)));
  state.rawRows = state.rawRows.concat(back);
  state.rawRows.forEach((r, i) => { r[0] = i + 1; });
  stampLoadedRows(back);
  state.goneRows = [];
  reminderFilter = 'all';
  recomputeAndRender();
  scheduleSaveWorkspace(['main', 'dataset']);
  showToast(`${n} baris dimasukkan lagi ke daftar.`);
}

// Passion menamai laporan dengan waktu unduhnya dalam milidetik sejak 1970,
// misalnya RPT_rptDaftarJatuhTempo_1796952816058.pdf = 11 Desember 2026 pukul 08.33 WIB.
// null bila nama file sudah diubah, sehingga tidak ada peringatan yang keliru.
function reportTimeFromName(name) {
  const m = String(name || '').match(/(?:^|\D)(1\d{12})(?!\d)/);
  if (!m) return null;
  const d = new Date(Number(m[1]));
  return Math.abs(dayDiff(new Date(d.getFullYear(), d.getMonth(), d.getDate()), todayMidnightDate())) <= 400 ? d : null;
}

function formatReportTime(d) {
  return `${formatDateLongID(d)} pukul ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
}

function renderReportDateWarning() {
  const el = document.getElementById('conv-report-date-warning');
  if (!el) return;
  const todayKey = isoDay(new Date());
  const old = state.converter.rows.length
    ? state.converter.fileNames.filter(n => /\.pdf$/i.test(n)).map(reportTimeFromName)
      .filter(d => d && isoDay(d) !== todayKey)
    : [];
  el.classList.toggle('hidden', !old.length);
  if (old.length) {
    el.textContent = `Ini bukan laporan hari ini. Laporan diunduh ${old.map(formatReportTime).join('; ')}. ` +
      'Nasabah yang sudah membayar setelah itu bisa ikut dikirimi pesan. Sebaiknya unduh laporan terbaru.';
  }
}

// ---- Baris angka di Halaman 2: ringkasan sekaligus penyaring daftar ----
// Setiap nasabah masuk tepat satu kelompok: cutoff | first | done | invalid ('gone' di luar daftar)
function listGroupOf(g) {
  return g.isValidMobile ? g.stage : 'invalid';
}

function reminderCounts() {
  const c = { cutoff: 0, first: 0, done: 0, invalid: 0, gone: state.goneRows.length };
  state.groupedItems.forEach(g => { c[listGroupOf(g)]++; });
  return c;
}

function setReminderFilter(val) {
  reminderFilter = reminderFilter === val ? 'all' : val;
  renderReminderCard();
  renderTable();
}

function renderReminderCard() {
  renderNotif();
  const box = document.getElementById('reminder-chips');
  if (!box) return;
  const c = reminderCounts();
  const items = [
    ['first', c.first, 'Perlu dikirim', 'stat-ready'],
    ['done', c.done, 'Sudah diingatkan', 'stat-sent'],
    ['invalid', c.invalid, 'Nomor bermasalah', 'stat-invalid']
  ];
  if (c.cutoff) items.unshift(['cutoff', c.cutoff, 'Akan cut off', 'stat-cutoff']);
  if (c.gone || state.reportMeta.matched) items.splice(items.length - 1, 0, ['gone', c.gone, 'Tidak ada lagi di laporan', 'stat-gone']);
  if (!items.some(x => x[0] === reminderFilter)) reminderFilter = 'all';

  renderSenderTitle(c);
  document.getElementById('reminder-show-all').classList.toggle('hidden', reminderFilter === 'all');

  const focused = box.contains(document.activeElement) ? document.activeElement.dataset.val : '';
  box.classList.toggle('lima', items.length > 4);
  box.style.gridTemplateColumns = `repeat(${items.length}, minmax(0, 1fr))`;
  box.innerHTML = items.map(([key, n, label, id]) => {
    const active = reminderFilter === key;
    const cls = [active ? 'on' : '', !n ? 'nol' : '', key === 'first' ? 'kirim' : '', key === 'invalid' ? 'soal' : '', key === 'cutoff' ? 'tempo' : ''].filter(Boolean).join(' ');
    const text = key === 'gone' ? 'Tidak ada lagi<span class="hidden sm:inline"> di laporan</span>' : escapeHtml(label);
    return `<button type="button" data-val="${key}" data-onclick="setReminderFilter(this.dataset.val)" aria-pressed="${active}" class="${cls}"><b id="${id}">${n}</b><span>${text}</span></button>`;
  }).join('');
  if (focused) box.querySelector(`[data-val="${focused}"]`)?.focus();
  document.getElementById('reminder-gone-bar').classList.toggle('hidden', reminderFilter !== 'gone' || !c.gone);
}

// Judul halaman: langsung menyebut sisa pekerjaan
function renderSenderTitle(c) {
  const todo = c.first + c.cutoff;
  const total = state.groupedItems.length;
  document.getElementById('sender-title').textContent =
    !total ? 'Belum ada nasabah di daftar'
      : todo ? `${todo.toLocaleString('id-ID')} nasabah perlu diingatkan`
        : c.done ? 'Semua nasabah sudah diingatkan' : 'Tidak ada pesan yang bisa dikirim';

  const m = state.reportMeta;
  let info = '';
  if (m.time) {
    const d = new Date(m.time);
    info = `Laporan diunduh ${isoDay(d) === isoDay(new Date()) ? 'hari ini' : formatDateLongID(d)} pukul ${formatReportTime(d).split(' pukul ')[1]}`;
  } else if (total && state.groupedItems.every(isSimulationGroup)) {
    info = 'Data contoh untuk latihan, WhatsApp tidak dibuka';
  } else if (m.files) {
    info = `Laporan ${m.files}`;
  }
  document.getElementById('reminder-sub').textContent = info;
}

// ---- Menu "Pilihan lain" ----
function toggleListMenu() {
  const hidden = document.getElementById('list-menu-panel').classList.toggle('hidden');
  document.getElementById('btn-list-menu').setAttribute('aria-expanded', String(!hidden));
}

function closeListMenu() {
  document.getElementById('list-menu-panel')?.classList.add('hidden');
  document.getElementById('btn-list-menu')?.setAttribute('aria-expanded', 'false');
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('#list-menu')) closeListMenu();
});
document.addEventListener('keydown', (e) => {
  const panel = document.getElementById('list-menu-panel');
  if (e.key !== 'Escape' || !panel || panel.classList.contains('hidden')) return;
  closeListMenu();
  document.getElementById('btn-list-menu').focus();
});

function renderGoneRowsHtml(query) {
  const rows = state.goneRows
    .filter(r => !query || [r[1], r[4], r[6]].some(v => String(v ?? '').toLowerCase().includes(query)))
    .map(r => ({ r, d: parseFlexibleDate(r[8]) }))
    .sort((a, b) => (a.d ? a.d.getTime() : Infinity) - (b.d ? b.d.getTime() : Infinity));
  return { total: rows.length, html: dateStubsHtml(rows, x => x.d, ({ r }) => {
    const rec = riwayatStore.records[String(r[1] ?? '').trim()];
    const last = rec ? formatRiwayatTime(rec.p2 || rec.p1) : '';
    return `<div class="kt-org mati">
      <div class="kt-isi">
        <div class="kt-nama">${escapeHtml(r[4])}</div>
        <div class="kt-ket">${escapeHtml(r[6])}</div>
        <div class="kt-ket">No. Surat ${escapeHtml(r[1])}</div>
        ${last ? `<div class="kt-ket">Pengingat ${rec.p2 ? 2 : 1} terkirim ${escapeHtml(last)}</div>` : ''}
      </div>
      <div class="kt-aksi"><div class="kt-st">Tidak dikirimi</div></div>
    </div>`;
  }) };
}

// Menyusun baris menjadi potongan per tanggal: tanggal besar di kiri, nasabah di kanan
function dateStubsHtml(rows, dateOf, rowHtml, cutoff = false) {
  const runs = [];
  rows.forEach(x => {
    const d = dateOf(x);
    const key = d ? isoDay(d) : '-';
    const last = runs[runs.length - 1];
    if (last && last.key === key) last.rows.push(x);
    else runs.push({ key, d, rows: [x] });
  });
  const today = todayMidnightDate();
  return runs.map(({ d, rows: list }) => {
    const n = d ? dayDiff(new Date(d.getFullYear(), d.getMonth(), d.getDate()), today) : null;
    const when = n === null ? '' : n < 0 ? `lewat ${-n} hari` : n === 0 ? 'hari ini' : n === 1 ? 'besok' : `${n} hari lagi`;
    const month = d ? BULAN_ID[d.getMonth()] || '' : '';
    const year = d && d.getFullYear() !== today.getFullYear() ? ` ${d.getFullYear()}` : '';
    const cls = n === null ? '' : n === 0 ? 'kini' : cutoff ? 'potong' : n < 0 ? 'lewat' : '';
    return `<section class="kt-hari ${cls}">
      <div class="kt-tgl"><div>
        <div class="d">${d ? d.getDate() : '?'}</div>
        <div class="m">${d ? `<span class="hidden sm:inline">${month}</span><span class="sm:hidden">${month.slice(0, 3)}</span>${year}` : 'Tanpa tanggal'}</div>
        <div class="r">${cutoff ? 'cut off ' : ''}${when}</div>
      </div></div>
      <div class="kt-orang">${list.map(rowHtml).join('')}</div>
    </section>`;
  }).join('');
}

// ---- Template Pengingat 2 ----
function toggleCutoffTemplate() {
  const panel = document.getElementById('cutoff-template-panel');
  const open = panel.classList.toggle('hidden') === false;
  document.getElementById('cutoff-template-chevron').textContent = open ? '▲' : '▼';
}

function resetCutoffTemplate() {
  document.getElementById('template-editor-cutoff').value = DEFAULT_TEMPLATE_CUTOFF;
  recomputeAndRender();
  scheduleSaveWorkspace(['main']);
  showToast('Template akan cut off dikembalikan ke bawaan.');
}

// Tanggal cut off (3 dan 18) terdekat mulai hari ini
function nextCutOffDates(count) {
  const out = [];
  // Mulai 31 hari ke belakang, karena jadwal lama bisa diundur ke tanggal yang belum lewat
  const today = todayMidnightDate();
  for (let d = shiftDate(today, -31); out.length < count + 3; d = shiftDate(d, 1)) {
    if (CUTOFF_DATES.includes(d.getDate())) out.push(geserCutOff(d));
  }
  return out.filter(d => dayDiff(d, today) >= 0).sort((a, b) => a - b).slice(0, count);
}

// Jadwal khusus dari pusat berlaku untuk semua produk
function toggleCutOffSemua() {
  const next = !document.getElementById('setting-cutoff-semua').checked;
  clearManualCutOff();
  document.getElementById('setting-cutoff-semua').checked = next;
  handleCutOffDateChange();
}

function toggleCutoffText() {
  const open = document.getElementById('cutoff-text-wrap').classList.toggle('hidden') === false;
  const btn = document.getElementById('btn-cutoff-text');
  btn.textContent = open ? 'Tutup kalimat pesan' : 'Ubah kalimat pesan';
  btn.setAttribute('aria-expanded', String(open));
}

function renderCutoffRuleNote() {
  const m = readManualCutOff();
  const ready = isCutOffRuleReady();
  const el = document.getElementById('cutoff-rule-status');
  const note = document.getElementById('cutoff-rule-note');
  if (!el || !note) return;
  const next = nextCutOffDates(1)[0];
  const asal = appInfo.cutoff.find(x => x.ke === isoDay(next));
  const show = (id, on) => document.getElementById(id).classList.toggle('hidden', !on);
  const lewat = Boolean(m.date && dayDiff(m.date, todayMidnightDate()) < 0);

  el.textContent = ready || m.active ? 'mulai H-4' : 'belum aktif';
  document.getElementById('cutoff-auto-note').textContent = `Dihitung otomatis. Berikutnya ${formatDateHariID(next)}${asal ? `, diundur dari ${formatDateLongID(parseFlexibleDate(asal.dari))}` : ''}.`;
  document.getElementById('btn-cutoff-semua').textContent = m.semua ? 'Kembali ke jadwal biasa' : 'Jadwal diubah pusat?';
  show('cutoff-row-auto', !m.semua);
  show('cutoff-row-manual', m.semua);

  let text = 'Isi kedua tanggal sesuai jadwal dari pusat.';
  if (m.terbalik) {
    text = 'Jatuh tempo tidak boleh setelah tanggal cut off.';
  } else if (lewat) {
    text = `Cut off ${formatDateLongID(m.date)} sudah lewat. Isi tanggal berikutnya.`;
  } else if (m.active) {
    const n = state.groupedItems.filter(g => g.cutOffManual).length;
    const mulai = cutOffRemindStart(m.date);
    const akhir = lastOpenDay(m.date);
    text = `${n} nasabah diingatkan${dayDiff(mulai, todayMidnightDate()) > 0 ? ` mulai ${formatDateHariID(mulai)}` : ''}.` +
      (dayDiff(m.date, akhir) !== 0 ? ` Outlet libur di hari cut off, jadi pesan menulis paling lambat ${formatDateHariID(akhir)}.` : '');
  } else if (m.date) {
    text = 'Isi batas jatuh temponya.';
  }
  note.textContent = text;
}

// ---- Hapus riwayat kirim (Keamanan Data) ----
function resetWipeRiwayatButton() {
  wipeRiwayatPending = false;
  if (wipeRiwayatTimer) clearTimeout(wipeRiwayatTimer);
  tandaiTombolHapus('btn-wipe-riwayat', false);
}

function wipeRiwayatConfirm() {
  if (!wipeRiwayatPending) {
    wipeRiwayatPending = true;
    tandaiTombolHapus('btn-wipe-riwayat', true);
    wipeRiwayatTimer = setTimeout(resetWipeRiwayatButton, 3500);
    return;
  }
  resetWipeRiwayatButton();
  riwayatStore.records = {};
  state.sentStatusMap = {};
  saveRiwayat();
  recomputeAndRender();
  scheduleSaveWorkspace(['main']);
  renderSecuritySummary();
  showToast('Riwayat kirim dihapus. Semua nasabah dianggap belum pernah dikirimi pengingat.');
}

// ---- Hapus tanda "Tidak ada WA" (Keamanan Data) ----
let wipeNoWaPending = false;
let wipeNoWaTimer = null;

function resetWipeNoWaButton() {
  wipeNoWaPending = false;
  if (wipeNoWaTimer) clearTimeout(wipeNoWaTimer);
  tandaiTombolHapus('btn-wipe-nowa', false);
}

function wipeNoWaConfirm() {
  if (!wipeNoWaPending) {
    wipeNoWaPending = true;
    tandaiTombolHapus('btn-wipe-nowa', true);
    wipeNoWaTimer = setTimeout(resetWipeNoWaButton, 3500);
    return;
  }
  resetWipeNoWaButton();
  state.noWaMap = {};
  recomputeAndRender();
  scheduleSaveWorkspace(['nowa']);
  renderSecuritySummary();
  showToast('Tanda "Tidak ada WA" dihapus dari semua nomor.');
}

// Aplikasi dibiarkan terbuka melewati tengah malam: hitung ulang tahap pengingat
function refreshReminderDay() {
  const k = isoDay(new Date());
  if (!appBootstrapped || !reminderDayKey) return;
  if (reminderDayKey === k) {
    // Sapaan pagi/siang/sore mengikuti jam, kecuali petugas sedang mengubah batas bayar di pratinjau
    if (getAutoSapaan() !== usedSapaan && document.activeElement?.id !== 'preview-batas') recomputeAndRender();
    return;
  }
  purgeExpiredRiwayat();
  recomputeAndRender();
  renderReportDateWarning();
  hapusLewatDitunda = false;
  infoFetchedAt = 0;
  fetchAppInfo();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshReminderDay();
});
setInterval(refreshReminderDay, 60 * 1000);

// ==================== PEMBERITAHUAN (LONCENG) ====================
// "Perlu dikerjakan" dihitung di perangkat dari daftar nasabah; tidak ada data yang dikirim keluar.
// "Info" dibaca dari info.json di alamat aplikasi ini, ditulis pengelola aplikasi. Format:
//   { "info":   [{ "id": "cutoff-jan", "judul": "...", "isi": "...", "sampai": "2027-01-20" }],
//     "cutoff": [{ "dari": "2027-01-18", "ke": "2027-01-20" }] }
// Bagian "cutoff" mengganti jadwal di semua perangkat. Berkas ini bisa dibaca umum: jangan memuat info internal.
const INFO_KEY = 'kawal-tempo-info-v1';
const INFO_SEEN_KEY = 'kawal-tempo-info-dibaca-v1';
let appInfo = { info: [], cutoff: [] };
let appVersionInfo = null;
let infoFetchedAt = 0;

function cleanInfo(raw) {
  const tgl = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? parseFlexibleDate(v) : null;
  const teks = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const list = (v) => Array.isArray(v) ? v.slice(0, 10).filter(x => x && typeof x === 'object') : [];
  return {
    info: list(raw && raw.info).map(x => ({ id: teks(x.id, 60) || teks(x.judul, 60), judul: teks(x.judul, 90), isi: teks(x.isi, 240), sampai: tgl(x.sampai) ? x.sampai : '' })).filter(x => x.judul),
    // Pergeseran lebih dari 31 hari dianggap salah tulis dan diabaikan
    cutoff: list(raw && raw.cutoff).filter(x => tgl(x.dari) && tgl(x.ke) && Math.abs(dayDiff(tgl(x.ke), tgl(x.dari))) <= 31).map(x => ({ dari: x.dari, ke: x.ke }))
  };
}

function geserCutOff(d) {
  const hit = d && appInfo.cutoff.find(x => x.dari === isoDay(d));
  return hit ? parseFlexibleDate(hit.ke) : d;
}

function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
}

function writeLocal(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* penyimpanan penuh atau diblokir */ }
}

async function fetchAppInfo() {
  if (Date.now() - infoFetchedAt < 5 * 60 * 1000) return;
  infoFetchedAt = Date.now();
  try {
    const resp = await fetch('./info.json', { cache: 'no-store' });
    if (!resp.ok) return;
    const next = cleanInfo(await resp.json());
    const jadwalBerubah = JSON.stringify(next.cutoff) !== JSON.stringify(appInfo.cutoff);
    appInfo = next;
    writeLocal(INFO_KEY, next);
    if (jadwalBerubah && appBootstrapped) recomputeAndRender();
    if (!resp.headers.get('X-Salinan')) hapusLewatOtomatis(); // hanya bila jadwalnya benar-benar terbaru
    renderNotif();
  } catch (e) { /* offline: pakai info terakhir yang tersimpan */ }
}

function activeInfo() {
  const today = isoDay(new Date());
  return appInfo.info.filter(x => !x.sampai || x.sampai >= today);
}

function formatHariTanggal(d) {
  return formatDateHariID(d).replace(/ \d{4}$/, '');
}

// Semua tenor: KCA 120 hari, Fleksi 15-180 hari, Tabungan Emas 30-120 hari
const TENOR_LIST = [15, 30, 60, 90, 120, 180];

// Rentang tanggal kredit (per tenor) dan jatuh tempo yang cut off-nya jatuh pada tanggal tertentu.
// Dicari lewat aturan cut off yang sama dengan pesan, jadi ikut berubah bila jadwalnya bergeser.
function creditRangesForCutOff(cutOff) {
  const rows = [];
  TENOR_LIST.forEach(tenor => {
    let dari = null, sampai = null;
    for (let n = tenor + 70; n >= tenor - 35; n--) {
      const kredit = shiftDate(cutOff, -n);
      const hasil = getCutOffDate(kredit, 'fleksi', shiftDate(kredit, tenor - 1));
      if (hasil && dayDiff(hasil, cutOff) === 0) { dari = dari || kredit; sampai = kredit; }
    }
    if (dari) rows.push({ tenor, dari, sampai });
  });
  if (!rows.length) return null;
  const jt = rows.flatMap(x => [shiftDate(x.dari, x.tenor - 1), shiftDate(x.sampai, x.tenor - 1)]).sort((a, b) => a - b);
  return { rows, jtDari: jt[0], jtSampai: jt[jt.length - 1] };
}

const NAMA_PASSION = { kca: 'KCA', fleksi: 'Fleksi', emas: 'Tabungan Emas' };
const MUAT_KEY = 'kawal-tempo-muat-v1';
const MUAT_PRODUK = ['kca', 'fleksi', 'emas'];

// Produk yang laporannya belum dimuat hari ini untuk cut off tersebut
function produkBelumDimuat(cutOff, lama) {
  const today = isoDay(new Date());
  const ada = new Set();
  if (!lama) state.rawRows.forEach(r => {
    if ((state.reportMeta.loaded[rowKeyOf(r)] || '').slice(0, 10) !== today) return;
    const key = parseCreditNumberInfo(r[1]).productKey;
    const d = getCutOffDate(r[7], key, r[8]);
    if (d && dayDiff(d, cutOff) === 0) ada.add(key);
  });
  return MUAT_PRODUK.filter(k => !ada.has(k));
}

// Petugas menandai selesai, misalnya karena salah satu produk memang tidak ada nasabahnya. Berlaku hari itu saja.
function muatSelesai(cutOff) {
  return readLocal(MUAT_KEY, '') === `${isoDay(new Date())}|${isoDay(cutOff)}`;
}

function tandaiMuatSelesai() {
  const d = cutOffInWindow(todayMidnightDate());
  if (d) writeLocal(MUAT_KEY, `${isoDay(new Date())}|${isoDay(d)}`);
  renderNotif();
}

// Cut off yang sudah masuk masa pengingat (H-4 sampai hari terakhir membayar di outlet)
function cutOffInWindow(today) {
  return nextCutOffDates(2).find(d => dayDiff(today, cutOffRemindStart(d)) >= 0 && dayDiff(lastOpenDay(d), today) >= 0) || null;
}

// Daftar pekerjaan hari ini. Data contoh tidak dihitung.
function notifTasks() {
  const today = todayMidnightDate();
  const tasks = [];
  const groups = state.groupedItems.filter(g => !isSimulationGroup(g));

  // Menjelang cut off, laporan tiap produk perlu dimuat ulang dengan rentang yang tepat.
  // Passion mengunduh satu produk setiap kali, jadi tiap produk dicek sendiri. Di luar masa itu cukup pengingat biasa.
  const t = state.reportMeta.time;
  const lama = Boolean(t) && isoDay(new Date(t)) < isoDay(today);
  const buka = !isHariLibur(today);
  const cutOffDekat = buka && !readManualCutOff().semua ? cutOffInWindow(today) : null;
  const rentang = cutOffDekat && !muatSelesai(cutOffDekat) ? creditRangesForCutOff(cutOffDekat) : null;
  const sisa = rentang ? produkBelumDimuat(cutOffDekat, lama) : [];
  if (sisa.length) {
    const sudah = MUAT_PRODUK.filter(k => !sisa.includes(k));
    const sebab = sudah.length ? `${sudah.map(k => NAMA_PASSION[k]).join(' dan ')} sudah dimuat, tinggal ${sisa.map(k => NAMA_PASSION[k]).join(' dan ')}.`
      : !groups.length ? 'Laporan belum dimuat.'
      : lama ? `Laporan terakhir ${formatHariTanggal(new Date(t))}. Nasabah yang sudah membayar bisa ikut dikirimi.`
      : 'Laporan hari ini belum memuat nasabahnya.';
    tasks.push({ judul: `Muat ulang laporan untuk cut off ${formatHariTanggal(cutOffDekat)}`, isi: sebab, rentang: { ...rentang, produk: sisa }, go: 'laporan', link: 'Muat laporan', selesai: true });
  } else if (groups.length && lama && buka) {
    tasks.push({ judul: 'Laporan hari ini belum dimuat', isi: `Laporan terakhir ${formatHariTanggal(new Date(t))}. Nasabah yang sudah membayar bisa ikut dikirimi.`, go: 'laporan', link: 'Muat laporan' });
  } else if (groups.length && buka) {
    // Sebagian daftar bisa berasal dari laporan kemarin, karena laporan hari ini hanya memuat produk atau rentang tertentu
    const usang = state.rawRows.filter(r => { const b = state.reportMeta.loaded[rowKeyOf(r)]; return b && b.slice(0, 10) < isoDay(today); });
    if (usang.length) {
      const produk = [...new Set(usang.map(r => parseCreditNumberInfo(r[1]).productKey))].filter(k => NAMA_PASSION[k]).map(k => NAMA_PASSION[k]);
      tasks.push({ judul: `${usang.length} surat masih dari laporan kemarin atau sebelumnya`, isi: `${produk.length ? `${produk.join(', ')}. ` : ''}Nasabah yang sudah membayar bisa ikut dikirimi.`, go: 'laporan', link: 'Muat laporan' });
    }
  }

  const perTanggal = new Map();
  groups.filter(g => g.cutOff && g.isValidMobile && dayDiff(g.bayarAkhir, today) >= 0 && dayDiff(today, cutOffRemindStart(g.cutOff)) >= 0).forEach(g => {
    const k = isoDay(g.cutOff);
    if (!perTanggal.has(k)) perTanggal.set(k, []);
    perTanggal.get(k).push(g);
  });
  [...perTanggal.keys()].sort().forEach(k => {
    const list = perTanggal.get(k);
    const belum = list.filter(g => g.stage === 'cutoff').length;
    if (!belum) return;
    const { cutOff, bayarAkhir } = list[0];
    const akhir = dayDiff(bayarAkhir, today) === 0 ? ' Hari ini kesempatan terakhir membayar di outlet.'
      : dayDiff(cutOff, bayarAkhir) !== 0 ? ` Outlet libur hari itu, jadi paling lambat ${formatHariTanggal(bayarAkhir)}.` : '';
    tasks.push({ kini: true, judul: `${list.length} nasabah cut off ${formatHariTanggal(cutOff)}`, isi: `${belum === list.length ? (belum > 1 ? 'Semuanya belum' : 'Belum') : `${belum} orang belum`} diingatkan.${akhir}`, go: 'cutoff', link: 'Lihat nasabahnya' });
  });

  const besok = shiftDate(today, 1);
  if (!isHariLibur(today) && isHariLibur(besok)) {
    const n = groups.filter(g => g.isValidMobile && g.stage === 'first').length;
    let buka = besok;
    for (let i = 0; i < 20 && isHariLibur(buka); i++) buka = shiftDate(buka, 1);
    if (n) tasks.push({ judul: 'Outlet libur besok', isi: `${n} nasabah belum diingatkan. Outlet buka lagi ${formatHariTanggal(buka)}.`, go: 'first', link: 'Lihat nasabahnya' });
  }

  const pd = perbaikanCounts().notPassion;
  if (pd) tasks.push({ judul: `${pd} nomor baru belum diperbarui di Passion`, isi: '', go: 'passion', link: 'Buka Perbaikan data' });
  return tasks;
}

// Disusun seperti kolom isian "Daftar Kredit Jatuh Tempo" di Passion, supaya tinggal disalin
function rentangHtml(r) {
  return `<dl class="rt">
      <dt>Produk</dt><dd>${r.produk.map(k => NAMA_PASSION[k]).join(', ')}</dd>
      <dt>Pilih berdasarkan</dt><dd>Jatuh tempo</dd>
      <dt>Tanggal</dt><dd>${formatDateID(r.jtDari)} s/d ${formatDateID(r.jtSampai)}</dd>
    </dl>`;
}

function infoIds() {
  return [...activeInfo().map(x => x.id), ...(appVersionInfo ? [`v${appVersionInfo.version}`] : [])];
}

function renderNotif() {
  const badge = document.getElementById('notif-count');
  if (!badge || !appBootstrapped) return;
  const tasks = notifTasks();
  const seen = readLocal(INFO_SEEN_KEY, null);
  if (!seen && appVersionInfo) writeLocal(INFO_SEEN_KEY, [`v${appVersionInfo.version}`]); // pengguna baru: versi ini bukan berita
  const baru = Boolean(seen) && infoIds().some(id => !seen.includes(id));
  badge.textContent = tasks.length ? String(tasks.length) : '';
  badge.classList.toggle('titik', !tasks.length);
  badge.classList.toggle('hidden', !tasks.length && !baru);
  document.getElementById('btn-notif').setAttribute('aria-label',
    `Pemberitahuan${tasks.length ? `, ${tasks.length} perlu dikerjakan` : baru ? ', ada info baru' : ''}`);

  const item = (x) => `<div class="isi${x.kini ? ' kini' : ''}"><strong>${escapeHtml(x.judul)}</strong>${x.isi ? `<p>${escapeHtml(x.isi)}</p>` : ''}${x.rentang ? rentangHtml(x.rentang) : ''}${x.go ? `<button type="button" data-onclick="goNotif('${x.go}')">${escapeHtml(x.link)}</button>` : ''}${x.selesai ? '<button type="button" class="abu" data-onclick="tandaiMuatSelesai()">Tandai selesai</button>' : ''}</div>`;
  const versi = appVersionInfo ? `<div class="isi"><strong>Versi ${escapeHtml(appVersionInfo.version)}</strong><button type="button" id="notif-baru-btn" data-onclick="toggleNotifWhatsNew()" aria-expanded="false">Apa yang baru?</button><ul id="notif-baru" class="hidden">${(appVersionInfo.whatsNew || []).map(t => `<li>${escapeHtml(t)}</li>`).join('')}</ul></div>` : '';
  const info = activeInfo().map(item).join('') + versi;
  document.getElementById('notif-body').innerHTML =
    (tasks.length ? `<h3>Perlu dikerjakan hari ini</h3>${tasks.map(item).join('')}` : '<p class="kosong">Tidak ada yang perlu dikerjakan saat ini.</p>') +
    (info ? `<div class="info"><h3>Info</h3>${info}</div>` : '');
}

function toggleNotifWhatsNew() {
  const open = document.getElementById('notif-baru').classList.toggle('hidden') === false;
  document.getElementById('notif-baru-btn').setAttribute('aria-expanded', String(open));
}

function toggleNotif(show) {
  const panel = document.getElementById('notif-panel');
  const wasOpen = !panel.classList.contains('hidden');
  const open = typeof show === 'boolean' ? show : !wasOpen;
  if (open === wasOpen) return;
  if (open) renderNotif();
  panel.classList.toggle('hidden', !open);
  document.getElementById('notif-tirai').classList.toggle('hidden', !open);
  document.getElementById('btn-notif').setAttribute('aria-expanded', String(open));
  if (open) {
    panel.scrollTop = 0;
    panel.focus({ preventScroll: true });
    writeLocal(INFO_SEEN_KEY, infoIds());
    document.getElementById('notif-count').classList.toggle('hidden', !notifTasks().length);
  } else if (panel.contains(document.activeElement)) {
    document.getElementById('btn-notif').focus({ preventScroll: true });
  }
}

function goNotif(tujuan) {
  toggleNotif(false);
  if (tujuan === 'passion') return openPerbaikanPanel();
  if (tujuan === 'laporan') return switchMainTab('converter');
  switchMainTab('sender');
  reminderFilter = tujuan;
  renderReminderCard();
  renderTable();
  document.getElementById('reminder-chips').scrollIntoView({ block: 'start', behavior: 'smooth' });
}

appInfo = cleanInfo(readLocal(INFO_KEY, {}));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleNotif(false); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') fetchAppInfo(); });
setInterval(fetchAppInfo, 60 * 60 * 1000);

async function initNotif() {
  renderNotif();
  fetchAppInfo();
  if ('serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.ready.catch(() => null);
    const info = reg && reg.active ? await askServiceWorkerInfo(reg.active) : null;
    if (info && info.version) appVersionInfo = info;
    renderNotif();
  }
}

// ==================== PENGHITUNG PESAN & PENGINGAT JEDA ====================
// Membantu petugas mengirim bertahap agar nomor WhatsApp unit tidak dibatasi karena dianggap spam.
// WhatsApp tidak mengumumkan batas pasti, jadi angka di sini hanya saran dan bisa diatur petugas.
// Yang dihitung: setiap kali tombol Kirim WA / Kirim Ulang / Kirim via WhatsApp membuka WhatsApp.
// Data contoh (simulasi) tidak dihitung. Balasan nasabah tidak bisa dibaca aplikasi, jadi tidak dihitung.
// Disimpan di IndexedDB (bagian 'pacing') dan hanya berisi angka hitungan, tanpa data nasabah.
const PACING_DEFAULTS = { enabled: true, every: 20, pauseMin: 10, showDaily: true };
const PACING_EVERY_CHOICES = [10, 15, 20, 25, 30, 40, 50];
const PACING_PAUSE_CHOICES = [5, 10, 15, 20, 30];
const PACING_STATE_DEFAULTS = {
  sessionCount: 0, sessionStartedAt: 0, lastSentAt: 0, dayKey: '', dayCount: 0,
  pauseUntil: 0, pauseStartedAt: 0, pausedCount: 0, pausedSessionMs: 0
};
let pacingSettings = { ...PACING_DEFAULTS };
let pacingState = { ...PACING_STATE_DEFAULTS };
let pacingLoaded = false;
let pacingTimer = null;
let pacingPendingKey = null;
let pacingDoneUnseen = false;
let pacingBaseTitle = '';
let pacingCardSig = '';

function pacingTodayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function pacingClock(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
}

function pacingMmSs(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function pacingDurationText(ms) {
  const m = Math.round(Math.max(0, ms) / 60000);
  if (m < 1) return 'kurang dari 1 menit';
  if (m < 60) return `${m} menit`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} jam ${r} menit` : `${h} jam`;
}

function loadPacing(saved) {
  const s = { ...PACING_DEFAULTS, ...((saved && saved.settings) || {}) };
  pacingSettings = {
    enabled: s.enabled !== false,
    showDaily: s.showDaily !== false,
    every: PACING_EVERY_CHOICES.includes(Number(s.every)) ? Number(s.every) : PACING_DEFAULTS.every,
    pauseMin: PACING_PAUSE_CHOICES.includes(Number(s.pauseMin)) ? Number(s.pauseMin) : PACING_DEFAULTS.pauseMin
  };
  const st = { ...PACING_STATE_DEFAULTS, ...((saved && saved.state) || {}) };
  Object.keys(PACING_STATE_DEFAULTS).forEach(k => {
    st[k] = k === 'dayKey' ? String(st[k] || '') : Math.max(0, Number(st[k]) || 0);
  });
  // Jaga-jaga bila jam perangkat berubah: jeda tidak boleh lebih lama dari pengaturan
  const maxUntil = Date.now() + pacingSettings.pauseMin * 60000;
  if (st.pauseUntil > maxUntil) st.pauseUntil = maxUntil;
  pacingState = st;
  pacingLoaded = true;
}

function savePacing() {
  if (!pacingLoaded) return;
  AppStorage.saveSection('pacing', { settings: { ...pacingSettings }, state: { ...pacingState } })
    .catch(err => console.error('Gagal menyimpan penghitung pesan:', err));
}

function isPacingPaused() {
  return pacingState.pauseUntil > Date.now();
}

// Merapikan hitungan: ganti hari, jeda yang waktunya sudah habis, atau jeda alami
// (tidak ada pesan terkirim selama lama jeda). Mengembalikan true bila jeda baru saja selesai.
function normalizePacingState() {
  if (!pacingLoaded) return false;
  const now = Date.now();
  let changed = false;
  let pauseEnded = false;
  const today = pacingTodayKey();
  if (pacingState.dayKey !== today) {
    pacingState.dayKey = today;
    pacingState.dayCount = 0;
    changed = true;
  }
  if (pacingState.pauseUntil && pacingState.pauseUntil <= now) {
    Object.assign(pacingState, { pauseUntil: 0, pauseStartedAt: 0, sessionCount: 0, sessionStartedAt: 0 });
    changed = true;
    pauseEnded = true;
  } else if (!pacingState.pauseUntil && pacingState.sessionCount && pacingState.lastSentAt &&
    now - pacingState.lastSentAt >= pacingSettings.pauseMin * 60000) {
    pacingState.sessionCount = 0;
    pacingState.sessionStartedAt = 0;
    changed = true;
  }
  if (changed) savePacing();
  return pauseEnded;
}

function pacingQueueLeft() {
  return state.groupedItems.filter(g => g.isValidMobile && !isGroupSent(g) && !isDemoGroup(g)).length;
}

function beginPacingPause(now = Date.now()) {
  pacingState.pausedCount = pacingState.sessionCount;
  pacingState.pausedSessionMs = now - (pacingState.sessionStartedAt || now);
  pacingState.pauseStartedAt = now;
  pacingState.pauseUntil = now + pacingSettings.pauseMin * 60000;
  pacingDoneUnseen = false;
  savePacing();
  startPacingTimer();
  updatePacingTitle();
}

// Dipanggil setiap kali WhatsApp dibuka untuk mengirim pesan (bukan data contoh)
function recordPacingSend() {
  if (!pacingLoaded) return;
  normalizePacingState();
  const now = Date.now();
  if (!pacingState.sessionCount) pacingState.sessionStartedAt = now;
  pacingState.sessionCount += 1;
  pacingState.dayCount += 1;
  pacingState.lastSentAt = now;
  let started = false;
  if (pacingSettings.enabled && !isPacingPaused() && pacingState.sessionCount >= pacingSettings.every) {
    beginPacingPause(now);
    started = true;
  } else {
    savePacing();
  }
  renderPacingCard();
  // Bila semua pesan sudah terkirim tidak perlu jendela jeda; kartu tetap menghitung mundur
  if (started && pacingQueueLeft() > 0) openPacingPauseModal();
}

function startPacingPauseNow() {
  if (isPacingPaused()) { openPacingPauseModal(); return; }
  beginPacingPause();
  renderPacingCard();
  openPacingPauseModal();
}

function endPacingPauseNow() {
  Object.assign(pacingState, { pauseUntil: 0, pauseStartedAt: 0, sessionCount: 0, sessionStartedAt: 0 });
  stopPacingTimer();
  pacingDoneUnseen = false;
  savePacing();
  renderPacingCard();
  updatePacingTitle();
}

function startPacingTimer() {
  if (pacingTimer) return;
  pacingTimer = setInterval(tickPacing, 1000);
}

function stopPacingTimer() {
  if (pacingTimer) clearInterval(pacingTimer);
  pacingTimer = null;
}

function tickPacing() {
  const ended = normalizePacingState();
  if (!isPacingPaused()) stopPacingTimer();
  renderPacingCard();
  if (ended) onPacingPauseFinished();
  else renderPacingPauseModal();
  if (!document.getElementById('pacing-settings-modal')?.classList.contains('hidden')) renderPacingSettings();
  updatePacingTitle();
}

function onPacingPauseFinished() {
  pacingPendingKey = null;
  const modal = document.getElementById('pacing-pause-modal');
  const modalOpen = modal && !modal.classList.contains('hidden');
  renderPacingPauseModal();
  if (document.visibilityState === 'hidden') pacingDoneUnseen = true;
  if (!modalOpen) showToast('Jeda selesai. Silakan lanjut mengirim pesan.', 'info');
  try { if (navigator.vibrate) navigator.vibrate([120, 80, 120]); } catch (e) { /* tidak didukung */ }
}

// Judul tab ikut menghitung mundur, berguna saat petugas sedang di tab WhatsApp Web
function updatePacingTitle() {
  if (!pacingBaseTitle) pacingBaseTitle = document.title;
  let t = pacingBaseTitle;
  if (isPacingPaused()) t = `⏳ Jeda ${pacingMmSs(pacingState.pauseUntil - Date.now())} · ${pacingBaseTitle}`;
  else if (pacingDoneUnseen) t = `✅ Jeda selesai · ${pacingBaseTitle}`;
  if (document.title !== t) document.title = t;
}

function renderPacingCard() {
  const card = document.getElementById('pacing-card');
  if (!card) return;
  normalizePacingState();
  const paused = isPacingPaused();
  document.body.classList.toggle('pacing-paused', paused);
  const { enabled, every, pauseMin, showDaily } = pacingSettings;
  const count = pacingState.sessionCount;
  const remaining = every - count;
  const warnAt = Math.max(2, Math.ceil(every * 0.1));
  let mode = 'ok';
  if (!enabled) mode = 'off';
  else if (paused) mode = 'pause';
  else if (count > 0 && remaining <= warnAt) mode = 'warn';

  const sig = [mode, count, every, pauseMin, showDaily, pacingState.dayCount, pacingState.sessionStartedAt].join('|');
  if (sig !== pacingCardSig) {
    pacingCardSig = sig;
    card.className = `kt-sesi kt-num ${mode}`;
    document.getElementById('pacing-count').textContent = String(count);
    document.getElementById('pacing-of').textContent = enabled ? ` dari ${every} pesan sebelum jeda` : ' pesan terkirim di sesi ini';

    const bar = document.getElementById('pacing-bar');
    bar.classList.toggle('hidden', !enabled);
    bar.classList.toggle('pct', every > 30);
    bar.innerHTML = every <= 30
      ? Array.from({ length: every }, (_, i) => `<i${i < count ? ' class="y"' : ''}></i>`).join('')
      : `<i class="y" style="width:${Math.min(100, Math.round(count / every * 100))}%"></i>`;

    let hint = '';
    if (!enabled) {
      hint = 'Pengingat jeda dimatikan, hitungan tetap berjalan.';
    } else if (paused) {
      hint = '<b>Jeda <span id="pacing-hint-timer">--:--</span></b> lagi, tombol kirim meredup sementara. ' +
        '<button type="button" data-onclick="openPacingPauseModal()" class="kt-link !text-[13px]">Lihat</button>';
    } else if (count > 0 && remaining <= 0) {
      hint = `<b>Sudah ${count} pesan</b>, disarankan jeda ${pauseMin} menit. ` +
        '<button type="button" data-onclick="startPacingPauseNow()" class="kt-link !text-[13px]">Jeda sekarang</button>';
    } else if (mode === 'warn') {
      hint = `<b>${remaining} pesan lagi</b>, lalu disarankan jeda ${pauseMin} menit.`;
    }
    document.getElementById('pacing-hint').innerHTML = hint;

    const daily = document.getElementById('pacing-daily');
    daily.classList.toggle('hidden', !showDaily);
    daily.textContent = `Hari ini ${pacingState.dayCount} terkirim`;
  }
  const timer = document.getElementById('pacing-hint-timer');
  if (timer && paused) timer.textContent = pacingMmSs(pacingState.pauseUntil - Date.now());
}

function renderPacingPauseModal() {
  const modal = document.getElementById('pacing-pause-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  const paused = isPacingPaused();
  document.getElementById('pacing-pause-top').className =
    `relative px-6 pt-6 pb-5 text-center bg-gradient-to-br ${paused ? 'from-amber-100 to-amber-200' : 'from-pegadaian-100 to-pegadaian-200'}`;
  document.getElementById('pacing-pause-emoji').textContent = paused ? '☕' : '✅';
  const title = document.getElementById('pacing-pause-title');
  title.textContent = paused ? 'Waktunya jeda sebentar' : 'Jeda selesai';
  title.className = `text-xl font-bold mt-2 ${paused ? 'text-amber-900' : 'text-pegadaian-800'}`;
  const sub = document.getElementById('pacing-pause-sub');
  sub.className = `text-[13.5px] mt-1 leading-snug ${paused ? 'text-amber-800' : 'text-pegadaian-700'}`;
  sub.innerHTML = paused
    ? `<b>${pacingState.pausedCount} pesan</b> terkirim dalam <b>${pacingDurationText(pacingState.pausedSessionMs)}</b>. Memberi jeda membantu nomor WA unit tidak dianggap spam.`
    : 'Silakan lanjut mengirim. Hitungan sesi dimulai lagi dari 0.';

  const ring = document.getElementById('pacing-ring');
  const timeEl = document.getElementById('pacing-ring-time');
  const labelEl = document.getElementById('pacing-ring-label');
  if (paused) {
    const left = pacingState.pauseUntil - Date.now();
    const total = Math.max(1, pacingState.pauseUntil - pacingState.pauseStartedAt);
    const pct = Math.max(0, Math.min(100, left / total * 100)).toFixed(1);
    ring.style.background = `conic-gradient(#f59e0b 0 ${pct}%, #fde68a ${pct}% 100%)`;
    timeEl.textContent = pacingMmSs(left);
    timeEl.className = 'text-[28px] font-bold text-slate-800 tabular-nums leading-none';
    labelEl.textContent = 'sisa jeda';
  } else {
    ring.style.background = '#22a46d';
    timeEl.textContent = '✓';
    timeEl.className = 'text-[36px] font-bold text-pegadaian-600 leading-none';
    labelEl.textContent = 'selesai';
  }
  document.getElementById('pacing-pause-tip').classList.toggle('hidden', !paused);
  document.getElementById('pacing-stat-session').textContent = String(pacingState.pausedCount);
  document.getElementById('pacing-stat-session-label').textContent = paused ? 'sesi ini' : 'sesi tadi';
  document.getElementById('pacing-stat-day').textContent = String(pacingState.dayCount);
  document.getElementById('pacing-stat-queue').textContent = String(pacingQueueLeft());

  const pending = document.getElementById('pacing-pause-pending');
  const grp = paused && pacingPendingKey ? state.groupedItems.find(g => g.key === pacingPendingKey) : null;
  pending.classList.toggle('hidden', !grp);
  if (grp) pending.innerHTML = `Pesan ke <b>${escapeHtml(grp.nama)}</b> belum dikirim. Pilih <b>Tetap kirim</b> untuk mengirimnya sekarang.`;
  document.getElementById('pacing-btn-skip').classList.toggle('hidden', !paused);
  document.getElementById('pacing-btn-remind').classList.toggle('hidden', !paused);
  document.getElementById('pacing-btn-done').classList.toggle('hidden', paused);
}

function openPacingPauseModal() {
  const modal = document.getElementById('pacing-pause-modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  renderPacingPauseModal();
}

function closePacingPauseModal() {
  document.getElementById('pacing-pause-modal')?.classList.add('hidden');
  pacingPendingKey = null;
}

function pacingRemindLater() {
  closePacingPauseModal();
  if (isPacingPaused()) showToast(`Oke, Anda akan diingatkan saat jeda selesai (pukul ${pacingClock(pacingState.pauseUntil)}).`, 'info');
}

// Buka tautan di tab/aplikasi baru tanpa memberi halaman tujuan akses ke aplikasi ini
function openLinkInNewTab(url) {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function pacingSkipPause() {
  const key = pacingPendingKey;
  closePacingPauseModal();
  endPacingPauseNow();
  refreshReminderDay();
  const grp = key ? state.groupedItems.find(g => g.key === key) : null;
  if (grp && grp.isValidMobile && grp.waUrl) {
    openLinkInNewTab(grp.waUrl);
    markSentOnSendClick(grp.key);
    recordPacingSend();
    showToast(`Jeda dilewati. Pesan ke ${grp.nama} dibuka di WhatsApp.`, 'info');
  } else {
    showToast('Jeda dilewati. Hitungan sesi dimulai lagi dari 0.', 'info');
  }
}

function renderPacingSettings() {
  const { enabled, every, pauseMin, showDaily } = pacingSettings;
  document.getElementById('pacing-set-enabled').checked = enabled;
  document.getElementById('pacing-set-daily').checked = showDaily;
  const everySel = document.getElementById('pacing-set-every');
  const pauseSel = document.getElementById('pacing-set-pause');
  everySel.value = String(every);
  pauseSel.value = String(pauseMin);
  everySel.disabled = !enabled;
  pauseSel.disabled = !enabled;
  document.getElementById('pacing-set-every-row').classList.toggle('opacity-50', !enabled);
  document.getElementById('pacing-set-pause-row').classList.toggle('opacity-50', !enabled);
  const paused = isPacingPaused();
  const count = pacingState.sessionCount;
  let txt = count ? `${count} pesan sejak pukul ${pacingClock(pacingState.sessionStartedAt)}.` : 'Belum ada pesan di sesi ini.';
  if (paused) txt += ` Sedang jeda, ${pacingMmSs(pacingState.pauseUntil - Date.now())} lagi.`;
  document.getElementById('pacing-set-session').textContent = txt;
  document.getElementById('btn-pacing-reset').disabled = !count && !paused;
}

function openPacingSettings() {
  normalizePacingState();
  renderPacingSettings();
  document.getElementById('pacing-settings-modal')?.classList.remove('hidden');
}

function openPacingSettingsFromPause() {
  closePacingPauseModal();
  openPacingSettings();
}

function closePacingSettings() {
  document.getElementById('pacing-settings-modal')?.classList.add('hidden');
}

function updatePacingSetting(changed) {
  const every = Number(document.getElementById('pacing-set-every')?.value);
  const pauseMin = Number(document.getElementById('pacing-set-pause')?.value);
  pacingSettings.enabled = !!document.getElementById('pacing-set-enabled')?.checked;
  pacingSettings.showDaily = !!document.getElementById('pacing-set-daily')?.checked;
  pacingSettings.every = PACING_EVERY_CHOICES.includes(every) ? every : PACING_DEFAULTS.every;
  pacingSettings.pauseMin = PACING_PAUSE_CHOICES.includes(pauseMin) ? pauseMin : PACING_DEFAULTS.pauseMin;

  if (!pacingSettings.enabled && isPacingPaused()) {
    endPacingPauseNow();
  } else if (changed === 'pause' && isPacingPaused()) {
    // Lama jeda yang baru langsung berlaku untuk jeda yang sedang berjalan
    pacingState.pauseUntil = pacingState.pauseStartedAt + pacingSettings.pauseMin * 60000;
  }
  savePacing();
  tickPacing();
  renderPacingSettings();

  const s = pacingSettings;
  const msg = {
    enabled: s.enabled ? `Pengingat jeda aktif: jeda ${s.pauseMin} menit setiap ${s.every} pesan.` : 'Pengingat jeda dinonaktifkan. Hitungan tetap berjalan.',
    every: `Jeda disarankan setiap ${s.every} pesan.`,
    pause: `Lama jeda diatur ${s.pauseMin} menit.`,
    daily: s.showDaily ? 'Penghitung harian ditampilkan.' : 'Penghitung harian disembunyikan.'
  }[changed];
  if (msg) showToast(msg, 'info');
}

function pacingResetSession() {
  endPacingPauseNow();
  renderPacingSettings();
  showToast('Sesi baru dimulai. Hitungan sesi kembali ke 0.', 'info');
}

function initPacing() {
  if (!pacingLoaded) loadPacing(null);
  normalizePacingState();
  renderPacingCard();
  if (isPacingPaused()) startPacingTimer();
  updatePacingTitle();
}

// Saat kembali ke aplikasi (mis. dari WhatsApp), perbarui hitung mundur & hitungan harian
document.addEventListener('visibilitychange', () => {
  if (!appBootstrapped || !pacingLoaded) return;
  if (document.visibilityState === 'visible') {
    pacingDoneUnseen = false;
    tickPacing();
  }
});

window.addEventListener('focus', () => {
  if (pacingDoneUnseen) {
    pacingDoneUnseen = false;
    updatePacingTitle();
  }
});

// ==================== INITIALIZATION ====================
window.addEventListener('DOMContentLoaded', () => {
  initPwaSupport();
  setupEventListeners();
  initializeWorkspaceFromStorage();
});

function restoreMainSection(main) {
  if (main.cabang) document.getElementById('input-cabang').value = main.cabang;
  if (main.activePreset && PRESET_CONFIGS[main.activePreset]) {
    state.activePreset = main.activePreset;
  }
  updatePresetUI(state.activePreset);
  document.getElementById('template-editor').value = upgradeDefaultTemplate(main.template) || PRESET_CONFIGS[state.activePreset].template;
  if (main.templateCutoff) document.getElementById('template-editor-cutoff').value = main.templateCutoff;
  // Pilihan lama khusus Tabungan Emas tidak dipulihkan, karena tanggalnya kini dihitung otomatis
  if (main.cutoffProduk === 'semua') {
    document.getElementById('setting-cutoff-date').value = main.cutoffDate || '';
    document.getElementById('setting-cutoff-jt').value = main.cutoffJt || '';
  }
  document.getElementById('setting-cutoff-semua').checked = main.cutoffProduk === 'semua';

  if (main.sapaanMode) document.getElementById('setting-sapaan').value = main.sapaanMode;
  if (main.batasMode) {
    document.getElementById('setting-batas-mode').value = main.batasMode;
    handleBatasModeChange(true);
  }
  if (main.batasDays !== undefined) document.getElementById('setting-batas-days').value = main.batasDays;
  if (main.batasDate) document.getElementById('setting-batas-date').value = main.batasDate;
  if (main.mergeCredits !== undefined) document.getElementById('setting-merge-credits').checked = main.mergeCredits;
  if (main.sortMode && document.getElementById('sort-jatuh-tempo')) {
    // 'default' dari versi lama kini berarti dikelompokkan dari jatuh tempo paling awal
    document.getElementById('sort-jatuh-tempo').value = main.sortMode === 'default' ? 'jt_asc' : main.sortMode;
  }
  if (main.produkFilter && document.getElementById('filter-produk')) {
    document.getElementById('filter-produk').value = main.produkFilter;
  }

  state.sentStatusMap = main.sentStatusMap || {};
  state.phoneChoiceMap = main.phoneChoiceMap || {};
  state.batasOverrideMap = main.batasOverrideMap || {};
  state.selectedGroupKey = main.selectedGroupKey || null;
  state.sourceLabel = main.sourceLabel || '';
  state.detectedPreset = main.detectedPreset || null;
}

function restoreConverterSection(converter) {
  state.converter.targetType = converter.targetType || 'kca';
  state.converter.fileNames = converter.fileNames || [];
  state.converter.scopes = converter.scopesJson ? JSON.parse(converter.scopesJson) : [];
  state.converter.rows = converter.rowsJson ? JSON.parse(converter.rowsJson) : [];
  state.importedSheetHeaders = converter.importedHeadersJson ? JSON.parse(converter.importedHeadersJson) : [];
  state.importedSheetRows = converter.importedRowsJson ? JSON.parse(converter.importedRowsJson) : [];

  if (converter.activeSourceSubTab) {
    switchSourceInputTab(converter.activeSourceSubTab, true);
  }

  state.importMapping = converter.importMappingJson ? JSON.parse(converter.importMappingJson) : detectColumnMapping(state.importedSheetHeaders);
  if (state.importedSheetHeaders.length > 0) {
    populateColumnMapperDropdowns();
  }

  selectConverterTarget(state.converter.targetType, true);
}

// Mengembalikan true bila ada daftar yang dipulihkan. Daftar "Tidak ada lagi di laporan" ikut dipulihkan walau
// daftar utamanya kosong, supaya tidak tertinggal di perangkat tanpa terlihat.
function restoreDatasetSection(dataset, main) {
  const read = (key, empty) => (dataset && dataset[key] ? JSON.parse(dataset[key]) : empty);
  const headers = read('rawHeadersJson', []);
  const rows = read('rawRowsJson', []);
  const gone = read('goneRowsJson', []);
  if (!rows.length && !gone.length) return false;
  state.rawHeaders = headers;
  state.rawRows = rows;
  state.goneRows = gone;
  state.reportMeta = { ...emptyReportMeta(), ...read('reportMetaJson', {}) };
  const standard = headers.length === 18 && headers[14] === 'Batas Akhir';
  if (!dataset.reportMetaJson && dataset.updatedAt && headers.length === 18) {
    // Data dari versi sebelumnya: anggap dimuat pada hari terakhir disimpan
    const id = `${isoDay(new Date(dataset.updatedAt))}#0`;
    rows.forEach(r => { state.reportMeta.loaded[rowKeyOf(r)] = id; });
  }
  // Susunan standar selalu dibaca dari judul kolomnya, sekaligus memulihkan daftar yang kolomnya pernah tertukar
  if (!standard && main && main.mapping && main.mapping.nama >= 0) state.mapping = main.mapping;
  else autoDetectColumnMapping(headers);
  return true;
}

// Dipanggil saat tab lain menyimpan. Bagian yang sedang diketik di tab ini tidak ditimpa.
function applySavedSections(saved) {
  const use = (key) => saved[key] && !pendingSections.has(key);
  if (use('nowa')) state.noWaMap = saved.nowa.map || {};
  if (use('perbaikan')) perbaikanStore.records = saved.perbaikan.records || {};
  if (use('riwayat')) riwayatStore.records = saved.riwayat.records || {};
  if (use('security')) securitySettings = { ...SECURITY_DEFAULTS, ...saved.security };
  if (use('main')) {
    // Nasabah yang sedang dibuka, urutan, dan saringan adalah tampilan tab ini sendiri
    const view = ['sort-jatuh-tempo', 'filter-produk'].map(id => document.getElementById(id)).map(el => [el, el.value]);
    const selected = state.selectedGroupKey;
    restoreMainSection(saved.main);
    view.forEach(([el, value]) => { el.value = value; });
    state.selectedGroupKey = selected;
  }
  if (use('converter')) restoreConverterSection(saved.converter);
  if (use('dataset') && !restoreDatasetSection(saved.dataset, saved.main)) {
    state.rawHeaders = [];
    state.rawRows = [];
    state.goneRows = [];
    state.reportMeta = emptyReportMeta();
    hideClearPrompt();
  }
  handleBatasModeChange(true);
  recomputeAndRender();
  if (use('pacing')) {
    loadPacing(saved.pacing);
    initPacing();
  }
  if (isPerbaikanPanelOpen() && !perbaikanUi.editingId) renderPerbaikanPanel();
  renderSecuritySummary();
}

async function initializeWorkspaceFromStorage() {
  if (appBootstrapped) return;
  try {
    seenSaveStamp = readSaveStamp();
    // Gangguan sesaat saat membuka penyimpanan: coba sekali lagi sebelum menampilkan data contoh
    const saved = await AppStorage.loadAllSections()
      .catch(() => new Promise(done => setTimeout(done, 400)).then(() => AppStorage.loadAllSections()));
    const main = saved.main || null;
    let dataset = saved.dataset || null;
    let converter = saved.converter || null;
    state.noWaMap = (saved.nowa && saved.nowa.map) || {};
    perbaikanStore.records = (saved.perbaikan && saved.perbaikan.records) || {};
    purgeExpiredPerbaikan();
    if (mergePerbaikanRecords()) savePerbaikanStore();
    riwayatStore.records = (saved.riwayat && saved.riwayat.records) || {};
    purgeExpiredRiwayat();

    // 0. Pengaturan keamanan & hapus otomatis data nasabah yang lama tidak dibuka
    securitySettings = { ...SECURITY_DEFAULTS, ...(saved.security || {}) };
    // Pertama kali memakai versi dengan pilihan ini: beri kesempatan petugas mengubahnya dulu
    hapusLewatDitunda = !saved.security || saved.security.cutOffDeleteDays === undefined;
    loadPacing(saved.pacing);
    const lastActive = securitySettings.lastActiveAt ||
      Math.max(main?.updatedAt || 0, dataset?.updatedAt || 0, converter?.updatedAt || 0);
    let autoDeletedDays = 0;
    if (isAutoDeleteDue(lastActive) && savedSectionsHaveCustomerData(dataset, converter, main)) {
      autoDeletedDays = Number(securitySettings.autoDeleteDays);
      if (main) {
        main.sentStatusMap = {};
        main.phoneChoiceMap = {};
        main.batasOverrideMap = {};
        main.selectedGroupKey = '';
        main.sourceLabel = '';
        main.detectedPreset = '';
      }
      dataset = { hasDataset: false };
      if (converter) {
        converter = { ...converter, fileNames: [], rowsJson: '[]', importedHeadersJson: '[]', importedRowsJson: '[]' };
      }
    }

    // 1. Pulihkan pengaturan & template pesan
    document.getElementById('template-editor-cutoff').value = DEFAULT_TEMPLATE_CUTOFF;
    if (main) {
      restoreMainSection(main);
    } else {
      updatePresetUI('kca');
      document.getElementById('template-editor').value = PRESET_CONFIGS.kca.template;
    }

    // 2. Pulihkan pratinjau Sumber Data Nasabah (Halaman 1) jika masih ada yang belum dipindahkan
    if (converter) {
      restoreConverterSection(converter);
    } else {
      renderConverterTable();
    }

    // 3. Pulihkan daftar aktif Generator & Pengirim WA (Halaman 2) jika ada
    const restoredDataset = restoreDatasetSection(dataset, main);
    if (restoredDataset) recomputeAndRender();

    // Sinkronkan tampilan pengaturan Batas Akhir Halaman 2 (sembunyikan input hari pada mode otomatis)
    handleBatasModeChange(true);
    // Gaya awal tab halaman (sebelum ada perpindahan tab)
    setMainTabStyle(document.getElementById('main-tab-btn-converter'), getActiveMainTab() === 'converter');
    setMainTabStyle(document.getElementById('main-tab-btn-sender'), getActiveMainTab() === 'sender');
    appBootstrapped = true;

    // Jika sesi baru pertama kali (belum ada dataset maupun converter tersimpan), muat contoh simulasi ke Halaman 2
    if (!restoredDataset && (!dataset || dataset.hasDataset === undefined) && state.converter.rows.length === 0) {
      loadDemoData(true);
    } else if (!restoredDataset) {
      recomputeAndRender();
    }

    if (main && main.activeMainTab && (main.activeMainTab === 'converter' || main.activeMainTab === 'sender')) {
      switchMainTab(main.activeMainTab, true);
    }

    renderCutoffRuleNote();
    initNotif();
    maybeAutoStartTour();

    if (autoDeletedDays) {
      scheduleSaveWorkspace(['main', 'dataset', 'converter']);
      showToast(`Data nasabah lama dihapus otomatis karena aplikasi tidak dibuka lebih dari ${autoDeletedDays} hari.`, 'info');
    }
    touchLastActive();
    initPacing();
    syncFromOtherTabs();

    if (main && main.updatedAt) {
      const d = new Date(main.updatedAt);
      const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      updateSaveStatusBadge('saved', timeStr);
    } else {
      updateSaveStatusBadge('saved');
    }
  } catch (e) {
    console.error('Gagal memulihkan sesi tersimpan:', e);
    appBootstrapped = true;
    updatePresetUI('kca');
    document.getElementById('template-editor').value = PRESET_CONFIGS.kca.template;
    renderConverterTable();
    loadDemoData(true);
    initPacing();
  }
}

// ==================== TUR PANDUAN ====================
const TOUR_DONE_KEY = 'pegadaian-wa-tour-done-v1';
const TOUR_STEPS = [
  { title: 'Kenalan dengan Kawal Tempo',
    text: 'Ikuti 8 langkah singkat untuk mengirim pengingat jatuh tempo ke nasabah. Tur ini bisa dibuka lagi kapan saja lewat tombol <b>Panduan</b> di kanan atas.' },
  { target: '#btn-notif', page: 'converter', title: '1. Lihat lonceng dulu',
    text: 'Lonceng mencatat tugas hari ini: nasabah yang akan cut off, serta laporan yang perlu diunduh dari Passion lengkap dengan tanggalnya.' },
  { target: '[data-tour="upload"]', page: 'converter', title: '2. Masukkan laporan',
    text: 'Pilih file PDF <b>Daftar Jatuh Tempo</b> dari Passion, boleh beberapa sekaligus. Muat laporan terbaru sebelum mengirim, supaya nasabah yang sudah membayar tidak ikut dikirimi.' },
  { target: '[data-tour="siap"]', page: 'converter', sample: true, title: '3. Periksa, lalu lanjut',
    text: 'Cocokkan jumlah suratnya. Isinya tampil di bawah, dan bisa dibetulkan dengan mengetuknya. Kalau sudah sesuai, tekan <b>Lanjut kirim pesan</b>.' },
  { target: '[data-tour="unit"]', page: 'sender', title: '4. Isi nama unit',
    text: 'Nama unit muncul di setiap pesan: <i>“Kami dari … mau menginformasikan…”</i>. Cukup diisi sekali, otomatis tersimpan.' },
  { target: '[data-tour="list"]', page: 'sender', title: '5. Kirim dari daftar',
    text: 'Tekan <b>Kirim WA</b>. WhatsApp terbuka dengan pesan sudah terisi, lalu tekan kirim. Nasabah otomatis tercentang. Mulai H-4, yang <b>akan cut off</b> tampil paling atas.' },
  { target: '[data-tour="send"]', page: 'sender', open: 'sheet', title: '6. Baca pesannya dulu',
    text: 'Ketuk nama nasabah untuk membaca pesannya. Kalau nomornya tidak terdaftar di WhatsApp, tekan <b>Nomor tidak ada WA</b> di bawah. Kalimatnya bisa diganti lewat <b>Ubah template pesan</b> (di HP ada di tombol titik tiga).' },
  { target: 'bermasalah', page: 'sender', title: '7. Betulkan nomor yang salah',
    text: 'Nomor yang tidak bisa dikirimi bertanda merah. Saat nasabah datang ke outlet, tekan <b>Perbaiki nomor</b>, catat nomor barunya, lalu kirim pesannya.' },
  { target: '[data-tour="report"]', page: 'sender', title: '8. Pantau dan laporkan',
    text: 'Tekan salah satu angka untuk menyaring daftar. Anda diingatkan jeda setiap beberapa pesan, supaya nomor WA unit tidak dianggap spam. Di akhir hari, tekan <b>Ekspor Excel</b> untuk laporan ke atasan (di HP ada di tombol titik tiga).' },
  { title: 'Selesai, Anda siap mengirim!',
    text: 'Mulai dengan memasukkan laporan jatuh tempo hari ini, atau coba dulu dengan data contoh. Data contoh tidak membuka WhatsApp, jadi aman untuk latihan.', last: true }
];
// Baris contoh yang hanya tampil selama tur bila Data laporan masih kosong; tidak pernah disimpan
const TOUR_SAMPLE_ROWS = [
  { nama: 'NASABAH SIMULASI A', noSbg: '1000126010000001', telp: '081290001001', uangPinjaman: '5000000', taksiran: '6000000', sm: '60000' },
  { nama: 'NASABAH SIMULASI B', noSbg: '1000126120000003', telp: '081390003003', uangPinjaman: '3500000', taksiran: '4000000', sm: '42000' },
  { nama: 'NASABAH SIMULASI C', noSbg: '1000126320000004', telp: '087890004004', uangPinjaman: '4000000', taksiran: '5000000', sm: '48000' }
].map(r => ({ no: '', noSbgSiscadu: '', rubrik: '', alamat: '', tglKredit: '', barangJaminan: '', batasAkhirOverride: '', pakaiHp2: 'Tidak', checklist: '', ...r }));

function setTourSample(on) {
  if (on === tourState.sample) return;
  if (on && state.converter.rows.length) return;
  tourState.sample = on;
  const today = formatDateID(new Date());
  state.converter.rows = on ? TOUR_SAMPLE_ROWS.map(r => ({ ...r, tglJatuhTempo: today })) : [];
  state.converter.fileNames = on ? ['Data contoh'] : [];
  renderConverterTable();
}
const tourState = { active: false, index: 0, startTab: 'converter', sample: false };

function getActiveMainTab() {
  return document.getElementById('main-panel-sender').classList.contains('hidden') ? 'converter' : 'sender';
}

function startTour() {
  toggleNotif(false);
  tourState.active = true;
  tourState.index = 0;
  tourState.startTab = getActiveMainTab();
  document.getElementById('tour-root').classList.remove('tour-hidden');
  document.addEventListener('keydown', handleTourKey);
  window.addEventListener('resize', positionTourStep);
  window.addEventListener('scroll', positionTourStep, { passive: true });
  showTourStep();
}

function endTour(loadDemo = false) {
  tourState.active = false;
  document.getElementById('tour-root').classList.add('tour-hidden');
  setTourSample(false);
  syncFromOtherTabs();
  toggleTemplatePanel(false);
  closePreviewSheet();
  document.removeEventListener('keydown', handleTourKey);
  window.removeEventListener('resize', positionTourStep);
  window.removeEventListener('scroll', positionTourStep);
  try { localStorage.setItem(TOUR_DONE_KEY, '1'); } catch (e) { /* penyimpanan browser tidak tersedia */ }
  if (loadDemo) {
    switchMainTab('converter');
    loadDemoData(false);
    window.scrollTo({ top: 0 });
  } else if (getActiveMainTab() !== tourState.startTab) {
    switchMainTab(tourState.startTab, true);
  }
}

function tourNext() {
  if (tourState.index >= TOUR_STEPS.length - 1) { endTour(); return; }
  tourState.index++;
  showTourStep();
}

function tourPrev() {
  if (tourState.index === 0) return;
  tourState.index--;
  showTourStep();
}

function handleTourKey(e) {
  if (e.key === 'Escape') endTour();
  else if (e.key === 'ArrowRight') tourNext();
  else if (e.key === 'ArrowLeft') tourPrev();
}

// Langkah nomor bermasalah menunjuk nasabahnya langsung; bila tidak ada, menunjuk angka "Nomor bermasalah"
function tourTarget(step) {
  if (!step.target) return null;
  if (step.target !== 'bermasalah') return document.querySelector(step.target);
  const link = document.querySelector('#nasabah-tbody button[data-onclick^="openPerbaikanFor"]');
  return (link && link.closest('.kt-org')) || document.getElementById('stat-invalid')?.parentElement || null;
}

function showTourStep() {
  const step = TOUR_STEPS[tourState.index];
  const total = TOUR_STEPS.length - 2; // tanpa layar pembuka & penutup
  if (step.page && getActiveMainTab() !== step.page) switchMainTab(step.page, true);
  setTourSample(Boolean(step.sample));
  // Langkah 2 menunjuk kotak unggah; bila laporan sudah dimuat, kotaknya memang tidak tampil
  toggleTemplatePanel(step.open === 'template');
  if (step.open === 'sheet') openPreviewSheet(); else closePreviewSheet();

  document.getElementById('tour-progress').textContent = step.target ? `Langkah ${tourState.index} dari ${total}` : 'Panduan';
  document.getElementById('tour-title').textContent = step.title;
  document.getElementById('tour-text').innerHTML = step.text; // teks statis milik aplikasi
  document.getElementById('tour-dots').innerHTML = TOUR_STEPS.map((_, i) =>
    `<span class="h-1.5 rounded-full ${i === tourState.index ? 'w-5 bg-pegadaian-600' : 'w-1.5 bg-slate-200'}"></span>`).join('');
  document.getElementById('tour-btn-prev').style.visibility = tourState.index === 0 ? 'hidden' : 'visible';
  document.getElementById('tour-btn-next').textContent = step.last ? 'Selesai' : (tourState.index === 0 ? 'Mulai tur →' : 'Lanjut →');
  document.getElementById('tour-btn-demo').classList.toggle('hidden', !step.last);

  const el = tourTarget(step);
  if (el && el.offsetParent !== null) {
    const r = el.getBoundingClientRect();
    const tall = r.height > window.innerHeight * 0.55;
    const top = window.scrollY + r.top - (tall ? 90 : (window.innerHeight - r.height) / 2 + 60);
    window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
  }
  requestAnimationFrame(positionTourStep);
  setTimeout(positionTourStep, 260); // setelah lembar pesan di HP selesai bergeser
  document.getElementById('tour-btn-next').focus({ preventScroll: true });
}

function positionTourStep() {
  if (!tourState.active) return;
  const root = document.getElementById('tour-root');
  const spot = document.getElementById('tour-spot');
  const card = document.getElementById('tour-card');
  const step = TOUR_STEPS[tourState.index];
  const el = tourTarget(step);

  if (!el || el.offsetParent === null) {
    root.classList.add('tour-center');
    card.style.left = '';
    card.style.top = '';
    return;
  }
  root.classList.remove('tour-center');

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pad = 8;
  const r = el.getBoundingClientRect();
  const sTop = Math.max(6, r.top - pad);
  const sBottom = Math.min(vh - 6, r.bottom + pad);
  const sLeft = Math.max(6, r.left - pad);
  const sRight = Math.min(vw - 6, r.right + pad);
  Object.assign(spot.style, {
    left: `${sLeft}px`, top: `${sTop}px`,
    width: `${Math.max(0, sRight - sLeft)}px`, height: `${Math.max(0, sBottom - sTop)}px`
  });

  const cw = card.offsetWidth;
  const ch = card.offsetHeight;
  const gap = 14;
  const clampTop = (t) => Math.min(Math.max(12, t), vh - ch - 12);
  let top;
  let left = Math.min(Math.max(12, r.left), vw - cw - 12);
  if (vh - sBottom >= ch + gap + 8) {
    top = sBottom + gap;                                           // di bawah sorotan
  } else if (sTop >= ch + gap + 8) {
    top = sTop - ch - gap;                                         // di atas sorotan
  } else if (sLeft - gap - 12 >= cw) {
    left = sLeft - cw - gap;                                       // di kiri sorotan (bagian sempit & tinggi)
    top = clampTop(sBottom - ch);
  } else if (vw - sRight - gap - 12 >= cw) {
    left = sRight + gap;                                           // di kanan sorotan
    top = clampTop(sBottom - ch);
  } else {
    // Sorotan selebar layar: kartu di bawah, kecuali lembar pesan yang tombolnya ada di bawah
    top = step.open === 'sheet' ? 12 : vh - ch - 12;
    if (vw >= 900) left = vw - cw - 24;
  }
  card.style.left = `${left}px`;
  card.style.top = `${Math.max(12, top)}px`;
}

function maybeAutoStartTour() {
  let done = false;
  try { done = localStorage.getItem(TOUR_DONE_KEY) === '1'; } catch (e) { done = true; }
  if (!done) setTimeout(startTour, 700);
}

function setupEventListeners() {
  document.getElementById('input-cabang').addEventListener('input', () => {
    saveSettingsToStorage();
    recomputeAndRender();
  });

  document.getElementById('template-editor').addEventListener('input', () => {
    saveSettingsToStorage();
    recomputeAndRender();
  });

  document.getElementById('btn-load-demo').addEventListener('click', () => loadDemoData(false));

  // Halaman 1: Excel / CSV File Input & Drag-Drop
  const fileInput = document.getElementById('file-input');
  const dropZone = document.getElementById('drop-zone');

  fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      handleUploadedFile(e.target.files[0]);
    }
  });

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('border-pegadaian-500', 'bg-pegadaian-50');
  });

  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('border-pegadaian-500', 'bg-pegadaian-50');
  });

  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('border-pegadaian-500', 'bg-pegadaian-50');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleUploadedFile(e.dataTransfer.files[0]);
    }
  });

  // Laporan berikutnya juga bisa diseret ke kotak "Ada laporan lain hari ini?"
  const tambahZone = document.getElementById('conv-tambah');
  tambahZone.addEventListener('dragover', (e) => e.preventDefault());
  tambahZone.addEventListener('drop', (e) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files || []);
    if (!files.length) return;
    if (files.some(f => /\.pdf$/i.test(f.name))) handleConverterPdfUpload(files);
    else handleUploadedFile(files[0]);
  });

  // Halaman 1: PDF Input & Drag-Drop (Mendukung Multiple PDF)
  const pdfInput = document.getElementById('pdf-file-input');
  const pdfDropZone = document.getElementById('pdf-drop-zone');

  pdfInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length > 0) {
      handleConverterPdfUpload(e.target.files);
    }
  });

  pdfDropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    pdfDropZone.classList.add('border-pegadaian-500', 'bg-pegadaian-50');
  });

  pdfDropZone.addEventListener('dragleave', () => {
    pdfDropZone.classList.remove('border-pegadaian-500', 'bg-pegadaian-50');
  });

  pdfDropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    pdfDropZone.classList.remove('border-pegadaian-500', 'bg-pegadaian-50');
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleConverterPdfUpload(e.dataTransfer.files);
    }
  });

  // Import Template JSON
  document.getElementById('import-template-input').addEventListener('change', handleImportTemplateJSON);
}

// ==================== MAIN & SUB TAB SWITCHERS ====================
// Tab aktif menyatu dengan latar halaman di bawah kepala halaman
function setMainTabStyle(btn, active) {
  if (!btn) return;
  btn.classList.toggle('on', active);
  btn.setAttribute('aria-current', active ? 'page' : 'false');
}

function switchMainTab(tabName, skipSave = false) {
  state.activeMainTab = tabName;
  const btnConv = document.getElementById('main-tab-btn-converter');
  const btnSend = document.getElementById('main-tab-btn-sender');
  const panelConv = document.getElementById('main-panel-converter');
  const panelSend = document.getElementById('main-panel-sender');

  closePreviewSheet();
  setMainTabStyle(btnConv, tabName === 'converter');
  setMainTabStyle(btnSend, tabName === 'sender');
  if (tabName === 'converter') {
    panelConv.classList.remove('hidden');
    panelSend.classList.add('hidden');
  } else {
    panelSend.classList.remove('hidden');
    panelConv.classList.add('hidden');
    renderTable();
    renderPreview();
  }
  if (!skipSave) scheduleSaveWorkspace(['main']);
}

function switchSourceInputTab(tabName, skipSave = false) {
  // Pilihan lama yang sudah tidak ada (mis. "Tempel Data") kembali ke PDF
  if (!document.getElementById(`source-panel-${tabName}`)) tabName = 'pdf';
  state.activeSourceSubTab = tabName;
  ['pdf', 'excel'].forEach(t => {
    const panel = document.getElementById(`source-panel-${t}`);
    const btn = document.getElementById(`source-tab-btn-${t}`);
    if (!panel || !btn) return;
    panel.classList.toggle('hidden', t !== tabName);
    btn.classList.toggle('on', t === tabName);
    btn.setAttribute('aria-pressed', String(t === tabName));
  });
  if (!skipSave) scheduleSaveWorkspace(['converter']);
}

// Pesan di bawah kotak unggah: sedang membaca, atau penjelasan bila file tidak bisa dipakai
function setConverterStatus(text) {
  const el = document.getElementById('conv-file-status');
  if (!el) return;
  el.textContent = text || '';
  el.classList.toggle('hidden', !text);
}

function toggleColumnMapper() {
  const panel = document.getElementById('column-mapper-panel');
  const chev = document.getElementById('mapper-chevron');
  if (panel.classList.contains('hidden')) {
    panel.classList.remove('hidden');
    chev.textContent = '▲';
  } else {
    panel.classList.add('hidden');
    chev.textContent = '▼';
  }
}

function handleBatasModeChange(skipSave = false) {
  const mode = document.getElementById('setting-batas-mode').value;
  const daysInput = document.getElementById('setting-batas-days');
  const dateInput = document.getElementById('setting-batas-date');
  if (mode === 'fixed_date') {
    daysInput.classList.add('hidden');
    dateInput.classList.remove('hidden');
    if (!dateInput.value) {
      dateInput.value = isoDay(shiftDate(todayMidnightDate(), 3));
    }
  } else {
    // Mode otomatis: H-3 cut off (tanpa tanggal kredit: KCA +3, Fleksi +15 hari), jadi input hari hanya tampil untuk "Semua +N Hari"
    daysInput.classList.toggle('hidden', mode !== 'plus_days');
    dateInput.classList.add('hidden');
  }
  const autoHint = document.getElementById('setting-batas-auto-hint');
  if (autoHint) autoHint.classList.toggle('hidden', mode !== 'from_file');
  if (!skipSave) {
    recomputeAndRender();
    scheduleSaveWorkspace(['main']);
  }
}

// ==================== HALAMAN 1: SUMBER DATA NASABAH & PDF CONVERTER ====================
// ==================== DETEKSI JENIS PRODUK (dari kode produk No. Surat) ====================
const CONVERTER_PRODUCT_KEYS = ['kca', 'fleksi', 'emas'];

function getRowProductKey(row) {
  const info = parseCreditNumberInfo(row && row.noSbg);
  return info.productKey !== 'unknown' ? info.productKey : state.converter.targetType;
}

function countConverterProducts(rows) {
  const counts = { kca: 0, fleksi: 0, emas: 0, unknown: 0 };
  rows.forEach(r => {
    const key = parseCreditNumberInfo(r && r.noSbg).productKey;
    if (counts[key] !== undefined) counts[key]++;
    else counts.unknown++;
  });
  return counts;
}

// Urutan prioritas: mayoritas kode produk di No. Surat → kata kunci nama file → rubrik/barang jaminan → KCA
function detectConverterProduct(rows, sourceNames = []) {
  const counts = countConverterProducts(rows);
  const known = CONVERTER_PRODUCT_KEYS.filter(k => counts[k] > 0);
  if (known.length > 0) {
    return known.reduce((best, k) => (counts[k] > counts[best] ? k : best), known[0]);
  }

  const names = sourceNames.join(' ').toLowerCase();
  if (names.includes('flexy') || names.includes('fleksi')) return 'fleksi';
  if (names.includes('emas') || names.includes('gte')) return 'emas';
  if (names.includes('kca')) return 'kca';

  const emasLike = rows.filter(r =>
    String(r.rubrik || '').trim().toUpperCase() === 'GTE' ||
    String(r.barangJaminan || '').toUpperCase().includes('TABUNGAN EMAS')
  ).length;
  if (rows.length > 0 && emasLike > rows.length / 2) return 'emas';
  return 'kca';
}

function applyConverterProductDetection(sourceNames = []) {
  const detected = detectConverterProduct(state.converter.rows, sourceNames);
  selectConverterTarget(detected, true);
  return detected;
}

// Kolom Batas Akhir ditampilkan jika ada minimal satu baris produk yang punya batas akhir
function converterHasBatas() {
  const rows = state.converter.rows;
  if (rows.length === 0) return true;
  return rows.some(r => PRESET_CONFIGS[getRowProductKey(r)]?.hasBatasAkhir);
}

function isConverterMixed() {
  const counts = countConverterProducts(state.converter.rows);
  return CONVERTER_PRODUCT_KEYS.filter(k => counts[k] > 0).length > 1;
}

// Kartu ringkasan: jumlah surat per produk, uang pinjaman, dan asal datanya
function renderConverterProductDetected() {
  renderReportDateWarning();
  const rows = state.converter.rows;
  document.getElementById('conv-upload').classList.toggle('hidden', rows.length > 0);
  document.getElementById('conv-ready').classList.toggle('hidden', rows.length === 0);
  if (!rows.length) return;

  const counts = countConverterProducts(rows);
  const sumUp = rows.reduce((t, r) => t + parseRupiahNumber(r.uangPinjaman), 0);
  const items = CONVERTER_PRODUCT_KEYS.filter(k => counts[k] > 0).map(k => [counts[k], productShortLabel(k)]);
  if (counts.unknown) items.push([counts.unknown, `Tanpa kode, dianggap ${productShortLabel(state.converter.targetType) || 'KCA'}`]);
  items.push([formatRupiah(sumUp), 'Uang pinjaman']);
  document.getElementById('conv-product-detected').innerHTML =
    items.map(([n, label]) => `<div><b>${escapeHtml(n)}</b>${escapeHtml(label)}</div>`).join('');

  const names = state.converter.fileNames;
  const isReport = isConverterFromReport();
  let note = !names.length ? 'Diisi sendiri di perangkat ini.'
    : rows.every(isSimulationGroup) ? 'Data contoh untuk latihan, WhatsApp tidak dibuka.' : `Dari ${names.join(', ')}.`;
  if (isReport) {
    const times = names.map(reportTimeFromName).filter(Boolean);
    const today = isoDay(new Date());
    const latest = times.length === names.length ? new Date(Math.max(...times.map(d => d.getTime()))) : null;
    note = !latest ? `Dari ${names.length > 1 ? `${names.length} laporan: ` : ''}${names.join(', ')}.`
      : `Dari ${names.length} laporan yang diunduh ${isoDay(latest) === today ? `hari ini pukul ${formatReportTime(latest).split(' pukul ')[1]}` : formatReportTime(latest)}.`;
  }
  document.getElementById('conv-source-note').textContent = note;
  document.getElementById('conv-tambah-text').textContent = isReport ? 'Ada laporan lain hari ini?' : 'Ingin memakai file lain?';
  document.getElementById('btn-tambah-file').textContent = isReport ? 'Tambah file' : 'Ganti file';
}

function productShortLabel(key) {
  return PRESET_CONFIGS[key] ? PRESET_CONFIGS[key].label.replace(/^Gadai\s+/i, '') : '';
}

// true bila seluruh isi halaman ini berasal dari laporan PDF
function isConverterFromReport() {
  const names = state.converter.fileNames;
  return names.length > 0 && names.every(n => /\.pdf$/i.test(n));
}

// "Tambah file" untuk laporan PDF berikutnya; "Ganti file" untuk Excel, CSV, dan data contoh
function addReportFile() {
  if (isConverterFromReport()) document.getElementById('pdf-file-input').click();
  else clearConverterData();
}

let converterAllCols = false;
let converterOpenRow = -1; // baris yang sedang dibuka di HP

function toggleConverterColumns() {
  converterAllCols = !converterAllCols;
  renderConverterTable();
}

function toggleConverterCard(idx) {
  converterOpenRow = converterOpenRow === idx ? -1 : idx;
  renderConverterTable();
}

function computeConverterRowBatasAkhir(row) {
  const productCfg = PRESET_CONFIGS[getRowProductKey(row)] || PRESET_CONFIGS.kca;
  if (!productCfg.hasBatasAkhir) return '';
  // Otomatis: H-3 sebelum cut off. Tanpa tanggal kredit: KCA dan Tabungan Emas +3 hari, Fleksi +15 hari, kecuali diubah manual per baris / ada di file.
  // Pilihan mode batas akhir (Semua +N hari / Tgl tetap) diatur di Halaman 2.
  const cutOff = getCutOffDate(row.tglKredit, getRowProductKey(row), row.tglJatuhTempo);
  if (cutOff && !row.batasAkhirOverride) return formatDateID(shiftDate(cutOff, -CUTOFF_ONLINE_DAYS));
  return row.batasAkhirOverride || addDaysToDateStr(row.tglJatuhTempo, productCfg.defaultBatasDays);
}

// Jenis produk utama (mayoritas) hasil deteksi otomatis; dipakai untuk template awal Halaman 2 & nama file ekspor
function selectConverterTarget(targetKey, skipSave = false) {
  state.converter.targetType = PRESET_CONFIGS[targetKey] ? targetKey : 'kca';
  recalculateConverterRows(skipSave);
}

function recalculateConverterRows(skipSave = false) {
  renderConverterTable();
  if (!skipSave) {
    scheduleSaveWorkspace(['converter']);
  }
}

async function handleConverterPdfUpload(fileList) {
  const files = Array.from(fileList).filter(f => f.name.toLowerCase().endsWith('.pdf'));
  if (files.length === 0) {
    showToast('Harap pilih file berformat .pdf', 'warning');
    return;
  }

  setConverterStatus(files.length > 1 ? `Membaca ${files.length} laporan...` : 'Membaca laporan...');

  try {
    let combinedRows = [];
    const loadedNames = [];
    const scopes = [];

    for (const file of files) {
      const rows = await parsePegadaianDatabasePdf(file);
      const products = [...new Set(rows.map(r => parseCreditNumberInfo(r.noSbg).productKey))].filter(k => k !== 'unknown');
      if (rows.length) scopes.push(rows.scope && products.length ? { products, ...rows.scope } : null);
      combinedRows = combinedRows.concat(rows);
      loadedNames.push(file.name);
    }

    if (combinedRows.length === 0) {
      setConverterStatus(`Tidak ada data nasabah di ${loadedNames.join(', ')}. Pastikan file ini laporan Daftar Jatuh Tempo dari Passion.`);
      showToast('Tidak ada data nasabah di file tersebut.', 'warning');
      return;
    }

    // "Tambah file": laporan lain di hari yang sama digabung, surat yang sama tidak dihitung dua kali
    const adding = state.converter.rows.length > 0 && isConverterFromReport();
    const keyOf = (r) => `${String(r.noSbg || '').trim()}|${r.tglJatuhTempo}`;
    const have = new Set(adding ? state.converter.rows.filter(r => r.noSbg).map(keyOf) : []);
    const fresh = adding ? combinedRows.filter(r => !have.has(keyOf(r))) : combinedRows;
    const rows = adding ? state.converter.rows.concat(fresh) : fresh;
    rows.forEach((r, idx) => { r.no = String(idx + 1); });

    state.importedSheetHeaders = [];
    state.importedSheetRows = [];
    state.converter.fileNames = adding ? [...new Set([...state.converter.fileNames, ...loadedNames])] : loadedNames;
    state.converter.scopes = adding ? [...(state.converter.scopes || [null]), ...scopes] : scopes;
    state.converter.rows = rows;
    converterOpenRow = -1;

    // Deteksi otomatis jenis produk dari kode produk pada No. Surat (cadangan: nama file PDF)
    applyConverterProductDetection(state.converter.fileNames);
    setConverterStatus('');
    renderConverterTable();
    scheduleSaveWorkspace(['converter']);
    const same = combinedRows.length - fresh.length;
    showToast(adding
      ? `${fresh.length} surat ditambahkan${same ? `, ${same} sudah ada` : ''}.`
      : `${rows.length} surat terbaca dari laporan.`, 'success');
  } catch (err) {
    console.error('Error parsing PDF:', err);
    setConverterStatus('File PDF ini tidak bisa dibaca. Unduh ulang laporannya dari Passion, lalu coba lagi.');
    showToast(`Gagal membaca PDF: ${err.message || err}`, 'error');
  } finally {
    document.getElementById('pdf-file-input').value = '';
  }
}

// Kepala laporan Passion mencetak saringan yang dipakai saat mengunduh, misalnya
// "Tanggal Kredit 01 September 2026 s/d 15-09-2026" atau "Tanggal Jatuh Tempo 16 December 2026 s/d 31-12-2026".
const BULAN_LAPORAN = { jan: 0, feb: 1, peb: 1, mar: 2, apr: 3, may: 4, mei: 4, jun: 5, jul: 6, aug: 7, agu: 7, agt: 7, sep: 8, oct: 9, okt: 9, nov: 10, nop: 10, dec: 11, des: 11 };

function parseReportScope(teks) {
  const TGL = '(\\d{1,2}[-/ ](?:\\d{1,2}|[A-Za-z]+)[-/ ]\\d{4})';
  const baca = (v) => {
    const m = String(v).split(/[-/ ]+/);
    const bulan = /^\d+$/.test(m[1]) ? Number(m[1]) - 1 : BULAN_LAPORAN[m[1].slice(0, 3).toLowerCase()];
    return bulan >= 0 && bulan < 12 ? isoDay(new Date(Number(m[2]), bulan, Number(m[0]))) : null;
  };
  const rentang = (label) => {
    const m = teks.match(new RegExp(`Tanggal ${label}\\s*:?\\s*${TGL}\\s*s/d\\s*${TGL}`, 'i'));
    const a = m && baca(m[1]);
    const b = m && baca(m[2]);
    return a && b && a <= b ? [a, b] : null;
  };
  const kredit = rentang('Kredit');
  const jt = rentang('Jatuh Tempo');
  return kredit || jt ? { kredit, jt } : null;
}

// Mesin Pembaca Koordinat PDF Presisi Tinggi (Sesuai struktur RPT_rptDaftarJatuhTempo_*.pdf)
async function parsePegadaianDatabasePdf(file) {
  if (typeof pdfjsLib === 'undefined') {
    throw new Error('Library PDF.js belum termuat. Muat ulang halaman (Ctrl+Shift+R) lalu coba lagi.');
  }

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: arrayBuffer,
    disableWorker: !pdfWorkerReady,
    // Mitigasi CVE-2024-4367 (eksekusi JavaScript via font PDF berbahaya) pada PDF.js 3.x
    isEvalSupported: false
  });
  const pdf = await loadingTask.promise;

  const allExtractedRows = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.0 });
    const textContent = await page.getTextContent();

    // Kumpulkan seluruh fragmen teks beserta koordinat (x, y) dalam satuan PDF point
    const parts = [];
    for (const item of textContent.items) {
      if (!item.str) continue;
      const t = item.str.trim();
      if (!t) continue;
      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const x = Math.round(tx[4] * 10) / 10;
      const y = Math.round((viewport.height - tx[5]) * 10) / 10;
      parts.push({ y, x, t });
    }

    if (parts.length === 0) continue;

    if (pageNum === 1) {
      allExtractedRows.scope = parseReportScope([...parts].sort((a, b) => (Math.abs(a.y - b.y) > 3 ? b.y - a.y : a.x - b.x)).slice(0, 60).map(q => q.t).join(' ').replace(/\s+/g, ' '));
    }

    // Deteksi jangkar nomor urut baris di sisi kiri tabel (x < 35)
    const rawAnchors = parts
      .filter(p => p.x < 35 && p.y >= 50 && p.y <= 520 && /^\d+$/.test(p.t))
      .filter(anc => {
        // Pastikan sejajar dengan kolom No. SBG agar tidak tertukar dengan angka footer
        return parts.some(p => p.x >= 35 && p.x < 130 && Math.abs(anc.y - p.y) <= 12 && /\d{8,}/.test(p.t));
      })
      .sort((a, b) => b.y - a.y);

    const rowAnchors = [];
    for (const anc of rawAnchors) {
      if (!rowAnchors.some(existing => Math.abs(existing.y - anc.y) < 8)) {
        rowAnchors.push(anc);
      }
    }

    for (let idx = 0; idx < rowAnchors.length; idx++) {
      const yStart = rowAnchors[idx].y;
      const rowNo = parseInt(rowAnchors[idx].t, 10);
      const nextAnchor = rowAnchors[idx + 1];

      const yTop = yStart + 3.0;
      const yBot = nextAnchor
        ? Math.max(yStart - 33.0, nextAnchor.y + 3.2)
        : (yStart - 33.0);

      const rowItems = parts
        .filter(p => p.y >= yBot && p.y <= yTop)
        .sort((a, b) => (b.y !== a.y ? b.y - a.y : a.x - b.x));

      const noSbgParts = [];
      const noSbgSiscaduParts = [];
      const rubrikParts = [];
      const namaParts = [];
      const alamatParts = [];
      const telpTopParts = [];
      const telpBotParts = [];
      const tglKreditParts = [];
      const tglJtParts = [];
      const bjParts = [];
      let taksiranRaw = '';
      let uangPinjamanRaw = '';
      let smRaw = '';

      for (const item of rowItems) {
        const { y, x, t } = item;
        const dy = Math.round((yStart - y) * 10) / 10;

        if (x < 35) {
          continue;
        } else if (x >= 35 && x < 130) {
          if (dy < 10) {
            noSbgParts.push({ x, t });
          } else {
            noSbgSiscaduParts.push({ x, t });
          }
        } else if (x >= 130 && x < 175) {
          rubrikParts.push({ dy, x, t });
        } else if (x >= 175 && x < 275) {
          // Dalam laporan Pegadaian, Nama berada pada dy < 15 dan Alamat pada dy >= 15
          if (dy < 15) {
            namaParts.push({ dy, x, t });
          } else {
            alamatParts.push({ dy, x, t });
          }
        } else if (x >= 275 && x < 355) {
          if (dy < 10) {
            telpTopParts.push({ x, t });
          } else {
            telpBotParts.push({ x, t });
          }
        } else if (x >= 355 && x < 425) {
          if (dy < 10) {
            tglKreditParts.push({ x, t });
          } else {
            tglJtParts.push({ x, t });
          }
        } else if (x >= 425 && x < 635) {
          bjParts.push({ dy, x, t });
        } else if (x >= 635 && x < 710) {
          taksiranRaw = t;
        } else if (x >= 710 && x < 775) {
          uangPinjamanRaw = t;
        } else if (x >= 775) {
          smRaw = t;
        }
      }

      const sortReading = (arr) => arr.sort((a, b) => {
        if (Math.abs((a.dy ?? 0) - (b.dy ?? 0)) > 2.5) return (a.dy ?? 0) - (b.dy ?? 0);
        return a.x - b.x;
      });

      const noSbg = noSbgParts.sort((a, b) => a.x - b.x).map(i => i.t).join('').trim();
      const noSbgSiscadu = noSbgSiscaduParts.sort((a, b) => a.x - b.x).map(i => i.t).join('').trim();
      const rubrik = sortReading(rubrikParts).map(i => i.t).join(' ').replace(/\s+/g, ' ').trim();
      const nama = sortReading(namaParts).map(i => i.t).join(' ').replace(/\s+/g, ' ').trim();
      const alamat = sortReading(alamatParts).map(i => i.t).join(' ').replace(/\s+/g, ' ').trim();

      const telpTop = telpTopParts.sort((a, b) => a.x - b.x).map(i => i.t).join(' ').trim();
      const telpBot = telpBotParts.sort((a, b) => a.x - b.x).map(i => i.t).join(' ').trim();
      const telpsUniq = [];
      for (const tp of [telpTop, telpBot]) {
        if (tp && !telpsUniq.includes(tp)) {
          telpsUniq.push(tp);
        }
      }
      const telp = telpsUniq.join(' / ');

      const tglKreditRaw = tglKreditParts.sort((a, b) => a.x - b.x).map(i => i.t).join(' ').trim();
      const tglJtRaw = tglJtParts.sort((a, b) => a.x - b.x).map(i => i.t).join(' ').trim();
      const parsedKredit = parseFlexibleDate(tglKreditRaw);
      const parsedJt = parseFlexibleDate(tglJtRaw);
      const tglKredit = parsedKredit ? formatDateID(parsedKredit) : tglKreditRaw;
      const tglJatuhTempo = parsedJt ? formatDateID(parsedJt) : tglJtRaw;

      const barangJaminan = sortReading(bjParts).map(i => i.t).join(' ').replace(/\s+/g, ' ').trim();
      const taksiran = String(parseRupiahNumber(taksiranRaw));
      const uangPinjaman = String(parseRupiahNumber(uangPinjamanRaw));
      const sm = String(parseRupiahNumber(smRaw));

      if (!noSbg && !nama) continue;

      allExtractedRows.push({
        no: String(rowNo || (allExtractedRows.length + 1)),
        noSbg,
        noSbgSiscadu,
        rubrik,
        nama,
        alamat,
        telp,
        tglKredit,
        tglJatuhTempo,
        barangJaminan,
        taksiran,
        uangPinjaman,
        sm,
        batasAkhirOverride: '',
        pakaiHp2: 'Tidak',
        checklist: ''
      });
    }
  }

  return allExtractedRows;
}

// Header lengkap (17/18 kolom) untuk ekspor Excel/CSV dan transfer ke Pengirim WA
function getConverterHeaders() {
  const base = [
    'No',
    'No. Surat',
    'No. Surat Siscadu',
    'Rubrik',
    'Nama',
    'Alamat',
    'Telp/HP.',
    'Tgl. Kredit',
    'Tgl. Jatuh Tempo',
    'Barang Jaminan',
    'Taksiran',
    'Uang Pinjaman',
    'SM',
    'Status'
  ];
  if (!converterHasBatas()) {
    return [...base, 'Kirim', 'Pakai No HP Kedua?', 'Checklist'];
  }
  return [...base, 'Batas Akhir', 'Kirim', 'Pakai No HP Kedua?', 'Checklist'];
}

// Kolom tabel "Isi laporan". main = kolom yang selalu tampil; sisanya lewat "Tampilkan semua kolom".
const CONVERTER_COLUMNS = [
  { f: 'nama', h: 'Nama', w: 'w-48 font-bold', main: true },
  { f: 'noSbg', h: 'No. Surat', w: 'w-44', main: true },
  { f: 'produk', h: 'Produk', main: true },
  { f: 'tglJatuhTempo', h: 'Jatuh tempo', w: 'w-28', main: true },
  { f: 'telp', h: 'Nomor HP', w: 'w-60', main: true },
  { f: 'uangPinjaman', h: 'Uang pinjaman', w: 'w-32 text-right font-semibold', main: true },
  { f: 'batas', h: 'Batas akhir', w: 'w-28' },
  { f: 'alamat', h: 'Alamat', w: 'w-56' },
  { f: 'barangJaminan', h: 'Barang jaminan', w: 'w-56' },
  { f: 'tglKredit', h: 'Tgl. kredit', w: 'w-28' },
  { f: 'rubrik', h: 'Rubrik', w: 'w-20' },
  { f: 'taksiran', h: 'Taksiran', w: 'w-32 text-right' },
  { f: 'sm', h: 'Sewa modal', w: 'w-28 text-right' }
];

// Kolom tanggal pertama yang isinya bukan tanggal yang benar, atau null
function badDateColumn(r) {
  return CONVERTER_COLUMNS.find(c => (c.f === 'batas' ? isBadDate(r.batasAkhirOverride) : /^tgl/.test(c.f) && isBadDate(r[c.f]))) || null;
}

function badDateHtml(col, r) {
  const bad = col.f === 'batas' ? isBadDate(r.batasAkhirOverride) : /^tgl/.test(col.f) && isBadDate(r[col.f]);
  return bad ? '<span class="block px-2 pb-1 text-xs font-semibold text-[#b3261e]">Tanggal belum benar</span>' : '';
}

function converterCellHtml(col, r, idx, inputClass) {
  if (col.f === 'produk') return `<span class="px-2">${escapeHtml(productShortLabel(getRowProductKey(r)))}</span>`;
  const isBatas = col.f === 'batas';
  if (isBatas && !PRESET_CONFIGS[getRowProductKey(r)]?.hasBatasAkhir) return '<span class="px-2 text-slate-500">Tidak ada</span>';
  const field = isBatas ? 'batasAkhirOverride' : col.f;
  const raw = isBatas ? computeConverterRowBatasAkhir(r) : r[col.f];
  const val = ['uangPinjaman', 'taksiran', 'sm'].includes(col.f) ? formatThousands(raw) : raw;
  return `<input type="text" value="${escapeHtml(val)}" aria-label="${escapeHtml(col.h)}" data-onchange="updateConvCell(${idx}, '${field}', this.value)" class="${inputClass}" />${badDateHtml(col, r)}`;
}

function renderConverterTable() {
  const rows = state.converter.rows;
  renderConverterProductDetected();
  document.getElementById('column-mapper-wrapper')?.classList.toggle('hidden', state.importedSheetHeaders.length === 0);

  const sum = (f) => rows.reduce((t, r) => t + parseRupiahNumber(r[f]), 0);
  document.getElementById('conv-stat-count').textContent = rows.length.toLocaleString('id-ID');
  document.getElementById('conv-stat-taksiran').textContent = formatRupiah(sum('taksiran'));
  document.getElementById('conv-stat-sm').textContent = formatRupiah(sum('sm'));

  const cols = CONVERTER_COLUMNS.filter(c => (converterAllCols || c.main) && (c.f !== 'batas' || converterHasBatas()));
  document.getElementById('btn-all-cols').textContent = converterAllCols ? 'Tampilkan kolom utama saja' : 'Tampilkan semua kolom';
  document.getElementById('conv-thead').innerHTML =
    `<tr>${cols.map(c => `<th${/text-right/.test(c.w || '') ? ' class="!text-right"' : ''}>${escapeHtml(c.h)}</th>`).join('')}<th><span class="sr-only">Hapus baris</span></th></tr>`;

  const problemOf = (r) => {
    const st = describePhoneStatus(extractPhoneNumbers(r.telp));
    return st.ok ? '' : st.label;
  };
  document.getElementById('conv-tbody').innerHTML = rows.map((r, idx) => {
    const problem = problemOf(r);
    return `<tr>${cols.map(c => `<td${/text-right/.test(c.w || '') ? ' class="text-right"' : ''}>${converterCellHtml(c, r, idx, c.w)}${c.f === 'telp' && problem ? `<div class="px-2 pb-1 text-xs font-semibold text-[#b3261e]">${escapeHtml(problem)}</div>` : ''}</td>`).join('')}
      <td class="text-right"><button type="button" data-onclick="deleteConverterRow(${idx})" aria-label="Hapus baris ${escapeHtml(r.nama)}" title="Hapus baris" class="w-8 h-8 rounded-lg text-slate-500 hover:text-[#b3261e] hover:bg-rose-50 cursor-pointer">✕</button></td></tr>`;
  }).join('');

  // Versi HP: satu nasabah satu baris, ketuk untuk mengubah isinya
  document.getElementById('conv-cards').innerHTML = rows.map((r, idx) => {
    const open = idx === converterOpenRow;
    const problem = problemOf(r);
    const edit = !open ? '' : `<div class="ubah">${CONVERTER_COLUMNS.filter(c => c.f !== 'produk').map(c =>
      `<label class="${['nama', 'telp', 'alamat', 'barangJaminan', 'noSbg'].includes(c.f) ? 'col-span-2' : ''}">${escapeHtml(c.h)}${converterCellHtml(c, r, idx, 'kt-field')}</label>`).join('')}
      <button type="button" data-onclick="deleteConverterRow(${idx})" class="kt-link bahaya text-left min-h-[40px]">Hapus baris ini</button></div>`;
    return `<div><button type="button" class="ringkas" data-onclick="toggleConverterCard(${idx})" aria-expanded="${open}">
        <span class="min-w-0"><span class="kt-nama">${escapeHtml(r.nama || 'Nama belum diisi')}</span><span class="kt-ket block">${escapeHtml(productShortLabel(getRowProductKey(r)))}, ${escapeHtml(r.noSbg || 'tanpa No. Surat')}</span>${problem ? `<span class="kt-ket soal block">${escapeHtml(problem)}</span>` : ''}</span>
        <span class="text-right text-[13.5px] font-semibold whitespace-nowrap">${formatRupiah(r.uangPinjaman)}<span class="kt-ket block font-medium">${badDateColumn(r) ? '<span class="font-semibold text-[#b3261e]">Tanggal belum benar</span>' : escapeHtml(r.tglJatuhTempo)}</span></span>
      </button>${edit}</div>`;
  }).join('');
}

function updateConvCell(rowIndex, field, value) {
  if (!state.converter.rows[rowIndex]) return;
  const date = /^tgl|^batas/.test(field) ? parseFlexibleDate(value) : null;
  state.converter.rows[rowIndex][field] = date ? formatDateID(date) : value.trim();
  renderConverterTable();
  scheduleSaveWorkspace(['converter']);
}

function deleteConverterRow(rowIndex) {
  state.converter.rows.splice(rowIndex, 1);
  converterOpenRow = -1;
  if (!state.converter.rows.length) { clearConverterStagingUI(true); scheduleSaveWorkspace(['converter']); return; }
  renderConverterTable();
  scheduleSaveWorkspace(['converter']);
  showToast('Baris dihapus dari isi laporan.');
}

function clearConverterStagingUI(silent = false) {
  state.converter.fileNames = [];
  state.converter.scopes = [];
  state.converter.rows = [];
  state.importedSheetHeaders = [];
  state.importedSheetRows = [];
  converterOpenRow = -1;
  setConverterStatus('');
  renderConverterTable();
  if (!silent) {
    scheduleSaveWorkspace(['converter']);
    showToast('Isi laporan sudah dihapus.');
  }
}

function clearConverterData() {
  clearConverterStagingUI(false);
}

function addEmptyConverterRow() {
  const nextNo = String(state.converter.rows.length + 1);
  state.converter.rows.push({
    no: nextNo,
    noSbg: '',
    noSbgSiscadu: '',
    rubrik: state.converter.targetType === 'emas' ? 'GTE' : 'KT',
    nama: '',
    alamat: '',
    telp: '',
    tglKredit: '',
    tglJatuhTempo: '',
    barangJaminan: state.converter.targetType === 'emas' ? 'TABUNGAN EMAS' : '',
    taksiran: '0',
    uangPinjaman: '0',
    sm: '0',
    batasAkhirOverride: '',
    pakaiHp2: 'Tidak',
    checklist: ''
  });
  converterOpenRow = state.converter.rows.length - 1;
  renderConverterTable();
  scheduleSaveWorkspace(['converter']);
}

function buildConverterExportMatrix() {
  const headers = getConverterHeaders();
  const hasBatas = converterHasBatas();

  const matrix = [headers];
  state.converter.rows.forEach((r, idx) => {
    const computedBatas = computeConverterRowBatasAkhir(r);
    const phones = extractPhoneNumbers(r.telp);
    const phoneStatus = describePhoneStatus(phones);
    const statusLabel = phoneStatus.label;

    const baseRow = [
      idx + 1,
      r.noSbg,
      r.noSbgSiscadu || '',
      r.rubrik,
      r.nama,
      r.alamat,
      r.telp,
      r.tglKredit,
      r.tglJatuhTempo,
      r.barangJaminan,
      parseRupiahNumber(r.taksiran),
      parseRupiahNumber(r.uangPinjaman),
      parseRupiahNumber(r.sm),
      statusLabel
    ];

    if (hasBatas) {
      matrix.push([...baseRow, computedBatas, '', r.pakaiHp2 || 'Tidak', r.checklist || '']);
    } else {
      matrix.push([...baseRow, '', r.pakaiHp2 || 'Tidak', r.checklist || '']);
    }
  });

  return matrix;
}

function downloadConverterExcel() {
  if (state.converter.rows.length === 0) {
    showToast('Belum ada data untuk diunduh.', 'warning');
    return;
  }
  if (typeof XLSX === 'undefined') {
    showToast('Library Excel belum siap.', 'error');
    return;
  }
  const matrix = buildConverterExportMatrix();
  const ws = XLSX.utils.aoa_to_sheet(matrix);
  const wb = XLSX.utils.book_new();
  const mixed = isConverterMixed();
  const label = mixed ? 'Jatuh Tempo Campuran' : PRESET_CONFIGS[state.converter.targetType].label;
  XLSX.utils.book_append_sheet(wb, ws, label);
  const todayTag = formatDateID(new Date());
  const fileTag = mixed ? 'CAMPURAN' : state.converter.targetType.toUpperCase();
  XLSX.writeFile(wb, `Data_Jatuh_Tempo_${fileTag}_${todayTag}.xlsx`);
  showToast('File Excel (.xlsx) berhasil diunduh!');
}

function downloadConverterCSV() {
  if (state.converter.rows.length === 0) {
    showToast('Belum ada data untuk diunduh.', 'warning');
    return;
  }
  const matrix = buildConverterExportMatrix();
  // Isi yang diawali = + - @ bisa dijalankan Excel sebagai rumus, jadi diberi tanda petik. Angka dan nomor HP tidak diubah.
  const safe = (v) => (/^[=+\-@\t\r]/.test(v) && !/^[+-]?[\d\s().,\/-]+$/.test(v) ? `'${v}` : v);
  const csvLines = matrix.map(row =>
    row.map(cell => `"${safe(String(cell ?? '')).replace(/"/g, '""')}"`).join(',')
  );
  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Data_Jatuh_Tempo_${isConverterMixed() ? 'CAMPURAN' : state.converter.targetType.toUpperCase()}_${formatDateID(new Date())}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('File CSV berhasil diunduh!');
}

function transferConverterToSender() {
  if (state.converter.rows.length === 0) {
    if (state.groupedItems.length > 0) {
      switchMainTab('sender');
    } else {
      showToast('Masukkan data nasabah terlebih dahulu (unggah PDF atau Excel/CSV).', 'warning');
    }
    return;
  }

  const badRows = state.converter.rows.filter(badDateColumn);
  if (badRows.length) {
    // Tanggal yang salah tidak ditebak: petugas membetulkannya dulu
    const idx = state.converter.rows.indexOf(badRows[0]);
    const col = badDateColumn(badRows[0]);
    converterOpenRow = idx;
    if (!col.main) converterAllCols = true;
    renderConverterTable();
    const field = col.f === 'batas' ? 'batasAkhirOverride' : col.f;
    const input = [...document.querySelectorAll(`[data-onchange^="updateConvCell(${idx}, '${field}'"]`)].find(el => el.offsetParent);
    if (input) {
      input.scrollIntoView({ block: 'center' });
      input.focus({ preventScroll: true });
    }
    showToast(`${badRows.length} surat tanggalnya belum benar. Betulkan dulu, contoh: 25-12-2026.`, 'warning');
    return;
  }

  const matrix = buildConverterExportMatrix();
  const incomingRows = matrix.slice(1);
  const targetPreset = state.converter.targetType;

  const standardHeaders18 = [
    'No', 'No. Surat', 'No. Surat Siscadu', 'Rubrik', 'Nama', 'Alamat', 'Telp/HP.',
    'Tgl. Kredit', 'Tgl. Jatuh Tempo', 'Barang Jaminan', 'Taksiran',
    'Uang Pinjaman', 'SM', 'Status', 'Batas Akhir', 'Kirim', 'Pakai No HP Kedua?', 'Checklist'
  ];

  const normalizedIncoming = incomingRows.map(r => {
    if (r.length === 17) {
      return [...r.slice(0, 14), '', ...r.slice(14)];
    }
    return r;
  });

  // Bawa status checklist yang mungkin sudah terisi dari file Excel/CSV yang diunggah
  normalizedIncoming.forEach(r => {
    const chkVal = String(r[17] ?? '').trim().toLowerCase();
    if (chkVal && chkVal !== 'belum' && chkVal !== 'false' && chkVal !== '0' && chkVal !== 'tidak') {
      const namaNorm = String(r[4] ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
      const jtNorm = formatDateID(parseFlexibleDate(r[8])) || String(r[8] ?? '').trim();
      const phones = extractPhoneNumbers(r[6]);
      const pKey = phones[0]?.wa || 'NO_PHONE';
      const creditInfo = parseCreditNumberInfo(r[1]);
      const prodTag = creditInfo.productKey !== 'unknown' ? creditInfo.productKey : targetPreset;
      const gKey = `${namaNorm}|${pKey}|${jtNorm}|${prodTag}`;
      state.sentStatusMap[gKey] = chkVal.includes(':') ? chkVal : 'Terkirim';
    }
  });

  const isUntouchedDemo =
    state.sourceLabel === 'Data Contoh Simulasi' &&
    Object.keys(state.sentStatusMap).length === 0 &&
    Object.keys(state.phoneChoiceMap).length === 0 &&
    Object.keys(state.batasOverrideMap).length === 0;

  const incomingLabel = state.converter.fileNames.length > 0
    ? state.converter.fileNames.join(', ')
    : `Sumber Data (${PRESET_CONFIGS[targetPreset].label})`;

  let addedCount = 0;
  let skippedDuplicateCount = 0;
  // Hanya laporan PDF yang pasti berisi nasabah yang belum membayar. Excel/CSV tetap digabung biasa.
  const isReport = state.converter.fileNames.length > 0 && state.converter.fileNames.every(n => /\.pdf$/i.test(n));
  let reportMerge = null;
  reminderFilter = 'all';

  if (state.rawRows.length === 0 || isUntouchedDemo) {
    state.goneRows = [];
    state.reportMeta = emptyReportMeta();
    state.rawHeaders = standardHeaders18;
    state.rawRows = normalizedIncoming;
    state.sourceLabel = incomingLabel;
    state.detectedPreset = targetPreset;
    addedCount = normalizedIncoming.length;

    // Pengaturan Batas Akhir hanya ada di Halaman 2: pertahankan pilihan petugas (Semua +N hari / Tgl tetap)
    const batasModeEl = document.getElementById('setting-batas-mode');
    const batasDaysEl = document.getElementById('setting-batas-days');
    const keptBatasMode = batasModeEl.value;
    const keptBatasDays = batasDaysEl.value;
    selectPreset(targetPreset, false);
    if (keptBatasMode === 'plus_days') batasDaysEl.value = keptBatasDays;
    handleBatasModeChange(true);
    autoDetectColumnMapping(standardHeaders18);
  } else {
    const existingNormalized = normalizeExistingRowsTo18(state.rawHeaders, state.rawRows);
    if (isReport) {
      reportMerge = mergeReportRows(existingNormalized, normalizedIncoming, state.converter.scopes || []);
    }
    // Gabungkan (append) batch baru ke daftar nasabah yang sudah ada di Halaman 2 tanpa menimpa data lama
    const existingKeys = new Set(
      existingNormalized.map(rowKeyOf)
    );

    if (!reportMerge) normalizedIncoming.forEach(row => {
      const dupKey = rowKeyOf(row);
      if (row[1] && existingKeys.has(dupKey)) {
        skippedDuplicateCount++;
      } else {
        existingNormalized.push(row);
        if (row[1]) existingKeys.add(dupKey);
        addedCount++;
      }
    });

    const nextRows = reportMerge ? reportMerge.rows : existingNormalized;
    nextRows.forEach((r, idx) => {
      r[0] = idx + 1;
    });

    state.rawHeaders = standardHeaders18;
    state.rawRows = nextRows;
    if (reportMerge) {
      // Laporan kedua di hari yang sama bisa memuat lagi nasabah yang tadi dianggap tidak ada
      const listed = new Set(nextRows.map(rowKeyOf));
      const today = isoDay(new Date());
      const earlierGone = state.reportMeta.goneDay === today ? state.goneRows : [];
      const seen = new Set();
      state.goneRows = [...earlierGone, ...reportMerge.gone].filter(r => {
        const k = rowKeyOf(r);
        if (listed.has(k) || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      state.reportMeta.goneDay = today;
      state.reportMeta.matched = true;
      addedCount = reportMerge.added;
    }
    const onlyThisReport = reportMerge && nextRows.length === normalizedIncoming.length;
    if (onlyThisReport) {
      state.sourceLabel = incomingLabel;
    } else if (state.sourceLabel && !state.sourceLabel.includes(incomingLabel)) {
      state.sourceLabel = `${state.sourceLabel} + ${incomingLabel}`;
    } else if (!state.sourceLabel) {
      state.sourceLabel = incomingLabel;
    }
    autoDetectColumnMapping(standardHeaders18);
  }

  stampLoadedRows(normalizedIncoming);
  pruneLoadedStamps();
  state.reportMeta.files = isReport ? incomingLabel : '';
  state.reportMeta.time = isReport
    ? Math.max(0, ...state.converter.fileNames.map(n => { const d = reportTimeFromName(n); return d ? d.getTime() : 0; }))
    : 0;

  // Otomatis kosongkan tabel pratinjau di Halaman 1 setelah dipindahkan ke Halaman 2
  clearConverterStagingUI(true);

  recomputeAndRender();
  switchMainTab('sender', true);
  scheduleSaveWorkspace(['main', 'dataset', 'converter']);

  if (reportMerge) {
    showToast(`Laporan dicocokkan: ${reportMerge.added} surat baru, ${reportMerge.kept} masih ada, ${reportMerge.gone.length} tidak ada lagi.`, 'success');
  } else if (skippedDuplicateCount > 0) {
    showToast(`${addedCount} surat ditambahkan, ${skippedDuplicateCount} sudah ada di daftar.`, 'success');
  } else {
    showToast(`${addedCount} surat siap dijadikan pesan.`, 'success');
  }
}

function normalizeExistingRowsTo18(headers, rows) {
  const m = state.mapping;
  return rows.map((r, idx) => {
    if (headers.length === 18 && headers[14] === 'Batas Akhir') {
      return [...r];
    }
    return [
      idx + 1,
      m.noSbg >= 0 ? (r[m.noSbg] ?? '') : '',
      r[2] ?? '',
      r[3] ?? '',
      m.nama >= 0 ? (r[m.nama] ?? '') : '',
      m.alamat >= 0 ? (r[m.alamat] ?? '') : '',
      m.telp >= 0 ? (r[m.telp] ?? '') : '',
      r[7] ?? '',
      m.jatuhTempo >= 0 ? (r[m.jatuhTempo] ?? '') : '',
      r[9] ?? '',
      r[10] ?? 0,
      m.pinjaman >= 0 ? (r[m.pinjaman] ?? 0) : 0,
      r[12] ?? 0,
      r[13] ?? 'Siap Kirim',
      m.batasAkhir >= 0 ? (r[m.batasAkhir] ?? '') : '',
      '',
      m.pakaiHp2 >= 0 ? (r[m.pakaiHp2] ?? 'Tidak') : 'Tidak',
      m.checklist >= 0 ? (r[m.checklist] ?? '') : ''
    ];
  });
}

// ==================== PARSER EXCEL & CSV (KE PRATINJAU HALAMAN 1) ====================
async function handleUploadedFile(file) {
  const name = file.name.toLowerCase();
  try {
    if (name.endsWith('.pdf')) {
      await handleConverterPdfUpload([file]);
      return;
    }

    if (typeof XLSX === 'undefined') {
      showToast('Library pembaca Excel belum termuat.', 'error');
      return;
    }

    const workbook = readWorkbook(await file.arrayBuffer(), name.endsWith('.csv'));
    const { headers, rows, sheets } = collectSheetRows(workbook);

    if (rows.length === 0) {
      showToast('File Excel/CSV kosong atau tidak memiliki baris data.', 'warning');
      return;
    }

    loadSheetToStagingPreview(headers, rows, file.name);
    if (state.converter.rows.length) {
      showToast(`${state.converter.rows.length} surat terbaca dari ${sheets > 1 ? `${sheets} lembar di ` : ''}${file.name}.`);
    }
  } catch (err) {
    console.error(err);
    showToast(`Gagal memproses file: ${err.message || err}`, 'error');
  } finally {
    document.getElementById('file-input').value = '';
  }
}

// CSV dibaca apa adanya sebagai teks. Bila ditafsirkan, 05-09-2026 menjadi 9 Mei dan angka nol di depan hilang.
function readWorkbook(buffer, isCsv) {
  if (!isCsv) return XLSX.read(buffer, { type: 'array', cellDates: true });
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch (e) {
    text = new TextDecoder('windows-1252').decode(buffer);
  }
  const workbook = XLSX.read(text, { type: 'string', raw: true });
  // Lepas tanda petik pengaman yang dipasang saat aplikasi ini membuat CSV
  Object.values(workbook.Sheets[workbook.SheetNames[0]]).forEach(c => {
    if (c && typeof c.v === 'string') c.v = c.v.replace(/^'(?=[=+\-@\t\r])/, '');
  });
  return workbook;
}

// Menggabungkan semua lembar yang berisi daftar nasabah, misalnya template 3 produk (KCA, Fleksi, Tabungan Emas).
// Urutan kolom tiap lembar boleh berbeda; kolom dicocokkan lewat judulnya.
function collectSheetRows(workbook) {
  const info = (workbook.Workbook && workbook.Workbook.Sheets) || [];
  const all = workbook.SheetNames.map((name, i) => {
    const matrix = XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: '' });
    const found = matrix.slice(0, 10).findIndex(row => {
      const joined = row.map(c => String(c).toLowerCase()).join(' ');
      return joined.includes('nama') && (joined.includes('surat') || joined.includes('sbg') || joined.includes('tempo') || joined.includes('telp'));
    });
    const head = Math.max(0, found);
    return {
      known: found >= 0 && !(info[i] && info[i].Hidden),
      headers: (matrix[head] || []).map((h, c) => String(h || `Kolom ${c + 1}`).trim()),
      rows: matrix.slice(head + 1).filter(row => row.some(cell => String(cell ?? '').trim() !== ''))
    };
  });
  const used = all.filter(x => x.known && x.rows.length);
  if (used.length < 2) {
    const one = used[0] || all[0] || { headers: [], rows: [] };
    return { headers: one.headers, rows: one.rows, sheets: 1 };
  }

  const norm = (h) => h.toLowerCase().replace(/\s+/g, ' ');
  const headers = [];
  used.forEach(x => x.headers.forEach(h => { if (!headers.some(y => norm(y) === norm(h))) headers.push(h); }));
  const m = detectColumnMapping(headers);
  const seen = new Set();
  const rows = [];
  used.forEach(x => {
    const target = x.headers.map(h => headers.findIndex(y => norm(y) === norm(h)));
    x.rows.forEach(row => {
      const out = headers.map(() => '');
      row.forEach((v, c) => { if (target[c] >= 0) out[target[c]] = v; });
      // Surat yang sama di dua lembar cukup sekali
      const surat = m.noSbg >= 0 ? String(out[m.noSbg]).trim() : '';
      const key = `${surat}|${m.jatuhTempo >= 0 ? formatDateID(parseFlexibleDate(out[m.jatuhTempo])) || out[m.jatuhTempo] : ''}`;
      if (surat && seen.has(key)) return;
      seen.add(key);
      rows.push(out);
    });
  });
  return { headers, rows, sheets: used.length };
}

function mapSheetRowsToConverterRows(headers, rows, m) {
  return rows
    .map((r, idx) => {
      const nama = m.nama >= 0 ? String(r[m.nama] ?? '').trim() : '';
      const noSbg = m.noSbg >= 0 ? String(r[m.noSbg] ?? '').trim() : '';
      if (!nama && !noSbg) return null;

      const rawKredit = m.tglKredit >= 0 ? r[m.tglKredit] : '';
      const parsedKredit = parseFlexibleDate(rawKredit);
      const tglKredit = parsedKredit ? formatDateID(parsedKredit) : String(rawKredit ?? '').trim();

      const rawJt = m.jatuhTempo >= 0 ? r[m.jatuhTempo] : '';
      const parsedJt = parseFlexibleDate(rawJt);
      const tglJatuhTempo = parsedJt ? formatDateID(parsedJt) : String(rawJt ?? '').trim();

      const rawBatas = m.batasAkhir >= 0 ? r[m.batasAkhir] : '';
      const parsedBatas = parseFlexibleDate(rawBatas);
      const batasAkhirOverride = parsedBatas ? formatDateID(parsedBatas) : String(rawBatas ?? '').trim();

      const hp2Val = m.pakaiHp2 >= 0 ? String(r[m.pakaiHp2] ?? '').trim() : 'Tidak';
      const chkVal = m.checklist >= 0 ? String(r[m.checklist] ?? '').trim() : '';

      return {
        no: String(idx + 1),
        noSbg,
        noSbgSiscadu: '',
        rubrik: m.rubrik >= 0 ? String(r[m.rubrik] ?? '').trim() : '',
        nama,
        alamat: m.alamat >= 0 ? String(r[m.alamat] ?? '').trim() : '',
        telp: m.telp >= 0 ? String(r[m.telp] ?? '').trim() : '',
        tglKredit,
        tglJatuhTempo,
        barangJaminan: m.barangJaminan >= 0 ? String(r[m.barangJaminan] ?? '').trim() : '',
        taksiran: String(m.taksiran >= 0 ? parseRupiahNumber(r[m.taksiran]) : 0),
        uangPinjaman: String(m.pinjaman >= 0 ? parseRupiahNumber(r[m.pinjaman]) : 0),
        sm: String(m.sm >= 0 ? parseRupiahNumber(r[m.sm]) : 0),
        batasAkhirOverride,
        pakaiHp2: hp2Val || 'Tidak',
        checklist: chkVal
      };
    })
    .filter(Boolean);
}

function loadSheetToStagingPreview(headers, rows, sourceLabel) {
  state.importedSheetHeaders = headers;
  state.importedSheetRows = rows;

  state.importMapping = detectColumnMapping(headers);
  populateColumnMapperDropdowns();

  const mappedRows = mapSheetRowsToConverterRows(headers, rows, state.importMapping);
  state.converter.fileNames = [sourceLabel];
  state.converter.rows = mappedRows;

  applyConverterProductDetection([sourceLabel]);
  converterOpenRow = -1;
  setConverterStatus(mappedRows.length ? '' : `Tidak ada nama atau No. Surat yang terbaca di ${sourceLabel}. Pastikan baris judul kolomnya ikut di file.`);

  renderConverterTable();
  scheduleSaveWorkspace(['converter']);
}

function autoDetectColumnMapping(headers) {
  state.mapping = detectColumnMapping(headers);
}

function detectColumnMapping(headers) {
  const findIdx = (patterns) => {
    for (const pat of patterns) {
      const idx = headers.findIndex(h => pat.test(h.toLowerCase().trim()));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  return {
    noSbg: findIdx([/^no\.?\s*surat$/, /^no\.?\s*sbg$/, /surat/, /sbg/]),
    rubrik: findIdx([/rubrik/]),
    nama: findIdx([/^nama/, /nasabah/]),
    alamat: findIdx([/alamat/]),
    telp: findIdx([/telp/, /hp/, /telepon/, /nomor\s*wa/]),
    tglKredit: findIdx([/tgl\.?\s*kredit/, /tanggal\s*kredit/]),
    jatuhTempo: findIdx([/jatuh\s*tempo/, /tgl\.?\s*jt/, /^jt$/]),
    barangJaminan: findIdx([/barang\s*jaminan/, /jaminan/, /agunan/]),
    taksiran: findIdx([/taksiran/]),
    pinjaman: findIdx([/uang\s*pinjaman/, /pokok\s*pinjaman/, /nominal\s*pinjaman/, /pinjaman/, /\bup\b/]),
    sm: findIdx([/^sm$/, /sewa\s*modal/]),
    batasAkhir: findIdx([/batas\s*akhir/, /batas/]),
    pakaiHp2: findIdx([/hp\s*kedua/, /hp\s*ke-?2/, /kedua/]),
    checklist: findIdx([/checklist/, /status\s*kirim/])
  };
}

function populateColumnMapperDropdowns() {
  const mapFields = [
    ['map-no-sbg', 'noSbg'],
    ['map-rubrik', 'rubrik'],
    ['map-nama', 'nama'],
    ['map-alamat', 'alamat'],
    ['map-telp', 'telp'],
    ['map-tgl-kredit', 'tglKredit'],
    ['map-jt', 'jatuhTempo'],
    ['map-bj', 'barangJaminan'],
    ['map-taksiran', 'taksiran'],
    ['map-pinjaman', 'pinjaman'],
    ['map-sm', 'sm'],
    ['map-batas', 'batasAkhir'],
    ['map-hp2', 'pakaiHp2'],
    ['map-checklist', 'checklist']
  ];

  const optionsHtml = `<option value="-1">-- Tidak Ada --</option>` +
    state.importedSheetHeaders.map((h, i) => `<option value="${i}">${escapeHtml(h)}</option>`).join('');

  mapFields.forEach(([elId, key]) => {
    const el = document.getElementById(elId);
    if (!el) return;
    el.innerHTML = optionsHtml;
    el.value = String(state.importMapping[key] ?? -1);
  });
}

function applyColumnMapping() {
  state.importMapping = {
    noSbg: parseInt(document.getElementById('map-no-sbg').value, 10),
    rubrik: parseInt(document.getElementById('map-rubrik').value, 10),
    nama: parseInt(document.getElementById('map-nama').value, 10),
    alamat: parseInt(document.getElementById('map-alamat').value, 10),
    telp: parseInt(document.getElementById('map-telp').value, 10),
    tglKredit: parseInt(document.getElementById('map-tgl-kredit').value, 10),
    jatuhTempo: parseInt(document.getElementById('map-jt').value, 10),
    barangJaminan: parseInt(document.getElementById('map-bj').value, 10),
    taksiran: parseInt(document.getElementById('map-taksiran').value, 10),
    pinjaman: parseInt(document.getElementById('map-pinjaman').value, 10),
    sm: parseInt(document.getElementById('map-sm').value, 10),
    batasAkhir: parseInt(document.getElementById('map-batas').value, 10),
    pakaiHp2: parseInt(document.getElementById('map-hp2').value, 10),
    checklist: parseInt(document.getElementById('map-checklist').value, 10)
  };

  if (state.importedSheetHeaders.length > 0 && state.importedSheetRows.length > 0) {
    state.converter.rows = mapSheetRowsToConverterRows(state.importedSheetHeaders, state.importedSheetRows, state.importMapping);
    applyConverterProductDetection(state.converter.fileNames);
    scheduleSaveWorkspace(['converter']);
  }
}

// Kosongkan daftar nasabah di Halaman 2 (dengan konfirmasi 2-klik)
function resetClearSenderButton() {
  clearSenderConfirmPending = false;
  if (clearSenderConfirmTimer) clearTimeout(clearSenderConfirmTimer);
  const btn = document.getElementById('btn-clear-sender-data');
  if (!btn) return;
  document.getElementById('clear-sender-label').textContent = 'Kosongkan daftar';
  btn.classList.remove('bg-rose-600', 'text-white', 'hover:bg-rose-700');
  btn.classList.add('text-rose-600', 'hover:bg-rose-50');
}

function clearAllData() {
  const btn = document.getElementById('btn-clear-sender-data');
  if (!clearSenderConfirmPending) {
    clearSenderConfirmPending = true;
    if (btn) {
      document.getElementById('clear-sender-label').textContent = 'Klik lagi untuk mengosongkan';
      btn.classList.remove('text-rose-600', 'hover:bg-rose-50');
      btn.classList.add('bg-rose-600', 'text-white', 'hover:bg-rose-700');
    }
    if (clearSenderConfirmTimer) clearTimeout(clearSenderConfirmTimer);
    clearSenderConfirmTimer = setTimeout(resetClearSenderButton, 3500);
    return;
  }

  resetClearSenderButton();
  closeListMenu();
  state.rawHeaders = [];
  state.rawRows = [];
  state.sourceLabel = '';
  state.detectedPreset = null;
  state.groupedItems = [];
  state.goneRows = [];
  state.reportMeta = emptyReportMeta();
  state.phoneChoiceMap = {};
  state.batasOverrideMap = {};
  state.sentStatusMap = {};
  state.selectedGroupKey = null;

  recomputeAndRender();
  scheduleSaveWorkspace(['main', 'dataset']);
  showToast('Daftar nasabah sudah dikosongkan.');
}

function loadDemoData(isSilent = false) {
  const today = new Date();
  const fmtOffset = (offsetDays) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offsetDays);
    return formatDateID(d);
  };

  const headers = [
    'No', 'No. Surat', 'No. Surat Siscadu', 'Rubrik', 'Nama', 'Alamat', 'Telp/HP.',
    'Tgl. Kredit', 'Tgl. Jatuh Tempo', 'Barang Jaminan', 'Taksiran',
    'Uang Pinjaman', 'SM', 'Status', 'Batas Akhir', 'Kirim', 'Pakai No HP Kedua?', 'Checklist'
  ];

  const rows = [
    [1, '1000126010000001', '9900000001', 'KT', 'NASABAH SIMULASI A', 'JL. CONTOH SIMULASI NO. 01', '081290001001 / 085790002002', fmtOffset(-120), fmtOffset(0), '1 BARANG JAMINAN CONTOH A', 6000000, 5000000, 60000, 'Siap Kirim', fmtOffset(3), '', 'Tidak', ''],
    [2, '1000126010000002', '9900000002', 'KT', 'NASABAH SIMULASI A', 'JL. CONTOH SIMULASI NO. 01', '081290001001 / 085790002002', fmtOffset(-120), fmtOffset(0), '1 BARANG JAMINAN CONTOH B', 9000000, 7500000, 90000, 'Siap Kirim', fmtOffset(3), '', 'Tidak', ''],
    [3, '1000126120000003', '9900000003', 'EL', 'NASABAH SIMULASI B', 'JL. CONTOH SIMULASI NO. 02', '081390003003', fmtOffset(-122), fmtOffset(-2), '1 UNIT HANDPHONE CONTOH', 4000000, 3500000, 42000, 'Siap Kirim', fmtOffset(13), '', 'Tidak', ''],
    [4, '1000126320000004', '9900000004', 'GTE', 'NASABAH SIMULASI C', 'JL. CONTOH SIMULASI NO. 03', '087890004004', fmtOffset(-118), fmtOffset(2), 'SALDO TABUNGAN EMAS', 5000000, 4000000, 48000, 'Siap Kirim', '', '', 'Tidak', ''],
    [5, '1000126010000005', '9900000005', 'KT', 'NASABAH SIMULASI D', 'JL. CONTOH SIMULASI NO. 04', '021-0000000', fmtOffset(-119), fmtOffset(1), '1 BARANG JAMINAN CONTOH E', 2500000, 2000000, 24000, 'Siap Kirim', fmtOffset(4), '', 'Tidak', '']
  ];

  if (isSilent) {
    state.rawHeaders = headers;
    state.rawRows = rows;
    state.sourceLabel = 'Data Contoh Simulasi';
    state.detectedPreset = 'kca';
    autoDetectColumnMapping(headers);
    recomputeAndRender();
  } else {
    loadSheetToStagingPreview(headers, rows, 'Data Contoh Simulasi');
    showToast('Data contoh dimuat. Tekan "Lanjut kirim pesan" untuk mencobanya.');
  }
}

function downloadBlankTemplateFix() {
  if (typeof XLSX === 'undefined') {
    showToast('Library Excel belum siap.', 'error');
    return;
  }
  const wb = XLSX.utils.book_new();
  const headers18 = [
    'No', 'No. Surat', 'No. Surat Siscadu', 'Rubrik', 'Nama', 'Alamat', 'Telp/HP.',
    'Tgl. Kredit', 'Tgl. Jatuh Tempo', 'Barang Jaminan', 'Taksiran',
    'Uang Pinjaman', 'SM', 'Status', 'Batas Akhir', 'Kirim', 'Pakai No HP Kedua?', 'Checklist'
  ];
  const headers17 = [
    'No', 'No. Surat', 'No. Surat Siscadu', 'Rubrik', 'Nama', 'Alamat', 'Telp/HP.',
    'Tgl. Kredit', 'Tgl. Jatuh Tempo', 'Barang Jaminan', 'Taksiran',
    'Uang Pinjaman', 'SM', 'Status', 'Kirim', 'Pakai No HP Kedua?', 'Checklist'
  ];

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers18]), 'Gadai KCA');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers18]), 'Gadai Fleksi');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers17]), 'Gadai Tabungan Emas');

  XLSX.writeFile(wb, 'Template_Pegadaian_3_Produk.xlsx');
  showToast('Template kosong 3 produk berhasil diunduh!');
}

// ==================== HALAMAN 2: PRESET & TEMPLATE EDITOR ====================
function updatePresetUI(presetKey) {
  ['kca', 'fleksi', 'emas'].forEach(k => {
    const btn = document.getElementById(`preset-btn-${k}`);
    if (!btn) return;
    if (k === presetKey) {
      btn.className = 'text-left p-2.5 rounded-xl border-2 border-pegadaian-600 bg-pegadaian-50/70 transition cursor-pointer';
    } else {
      btn.className = 'text-left p-2.5 rounded-xl border border-slate-200 hover:border-pegadaian-400 bg-white transition cursor-pointer';
    }
  });

  const cfg = PRESET_CONFIGS[presetKey];
  const chipBatas = document.getElementById('chip-batas-akhir');
  const senderBatas = document.getElementById('sender-batas-container');
  if (cfg && !cfg.hasBatasAkhir) {
    if (chipBatas) chipBatas.classList.add('hidden');
    if (senderBatas) senderBatas.classList.add('opacity-40', 'pointer-events-none');
  } else {
    if (chipBatas) chipBatas.classList.remove('hidden');
    if (senderBatas) senderBatas.classList.remove('opacity-40', 'pointer-events-none');
  }
}

function selectPreset(presetKey, overwriteEditor = true) {
  if (!PRESET_CONFIGS[presetKey]) return;
  state.activePreset = presetKey;
  updatePresetUI(presetKey);

  const cfg = PRESET_CONFIGS[presetKey];
  if (overwriteEditor) {
    document.getElementById('template-editor').value = cfg.template;
  }
  // "Semua +N hari" adalah pilihan petugas: tidak diganti saat berpindah produk
  if (cfg.hasBatasAkhir && document.getElementById('setting-batas-mode').value !== 'plus_days') {
    document.getElementById('setting-batas-days').value = cfg.defaultBatasDays;
  }

  recomputeAndRender();
  scheduleSaveWorkspace(['main']);
}

function insertVariable(varTag) {
  const editor = document.getElementById('template-editor');
  const start = editor.selectionStart || 0;
  const end = editor.selectionEnd || 0;
  const text = editor.value;
  editor.value = text.substring(0, start) + varTag + text.substring(end);
  editor.focus();
  editor.selectionStart = editor.selectionEnd = start + varTag.length;
  recomputeAndRender();
  scheduleSaveWorkspace(['main']);
}

function copyTemplateCode() {
  const payload = {
    cabang: document.getElementById('input-cabang').value,
    activePreset: state.activePreset,
    template: document.getElementById('template-editor').value,
    templateCutoff: document.getElementById('template-editor-cutoff').value,
    sapaan: document.getElementById('setting-sapaan').value,
    batasMode: document.getElementById('setting-batas-mode').value,
    batasDays: document.getElementById('setting-batas-days').value
  };
  copyTextToClipboard(JSON.stringify(payload, null, 2), 'Kode konfigurasi template disalin ke clipboard!');
}

function exportTemplateJSON() {
  const payload = {
    cabang: document.getElementById('input-cabang').value,
    activePreset: state.activePreset,
    template: document.getElementById('template-editor').value,
    templateCutoff: document.getElementById('template-editor-cutoff').value,
    sapaan: document.getElementById('setting-sapaan').value,
    batasMode: document.getElementById('setting-batas-mode').value,
    batasDays: document.getElementById('setting-batas-days').value
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Template_WA_Pegadaian_${state.activePreset.toUpperCase()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('File konfigurasi template (.json) diunduh!');
}

function handleImportTemplateJSON(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const data = JSON.parse(ev.target.result);
      if (data.cabang) document.getElementById('input-cabang').value = data.cabang;
      if (data.activePreset && PRESET_CONFIGS[data.activePreset]) {
        state.activePreset = data.activePreset;
        updatePresetUI(data.activePreset);
      }
      if (data.template) document.getElementById('template-editor').value = upgradeDefaultTemplate(data.template);
      if (data.templateCutoff) document.getElementById('template-editor-cutoff').value = data.templateCutoff;
      if (data.sapaan) document.getElementById('setting-sapaan').value = data.sapaan;
      if (data.batasMode) {
        document.getElementById('setting-batas-mode').value = data.batasMode;
        handleBatasModeChange(true);
      }
      if (data.batasDays !== undefined) document.getElementById('setting-batas-days').value = data.batasDays;

      recomputeAndRender();
      scheduleSaveWorkspace(['main']);
      showToast('Konfigurasi template .JSON berhasil dimuat!');
    } catch (err) {
      showToast('File .JSON tidak valid.', 'error');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

// ==================== CORE GROUPING, MESSAGE RENDERING & SORTING ====================
function isDefaultPresetTemplate(tplText) {
  const normalized = String(tplText || '').trim();
  return Object.values(PRESET_CONFIGS).some(cfg => cfg.template.trim() === normalized);
}

function recomputeAndRender() {
  const m = state.mapping;
  const shouldMerge = document.getElementById('setting-merge-credits')?.checked ?? true;
  const presetCfg = PRESET_CONFIGS[state.activePreset] || PRESET_CONFIGS.kca;
  const cabang = document.getElementById('input-cabang')?.value.trim() || 'Pegadaian';
  const templateStr = document.getElementById('template-editor')?.value || presetCfg.template;
  const sapaan = usedSapaan = getAutoSapaan();
  const templateCutoff = document.getElementById('template-editor-cutoff')?.value.trim() || DEFAULT_TEMPLATE_CUTOFF;
  reminderDayKey = isoDay(new Date());
  perbaikanSeen.clear();
  const manualCutOff = readManualCutOff();

  const batasMode = document.getElementById('setting-batas-mode')?.value || 'from_file';
  const batasDays = parseInt(document.getElementById('setting-batas-days')?.value || String(presetCfg.defaultBatasDays), 10) || 0;
  const fixedDateRaw = document.getElementById('setting-batas-date')?.value || '';
  const fixedDateFormatted = fixedDateRaw ? formatDateID(parseFlexibleDate(fixedDateRaw)) : '';

  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();

  const groups = [];
  const groupMap = new Map();

  state.rawRows.forEach((row, rowIdx) => {
    const namaRaw = m.nama >= 0 ? String(row[m.nama] ?? '').trim() : '';
    if (!namaRaw) return;

    const noSbg = m.noSbg >= 0 ? String(row[m.noSbg] ?? '').trim() : '-';
    const alamat = m.alamat >= 0 ? String(row[m.alamat] ?? '').trim() : '';
    const telpRaw = m.telp >= 0 ? String(row[m.telp] ?? '').trim() : '';
    const jtRaw = m.jatuhTempo >= 0 ? row[m.jatuhTempo] : '';
    const jtDate = parseFlexibleDate(jtRaw);
    const jtFormatted = jtDate ? formatDateID(jtDate) : String(jtRaw ?? '').trim();
    const jtLongFormatted = jtDate ? formatDateLongID(jtDate) : formatDateLongID(jtFormatted);
    const pinjamanVal = m.pinjaman >= 0 ? parseRupiahNumber(row[m.pinjaman]) : 0;
    const batasFileRaw = m.batasAkhir >= 0 ? row[m.batasAkhir] : '';
    const batasFileDate = parseFlexibleDate(batasFileRaw);
    const batasFileFormatted = batasFileDate ? formatDateID(batasFileDate) : String(batasFileRaw ?? '').trim();

    const phones = extractPhoneNumbers(telpRaw);
    const primaryWa = phones[0]?.wa || 'NO_PHONE';
    const normNama = namaRaw.toUpperCase().replace(/\s+/g, ' ');
    const creditInfo = parseCreditNumberInfo(noSbg);
    const prodTag = creditInfo.productKey !== 'unknown' ? creditInfo.productKey : state.activePreset;

    const gKey = shouldMerge
      ? `${normNama}|${primaryWa}|${jtFormatted}|${prodTag}`
      : `ROW_${rowIdx}|${normNama}|${noSbg}`;

    if (!groupMap.has(gKey)) {
      if (state.phoneChoiceMap[gKey] === undefined && m.pakaiHp2 >= 0) {
        const hp2Flag = String(row[m.pakaiHp2] ?? '').trim().toLowerCase();
        if (hp2Flag === 'ya' || hp2Flag === 'yes' || hp2Flag === 'true' || hp2Flag === '1') {
          state.phoneChoiceMap[gKey] = 1;
        }
      }

      const newGroup = {
        key: gKey,
        originalIndex: groups.length,
        nama: namaRaw,
        alamat,
        telpRaw,
        phones,
        jtDate,
        jtTime: jtDate ? jtDate.getTime() : Number.MAX_SAFE_INTEGER,
        jtFormatted,
        jtLongFormatted,
        batasFileFormatted,
        productKey: creditInfo.productKey,
        productCode: creditInfo.productCode,
        productLabel: creditInfo.productLabel,
        credits: [],
        totalPinjaman: 0
      };
      groupMap.set(gKey, newGroup);
      groups.push(newGroup);
    }

    const grp = groupMap.get(gKey);
    grp.credits.push({
      noSbg,
      tglKredit: m.tglKredit >= 0 ? row[m.tglKredit] : '',
      rubrik: m.rubrik >= 0 ? row[m.rubrik] : '',
      barang: m.barangJaminan >= 0 ? row[m.barangJaminan] : '',
      pinjaman: pinjamanVal,
      creditInfo
    });
    grp.totalPinjaman += pinjamanVal;
  });

  groups.forEach((grp) => {
    // Nomor baru dari Perbaikan Data (jika ada) diutamakan.
    const forcePerbaikan = applyPerbaikanToGroup(grp);
    // Pilihan manual (Pakai HP ke-2) diutamakan; jika belum dipilih, otomatis pakai nomor pertama yang bisa dikirim.
    const explicitChoice = state.phoneChoiceMap[grp.key];
    let choiceIdx = 0;
    if (forcePerbaikan) choiceIdx = 0;
    else if (explicitChoice === 1 && grp.phones.length > 1) choiceIdx = 1;
    else if (explicitChoice !== 0) {
      const autoIdx = grp.phones.findIndex(isPhoneSendable);
      choiceIdx = autoIdx >= 0 ? autoIdx : 0;
    }
    const activePhoneObj = grp.phones[choiceIdx] || grp.phones[0] || null;
    grp.activePhone = activePhoneObj;
    grp.activePhoneIdx = activePhoneObj ? grp.phones.indexOf(activePhoneObj) : -1;
    grp.noWaDate = activePhoneObj ? (state.noWaMap[activePhoneObj.wa] || '') : '';
    grp.isValidMobile = isPhoneSendable(activePhoneObj);
    grp.phoneProblem = !activePhoneObj
      ? 'Nomor kosong'
      : grp.noWaDate
        ? `Tidak terdaftar WA (ditandai ${grp.noWaDate})`
        : (activePhoneObj.issue || '');
    grp.phoneWarnings = activePhoneObj && activePhoneObj.warn ? [activePhoneObj.warn] : [];

    let diffDays = null;
    let statusJtText = 'akan jatuh tempo pada tanggal';
    if (grp.jtDate) {
      diffDays = Math.round((grp.jtTime - todayMidnight) / 86400000);
      if (diffDays < 0) {
        statusJtText = 'telah jatuh tempo pada tanggal';
      } else if (diffDays === 0) {
        statusJtText = 'jatuh tempo hari ini tanggal';
      } else {
        statusJtText = 'akan jatuh tempo pada tanggal';
      }
    }
    grp.diffDays = diffDays;

    // Tanggal cut off dari tanggal kredit. Bila beberapa kredit digabung, dipakai yang paling dekat.
    const cutOffs = grp.credits.map(c => getCutOffDate(c.tglKredit, grp.productKey, grp.jtFormatted)).filter(Boolean);
    grp.cutOff = cutOffs.length ? cutOffs.sort((a, b) => a - b)[0] : null;
    // Tanggal yang diisi petugas diutamakan
    grp.cutOffManual = Boolean(manualCutOff.active && grp.jtDate && dayDiff(grp.jtDate, manualCutOff.until) <= 0);
    if (grp.cutOffManual) grp.cutOff = manualCutOff.date;
    applyReminderStage(grp);
    const isSecondReminder = grp.reminderType === 'p2';

    let batasAkhirStr = '';
    const oldAutoBatas = addDaysToDateStr(grp.jtFormatted, (PRESET_CONFIGS[grp.productKey] || presetCfg).defaultBatasDays);
    if (state.batasOverrideMap[grp.key]) {
      const parsedOverride = parseFlexibleDate(state.batasOverrideMap[grp.key]);
      batasAkhirStr = parsedOverride ? formatDateID(parsedOverride) : state.batasOverrideMap[grp.key];
    } else if (batasMode === 'fixed_date' && fixedDateFormatted) {
      batasAkhirStr = fixedDateFormatted;
    } else if (batasMode === 'plus_days') {
      batasAkhirStr = addDaysToDateStr(grp.jtFormatted, batasDays);
    } else if (grp.cutOff && (!grp.batasFileFormatted || grp.batasFileFormatted === oldAutoBatas)) {
      batasAkhirStr = formatDateID(shiftDate(grp.cutOff, -CUTOFF_ONLINE_DAYS));
    } else {
      batasAkhirStr = grp.batasFileFormatted || addDaysToDateStr(grp.jtFormatted, batasDays);
    }
    // Produk tanpa batas akhir pembayaran online
    if (grp.productKey && PRESET_CONFIGS[grp.productKey] && !PRESET_CONFIGS[grp.productKey].hasBatasAkhir) {
      batasAkhirStr = '';
    }
    grp.batasAkhir = batasAkhirStr;

    // Susun {DaftarKredit} dengan label No. Surat tanpa menotalkan Uang Pinjaman
    let daftarKreditStr = '';
    if (grp.credits.length === 1) {
      const c = grp.credits[0];
      daftarKreditStr = `• No. Surat: *${c.noSbg}* — Uang Pinjaman: *${formatRupiah(c.pinjaman)}*`;
    } else {
      daftarKreditStr = grp.credits
        .map((c, idx) => `${idx + 1}. No. Surat: *${c.noSbg}* — Uang Pinjaman: *${formatRupiah(c.pinjaman)}*`)
        .join('\n');
    }

    const grpPresetCfg = (grp.productKey && PRESET_CONFIGS[grp.productKey])
      ? PRESET_CONFIGS[grp.productKey]
      : presetCfg;
    const effectiveTemplate = isSecondReminder ? templateCutoff : (grp.productKey && PRESET_CONFIGS[grp.productKey] && isDefaultPresetTemplate(templateStr))
      ? PRESET_CONFIGS[grp.productKey].template
      : templateStr;

    // Batas bayar online sudah lewat: kalimatnya diganti ajakan datang ke unit
    const batasDate = parseFlexibleDate(batasAkhirStr);
    const onlineClosed = !isSecondReminder && batasDate && dayDiff(todayMidnightDate(), batasDate) > 0;
    const messageTemplate = onlineClosed
      ? effectiveTemplate.replace(/([ \t]*)[^.,\n]*\{BatasAkhir\}\*?/gi, '$1Pembayaran online sudah ditutup. Silakan datang ke *{Unit}*')
      : effectiveTemplate;

    const finalMessage = messageTemplate
      .replace(/\{Sapaan\}/gi, sapaan)
      .replace(/\{Nama\}/gi, () => grp.nama)
      .replace(/\{Unit\}/gi, () => cabang)
      .replace(/\{Produk\}/gi, groupCustomerProductText(grp, grpPresetCfg.productText))
      .replace(/\{StatusJT\}/gi, statusJtText)
      .replace(/\{JatuhTempo\}/gi, () => grp.jtLongFormatted || grp.jtFormatted || '-')
      .replace(/\{InfoBayar\}/gi, () => buildInfoBayar(grp))
      .replace(/\{SetelahCutOff\}(\n\n)?/gi, (m, gap) => { const t = buildSetelahCutOff(grp, cabang); return t ? t + (gap || '') : ''; })
      .replace(/\{CutOff\}/gi, grp.cutOff ? formatCutOffText(lastOpenDay(grp.cutOff)) : '-')
      .replace(/\{BatasAkhir\}/gi, () => batasAkhirStr || '-')
      .replace(/\{DaftarKredit\}/gi, () => daftarKreditStr);

    grp.message = finalMessage;
    grp.waUrl = grp.isValidMobile
      ? `https://wa.me/${activePhoneObj.wa}?text=${encodeURIComponent(finalMessage)}`
      : '#';
  });

  // Peringatan: satu nomor dipakai beberapa nasabah berbeda
  const namesByWa = new Map();
  groups.forEach((grp) => {
    if (!grp.activePhone || !grp.activePhone.isMobile) return;
    const nm = String(grp.nama).toUpperCase().replace(/\s+/g, ' ').trim();
    if (!namesByWa.has(grp.activePhone.wa)) namesByWa.set(grp.activePhone.wa, new Set());
    namesByWa.get(grp.activePhone.wa).add(nm);
  });
  groups.forEach((grp) => {
    if (!grp.activePhone || !grp.activePhone.isMobile) return;
    const n = namesByWa.get(grp.activePhone.wa)?.size || 0;
    if (n > 1) grp.phoneWarnings.push(`Nomor dipakai ${n} nasabah berbeda`);
  });

  state.groupedItems = groups;
  renderCutoffRuleNote();
  adoptLegacyMarks();
  schedulePerbaikanSync();

  if (groups.length === 0) {
    state.selectedGroupKey = null;
  } else if (!state.selectedGroupKey || !groups.some(g => g.key === state.selectedGroupKey)) {
    state.selectedGroupKey = groups[0].key;
  }

  updateSummaryStats();
  renderTable();
  renderPreview();
}

function updateSummaryStats() {
  renderReminderCard();
  renderPacingCard();
}

// Daftar nasabah, dikelompokkan per tanggal jatuh tempo
function renderTable() {
  const tbody = document.getElementById('nasabah-tbody');
  const query = (document.getElementById('search-input')?.value || '').trim().toLowerCase();
  const produkFilter = document.getElementById('filter-produk')?.value || 'all';
  const sortMode = document.getElementById('sort-jatuh-tempo')?.value || 'jt_asc';
  const countEl = document.getElementById('list-count');
  const total = state.groupedItems.length;
  const setCount = (n) => {
    const of = reminderFilter === 'gone' ? state.goneRows.length : total;
    countEl.innerHTML = `${n === of ? '' : `${n} dari `}<b id="stat-total">${of}</b> nasabah`;
  };

  if (reminderFilter === 'gone') {
    const gone = renderGoneRowsHtml(query);
    setCount(gone.total);
    tbody.innerHTML = gone.html || emptyListHtml('Tidak ada nasabah pada kelompok ini.');
    return;
  }

  let filtered = state.groupedItems.filter(g => {
    if (reminderFilter !== 'all' && listGroupOf(g) !== reminderFilter) return false;

    if (produkFilter === 'merged') {
      if (g.credits.length <= 1) return false;
    } else if (produkFilter !== 'all') {
      const matchesProduct = g.productKey === produkFilter ||
        g.credits.some(c => c.creditInfo && c.creditInfo.productKey === produkFilter);
      if (!matchesProduct) return false;
    }

    if (query) {
      const sbgAll = g.credits.map(c => c.noSbg).join(' ').toLowerCase();
      const phoneAll = g.phones.map(p => p.display + ' ' + p.wa).join(' ').toLowerCase();
      const match = g.nama.toLowerCase().includes(query) ||
        sbgAll.includes(query) ||
        phoneAll.includes(query) ||
        g.jtFormatted.toLowerCase().includes(query) ||
        (g.jtLongFormatted || '').toLowerCase().includes(query);
      if (!match) return false;
    }
    return true;
  });

  if (sortMode === 'jt_desc') {
    filtered = [...filtered].sort((a, b) => {
      const aVal = a.jtTime === Number.MAX_SAFE_INTEGER ? -Number.MAX_SAFE_INTEGER : a.jtTime;
      const bVal = b.jtTime === Number.MAX_SAFE_INTEGER ? -Number.MAX_SAFE_INTEGER : b.jtTime;
      return bVal - aVal || a.originalIndex - b.originalIndex;
    });
  } else if (sortMode === 'jt_nearest_today') {
    filtered = [...filtered].sort((a, b) => {
      const distA = a.diffDays === null ? 999999 : Math.abs(a.diffDays);
      const distB = b.diffDays === null ? 999999 : Math.abs(b.diffDays);
      if (distA !== distB) return distA - distB;
      const prefA = (a.diffDays !== null && a.diffDays >= 0) ? 0 : 1;
      const prefB = (b.diffDays !== null && b.diffDays >= 0) ? 0 : 1;
      return prefA - prefB || a.originalIndex - b.originalIndex;
    });
  } else if (sortMode !== 'asli') {
    filtered = [...filtered].sort((a, b) => a.jtTime - b.jtTime || a.originalIndex - b.originalIndex);
  }

  setCount(filtered.length);
  if (filtered.length === 0) {
    tbody.innerHTML = total === 0
      ? emptyListHtml('Masukkan laporan jatuh tempo dulu, pesannya akan tersusun di sini.', `<button type="button" data-onclick="switchMainTab('converter')" class="kt-btn kt-pri mt-3">Masukkan laporan</button>`)
      : emptyListHtml('Tidak ada nasabah yang cocok dengan pencarian atau saringan ini.');
    return;
  }

  // Yang akan cut off selalu di atas, dikelompokkan menurut tanggal cut off-nya
  const urgent = filtered.filter(g => g.stage === 'cutoff' && g.isValidMobile).sort((a, b) => a.cutOff - b.cutOff);
  const rest = filtered.filter(g => !urgent.includes(g));
  const heading = (txt) => urgent.length && rest.length ? `<h2 class="kt-kelompok">${txt}</h2>` : '';
  tbody.innerHTML =
    heading('Akan cut off') + dateStubsHtml(urgent, g => g.cutOff, nasabahRowHtml, true) +
    heading('Jatuh tempo') + dateStubsHtml(rest, g => g.jtDate, nasabahRowHtml);
}

function emptyListHtml(text, action = '') {
  return `<div class="kt-box px-5 py-10 text-center"><p class="kt-sub">${escapeHtml(text)}</p>${action}</div>`;
}

function groupProductText(g) {
  const label = productShortLabel(g.productKey) || g.productLabel || productShortLabel(state.activePreset);
  return g.credits.length > 1 ? `${label}, ${g.credits.length} surat` : label;
}

// Sebab nomor tidak bisa dikirimi, dalam dua-tiga kata; penjelasan lengkapnya ada di pratinjau
function shortPhoneProblem(g) {
  if (!g.activePhone) return 'Nomor kosong';
  if (g.noWaDate) return 'Tidak ada WA';
  return /rumah/i.test(g.phoneProblem) ? 'Telepon rumah' : 'Nomor tidak valid';
}

function nasabahRowHtml(g) {
  const key = escapeHtml(g.key);
  const isSent = isGroupSent(g);
  const done = isSent && g.isValidMobile;
  const sentTime = isSent ? groupSentLabel(g).replace(':', '.') : '';
  const link = (cls, text) => `<a href="${escapeHtml(g.waUrl)}" target="_blank" rel="noopener noreferrer" data-key="${key}" data-onclick="handleRowSendClick(event, this.dataset.key)" class="pacing-send ${cls}">${text}</a>`;

  let action;
  if (!g.isValidMobile) {
    action = `<div class="kt-st !text-[#b3261e]">${shortPhoneProblem(g)}</div><button type="button" data-key="${key}" data-onclick="openPerbaikanFor(this.dataset.key)" class="kt-link">Perbaiki nomor</button>`;
  } else if (g.sentEarlier) {
    action = `<div class="kt-st" title="Lepas ceklisnya bila memang perlu dikirim ulang.">Diingatkan<br>${escapeHtml(sentTime)}</div>`;
  } else if (isSent) {
    action = `<div class="kt-st">Terkirim ${escapeHtml(sentTime === 'Terkirim' ? '' : sentTime)}</div>${link('kt-link', 'Kirim ulang')}`;
  } else {
    action = g.stage === 'cutoff' ? link('kt-btn kt-gold', g.riwayat && g.riwayat.p1 ? 'Ingatkan lagi' : 'Kirim WA') : link('kt-btn kt-pri', 'Kirim WA');
  }

  const phone = g.activePhone ? escapeHtml(g.activePhone.display) : 'Nomor kosong';
  const notes = [];
  if (g.stage === 'cutoff') {
    const p1 = g.riwayat && formatRiwayatTime(g.riwayat.p1);
    notes.push(['', `Jatuh tempo ${g.jtDate ? `${g.jtDate.getDate()} ${(BULAN_ID[g.jtDate.getMonth()] || '').slice(0, 3)}` : '-'}`]);
    if (p1) notes.push(['pc', `Diingatkan ${p1}`]);
  }
  if (!g.jtDate && isBadDate(g.jtFormatted)) notes.push(['soal', `Tanggal jatuh tempo belum benar: ${g.jtFormatted}`]);
  if (g.perbaikanNote) notes.push([g.perbaikanNote.tone === 'warn' ? 'soal' : 'baik', g.perbaikanNote.text]);
  g.phoneWarnings.forEach(w => notes.push(['', w]));

  return `<div data-key="${key}" data-onclick="selectNasabah(this.dataset.key)" class="kt-org ${g.key === state.selectedGroupKey ? 'pil' : ''} ${done ? 'selesai' : ''}">
    <input type="checkbox" ${isSent ? 'checked' : ''} data-key="${key}" data-onclick="event.stopPropagation()" data-onchange="toggleChecklist(this.dataset.key, this.checked)" aria-label="Sudah dikirim: ${escapeHtml(g.nama)}" class="kt-cek ${g.isValidMobile ? '' : 'kosong'}" />
    <div class="kt-isi">
      <button type="button" class="kt-nama">${escapeHtml(g.nama)}</button>
      <div class="kt-ket pc">${phone}</div>
      <div class="kt-ket hp">${escapeHtml(groupProductText(g))}<br>${formatRupiah(g.totalPinjaman)}</div>
      ${notes.map(([cls, t]) => `<div class="kt-ket ${cls}">${escapeHtml(t)}</div>`).join('')}
    </div>
    <div class="kt-uang">${formatRupiah(g.totalPinjaman)}<small>${escapeHtml(groupProductText(g))}</small></div>
    <div class="kt-aksi" data-onclick="event.stopPropagation()">${action}</div>
  </div>`;
}

function formatWhatsAppBubbleHtml(rawText) {
  let safe = escapeHtml(rawText);
  safe = safe.replace(/\*([^*]+)\*/g, '<strong>$1</strong>');
  safe = safe.replace(/_([^_]+)_/g, '<em>$1</em>');
  safe = safe.replace(/\n/g, '<br />');
  return safe;
}

function renderPreview() {
  const grp = state.groupedItems.find(g => g.key === state.selectedGroupKey) || null;
  const el = (id) => document.getElementById(id);
  const sendBtn = el('preview-btn-send');
  const fixBtn = el('preview-btn-fix');
  const noWaBtn = el('preview-btn-nowa');
  el('preview-sheet').classList.toggle('kosong', !grp);
  el('preview-stage').classList.toggle('hidden', !grp || grp.reminderType !== 'p2');

  if (!grp) {
    closePreviewSheet();
    el('preview-recipient-name').textContent = 'Pratinjau pesan';
    el('preview-recipient-phone').textContent = 'Pilih nasabah untuk membaca pesannya';
    el('preview-bubble-text').textContent = '';
    el('preview-rinci').innerHTML = '';
    return;
  }

  const now = new Date();
  el('preview-time').textContent = `${String(now.getHours()).padStart(2, '0')}.${String(now.getMinutes()).padStart(2, '0')}`;
  el('preview-recipient-name').textContent = grp.nama;
  el('preview-recipient-phone').textContent = grp.activePhone
    ? `${grp.activePhone.display}${grp.phoneProblem ? `. ${grp.phoneProblem}` : ''}`
    : 'Nomor telepon kosong';
  el('preview-recipient-phone').classList.toggle('soal', !grp.isValidMobile);
  if (state.lastPreviewKey !== grp.key) {
    el('preview-scroll').scrollTop = 0;
    state.lastPreviewKey = grp.key;
  }
  el('preview-bubble-text').innerHTML = formatWhatsAppBubbleHtml(grp.message);
  el('preview-rinci').innerHTML = previewDetailsHtml(grp);

  noWaBtn.classList.toggle('hidden', !(grp.activePhone && grp.activePhone.isMobile));
  noWaBtn.classList.toggle('bahaya', !grp.noWaDate);
  noWaBtn.textContent = grp.noWaDate ? 'Batalkan tanda tidak ada WA' : 'Nomor tidak ada WA';

  sendBtn.classList.toggle('hidden', !grp.isValidMobile);
  fixBtn.classList.toggle('hidden', grp.isValidMobile);
  sendBtn.href = grp.isValidMobile ? grp.waUrl : '#';
  sendBtn.classList.toggle('opacity-50', grp.sentEarlier);
  sendBtn.textContent = grp.sentEarlier ? `Sudah diingatkan ${groupSentLabel(grp)}`
    : isGroupSent(grp) ? 'Kirim ulang lewat WhatsApp' : 'Kirim lewat WhatsApp';
}

// Rincian di bawah pesan: surat, batas akhir (bisa diubah), pilihan nomor, dan riwayat
function previewDetailsHtml(g) {
  const key = escapeHtml(g.key);
  const line = (label, value) => `<div class="k"><span>${label}</span>${value}</div>`;
  const text = (label, value) => line(label, `<span>${escapeHtml(value)}</span>`);
  const out = g.credits.map(c => text(`No. Surat ${escapeHtml(c.noSbg || '-')}`, formatRupiah(c.pinjaman)));
  out.push(text('Jatuh tempo', g.jtLongFormatted || g.jtFormatted || '-'));

  const presetHas = PRESET_CONFIGS[g.productKey] || PRESET_CONFIGS[state.activePreset];
  if (presetHas?.hasBatasAkhir) {
    out.push(line(`<label for="preview-batas">Batas bayar online</label>`,
      `<input type="text" id="preview-batas" value="${escapeHtml(g.batasAkhir)}" data-key="${key}" data-onchange="updateRowBatasAkhir(this.dataset.key, this.value)" class="kt-field" />`));
  }
  if (g.cutOff) out.push(text('Cut off', formatDateLongID(g.cutOff)));
  if (g.phones.length > 1 && !(g.perbaikanNote && g.activePhoneIdx === 0)) {
    out.push(line('Nomor kedua', `<label class="inline-flex items-center gap-2 cursor-pointer py-0.5"><input type="checkbox" ${g.activePhoneIdx === 1 ? 'checked' : ''} data-key="${key}" data-onchange="toggleSecondPhone(this.dataset.key, this.checked)" class="w-[18px] h-[18px] accent-[#137a50]" />Pakai ${escapeHtml(g.phones[1].display)}</label>`));
  }
  const h = g.riwayat || {};
  if (h.p1) out.push(text('Pengingat pertama', formatRiwayatTime(h.p1) || 'Terkirim'));
  if (h.p2) out.push(text('Pengingat kedua', formatRiwayatTime(h.p2) || 'Terkirim'));
  return out.join('');
}

// ---- Pratinjau di HP: lembar dari bawah layar ----
const previewSheetMq = window.matchMedia('(max-width: 1023px)');

function isPreviewSheetOpen() {
  return document.getElementById('preview-sheet').classList.contains('buka');
}

function openPreviewSheet() {
  if (!previewSheetMq.matches) return;
  const sheet = document.getElementById('preview-sheet');
  sheet.classList.add('buka');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'preview-recipient-name');
  document.body.style.overflow = 'hidden';
  document.getElementById('preview-scroll').scrollTop = 0;
  document.getElementById('preview-btn-close').focus({ preventScroll: true });
}

function closePreviewSheet() {
  if (!isPreviewSheetOpen()) return;
  const sheet = document.getElementById('preview-sheet');
  sheet.classList.remove('buka');
  ['role', 'aria-modal', 'aria-labelledby'].forEach(a => sheet.removeAttribute(a));
  document.body.style.overflow = '';
  document.querySelector('#nasabah-tbody .kt-org.pil .kt-nama')?.focus({ preventScroll: true });
}
previewSheetMq.addEventListener('change', (e) => { if (!e.matches) closePreviewSheet(); });

// ---- Panel "Ubah template pesan" ----
function toggleTemplatePanel(show) {
  const panel = document.getElementById('template-panel');
  const open = typeof show === 'boolean' ? show : panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !open);
  const btn = document.getElementById('btn-template');
  btn.setAttribute('aria-expanded', String(open));
  btn.textContent = open ? 'Tutup template' : 'Ubah template pesan';
  if (open && !tourState.active) panel.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

// ==================== USER INTERACTIONS HALAMAN 2 ====================
function handleProdukFilterChange() {
  const val = document.getElementById('filter-produk')?.value || 'all';
  if (val !== 'all' && PRESET_CONFIGS[val]) {
    const editorText = document.getElementById('template-editor')?.value || '';
    selectPreset(val, isDefaultPresetTemplate(editorText));
  } else {
    renderTable();
  }
  scheduleSaveWorkspace(['main']);
}

function selectNasabah(key) {
  state.selectedGroupKey = key;
  renderTable();
  renderPreview();
  openPreviewSheet();
  scheduleSaveWorkspace(['main']);
}

function toggleSecondPhone(key, useSecond) {
  state.phoneChoiceMap[key] = useSecond ? 1 : 0;
  state.selectedGroupKey = key;
  recomputeAndRender();
  scheduleSaveWorkspace(['main']);
  showToast(useSecond ? 'Beralih ke Nomor HP ke-2.' : 'Menggunakan Nomor HP ke-1.');
}

function updateRowBatasAkhir(key, newVal) {
  if (isBadDate(newVal)) showToast('Tanggal belum benar, batas bayar tidak diubah. Contoh: 25-12-2026.', 'warning');
  else state.batasOverrideMap[key] = newVal.trim();
  state.selectedGroupKey = key;
  recomputeAndRender();
  scheduleSaveWorkspace(['main']);
}

function toggleChecklist(key, isChecked) {
  const grp = state.groupedItems.find(g => g.key === key);
  if (isChecked) {
    markGroupSent(grp);
  } else {
    unmarkGroupSent(grp);
  }
  recomputeAndRender();
  scheduleSaveWorkspace(['main']);
  if (isChecked) maybeShowClearPrompt();
}

function toggleNoWa(key) {
  const grp = state.groupedItems.find(g => g.key === key);
  if (!grp || !grp.activePhone || !grp.activePhone.isMobile) return;
  const wa = grp.activePhone.wa;
  const display = grp.activePhone.display;
  if (state.noWaMap[wa]) {
    delete state.noWaMap[wa];
    showToast(`Tanda "Tidak ada WA" untuk ${display} dihapus.`);
  } else {
    state.noWaMap[wa] = formatDateID(new Date());
    unmarkGroupSent(grp);
    const hasOther = grp.phones.some(p => p.wa !== wa && isPhoneSendable(p));
    showToast(hasOther
      ? `${display} ditandai "Tidak ada WA". Beralih ke nomor HP lain nasabah ini.`
      : `${display} ditandai "Tidak ada WA" dan akan dilewati di laporan berikutnya.`, 'warning');
  }
  state.selectedGroupKey = key;
  recomputeAndRender();
  scheduleSaveWorkspace(['main', 'nowa']);
}

function toggleNoWaSelected() {
  if (!state.selectedGroupKey) {
    showToast('Pilih nasabah terlebih dahulu.', 'warning');
    return;
  }
  toggleNoWa(state.selectedGroupKey);
}

function markSentOnSendClick(key) {
  markGroupSent(state.groupedItems.find(g => g.key === key));
  state.selectedGroupKey = key;
  updateSummaryStats();
  renderTable();
  renderPreview();
  closePreviewSheet();
  scheduleSaveWorkspace(['main']);
  maybeShowClearPrompt();
}

function resetSentHistory() {
  // Hanya tanda hari ini yang direset. Pengingat yang terkirim di hari lain tetap tercatat.
  let kept = 0;
  state.groupedItems.forEach(g => {
    if (!isGroupSent(g)) return;
    if (g.sentEarlier) kept++;
    else unmarkGroupSent(g);
  });
  recomputeAndRender();
  scheduleSaveWorkspace(['main']);
  showToast(kept
    ? `Tanda hari ini direset. ${kept} nasabah yang sudah diingatkan di hari sebelumnya tetap tercatat.`
    : 'Semua tanda Checklist telah direset.');
}

function copyMessageByKey(key) {
  const grp = state.groupedItems.find(g => g.key === key);
  if (!grp) return;
  copyTextToClipboard(grp.message, `Pesan untuk ${grp.nama} berhasil disalin!`);
}

function copySelectedMessage() {
  const grp = state.groupedItems.find(g => g.key === state.selectedGroupKey);
  if (!grp) {
    showToast('Pilih nasabah terlebih dahulu.', 'warning');
    return;
  }
  copyTextToClipboard(grp.message, `Pesan untuk ${grp.nama} berhasil disalin!`);
}

function handlePreviewSendClick(e) {
  const grp = state.groupedItems.find(g => g.key === state.selectedGroupKey);
  if (!grp || !grp.isValidMobile) {
    e.preventDefault();
    showToast('Nomor HP nasabah tidak valid untuk WhatsApp.', 'warning');
    return;
  }
  if (grp.sentEarlier) {
    e.preventDefault();
    showToast('Nasabah ini sudah diingatkan. Lepas ceklisnya bila memang perlu dikirim ulang.', 'info');
    return;
  }
  handleRowSendClick(e, grp.key);
}

function handleRowSendClick(e, key) {
  refreshReminderDay(); // sapaan dan tanggal di pesan mengikuti saat tombol ditekan
  const grp = state.groupedItems.find(g => g.key === key);
  const link = e.target.closest('a');
  if (link && grp && grp.isValidMobile) link.href = grp.waUrl;
  if (isDemoGroup(grp)) {
    // Data contoh: jangan buka WhatsApp ke nomor fiktif, cukup simulasikan checklist
    e.preventDefault();
    markSentOnSendClick(key);
    showToast('Ini data contoh: WhatsApp tidak dibuka, status ditandai terkirim sebagai simulasi.');
    return;
  }
  if (isPacingPaused()) {
    // Sedang jeda: WhatsApp belum dibuka. Tampilkan jendela jeda; petugas tetap bisa memilih "Tetap kirim".
    e.preventDefault();
    pacingPendingKey = key;
    openPacingPauseModal();
    return;
  }
  markSentOnSendClick(key);
  recordPacingSend();
}

function exportRiwayat(v) {
  if (!v) return '';
  if (v === 'lama') return 'Terkirim';
  return `${formatDateID(parseFlexibleDate(v.slice(0, 10)))} ${v.slice(11, 16)}`;
}

function exportExcelBlast() {
  if (state.groupedItems.length === 0) {
    showToast('Belum ada data nasabah untuk diekspor.', 'warning');
    return;
  }
  if (typeof XLSX === 'undefined') {
    showToast('Library Excel belum siap.', 'error');
    return;
  }

  const headers = [
    'No', 'Nama Nasabah', 'No. Surat', 'Uang Pinjaman', 'Nomor WA Aktif',
    'Tgl. Jatuh Tempo', 'Batas Akhir', 'Status Nomor', 'Catatan Nomor', 'Checklist Terkirim',
    'Pesan WhatsApp', 'Link Direct WA', 'Pengingat 1', 'Pengingat 2', 'Cut Off'
  ];

  const matrix = [headers];
  state.groupedItems.forEach((g, idx) => {
    const upExport = g.credits.length === 1
      ? (g.credits[0]?.pinjaman || 0)
      : g.credits.map(c => formatRupiah(c.pinjaman)).join(', ');

    matrix.push([
      idx + 1,
      g.nama,
      g.credits.map(c => c.noSbg).join(', '),
      upExport,
      g.activePhone ? g.activePhone.display : '',
      g.jtLongFormatted || g.jtFormatted,
      g.batasAkhir || '-',
      g.isValidMobile ? 'Siap Kirim' : (g.noWaDate ? 'Tidak ada WA' : (g.phoneProblem || 'Bukan No. HP')),
      [g.perbaikanNote ? g.perbaikanNote.text : '', ...g.phoneWarnings].filter(Boolean).join('; '),
      isGroupSent(g) ? `Sudah (${groupSentLabel(g)})` : 'Belum',
      g.message,
      g.isValidMobile ? g.waUrl : '',
      exportRiwayat(g.riwayat && g.riwayat.p1),
      exportRiwayat(g.riwayat && g.riwayat.p2),
      g.cutOff ? formatDateID(g.cutOff) : ''
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(matrix);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Laporan WA Blast');
  XLSX.writeFile(wb, `Laporan_WA_Pegadaian_${formatDateID(new Date())}.xlsx`);
  showToast('Laporan Excel (.xlsx) berhasil diekspor!');
}
