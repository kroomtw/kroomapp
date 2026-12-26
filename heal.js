// 🩹 黑屏自動修復：App 自己看「頁面有沒有起來、畫面是不是整片黑」，壞了就由輕到重清快取（以前要玩家自己開 %APPDATA%\K ROOM 全部刪掉）。
//   1 重抓網頁：清 HTTP／程式碼快取後重新載入（不重開、不登出）
//   2 重開 App：啟動時、Chromium 還沒打開檔案之前，刪掉網頁與顯示卡（著色器）快取；整片黑的話同時關掉「解除螢幕更新率限制」
//   3 問玩家：連登入和設定一起清（要重新登入）
// 任何一級都不動 IndexedDB：玩家的表演錄影、手機錄影、塗鴉草稿只存在那裡，刪了救不回來。config.json（站台、裝置代碼、開關）、window.json 也保留。
// 只在頁面起來之前和主選單／登入畫面判斷；進了場地就不判斷（有些場地本來就會全黑）。1、2 級各 6 小時最多一次，不會一直重開。
// 上一次偵測到壞掉、到關掉都沒恢復（玩家等不及先關）→ 這次啟動先做第 2 級的清除。紀錄在 <userData>/heal.json。
const fs = require('fs');
const path = require('path');

const AGAIN = 6 * 3600_000;
/** 可以重新產生的快取（第 2 級） */
const CACHES = ['Cache', 'Code Cache', 'GPUCache', 'ShaderCache', 'GrShaderCache', 'GraphiteDawnCache', 'DawnCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'GPUPersistentCache', 'Shared Dictionary'];
/** 第 3 級清掉其他全部（等於玩家手動刪整個資料夾），只留這些：玩家的錄影／草稿、App 設定（部分，見 cleanConfig）、更新用的識別碼、當機紀錄、正在使用中的檔案 */
const KEEP = ['IndexedDB', 'config.json', 'heal.json', '.updaterId', 'Crashpad', 'Local State', 'lockfile', 'DevToolsActivePort'];
/** 第 3 級：會影響畫面的開關（解除更新率限制、VR）回到預設；裝置代碼、站台、測試版更新照舊 */
const cleanConfig = ({ unlockFps, vr, ...rest }) => rest;

const TEXT = {
  zh: { m: 'K ROOM 的畫面沒有正常顯示', d: '已經自動清過快取，還是沒有畫面。可以再清除登入狀態和設定試試：要重新登入，錄影和塗鴉草稿會保留。', d2: '登入狀態和設定也清過了，還是沒有畫面。請更新顯示卡驅動程式，或重新開機後再試。', manual: '畫面全黑或怪怪的時候可以用。App 會重新啟動。', soft: '清除快取', all: '清除快取並登出', re: '重新啟動', no: '先不要', keep: '「清除快取」不會登出，但會關掉「解除螢幕更新率限制」。「清除快取並登出」還會把設定恢復預設。錄影和塗鴉草稿都會保留。', title: '修復畫面' },
  en: { m: 'K ROOM is not showing its picture', d: 'The cache was already cleared, but there is still no picture. You can also clear your sign-in and settings: you will need to sign in again. Recordings and doodle drafts are kept.', d2: 'Your sign-in and settings were cleared too, but there is still no picture. Please update your graphics driver, or restart the computer and try again.', manual: 'Use this when the picture is black or broken. The app will restart.', soft: 'Clear cache', all: 'Clear cache and sign out', re: 'Restart', no: 'Not now', keep: '"Clear cache" keeps you signed in, but turns off the unlimited refresh rate setting. "Clear cache and sign out" also clears settings. Recordings and doodle drafts are always kept.', title: 'Repair the picture' },
  ja: { m: 'K ROOM の画面が正しく表示されていません', d: 'キャッシュは自動で削除しましたが、まだ表示されません。ログイン状態と設定も削除して試せます（再ログインが必要です）。録画と落書きの下書きは残ります。', d2: 'ログイン状態と設定も削除しましたが、まだ表示されません。グラフィックドライバーを更新するか、パソコンを再起動してからお試しください。', manual: '画面が真っ黒なときや表示がおかしいときに使えます。アプリは再起動します。', soft: 'キャッシュを削除', all: 'キャッシュを削除してログアウト', re: '再起動', no: '今はしない', keep: '「キャッシュを削除」ではログアウトしませんが、リフレッシュレート制限の解除はオフになります。「キャッシュを削除してログアウト」では設定も削除します。録画と落書きの下書きは残ります。', title: '画面を修復' },
  ko: { m: 'K ROOM 화면이 정상적으로 표시되지 않습니다', d: '캐시를 자동으로 지웠지만 아직 화면이 나오지 않습니다. 로그인 상태와 설정도 지워 볼 수 있습니다(다시 로그인해야 합니다). 녹화와 낙서 초안은 유지됩니다.', d2: '로그인 상태와 설정도 지웠지만 아직 화면이 나오지 않습니다. 그래픽 드라이버를 업데이트하거나 컴퓨터를 다시 시작한 뒤 시도해 주세요.', manual: '화면이 검거나 이상할 때 사용할 수 있습니다. 앱이 다시 시작됩니다.', soft: '캐시 지우기', all: '캐시 지우고 로그아웃', re: '다시 시작', no: '나중에', keep: '「캐시 지우기」는 로그인을 유지하지만 화면 주사율 제한 해제는 꺼집니다. 「캐시 지우고 로그아웃」은 설정도 지웁니다. 녹화와 낙서 초안은 유지됩니다.', title: '화면 복구' },
};
const textFor = (lang) => TEXT[String(lang || '').slice(0, 2).toLowerCase()] || TEXT.en;

/** 整張圖有沒有東西：BGRA 的點裡面，亮度夠的不到 0.4% ＝ 全黑（背景色 #07060d 也算黑） */
function isBlack(bgra) {
  let lit = 0; const n = Math.floor(bgra.length / 4); if (!n) return false;
  for (let i = 0; i < n * 4; i += 4) if (Math.max(bgra[i], bgra[i + 1], bgra[i + 2]) >= 40) lit++;
  return lit / n < 0.004;
}

/** 啟動時要清哪一級（'' ＝ 不用）：上次排定的；或上次偵測到壞掉、到關掉都沒恢復 */
function planFor(s, now) {
  if (s.purge === 'cache' || s.purge === 'all') return s.purge;
  const b = s.boot;
  return b && !b.ok && b.bad && now - (s.l2 || 0) > AGAIN ? 'cache' : '';
}

/** 頁面的狀態：none ＝ 主程式沒跑起來、wait ＝ 跑了但什麼都還沒畫、menu ＝ 登入／主選單、up ＝ 其他畫面（場地、公告、錯誤訊息…） */
const PROBE = `(() => {
  if (document.querySelector('.entry')) return 'menu';
  const own = new Set(['css3d', 'gl', 'css3d-top', 'ui', 'build-tag']);
  const drawn = [...document.body.children].some((e) => !own.has(e.id) && !/^(SCRIPT|STYLE|LINK|NOSCRIPT|TEMPLATE)$/.test(e.tagName) && e.getClientRects().length);
  if (drawn || document.getElementById('ui')?.childElementCount) return 'up';
  return document.getElementById('build-tag') || !document.getElementById('gl') ? 'wait' : 'none';
})()`;

function create({ app, session, net, dialog, isApp, start, keepRoom, readJson, writeJson, stayQuiet = false }) {
  const dir = app.getPath('userData'), file = path.join(dir, 'heal.json');
  const fast = !app.isPackaged && +process.env.KROOM_HEAL_SPEED || 1;   // （測試用：把等待時間除以這個數）
  const s = readJson(file), T = () => textFor(app.getLocale());
  const save = () => writeJson(file, s);
  const note = (what) => { console.warn('heal', what); s.log = [...(Array.isArray(s.log) ? s.log : []), { t: new Date().toISOString(), what }].slice(-20); save(); };

  /** 啟動最早的時候呼叫（拿到單一執行的鎖之後、app ready 之前）：檔案還沒被 Chromium 打開才刪得掉 */
  function atStart() {
    const plan = planFor(s, Date.now()); s.purge = '';
    if (plan) {
      const failed = [];
      let all = []; if (plan === 'all') try { all = fs.readdirSync(dir).filter((d) => !KEEP.includes(d)); } catch { /* unreadable: the caches at least */ }
      for (const d of new Set([...CACHES, ...all])) {
        try { fs.rmSync(path.join(dir, d), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (e) { failed.push(`${d}:${e.code || 'error'}`); }
      }
      s.l2 = Date.now(); if (plan === 'all') s.l3 = Date.now();
      note(`start: cleared ${plan}${failed.length ? ` (not removed: ${failed.join(', ')})` : ''}`);
    }
    s.boot = { at: Date.now(), ok: false, bad: false }; save();
  }
  /** 關掉「解除螢幕更新率限制」（關閉垂直同步在某些顯示卡上會整片黑；開關啟動時才讀，所以要重開）；本來就沒開 → false */
  function vsyncBack() { const f = path.join(dir, 'config.json'), c = readJson(f); if (!c.unlockFps) return false; writeJson(f, { ...c, unlockFps: false }); return true; }
  async function restart(purge) {
    s.purge = purge; save();
    if (purge === 'all') { const f = path.join(dir, 'config.json'), c = readJson(f); if (c.unlockFps || c.vr) writeJson(f, cleanConfig(c)); }
    if (purge !== 'all') await Promise.race([keepRoom().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);   // （頁面卡死時不會一直等）
    // （不把開啟時的 kroom:// 連結再帶一次：裡面的代碼只能用一次）
    app.relaunch({ args: process.argv.slice(1).filter((a) => !/^(kroom|discord-\d+):/i.test(a)) }); app.exit(0);
  }
  /** 壞掉當下的環境（heal.json 的 diag）：玩家回報時看得出是不是某種顯示卡／驅動／開關 */
  async function diagnose(why) {
    const c = readJson(path.join(dir, 'config.json')), g = await Promise.race([app.getGPUInfo('complete').catch(() => null), new Promise((r) => setTimeout(() => r(null), 3000))]);
    let features = null; try { features = app.getGPUFeatureStatus(); } catch { /* no gpu process */ }
    s.diag = { t: new Date().toISOString(), why, app: app.getVersion(), os: require('os').release(), unlockFps: !!c.unlockFps, vr: !!c.vr, gpu: (g?.gpuDevice || []).map((d) => ({ name: d.deviceString, driver: d.driverVersion, active: d.active })), features }; save();
  }
  const reachable = async () => { try { return (await net.fetch(new URL('/', start).href, { cache: 'no-store', signal: AbortSignal.timeout(8000) })).ok; } catch { return false; } };

  let asked = false, asking = false;
  async function ask(win, manual) {
    if (asking || win.isDestroyed()) return; asking = true;
    try {
      const x = T(), spent = !manual && Date.now() - (s.l3 || 0) < AGAIN;
      const buttons = manual ? [x.soft, x.all, x.no] : [spent ? x.re : x.all, x.no], cancelId = buttons.length - 1;
      const { response: r } = await dialog.showMessageBox(win, { type: manual ? 'question' : 'warning', title: 'K ROOM', message: manual ? x.title : x.m, detail: manual ? `${x.manual}\n\n${x.keep}` : spent ? x.d2 : x.d, buttons, defaultId: manual ? 0 : cancelId, cancelId, noLink: true });
      if (r === cancelId) return;
      const purge = manual ? (r === 0 ? 'cache' : 'all') : spent ? '' : 'all', unlocked = manual && purge === 'cache' && vsyncBack();
      note(`player: ${manual ? 'manual ' : ''}${purge || 'restart'}${unlocked ? ', unlockFps off' : ''}`); await restart(purge);
    } finally { asking = false; }
  }

  function watch(win) {
    const wc = win.webContents; let since = 0, black = 0, busy = false, done = false, fixing = false, menuAt = 0;
    const fresh = () => { since = Date.now(); black = 0; menuAt = 0; };
    const within = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
    wc.on('did-navigate', (_e, url) => { if (isApp(url)) fresh(); else since = 0; });

    async function bad(why) {
      if (!(await reachable())) { fresh(); return; }   // （伺服器連不上：不是快取的問題）
      if (win.isDestroyed()) return;
      s.boot.bad = true; await diagnose(why); if (win.isDestroyed()) return;
      const now = Date.now();
      if (why !== 'black' && now - (s.l1 || 0) > AGAIN) {   // （畫面全黑是顯示卡那邊，重抓網頁沒有用：直接第 2 級）
        s.l1 = now; note(`${why}: reload without cache`);
        const ses = session.defaultSession;
        await within(Promise.allSettled([ses.clearCache(), ses.clearCodeCaches({}), ses.clearStorageData({ storages: ['shadercache'] })]), 10_000);
        if (!win.isDestroyed()) { fresh(); wc.reloadIgnoringCache(); }
        return;
      }
      // （剛關掉更新率開關時，就算 6 小時內清過也再重開一次：關了之後就不會再走到這裡，不會一直重開）
      const unlocked = why === 'black' && vsyncBack();
      if (unlocked || now - (s.l2 || 0) > AGAIN) { note(`${why}: restart, clear caches${unlocked ? ', unlockFps off' : ''}`); await restart('cache'); return; }
      if (asked || stayQuiet) { save(); return; }
      asked = true; note(`${why}: ask`); await ask(win, false); fresh();
    }
    async function tick() {
      if (busy || fixing || done || !since || win.isDestroyed() || wc.isCrashed()) return; busy = true;
      try {
        const at = since, st = await within(wc.executeJavaScript(PROBE).catch(() => null), 4000), age = (Date.now() - at) * fast;
        if (win.isDestroyed() || at !== since || !st) return;   // （換頁了、頁面正忙著編譯：這次不算）
        let why = '';
        if (st === 'none' && age > (wc.isLoadingMainFrame() || wc.isLoading() ? 90_000 : 15_000)) why = 'page not started';
        else if (st === 'wait' && age > 45_000) why = 'page empty';
        else if (st === 'up') { finish(); return; }
        else if (st === 'menu') {
          menuAt ||= Date.now(); if ((Date.now() - menuAt) * fast < 4000) return;
          if (!win.isVisible() || win.isMinimized()) return;
          const img = await within(wc.capturePage().catch(() => null), 5000);
          if (!img || img.isEmpty()) return;   // （拿不到畫面：不知道，不當成黑）
          if (at !== since) return;
          if (!isBlack(img.resize({ width: 96, height: 60, quality: 'good' }).toBitmap())) { finish(); return; }
          if (++black >= 3) why = 'black';
        }
        if (why) { fixing = true; try { await bad(why); } finally { fixing = false; } }
      } finally { busy = false; }
    }
    /** 看到畫面了：這次開啟是好的 */
    const finish = () => { done = true; clearInterval(timer); s.boot.ok = true; if (s.boot.bad) note('picture is back'); save(); };
    const timer = setInterval(() => void tick().catch(() => {}), Math.max(300, 3000 / fast));
    win.on('closed', () => clearInterval(timer));
  }

  // 顯示卡程序在兩分鐘內當掉兩次：下次啟動先清著色器快取（這次不打斷玩家）
  const gone = [];
  app.on('child-process-gone', (_e, d) => {
    if (d.type !== 'GPU' || d.reason === 'clean-exit' || d.reason === 'killed') return;
    const now = Date.now(); gone.push(now); while (now - gone[0] > 120_000) gone.shift();
    if (gone.length >= 2 && !s.purge && now - (s.l2 || 0) > AGAIN) { s.purge = 'cache'; note(`gpu process ${d.reason} x${gone.length}: clear caches at next start`); }
  });
  return { atStart, watch, ask: (win) => ask(win, true) };
}

module.exports = { create, isBlack, planFor, textFor, cleanConfig, CACHES, KEEP, AGAIN, TEXT };
