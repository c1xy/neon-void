#!/usr/bin/env node
/* Neon Void E2E — playwright headless（无第三方依赖，playwright 从本仓库 node_modules /
   全局 npm / @playwright/cli 内置 playwright-core 三路解析；浏览器优先内置 chromium，
   缺失时回落系统 Chrome / Edge channel）。
   覆盖：10 形态逐一 boot、四码加载路径、每日挑战同日确定性、画质三档切换、
   种子对决全链路（构建→码→开局→成绩码→对决史）、昨日之影采样与回放、
   ghost/brb 胜局实机（NV_CHEAT.hp1 辅助钩子，走真实受击死亡→winGame 路径）、
   色盲模式取色断言、触屏 44px、设置页开关语义往返与几何、对决构建页亮像素剖面、
   [R15-FEEL] 手感层回归（擦弹预警环带/死亡演出窗/BOSS 出场与血条白影/连杀中断播报）、
   [R15-CB×FPS] 色盲×画质降档组合矩阵、[R13-MIGRATE] 存档迁移实机（旧档一包 + v1 悬赏码）、性能基线（boot/heap/SW 离线）、
   [R16-MARATHON] 连局压测（同一页面连续 10 局完整对局：零 pageerror · heap ≤8MB · SW 离线 ≤3s 不劣化）、
   [R16-SWUPG] SW 升级路径（旧缓存版本→发布新版→接管后缓存/网络/导航三路资源全为新版）、
   [R13-MONKEY] 5 分钟随机输入 + 间歇 resize/visibility 切换（零 pageerror）、
   [R20] 记忆科学二期（设置页 11 行：BGM/SE 双滑条点轨即设/震动三档/击杀镜头开关/摇杆死区灵敏度 ·
   [R20-WONHD] 胜局结算头延迟入场（boss 单场+brb 连胜两路径像素 A/B）· [R20-KC] 击杀镜头开关 A/B ·
   [R20-JOY] 摇杆三档触屏实机 · [R20-CFG] 迁移实机补 mute/shake 旧布尔档映射）。
   [R21] 考试模式与词库扩充（8 模式 boot · [R21-WEEKLY] 每周挑战同周确定性/跨周种子/周榜与周成绩码 ·
   [R21-WONHD2] 荣誉行纳入 whd 门双路径双窗 · [R21-SLIDE2] 滑条胶囊三档视口剖面 ·
   [R21-CBFLAKE] 色盲采样带排除 UI 覆盖区 + waitFreshFrame 超时重发）。
   截图输出：环境变量 NV_E2E_SHOTS 指定的目录（缺省 = 系统临时目录下的 neon-void-e2e-shots）。
   运行：node tests/e2e.test.js */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { ROOT, createSuite, assert, buildSandbox } = require('./_lib');

const codec = buildSandbox().api;
const NC = codec.upgrades.length;
const SHOTS = process.env.NV_E2E_SHOTS || path.join(os.tmpdir(), 'neon-void-e2e-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const VIEW = { width: 844, height: 390 }; // 横屏手机基准视口（compact 分支）

/* ---------- 静态服务器（自带，no-store 防缓存串档） ----------
   [R16-SWUPG] 可选 rootDir：SW 升级路径用例在临时目录里造「旧版→新版」两代内容，磁盘置换后
   reload 即触发 sw.js 更新检查——服务根目录必须可替换（缺省仍为仓库根）。 */
function serveStatic(rootDir) {
  const ROOTSRV = rootDir || ROOT;
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('#')[0].split('?')[0]);
    if (p === '/' || p === '//') p = '/index.html';
    const file = path.join(ROOTSRV, p);
    if (!file.startsWith(ROOTSRV) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404); res.end('not found'); return;
    }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => srv.listen(0, '127.0.0.1', () => resolve({ srv, base: 'http://127.0.0.1:' + srv.address().port })));
}

/* ---------- playwright 三路解析 + 浏览器回落 ---------- */
function requirePlaywright() {
  const tried = [];
  for (const m of ['playwright', 'playwright-core']) {
    try { return require(m); } catch (e) { tried.push(m); }
  }
  const cands = [];
  if (process.env.APPDATA) cands.push(path.join(process.env.APPDATA, 'npm', 'node_modules', '@playwright', 'cli', 'node_modules', 'playwright-core'));
  cands.push('/usr/lib/node_modules/@playwright/cli/node_modules/playwright-core');
  cands.push('/usr/local/lib/node_modules/@playwright/cli/node_modules/playwright-core');
  for (const c of cands) {
    try { return require(c); } catch (e) { tried.push(c); }
  }
  throw new Error('找不到 playwright / playwright-core（尝试过: ' + tried.join(' , ') + '）。请 npm i -D playwright，或全局安装 @playwright/cli。');
}
async function launchBrowser(pw) {
  const errs = [];
  for (const opt of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
    try {
      return await pw.chromium.launch({
        headless: true,
        args: ['--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'],
        ...opt
      });
    } catch (e) { errs.push((opt.channel || 'bundled') + ': ' + String(e.message || e).split('\n')[0]); }
  }
  throw new Error('无法启动 Chromium（依次尝试 bundled/chrome/msedge channel）— ' + errs.join(' | '));
}

/* ---------- 页面工具 ---------- */
async function boot(browser, base, opts) {
  opts = opts || {};
  // hasTouch → Chromium 设备模拟把 pointer 标为 coarse → 命中游戏的移动端横屏媒体查询，
  // 画布铺满 844×390（桌面 pointer:fine 会退回 16:10 信箱式 599×374，不是真机形态）
  // [R18b] opts.vp：极矮视口（844×320）等用例注入，缺省 844×390 不变
  // [T73-COMPACT] opts.noTouch：不模拟触屏（桌面信箱式布局画布按 min(96vw,153.6vh) 收缩，
  // 844×320 窗口 → 画布 491.5×307.2）——桌面窄画布双布局用例用
  const ctx = await browser.newContext({ viewport: opts.vp || VIEW, deviceScaleFactor: 1, hasTouch: !opts.noTouch });
  try { await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base }); } catch (e) {}
  if (opts.ls) {
    for (const [k, v] of Object.entries(opts.ls)) {
      await ctx.addInitScript(([k2, v2]) => { try { localStorage.setItem(k2, v2); } catch (e) {} }, [k, v]);
    }
  }
  if (opts.init) for (const [fn, arg] of opts.init) await ctx.addInitScript(fn, arg); // [R21-WEEKLY] Date 偏移注入等（跨周种子用例）
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String((e && e.message) || e)));
  await page.goto(base + '/index.html' + (opts.hash || ''), { waitUntil: 'load' });
  await page.waitForFunction('typeof window.NV_SNAP === "function"', null, { timeout: 20000 });
  await page.waitForTimeout(350); // 首帧渲染稳定
  return {
    ctx, page, errors,
    snap: () => page.evaluate('window.NV_SNAP()'),
    waitState: (s, t) => page.waitForFunction('window.NV_SNAP().state === "' + s + '"', null, { timeout: t || 15000 }),
    waitStage: (s, t) => page.waitForFunction('window.NV_SNAP().tStage === "' + s + '"', null, { timeout: t || 8000 }),
    shot: n => page.screenshot({ path: path.join(SHOTS, n + '.png') })
  };
}
async function startModeByKey(page, digit) {
  await page.keyboard.press(digit);
  await page.waitForFunction('window.NV_SNAP().tStage === "players"', null, { timeout: 8000 });
  await page.keyboard.press('1'); // 单人出击
  await page.waitForFunction('window.NV_SNAP().state === "playing"', null, { timeout: 8000 });
}
/* NV_CHEAT.kill() 循环：镜面护盾词条会先碎盾，循环打到结算屏为止 */
async function forceOver(b) {
  for (let i = 0; i < 8; i++) {
    if ((await b.snap()).state === 'over') return;
    await b.page.evaluate('window.NV_CHEAT.kill()');
    await b.page.waitForTimeout(700);
  }
  throw new Error('NV_CHEAT.kill() 循环 8 次后仍未进入结算屏');
}
/* 等待对局结束（真实击杀路径），超时返回当前状态供断言 */
async function waitOver(b, ms) {
  try { await b.waitState('over', ms); } catch (e) {}
  return (await b.snap()).state;
}
function composition(snap) {
  // 波次构成 = 未出生队列 + 已在场敌人（类型多重集，帧序无关 → 无竞态）
  return snap.queue.slice().sort().concat(snap.enemies.map(e => e[0]).sort()).join(',');
}
/* 等剪贴板出现非空文本（copyText 异步落板） */
async function waitClipboard(page) {
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(250);
    const t = await page.evaluate('navigator.clipboard.readText().catch(() => "")');
    if (t) return t;
  }
  return '';
}
/* 画质治理器迁移等待：fps() 只铺一帧 ftEma，主循环 EMA（index.html G.ftEma）在空载机器
   数帧内就被真实 60fps 拉回健康值，setTier 又会清零 tLow/tHigh——所以 fps(30)/fps(60)
   必须与 lowNow()/highNow() 成对重发（钩子即为此设计）；等待给短超时（2s），
   未触发就重发钩子再等，共 3 次，避免偶发挂红。 */
async function waitTier(b, tier, pair) {
  for (let i = 0; i < 3; i++) {
    await b.page.evaluate(pair);
    try {
      await b.page.waitForFunction('window.NV_SNAP().tier === ' + tier, null, { timeout: 2000 });
      return;
    } catch (e) { /* 迁移未触发：重发钩子再等 */ }
  }
  throw new Error('画质治理器迁移 tier=' + tier + ' 重发 3 次仍未触发');
}
/* [FIX-COS13] 结算底部亮像素剖面（活体 canvas，无需 OCR）：
   x∈[262,582) 覆盖 CTA/热键提示/悬赏提示三行文字水平范围，y∈[296,347) 在按钮带（y348）上缘之下。
   3 次采样取每行最大值——CTA 行呼吸脉冲（alpha 0.45~1.0，周期 ~2.1s）相位免疫。
   阈值 400（RGB 和）：文字墨色 ≥440（提示行 rgba(150,190,240,.75)）、CTA 峰值 ≥630；
   背景/星尘/暗隙 <250。 */
async function bottomRowsMax(page) {
  const read = `(() => {
    const cv = document.getElementById('nv-canvas');
    const c2 = cv.getContext('2d');
    const img = c2.getImageData(262, 296, 320, 51);
    const out = [];
    for (let y = 0; y < 51; y++) {
      let m = 0;
      for (let x = 0; x < 320; x++) {
        const i = (y * 320 + x) * 4;
        const s = img.data[i] + img.data[i + 1] + img.data[i + 2];
        if (s > m) m = s;
      }
      out.push(m);
    }
    return out;
  })()`;
  const samples = [await page.evaluate(read)];
  for (let i = 0; i < 2; i++) {
    await page.waitForTimeout(300);
    samples.push(await page.evaluate(read));
  }
  return samples[0].map((v, y) => Math.max(v, samples[1][y], samples[2][y]));
}
function runsOf(rows) {
  const runs = [];
  rows.forEach((v, i) => {
    const yy = 296 + i, on = v > 400;
    if (on && (!runs.length || runs[runs.length - 1].end < yy - 1)) runs.push({ start: yy, end: yy });
    else if (on) runs[runs.length - 1].end = yy;
  });
  return runs;
}
/* 断言：底部文字行互不叠印——段间暗隙 ≥2px，最底行不进按钮带（y348）。
   [FIX-COS12] 回归（CTA 与提示行 1px 中心距完全叠印）即由「段间暗隙」抓出。 */
function assertRowsSeparated(runs, tag) {
  const s = JSON.stringify(runs);
  assert.ok(runs.length >= 2, tag + '：底部至少两行文字（CTA + 热键提示行），实测亮段 ' + s);
  for (let i = 1; i < runs.length; i++) {
    assert.ok(runs[i].start - runs[i - 1].end - 1 >= 2, tag + '：文字行间暗隙 ≥2px（段' + (i - 1) + '→' + i + '）实测 ' + s);
  }
  assert.ok(runs[runs.length - 1].end <= 347, tag + '：最底文字行在按钮带（y348）之上，实测 ' + s);
}
/* [A11Y-CB] 画布取色（整段在页面内执行）：以 (x,y) 为中心读 16×16，按饱和像素（max-min≥45 且
   max≥60，排除暗背景/白色弹核/灰字）主色归类：blue(B>R+40 且 B>G+20)/green(G 主导)/cbOrange
   (橙且 G≥130：色盲板 #ffa02e G=160)/orange(橙但 G<130：原生狙击弹 #ff6a3c G≈106)/pink(R>B>G：
   原生 #ff5577)。弹幕采样走「同一帧快照+取色」（单次 evaluate，弹在两次调用间会飞走）。 */
/* [A11Y-CB] 画布取色（整段在页面内执行）：以 (x,y) 为中心读 16×16，按饱和像素（max-min≥45 且
   max≥60，排除暗背景/白色弹核/灰字）主色归类：blue(B>R+40 且 B>G+20)/green(G 主导)/cbOrange
   (橙且 G≥130：色盲板 #ffa02e G=160)/orange(橙但 G<130：原生狙击弹 #ff6a3c G≈106)/pink(R>B>G：
   原生 #ff5577)。弹幕采样走「同一帧快照+取色」（单次 evaluate，弹在两次调用间会飞走）。 */
/* [R21-CBFLAKE] 采样器收口：① waitFreshFrame 满载超时（1.5s 不满 3 跳）→ 重发等待，不放行旧帧；
   ② 「数据层在场但取色全零」= 满载机器 canvas 光栅滞后于绘制（实机取证：静态弹已入 NV_SNAP 而
   getImageData 读到生成前帧，~1s 后追上）→ 全零读一律重发采样（≤4 次），绝不放行全零旧帧——
   上一轮遗留的「waitFreshFrame 超时兜底放行旧帧」根修在调用侧收口，覆盖 rAF 正常但光栅滞后的场景。 */
async function probeEB(page) {
  const sample = () => page.evaluate(() => {
    const famOf = (c2, x, y, w, h) => {
      const img = c2.getImageData(x, y, w, h).data;
      const f = { blue: 0, green: 0, cbOrange: 0, orange: 0, pink: 0 };
      for (let i = 0; i < img.length; i += 4) {
        const r = img[i], g = img[i + 1], b = img[i + 2];
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        if (mx - mn < 45 || mx < 60) continue;
        if (b > r + 40 && b > g + 20) f.blue++;
        else if (g > r && g >= b) f.green++;
        else if (r > b && g > b && g >= 130) f.cbOrange++;
        else if (r > b && g > b) f.orange++;
        else if (r > b && b > g) f.pink++;
      }
      const best = Object.entries(f).sort((a, b) => b[1] - a[1])[0];
      return { fam: f, best: best[1] > 3 ? best[0] : 'none' };
    };
    const cv = document.getElementById('nv-canvas');
    const c2 = cv.getContext('2d');
    const s = window.NV_SNAP();
    // [R21-CBFLAKE] 采样带排除 UI 覆盖区：右上成就弹窗带（x ≥ W-240 且 y 78..208，含金色 HUD 图标带
    // 与弹窗滑入走廊）+ 横幅带（H*0.3±26 × 居中 ±190）——带内弹一律跳过（候选弹点已在 NV_CHEAT 侧避让，
    // 残余飞入带内的真实弹不参与取色，成就金字/HUD 图标/横幅字身不再污染色族统计）
    const uiHit = (x, y) => {
      if (x > cv.width - 240 && y > 78 && y < 208) return true;
      if (Math.abs(y - cv.height * 0.3) < 26 && Math.abs(x - cv.width / 2) < 190) return true;
      return false;
    };
    // 只取离飞船 >36px（飞船青蓝辉光会污染取色）、离 BOSS >70px（弹自 BOSS 中心出膛，BOSS 本体色主导）的弹
    const far = (x, y) => {
      if (s.pp && (x - s.pp[0]) * (x - s.pp[0]) + (y - s.pp[1]) * (y - s.pp[1]) < 36 * 36) return false;
      if (s.boss && s.boss.length > 5 && (x - s.boss[4]) * (x - s.boss[4]) + (y - s.boss[5]) * (y - s.boss[5]) < 70 * 70) return false;
      if (uiHit(x, y)) return false;
      return true;
    };
    // [R21-CBFLAKE] 采样宽面：slice(-10) 而非旧 slice(-4)——杂兵 chaser 是蓝体且持续游走，会穿过
    // NV_CHEAT.shot 的静止弹位（候选离实体最远是选点时的静态判断，chaser 随后仍会移入），16×16
    // 窗被蓝身污染 → 该窗 best='blue'。污染按窗计（每弹独立 16×16），返回面越宽调用侧排序
    // （max 橙/蓝/粉）越容易命中干净窗；旧 -4 面在「同一静止弹位叠弹 + chaser 驻留」时全窗同污染。
    return s.ebS.filter(b => far(b[2], b[3])).slice(-10).map(b => {
      const x = Math.max(0, Math.min(cv.width - 16, b[2] - 8));
      const y = Math.max(0, Math.min(cv.height - 16, b[3] - 8));
      const p = famOf(c2, x, y, 16, 16);
      return { bd: b[0], sh: b[5], c: b[6], x: b[2], y: b[3], fam: p.fam, best: p.best };
    });
  });
  let out = [];
  for (let t = 0; t < 4; t++) {
    for (let i = 0; i < 2; i++) { if (await waitFreshFrame(page)) break; await page.waitForTimeout(300); }
    out = await sample();
    if (out.some(b => b.fam.blue + b.fam.green + b.fam.cbOrange + b.fam.orange + b.fam.pink > 0)) return out;
    await page.waitForTimeout(200); // 全零读 = 光栅滞后 → 重发采样
  }
  return out;
}
async function probePick(page, i) {
  const sample = () => page.evaluate(idx => {
    const cv = document.getElementById('nv-canvas');
    const c2 = cv.getContext('2d');
    const s = window.NV_SNAP();
    const p = s.picks[idx];
    if (!p) return null;
    // [R21-CBFLAKE] 拾取物落点在 UI 覆盖带内 → 返回 null 让外层重发（NV_CHEAT.pk 候选已避让，双保险）
    if (p[1] > cv.width - 240 && p[2] > 78 && p[2] < 208) return null;
    const x = Math.max(0, Math.min(cv.width - 16, p[1] - 8));
    const y = Math.max(0, Math.min(cv.height - 16, p[2] - 8));
    const img = c2.getImageData(x, y, 16, 16).data;
    const f = { blue: 0, green: 0, cbOrange: 0, orange: 0, pink: 0 };
    for (let i2 = 0; i2 < img.length; i2 += 4) {
      const r = img[i2], g = img[i2 + 1], b = img[i2 + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx - mn < 45 || mx < 60) continue;
      if (b > r + 40 && b > g + 20) f.blue++;
      else if (g > r && g >= b) f.green++;
      else if (r > b && g > b && g >= 130) f.cbOrange++;
      else if (r > b && g > b) f.orange++;
      else if (r > b && b > g) f.pink++;
    }
    const best = Object.entries(f).sort((a, b) => b[1] - a[1])[0];
    return { k: p[0], x: p[1], y: p[2], fam: f, best: best[1] > 3 ? best[0] : 'none' };
  }, i);
  let out = null;
  for (let t = 0; t < 4; t++) {
    for (let w = 0; w < 2; w++) { if (await waitFreshFrame(page)) break; await page.waitForTimeout(300); }
    out = await sample();
    if (out && (out.fam.blue + out.fam.green + out.fam.cbOrange + out.fam.orange + out.fam.pink > 0)) return out;
    if (!out) return out; // 无拾取物/UI 带：外层重发决策
    await page.waitForTimeout(200); // 全零读 = 光栅滞后 → 重发采样
  }
  return out;
}
/* 等待 ≥3 跳 rAF：canvas 是 rAF 驱动的活体，无头环境 waitForTimeout 跨度内可能一帧都没渲染
   （实机取证：静态弹已入快照但 getImageData 读到的是生成前帧）。rAF 到来 ⇒ 主循环至少画了一帧。
   [R21-CBFLAKE] 返回布尔：满载机器 1.5s 可能凑不满 3 跳——超时**不再兜底放行旧帧**，返回 false
   让 probeEB/probePick 重发等待+采样（旧帧取色全零/污染是色盲像素用例满载 flake 的第二根因）。 */
async function waitFreshFrame(page) {
  return page.evaluate(() => new Promise(resolve => {
    let n = 0;
    const tick = () => { if (++n >= 3) resolve(true); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    setTimeout(() => resolve(false), 1500);
  }));
}
/* [A11Y-MONKEY] 可复现随机源（mulberry32）：固定 seed 让压力用例失败时可重放 */
function monkeyRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
/* 退回标题页：按当前状态走真实键盘路径（levelup 先选卡 → 暂停 → T 回标题 → ESC 收拢子页） */
async function backToTitle(b, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < (ms || 20000)) {
    const sn = await b.snap();
    if (sn.state === 'title' && sn.tStage === 'mode') return sn;
    if (sn.state === 'levelup') await b.page.keyboard.press('Digit1');
    else if (sn.state === 'playing') await b.page.keyboard.press('KeyP');
    else if (sn.state === 'paused') await b.page.keyboard.press('KeyT');
    else if (sn.state === 'over') { await b.page.waitForTimeout(900); await b.page.keyboard.press('KeyT'); }
    else if (sn.state === 'wgate') await b.page.keyboard.press('KeyT');
    else await b.page.keyboard.press('Escape'); // title 子页（set/ach/guide/…）逐层收拢
    await b.page.waitForTimeout(350);
  }
  throw new Error((ms || 20000) + 'ms 内未能退回标题页');
}

(async () => {
  const pw = requirePlaywright();
  const browser = await launchBrowser(pw);
  const { srv, base } = await serveStatic();
  const s = createSuite('e2e');

  /* ================= 11 形态逐一 boot ================= */
  const MODES8 = [['1', 'classic'], ['2', 'endless'], ['3', 'boss'], ['4', 'chaos'], ['5', 'daily'], ['6', 'versus'], ['7', 'graze'], ['8', 'weekly']];
  for (const [digit, mode] of MODES8) {
    s.test('boot：模式「' + mode + '」（键盘 ' + digit + ' → 单人出击）', async () => {
      const b = await boot(browser, base);
      await startModeByKey(b.page, digit);
      const sn = await b.snap();
      assert.eq(sn.state, 'playing', '进入对局');
      assert.eq(sn.mode, mode, '模式正确');
      assert.deep(b.errors, [], '无未捕获异常');
      await b.shot('boot-mode-' + mode);
      await b.ctx.close();
    });
  }
  s.test('boot：残影悬赏页（#bounty= 载入 → 残影 BOSS 在场）', async () => {
    const code = codec.bountyPack({ lv: [2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], wave: 7, score: 5000, grazes: 10, chain: 2 });
    const b = await boot(browser, base, { hash: '#bounty=' + code });
    const st0 = await b.snap();
    assert.eq(st0.tStage, 'ghost', '悬赏页形态');
    await b.shot('boot-stage-ghost');
    await b.page.keyboard.press('Enter');
    await b.waitState('playing');
    const sn = await b.snap();
    assert.eq(sn.mode, 'ghost', '迎战残影');
    assert.ok(sn.boss && sn.boss[3] > 0, '残影 BOSS 在场');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
  });
  s.test('boot：连战构建器页（B → Enter 出击自定义连战）', async () => {
    const b = await boot(browser, base, { ls: { neonvoid_rush: JSON.stringify({ order: [2, 0], tier: 1 }) } });
    await b.page.keyboard.press('b');
    await b.waitStage('brb');
    await b.shot('boot-stage-brb');
    await b.page.keyboard.press('Enter');
    await b.waitState('playing');
    const sn = await b.snap();
    assert.eq(sn.mode, 'brb', '进入连战构建');
    assert.ok(sn.boss && sn.boss[0] === 2, '首场 BOSS = 出场序列第 1 位（湮灭核心 ki=2）');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
  });
  s.test('boot：种子对决构建页（主界面 chip 点击进入）', async () => {
    const b = await boot(browser, base);
    await b.page.mouse.click(647, 64); // ⚔ 种子对决 chip（W-256..W-138, y 48..80）
    await b.waitStage('duel');
    await b.shot('boot-stage-duel');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
  });
  s.test('boot：对决结果页（#duelres= 载入 → 待你开卷）', async () => {
    const code = codec.duelScorePack({ seed: 0x00ABCDEF, cap: 10, lv: new Array(NC).fill(0), score: 8888, wave: 4, won: false, rank: 'C' });
    const b = await boot(browser, base, { hash: '#duelres=' + code });
    const st0 = await b.snap();
    assert.eq(st0.tStage, 'duelres', '结果页形态');
    assert.eq(st0.duels.length, 1, '对手成绩已入对决史');
    assert.eq(st0.duels[0].res, '', '尚未判定（待你开卷）');
    await b.shot('boot-stage-duelres');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
  });

  /* ================= 四码加载路径（数据逐字段核对） ================= */
  s.test('四码路径 #bounty=：wave/score/lv/chain → ghostStats 血量吻合', async () => {
    const d = { lv: [2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], wave: 7, score: 5000, grazes: 10, chain: 2 };
    const code = codec.bountyPack(d);
    const b = await boot(browser, base, { hash: '#bounty=' + code });
    await b.page.keyboard.press('Enter');
    await b.waitState('playing');
    const sn = await b.snap();
    // spawnGhostBoss：G.boss.hp = ghostStats(G.ghost).hp —— 悬赏数据真实流入 BOSS 血量
    const st = codec.ghostStats(d);
    assert.ok(sn.boss, '残影 BOSS 在场');
    assert.eq(sn.boss[3], st.hp, 'BOSS maxhp = ghostStats(悬赏数据).hp（score 5000/chain 2 → ' + st.hp + '）');
    assert.eq(sn.wave, 7, '残影来源波次展示');
    await b.ctx.close();
  });
  s.test('四码路径 #rush=：order/tier → 出场序列直达构建器确认页并入局', async () => {
    const cfg = { order: [4, 1], tier: 2 };
    const code = codec.rushPack(cfg);
    const b = await boot(browser, base, { hash: '#rush=' + code });
    assert.eq((await b.snap()).tStage, 'brb', '分享链接直达构建器确认页');
    await b.page.keyboard.press('Enter');
    await b.waitState('playing');
    const sn = await b.snap();
    assert.eq(sn.mode, 'brb');
    assert.ok(sn.boss && sn.boss[0] === 4, '首场 BOSS = order[0]（虚空幻影 ki=4）');
    await b.ctx.close();
  });
  s.test('四码路径 #duel=：seed/cap/lv → duelRun 快照逐字段吻合', async () => {
    const d = { seed: 0x3E9AB077, lv: [1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], cap: 10 };
    const code = codec.duelPack(d);
    const b = await boot(browser, base, { hash: '#duel=' + code });
    const st0 = await b.snap();
    assert.eq(st0.tStage, 'duel', '对决确认页');
    await b.shot('duel-confirm-loaded');
    await b.page.keyboard.press('Enter'); // 出击即开卷
    await b.waitState('playing');
    const sn = await b.snap();
    assert.eq(sn.mode, 'duel');
    assert.eq(sn.duelRun.seed, 0x3E9AB077 >>> 0, 'seed 入局');
    assert.eq(sn.duelRun.cap, 10, '波次上限入局');
    assert.eq(sn.duelRun.lv[0], 1, '初始构筑卡 0');
    assert.eq(sn.duelRun.lv[2], 2, '初始构筑卡 2');
    await b.ctx.close();
  });
  s.test('四码路径 #duelres=：新档案建档待战 + 同档案合并判定（w/l/t 三态）', async () => {
    const seed = 0x00D0E11; // 任意 32 位种子
    const mkLs = meScore => ({ neonvoid_duels: JSON.stringify([{ seed: seed >>> 0, cap: 10, deck: [], me: { s: meScore, w: 9, win: false, r: 'B' }, opp: null, res: '', t: Date.now() }]) });
    // ① 新档案：对手成绩码先到 → 建档待战（me=null, res=''）
    const oppCode = { seed, cap: 10, lv: new Array(NC).fill(0), score: 30000, wave: 9, won: false, rank: 'B' };
    const b1 = await boot(browser, base, { hash: '#duelres=' + codec.duelScorePack(oppCode) });
    let sn = await b1.snap();
    assert.eq(sn.duels[0].seed, seed >>> 0, 'seed 入档');
    assert.isNull(sn.duels[0].me, '本机还没开卷');
    assert.eq(sn.duels[0].opp, 30000, '对手成绩入档');
    assert.eq(sn.duels[0].res, '', '待判定');
    await b1.ctx.close();
    // ② 同档案（me.s=31000）：对手 30000 → 我赢 res='w'
    const b2 = await boot(browser, base, { hash: '#duelres=' + codec.duelScorePack(oppCode), ls: mkLs(31000) });
    sn = await b2.snap();
    assert.eq(sn.duels[0].res, 'w', '我 31000 > 对手 30000 → 判我胜');
    await b2.ctx.close();
    // ③ 同档案：对手 31000 同分 → res='t'
    const tie = { seed, cap: 10, lv: new Array(NC).fill(0), score: 31000, wave: 9, won: false, rank: 'B' };
    const b3 = await boot(browser, base, { hash: '#duelres=' + codec.duelScorePack(tie), ls: mkLs(31000) });
    sn = await b3.snap();
    assert.eq(sn.duels[0].res, 't', '同分 → 平');
    await b3.ctx.close();
    // ④ 同档案：对手 32000 更高 → 我输 res='l'
    const lose = { seed, cap: 10, lv: new Array(NC).fill(0), score: 32000, wave: 9, won: false, rank: 'A' };
    const b4 = await boot(browser, base, { hash: '#duelres=' + codec.duelScorePack(lose), ls: mkLs(31000) });
    sn = await b4.snap();
    assert.eq(sn.duels[0].res, 'l', '我 31000 < 对手 32000 → 判我负');
    await b4.ctx.close();
  });

  /* ================= 每日挑战同日确定性 ================= */
  s.test('每日挑战同日确定性：两次开局 dseed / 词条 / 波次构成一致', async () => {
    const run = async () => {
      const b = await boot(browser, base);
      await startModeByKey(b.page, '5'); // 每日挑战
      await b.page.waitForTimeout(400);  // 首个出兵延迟 ~1.15s 未到 → 队列未消耗
      const sn = await b.snap();
      await b.ctx.close();
      return { dseed: sn.dseed, muts: sn.muts.slice(), comp: composition(sn), wave: sn.wave };
    };
    const r1 = await run();
    const r2 = await run();
    assert.eq(r1.wave, 1, '两次都停在第 1 波');
    assert.deep(r1.muts, r2.muts, '全员同词条（startGame 同步抽取，无帧竞态）');
    assert.deep(r1.comp, r2.comp, '波次 1 构成（未出生队列+在场敌人）一致');
    // [DAILY2] 种子断言用「种子输入」dseed（帧序无关）：旧版比较播种后的 RSTATE 状态快照，与首个
    // 出兵（≈1.15s）存在竞态——无头 rAF 抖动让 waitState 迟到 800ms+ 时种子流已被消耗，两轮偶发不等。
    assert.ok(r1.dseed != null && r2.dseed != null, '两次都记录了每日种子输入');
    assert.eq(r1.dseed, r2.dseed, '同日种子输入一致（同日同卷）');
    assert.eq(r1.dseed, codec.dailySeed() >>> 0, '种子 = 本地日期种子');
    assert.ok(r1.comp.length > 0, '构成非空');
  });

  /* ================= [R21-WEEKLY] 每周挑战：同周确定性 / 跨周种子 / 周榜与周成绩码 ================= */
  s.test('[R21-WEEKLY] 每周挑战：同周确定性（dseed/词条/限定构筑/构成一致）+ 跨周种子不同（Date 偏移注入）+ 周榜落盘与周成绩码', async () => {
    const run = async opts => {
      const b = await boot(browser, base, opts);
      await startModeByKey(b.page, '8'); // 每周挑战
      await b.page.waitForTimeout(400);  // 首个出兵延迟 ~1.15s 未到 → 队列未消耗
      const sn = await b.snap();
      await b.ctx.close();
      return { mode: sn.mode, dseed: sn.dseed, muts: sn.muts.slice(), comp: composition(sn), wave: sn.wave,
        deck: sn.duelRun ? sn.duelRun.lv.slice() : null, cap: sn.duelRun ? sn.duelRun.cap : null, week: sn.week };
    };
    // ① 同周确定性：两次独立 boot（真实当日）→ 种子/词条/构筑/波次构成逐位一致
    const r1 = await run();
    const r2 = await run();
    assert.eq(r1.mode, 'weekly', '模式 weekly（键盘 8 → 单人出击）');
    assert.eq(r1.wave, 1, '两次都停在第 1 波');
    assert.ok(r1.dseed != null, '记录周种子输入');
    assert.eq(r1.dseed, codec.weekSeed() >>> 0, '种子 = ISO 周种子（weekSeed 同源）');
    assert.ok(/^\d{4}-W\d{2}$/.test(r1.week), '周键形态 YYYY-Wnn（' + r1.week + '）');
    assert.eq(r1.week, codec.weekKey(), '周键与沙箱 weekKey 同源');
    assert.eq(r1.dseed, r2.dseed, '同周种子一致');
    assert.deep(r1.muts, r2.muts, '同周全员同词条');
    assert.deep(r1.comp, r2.comp, '同周波次 1 构成一致');
    assert.deep(r1.deck, r2.deck, '同周限定构筑一致');
    assert.eq(r1.cap, 15, '周卷波次上限 15（打满即周卷通关）');
    // ② 限定构筑 = weeklyDeck 周种子衍生：恰 4 张、每张 2 级、不越 max、与沙箱同源
    assert.deep(r1.deck, codec.weeklyDeck(r1.dseed), '构筑 = weeklyDeck(周种子)（实机预挂与沙箱同源）');
    const picked = r1.deck.map((v, i) => [i, v]).filter(x => x[1] > 0);
    assert.eq(picked.length, 4, '限定构筑恰好 4 张');
    assert.eq(r1.deck.reduce((x, v) => x + v, 0), 8, '每张 2 级');
    // ③ 跨周种子不同：Date 偏移注入到下一周周三（周一为界的下一 ISO 周，周三恒在周中不跨界）
    const now = new Date();
    const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)); // 本周一
    const nextWed = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 9); // 下下周三（必在下一 ISO 周之后一周）
    const offMs = nextWed.getTime() - Date.now();
    const dateShift = [ms => {
      const OD = Date;
      Date = class extends OD {
        constructor(...a) { a.length ? super(...a) : super(OD.now() + ms); }
        static now() { return OD.now() + ms; }
      };
    }, offMs];
    const r3 = await run({ init: [dateShift] });
    assert.ok(r3.week !== r1.week, '跨周周键不同（' + r1.week + ' → ' + r3.week + '）');
    assert.ok(r3.dseed !== r1.dseed, '跨周种子不同（' + r1.dseed + ' → ' + r3.dseed + '）');
    assert.ok(r3.dseed != null && (r3.dseed >>> 0) === r3.dseed, '跨周种子仍为 32 位种子输入');
    // ④ 周榜本地荣誉行 + 周成绩码：真实对局 1 波 → kill 走 recordScore → 结算周榜行像素 + dstat 落盘 + D 复制周码
    const b = await boot(browser, base);
    await startModeByKey(b.page, '8');
    await b.page.waitForTimeout(600);
    // 自动开火先攒到分数 > 0 再 kill（NV_CHEAT.kill 置 lives=1 一击即到结算——score=0 时周行 s=0
    // 会被 sanitize 的 s>0 行规剔除，周榜 best=0）。与对决全链路「判定门槛 me.s > 0」同一口径。
    await b.page.waitForFunction('window.NV_SNAP().score > 0', null, { timeout: 30000 });
    await forceOver(b); // kill 循环打到结算屏（死亡路径同样落周榜）
    const snW = await b.snap();
    assert.ok(snW.wkRank >= 1, '周榜排行 wkRank ≥ 1（实测 ' + snW.wkRank + '）');
    assert.ok(snW.dstat && snW.dstat.week && snW.dstat.week.key === snW.week, 'dstat.week 周键与当前周一致');
    assert.ok(snW.dstat.week.n >= 1 && snW.dstat.week.best > 0, '本周行数 ≥1 且周最佳 > 0');
    const dstatSaved = await b.page.evaluate('JSON.parse(localStorage.getItem("neonvoid_dstat")||"null")');
    assert.ok(dstatSaved && dstatSaved.week && dstatSaved.week.key === snW.week && dstatSaved.week.rows.length >= 1,
      '周维度落盘 neonvoid_dstat（rows ' + (dstatSaved && dstatSaved.week ? dstatSaved.week.rows.length : '?') + '）');
    // 周榜荣誉行像素：结算头 whd 门对死亡路径立即放行（!G.won → whd=1）→ 金色周榜行在场
    const H390 = 390, ly3 = Math.max(H390 * 0.378, Math.max(H390 * 0.325, H390 * 0.22 + 52) + 18);
    const gold = async () => b.page.evaluate(([a0, c0, d0, e0]) => {
      const img = document.getElementById('nv-canvas').getContext('2d').getImageData(a0, c0, d0 - a0, e0 - c0).data;
      let n = 0;
      for (let j = 0; j < img.length; j += 4) if (img[j] - img[j + 2] >= 60 && img[j] >= 120) n++;
      return n;
    }, [300, Math.round(ly3) - 8, 545, Math.round(ly3) + 8]);
    let gn = 0;
    for (let i = 0; i < 6 && gn < 25; i++) { gn = await gold(); await b.page.waitForTimeout(250); }
    assert.ok(gn >= 25, '周榜荣誉行金色像素在场（' + gn + ' ≥ 25，「本周排行 · WEEKLY RANK #N」）');
    await b.shot('r21-weekly-settle');
    // D 复制周成绩码：码内 seed = 周种子、cap 15（#duelres= 对碰管线复用）
    await b.page.waitForFunction('window.NV_BTN().btns.length > 0', null, { timeout: 10000 }); // over>0.7 键盘闸解锁
    await b.page.keyboard.press('KeyD');
    const clip = await waitClipboard(b.page);
    assert.ok(clip.length > 20, '周成绩码已复制（' + clip.slice(0, 18) + '…）');
    const parsed = codec.duelScoreUnpack(clip.replace(/^.*#duelres=/, ''));
    assert.ok(parsed && parsed.seed === (codec.weekSeed() >>> 0), '周码 seed = 周种子（同周同卷对碰）');
    assert.ok(parsed && parsed.cap === 15, '周码 cap = 15');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
  });

  /* ================= 画质三档切换 ================= */
  s.test('画质三档：手动锁档（cfg fx=1→L0 / fx=2→L2）+ NV_CHEAT 治理器降档/回升', async () => {
    // ① 手动「高」fx=1 → 锁 L0；手动「低」fx=2 → 锁 L2（真实 neonvoid_cfg 读取路径）
    for (const [fx, tier, cap] of [[1, 0, 400], [2, 2, 300]]) {
      const b = await boot(browser, base, { ls: { neonvoid_cfg: JSON.stringify({ fx }) } });
      await b.page.waitForTimeout(400); // 主循环每帧 setTier 锁档
      const sn = await b.snap();
      assert.eq(sn.tier, tier, 'fx=' + fx + ' → L' + tier);
      assert.eq(sn.ebCap, cap, '弹幕上限随档位');
      await b.ctx.close();
    }
    // ② 自动档治理器：NV_CHEAT.fps/lowNow/highNow 驱动真实主循环（fps 与 low/high 成对重发 + 短重试）
    const b = await boot(browser, base);
    await startModeByKey(b.page, '1'); // classic（治理器只在对局中计量）
    const snap0 = await b.snap();
    assert.eq(snap0.tier, 0, '默认自动档 L0');
    const LOW = 'window.NV_CHEAT.fps(30); window.NV_CHEAT.lowNow()';
    const HIGH = 'window.NV_CHEAT.fps(60); window.NV_CHEAT.highNow()';
    await waitTier(b, 1, LOW);
    let sn = await b.snap();
    assert.eq(sn.ebCap, 400, 'L1 弹幕上限仍 400');
    assert.ok(sn.qToast && sn.qToast.indexOf('画质降档 · L1') >= 0, '降档提示 L1');
    await waitTier(b, 2, 'window.NV_CHEAT.fps(30); window.NV_CHEAT.lowNow()');
    sn = await b.snap();
    assert.eq(sn.ebCap, 300, 'L2 弹幕上限 300');
    assert.ok(sn.qToast && sn.qToast.indexOf('弹幕上限 300') >= 0, '降档提示 L2');
    await waitTier(b, 1, HIGH);
    sn = await b.snap();
    assert.ok(sn.qToast && sn.qToast.indexOf('回升') >= 0, '方向感知：回升提示（不再叫降档）');
    await waitTier(b, 0, 'window.NV_CHEAT.fps(60); window.NV_CHEAT.highNow()');
    sn = await b.snap();
    assert.eq(sn.ebCap, 400, 'L0 弹幕上限回 400');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
  });

  /* ================= [R18-FX] 特效开关回归（降级档位下动效正确关闭）+ [R18-QT3] toast 避让 ================= */
  s.test('R18 特效开关：星野漂移/网格深呼吸 L0 开 → L2 冻结（低档仅静态）+ 扫描线转场 0.3s', async () => {
    // ① L0 全效：星野分层漂移（st0 首星坐标位移）+ 网格深呼吸引信走动；扫描线走真实 startWave 路径
    const b0 = await boot(browser, base);
    await startModeByKey(b0.page, '1');
    const g0 = await b0.snap();
    await b0.page.waitForTimeout(600);
    const g1 = await b0.snap();
    assert.ok(g1.st0[1] > g0.st0[1] || (g0.st0[1] > 0.99 && g1.st0[1] < 0.01),
      'L0 星野漂移：首星 y ' + g0.st0[1] + '→' + g1.st0[1] + '（下漂到 1.0 越界回绕视为继续漂移）');
    assert.ok(g1.gridWaveT !== g0.gridWaveT, 'L0 网格深呼吸引信走动：' + g0.gridWaveT + '→' + g1.gridWaveT);
    await b0.page.evaluate('window.NV_CHEAT.wave()');
    const sc = await b0.snap();
    assert.ok(sc.waveScanT > 0 && sc.waveScanT <= 0.3, '扫描线引信 ∈ (0,0.3]：' + sc.waveScanT);
    await b0.shot('r18-scanline-mid');
    await b0.page.waitForTimeout(400);
    assert.eq((await b0.snap()).waveScanT, 0, '0.3s 后扫描线引信归零');
    assert.deep(b0.errors, [], '无未捕获异常');
    await b0.ctx.close();
    // ② L2（fx=2 真实 cfg 锁档）：漂移/深呼吸整段冻结（「低档仅静态」承诺），扫描线作为
    //    一次性事件提示保留（0.3s 引信，非常驻开销）
    const b2 = await boot(browser, base, { ls: { neonvoid_cfg: JSON.stringify({ fx: 2 }) } });
    await startModeByKey(b2.page, '1');
    assert.eq((await b2.snap()).tier, 2, 'fx=2 锁 L2');
    const f0 = await b2.snap();
    await b2.page.waitForTimeout(600);
    const f1 = await b2.snap();
    assert.eq(f1.st0[1], f0.st0[1], 'L2 星野漂移冻结（y）');
    assert.eq(f1.st0[0], f0.st0[0], 'L2 星野漂移冻结（x）');
    assert.eq(f1.gridWaveT, f0.gridWaveT, 'L2 网格深呼吸冻结');
    await b2.page.evaluate('window.NV_CHEAT.wave()');
    assert.ok((await b2.snap()).waveScanT > 0, 'L2 扫描线保留（0.3s 一次性事件提示）');
    assert.deep(b2.errors, [], '无未捕获异常');
    await b2.ctx.close();
  });
  s.test('R18 toast 避让落点（844×390）：levelup 落副标题带且不被状态遮罩压暗（绘制层级后移）', async () => {
    const b = await boot(browser, base); // 844×390 触屏基准视口
    await startModeByKey(b.page, '1');
    await b.page.evaluate('window.NV_CHEAT.xp()');
    await b.waitState('levelup');
    await b.page.waitForTimeout(420); // 卡片入场动画完成（卡排顶已钳到 H*0.15+46）
    await b.page.evaluate('window.NV_CHEAT.toast()');
    await b.page.waitForFunction('window.NV_SNAP().qToast !== null', null, { timeout: 5000 });
    await b.page.waitForTimeout(350); // 0.25s 淡入完成（alpha=1）
    const lv = await b.page.evaluate(() => {
      const cv = document.querySelector('canvas');
      const H = cv.height, W = cv.width; // e2e context dpr=1：backing = CSS 尺寸
      const c2 = cv.getContext('2d');
      const grab = (x, y, w, h) => {
        const d = c2.getImageData(Math.round(x), Math.round(y), Math.round(w), Math.round(h)).data;
        let sum = 0, mx = 0; const n = d.length / 4;
        for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += v; if (v > mx) mx = v; }
        return { avg: sum / n, max: mx };
      };
      const y0 = H < 560 ? H * 0.15 + 22 : 40;
      return {
        H, y0,
        pill: grab(W / 2 - 110, y0 + 2, 220, 20),   // 胶囊本体带
        old: grab(W / 2 - 110, 14, 220, 18),        // 旧落点 y12（对局态 40 的老位置在 levelup 无遮挡带）
        titleTop: grab(W / 2 - 90, H * 0.15 - 26, 180, 10) // 大标题上缘带（胶囊不得侵入）
      };
    });
    assert.ok(lv.H < 560, '844×390 走矮视口落点分支（H=' + lv.H + '）');
    assert.ok(lv.pill.max > 150, 'toast 胶囊在副标题带可见（亮像素 max=' + lv.pill.max + '）');
    assert.ok(lv.pill.avg > lv.old.avg * 1.6, '胶囊带显著亮于旧落点带（' + lv.pill.avg.toFixed(1) + ' vs ' + lv.old.avg.toFixed(1) + '）');
    assert.ok((await b.snap()).qToast, 'toast 消息在快照可见（NV_SNAP.qToast）');
    await b.shot('r18-levelup-toast-390');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
  });
  s.test('R18 BOSS 分帧爆散：队列逐波引信（峰值 ≤ 粒子预算）+ 残影死亡数据流字符流', async () => {
    // ① boss 连战（数字 3）：hp1 走真实受击死亡 → finishBoss 分帧入队 → 0.5s 内逐波爆散
    const b = await boot(browser, base);
    await b.page.keyboard.press('3');
    await b.page.waitForFunction('window.NV_SNAP().tStage === "players"', null, { timeout: 8000 });
    await b.page.keyboard.press('1');
    await b.waitState('playing');
    assert.ok((await b.snap()).boss, 'BOSS 在场');
    await b.page.evaluate('window.NV_CHEAT.hp1()');
    await b.page.waitForFunction('window.NV_SNAP().bossBoomN > 0 || window.NV_SNAP().state === "over"', null, { timeout: 30000 });
    const mid = await b.snap();
    assert.ok(mid.bossBoomN > 0, '分帧爆散队列已入队（非一次性放完）：bossBoomN=' + mid.bossBoomN);
    assert.ok(mid.partsN <= mid.pmax, '粒子峰值 ≤ 预算：' + mid.partsN + '/' + mid.pmax + '（弹幕上限内）');
    await b.shot('r18-boom-staged');
    await b.page.waitForFunction('window.NV_SNAP().bossBoomN === 0', null, { timeout: 5000 });
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
    // ② 残影悬赏：hp1 → winGame → 核心数据化上传字符流（14 枚十六进制 token 浮字）
    const code = codec.bountyPack({ lv: new Array(NC).fill(0), wave: 3, score: 100, grazes: 0, chain: 0 });
    const g = await boot(browser, base, { hash: '#bounty=' + code });
    await g.page.keyboard.press('Enter');
    await g.waitState('playing');
    assert.ok((await g.snap()).boss, '残影 BOSS 在场');
    await g.page.evaluate('window.NV_CHEAT.hp1()');
    await g.waitState('over', 30000);
    const ov = await g.snap();
    assert.ok(ov.won, '残影讨伐胜局');
    assert.ok(ov.textsN >= 10, '死亡数据流字符流在场：textsN=' + ov.textsN);
    await g.page.waitForTimeout(650); // 白闪衰减后目检截图
    await g.shot('r18-ghost-dstream');
    assert.deep(g.errors, [], '无未捕获异常');
    await g.ctx.close();
  });

  /* ================= 种子对决全链路 ================= */
  s.test('种子对决全链路：构建→码→开局→成绩码→对决史→判胜负', async () => {
    const b = await boot(browser, base);
    // ① 构建：进入构建页（chip），📅 今日日期种子 / 5 波上限 / 火力强化 1 级
    await b.page.mouse.click(647, 64);
    await b.waitStage('duel');
    await b.page.mouse.click(503, 109); // 📅 今日日期（dseed:t）
    await b.page.mouse.click(284, 139); // 5 波（dcap:5 首档）
    await b.page.mouse.click(95, 211);  // 卡 0 火力强化（dcard:0 → Lv1；[FIX-DUEL1] 网格顶 +26 → y 197..224）
    await b.page.waitForTimeout(150);
    // ② 码：⧉ 复制对决链接（dshare）→ 剪贴板
    await b.page.mouse.click(422, 333);
    const link = await waitClipboard(b.page);
    assert.ok(/#duel=[A-Za-z0-9\-_]{36}$/.test(link), '剪贴板拿到 #duel= 链接：' + link);
    const code = link.split('#duel=')[1];
    const built = codec.duelUnpack(code);
    assert.ok(built, '对决码可解');
    assert.eq(built.seed, codec.dailySeed(), 'dseed:t 后码内 seed = 本机今日日期种子');
    assert.eq(built.cap, 5, '码内波次上限 5');
    assert.eq(built.lv[0], 1, '码内初始构筑火力强化 Lv1');
    // ③ 开局：码 → 确认页 → 出击
    const b2 = await boot(browser, base, { hash: '#duel=' + code });
    assert.eq((await b2.snap()).tStage, 'duel', '对手打开链接直达确认页');
    await b2.page.keyboard.press('Enter');
    await b2.waitState('playing');
    const run0 = await b2.snap();
    assert.eq(run0.duelRun.seed, built.seed, '对决 seed 入局');
    assert.eq(run0.duelRun.cap, 5, '上限 5 入局');
    assert.eq(run0.duelRun.lv[0], 1, '构筑入局');
    // ④ 打完一局：先让自动开火攒到分数（判定门槛 me.s > 0），再 kill 循环走真实 recordScore 路径
    await b2.page.waitForFunction('window.NV_SNAP().score > 0', null, { timeout: 30000 });
    await forceOver(b2);
    const over = await b2.snap();
    assert.eq(over.state, 'over');
    assert.ok(over.score > 0, '本局有得分（判定前提）');
    await b2.shot('duel-settle-844x390');
    // ⑤ 成绩码：结算屏按 D → 剪贴板
    await b2.page.waitForTimeout(900); // G.over > 0.7 解锁热键
    await b2.page.keyboard.press('d');
    const scoreLink = await waitClipboard(b2.page);
    assert.ok(/#duelres=[A-Za-z0-9\-_]{43}$/.test(scoreLink), '剪贴板拿到 #duelres= 成绩码链接');
    const res = codec.duelScoreUnpack(scoreLink.split('#duelres=')[1]);
    assert.ok(res, '成绩码可解');
    assert.eq(res.seed, built.seed, '成绩码 seed 与对决码一致（同码同卷）');
    assert.eq(res.cap, 5, '成绩码带上限');
    assert.eq(res.won, false, '本局未打满（击杀结束）→ won=false');
    assert.ok(res.score >= 0, '得分入码');
    // ⑥ 对决史：本机成绩入档（me 侧，NV_SNAP 里 me = 得分数字）
    const hist = await b2.snap();
    assert.ok(hist.duels.length >= 1, '对决史有记录');
    assert.eq(hist.duels[0].seed, built.seed >>> 0, '对决史行 seed');
    assert.ok(hist.duels[0].me === over.score, '本机成绩入档（me = 结算得分）');
    // ⑦ 判胜负：同档案打开对手（更低分）成绩码 → res='w'
    const opp = { seed: built.seed, cap: 5, lv: built.lv.slice(), score: Math.max(0, over.score - 100), wave: res.wave, won: false, rank: 'D' };
    await b2.page.keyboard.press('t'); // 回主界面（hashchange 需要 title 态）
    await b2.waitStage('mode');
    await b2.page.evaluate('location.hash = "#duelres=' + codec.duelScorePack(opp) + '"');
    await b2.waitStage('duelres');
    const judged = await b2.snap();
    assert.eq(judged.duels[0].res, 'w', '我方分高 → 判胜');
    await b2.shot('duel-result-judged');
    assert.deep(b2.errors, [], '无未捕获异常');
    await b2.ctx.close();
    await b.ctx.close();
  });

  /* ================= 昨日之影：采样与回放 ================= */
  s.test('昨日之影：昨日采样注入 → 开局召唤回放 → 本机采样落盘 → 结算对比', async () => {
    const d = (off) => { const t = new Date(); t.setDate(t.getDate() + off); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
    const yday = d(-1), today = d(0);
    const yEntry = { sc: 1234, w: 3, s: [100, 80, 0, 200, 120, 1, 300, 160, 0, 380, 200, 2, 420, 230, 0, 300, 150, 1] };
    const b = await boot(browser, base, { ls: { neonvoid_shadow: JSON.stringify({ v: 1, days: { [yday]: yEntry } }) } });
    await b.page.keyboard.press('5'); // 每日挑战 → 单人选择页（出现召唤开关）
    await b.waitStage('players');
    await b.page.mouse.click(567, 272); // 👻 召唤昨日之影（shsum：W/2+70..+220, y H*0.525+54..+80）
    await b.page.waitForTimeout(150);
    await b.page.keyboard.press('1'); // 单人出击
    await b.waitState('playing');
    const sn0 = await b.snap();
    assert.eq(sn0.shadowRun, true, '本局为影子对照局');
    assert.ok(sn0.shadowRef && sn0.shadowRef.sc === 1234, '昨日之影数据已召唤（shadowRef.sc=1234）');
    await b.page.waitForTimeout(2200); // 0.5s/样 → ≥3 样
    const sn1 = await b.snap();
    assert.ok(sn1.shSampN >= 3, '对局中按 0.5s 采样（shSampN=' + sn1.shSampN + '）');
    // 打完本局 → shadowSaveRun 落盘今日采样（同日取更高分）
    await forceOver(b);
    const stored = await b.page.evaluate('localStorage.getItem("neonvoid_shadow")');
    const parsed = JSON.parse(stored);
    assert.ok(parsed.days[today] && parsed.days[today].s.length >= 6, '本局采样落盘（明日可回放）');
    assert.eq(parsed.days[yday].sc, 1234, '昨日条目保留（7 天环形窗口内）');
    // 结算屏：昨日之影对比行 + 844×390 底部布局证据（提示行让位修复的实机验证）
    const sn2 = await b.snap();
    assert.ok(sn2.shadowRef, '结算对比数据在');
    await b.page.waitForTimeout(1600); // 等 G.over>0.7 的 CTA/提示行入场（[FIX-COS13] 亮像素剖面验证）
    await b.shot('shadow-settle-844x390');
    assertRowsSeparated(runsOf(await bottomRowsMax(b.page)), '每日+影子对照结算（极端 stack）');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
  });

  /* ================= ghost / brb 胜局实机（NV_CHEAT.hp1 辅助） ================= */
  s.test('ghost 胜局实机：hp1 辅助 → 真实受击死亡 → winGame → 残影讨伐结算', async () => {
    const code = codec.bountyPack({ lv: [2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], wave: 7, score: 5000, grazes: 10, chain: 2 });
    const b = await boot(browser, base, { hash: '#bounty=' + code });
    await b.page.keyboard.press('Enter');
    await b.waitState('playing');
    const before = await b.snap();
    assert.ok(before.boss, '残影 BOSS 在场');
    await b.page.evaluate('window.NV_CHEAT.hp1()'); // 辅助钩子：血量置 1，飞船自动开火走真实伤害路径
    await b.waitState('over', 20000);
    const sn = await b.snap();
    assert.eq(sn.won, true, '真实胜利路径（winGame）');
    assert.eq(sn.state, 'over');
    assert.eq(sn.boss, null, '结算屏 BOSS 已清场（[R17-PHANTOM] 守卫同样覆盖残影讨伐胜局）');
    await b.page.waitForTimeout(1600); // 等 CTA/按钮带入场
    await b.shot('ghost-win-settle-844x390');
    assertRowsSeparated(runsOf(await bottomRowsMax(b.page)), 'ghost 胜局结算（击杀链提示在场对照组）');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
  });
  s.test('brb 胜局实机：hp1 辅助 → 通关自定义连战 → 全灭达成结算', async () => {
    const b = await boot(browser, base, { ls: { neonvoid_rush: JSON.stringify({ order: [0], tier: 0 }) } });
    await b.page.keyboard.press('b');
    await b.waitStage('brb');
    await b.page.keyboard.press('Enter');
    await b.waitState('playing');
    const before = await b.snap();
    assert.ok(before.boss && before.mode === 'brb', '连战 BOSS 在场');
    assert.eq(before.wave, 1, '第 1 场出场（wave=1）');
    await b.page.evaluate('window.NV_CHEAT.hp1()'); // 辅助钩子：单场连战 BOSS 血量置 1
    await b.waitState('over', 20000);
    const sn = await b.snap();
    assert.eq(sn.won, true, '真实胜利路径（b.bn >= ord.length → winGame）');
    assert.eq(sn.state, 'over');
    // [R17-PHANTOM] 连战胜局结算数据准确：胜局同帧不再 spawn 第 N+1 场幻影 BOSS
    // （修前实证：wave=2 + ki=1 'enter' 的幻影 BOSS 压在胜利屏上，「迎战场次」多记一场；
    //  第 18 轮陈旧基线合并把守卫回退致其复发，[R19-MEMLOOP] 恢复）
    assert.eq(sn.wave, 1, '结算场次=1（幻影多记已清零，修前此处为 2）');
    assert.eq(sn.boss, null, '结算屏无幻影 BOSS（修前此处为 ki=1 enter 幻影）');
    const lb = JSON.parse(await b.page.evaluate('localStorage.getItem("neonvoid_lb") || "[]"'));
    assert.ok(lb.length && lb[0].w === 1, '荣誉榜 rec.w=1（brush 不多记），实得 ' + (lb.length ? lb[0].w : '无'));
    await b.page.waitForTimeout(1600);
    await b.shot('brb-win-settle-844x390');
    assertRowsSeparated(runsOf(await bottomRowsMax(b.page)), 'brb 胜局结算（无悬赏提示对照组）');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
  });
  s.test('[R17-PHANTOM] brb 连胜 2 场实机：连杀两场 BOSS → 结算场次=2 · 无第 3 场幻影', async () => {
    const b = await boot(browser, base, { ls: { neonvoid_rush: JSON.stringify({ order: [0, 1], tier: 0 }) } });
    await b.page.keyboard.press('b');
    await b.waitStage('brb');
    await b.page.keyboard.press('Enter');
    await b.waitState('playing');
    // hp1 速杀/清杂兵都会吃 XP → 升级三选一会挡住波次推进（update 冻结）；Digit1 随手选一张放行
    const dismissLevelup = async () => {
      const s = await b.snap();
      if (s.state === 'levelup') { await b.page.keyboard.press('Digit1'); return true; }
      return false;
    };
    await b.page.evaluate('window.NV_CHEAT.hp1()'); // 第 1 场速杀（bn=1 < ord.length=2 → 不翻胜局，brushCd=2.6）
    for (let i = 0; i < 90; i++) { // 上限 45s：等第 2 场出场
      if (await dismissLevelup()) { await b.page.waitForTimeout(150); continue; }
      const s = await b.snap();
      if (s.wave === 2 && s.boss) break;
      if (s.state === 'over') throw new Error('第 1 场后误入结算（won=' + s.won + '）');
      await b.page.waitForTimeout(500);
    }
    const mid = await b.snap();
    assert.eq(mid.wave, 2, '第 2 场已出场');
    assert.ok(mid.state === 'playing' || mid.state === 'levelup', '对局仍在进行');
    await b.page.evaluate('window.NV_CHEAT.hp1()'); // 第 2 场速杀 → b.bn(2) >= ord.length(2) → winGame
    for (let i = 0; i < 40; i++) { // 上限 20s：等结算（途中可能再弹升级选卡）
      if (await dismissLevelup()) { await b.page.waitForTimeout(150); continue; }
      if ((await b.snap()).state === 'over') break;
      await b.page.waitForTimeout(500);
    }
    await b.page.waitForTimeout(600); // 留出可能的帧尾窗口：幻影若还有 spawn 通道就会在此显形
    const sn = await b.snap();
    assert.eq(sn.state, 'over', '20s 内进入结算');
    assert.eq(sn.won, true, '连胜 2 场走真实胜利路径');
    assert.eq(sn.wave, 2, '结算场次=2（不多记成 3）');
    assert.eq(sn.boss, null, '结算屏无第 3 场幻影 BOSS');
    assert.eq(sn.queue.length, 0, '无幻影出场队列残留');
    const lb = JSON.parse(await b.page.evaluate('localStorage.getItem("neonvoid_lb") || "[]"'));
    assert.ok(lb.length && lb[0].w === 2, '荣誉榜 rec.w=2，实得 ' + (lb.length ? lb[0].w : '无'));
    await b.shot('brb-win2-settle-844x390');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
  });
  s.test('[R17-IBUF] 演出窗技能缓冲：升级三选一/波次闸窗内按技能键 → 窗末首帧原序释放（riftCd 落表即释放证据；[R19-MEMLOOP] 恢复）', async () => {
    // ① 升级窗：xp() → levelup；窗内 KeyQ+KeyE 缓存（riftCd/odCd 仍 0 = 未误发）→ Digit1 选卡 →
    //    回 playing 首帧双技能已释放（flushInBuf 挂在 playing 门首，释放延迟 1 帧 ≪ 100ms 预算）
    const b0 = await boot(browser, base);
    await startModeByKey(b0.page, '1'); // 经典
    await b0.page.waitForTimeout(2200);
    const tPress0 = Date.now();
    await b0.page.evaluate('window.NV_CHEAT.xp()');
    await b0.waitState('levelup');
    await b0.page.keyboard.press('KeyQ');
    await b0.page.keyboard.press('KeyE');
    await b0.page.waitForTimeout(150);
    const inWin = await b0.snap();
    assert.eq(inWin.inBufN, 2, '升级窗内 Q/E 双键入缓冲（未误发）');
    assert.ok(inWin.riftCd === 0 && inWin.odCd === 0, '窗内技能未执行（riftCd/odCd 仍 0）: ' + inWin.riftCd + '/' + inWin.odCd);
    await b0.page.keyboard.press('Digit1'); // 选卡回 playing（双 pending 时会再弹一次 → 轮询放行）
    for (let i = 0; i < 20; i++) {
      if ((await b0.snap()).state === 'playing') break;
      if ((await b0.snap()).state === 'levelup') await b0.page.keyboard.press('Digit1');
      await b0.page.waitForTimeout(200);
    }
    // [R21-FLAKE] 回 playing 首帧 flushInBuf 与 rAF 轮询有 1 帧采样竞态（[FIX-LOOP1] useTimeout
    // 锁存窗内 setTimeout 帧与 rAF 轮播乱序，页停顿 >400ms 即开窗）——等待「playing 且缓冲已清」
    // 合取条件代替单次快照；释放证据仍由 riftCd/odCd 落表断言承担
    await b0.page.waitForFunction('window.NV_SNAP().state === "playing" && window.NV_SNAP().inBufN === 0', null, { timeout: 8000 });
    const rel = await b0.snap();
    assert.eq(rel.inBufN, 0, '回 playing 首帧缓冲清空（原序释放）');
    assert.ok(rel.riftCd > 24 && rel.odCd > 24, '双技能窗末真实释放落表（满冷却 riftCd≈25/odCd≈30，释放延迟 ' + (Date.now() - tPress0) + 'ms 内）: ' + rel.riftCd + '/' + rel.odCd);
    assert.deep(b0.errors, [], '无未捕获异常');
    // ② 波次闸窗：Q 缓存（inBufN=1）→ Enter 放行 → playing 首帧释放（riftCd 落表）；
    //    Space 在波次闸是「放行」语义不缓存（unit 静态断言钉住 bufSkill 的 wgate-Space 例外）
    await b0.ctx.close();
    const b1 = await boot(browser, base, { ls: { neonvoid_cfg: JSON.stringify({ wgate: 1 }) } });
    await startModeByKey(b1.page, '1');
    await b1.page.waitForTimeout(1000);
    // 等第 1 波自然肃清 → 波次闸（wgate=1）：自动火力 4+1*2.4≈6 只杂兵，75s 预算
    const dl0 = Date.now();
    while (Date.now() - dl0 < 75000) {
      const s = await b1.snap();
      if (s.state === 'wgate') break;
      if (s.state === 'levelup') { await b1.page.keyboard.press('Digit1'); await b1.page.waitForTimeout(200); continue; }
      if (s.state === 'over') throw new Error('波闸等待期意外终局');
      await b1.page.waitForTimeout(400);
    }
    assert.eq((await b1.snap()).state, 'wgate', '75s 内进波次闸（wgate=1 波间暂停）');
    await b1.page.keyboard.press('KeyQ');
    await b1.page.waitForTimeout(150);
    const inGate = await b1.snap();
    assert.eq(inGate.inBufN, 1, '波次闸窗内 Q 入缓冲');
    await b1.page.keyboard.press('Enter'); // 放行下一波
    // [R21-FLAKE] 同①：wgate 放行→playing 首帧 flushInBuf 与 rAF 轮询的 1 帧竞态——
    // 等「playing 且缓冲已清」合取条件（8s 预算 ≫ 1 帧释放延迟），riftCd>20 仍是真实释放证据
    await b1.page.waitForFunction('window.NV_SNAP().state === "playing" && window.NV_SNAP().inBufN === 0', null, { timeout: 8000 });
    const relGate = await b1.snap();
    assert.eq(relGate.inBufN, 0, '放行后缓冲清空');
    assert.ok(relGate.riftCd > 20, '裂缝在 playing 首帧真实释放（riftCd≈25 落表）: ' + relGate.riftCd);
    assert.deep(b1.errors, [], '无未捕获异常');
    await b1.ctx.close();
  });

  /* ================= [A11Y-CB] 色盲模式 ================= */
  s.test('色盲模式：默认关 + 默认弹幕/拾取物像素原生色 · 开启后杂兵弹橙/BOSS 弹蓝菱/拾取物换板 + 设置页记忆', async () => {
    // ① 默认（无 cfg）：真实杂兵弹 bd=0 且数据持原始色；NV_CHEAT.shot 原地弹取色 = 原生粉红 → 绘制路径未变
    const b0 = await boot(browser, base);
    await startModeByKey(b0.page, '7'); // 擦弹专精：全敌型瞄准弹，第 1 波即出杂兵弹
    await b0.page.waitForFunction('window.NV_SNAP().ebN > 0', null, { timeout: 25000 });
    let sn = await b0.snap();
    assert.eq(sn.cfgCb, 0, '默认 cfgCb=0');
    assert.ok(sn.ebS.every(b => b[0] === 0), '默认弹幕 bd=0（无 BOSS 弹标记）');
    const cols0 = sn.ebS.map(b => b[6]);
    assert.ok(cols0.some(c => (c || '').indexOf('#ff') === 0 || (c || '').indexOf('#3d') === 0), '弹幕数据仍持原始色（模拟层未动）: ' + cols0.slice(0, 3).join(','));
    let pr, pp;
    let dflt = null;
    for (let i = 0; i < 3 && !(dflt && dflt.best === 'pink' && dflt.fam.pink >= 40 && dflt.fam.cbOrange <= 2); i++) {
      await b0.page.evaluate('window.NV_CHEAT.shot()'); // 原地悬停弹，自动挑离敌我实体最远的候选点
      await b0.page.waitForTimeout(250);
      pr = await probeEB(b0.page);
      // 悬停弹窗内只应有自身像素：粉红体 ≥40 且无色盲板族（blue/cbOrange）。
      // 满载套件下 rAF 可能 1.5s 不满 3 跳（waitFreshFrame 超时兜底放行旧帧 → 取样全零），与 ②/③ 同款 3 轮重发
      const cand = pr.slice().sort((a, b) => b.fam.pink - a.fam.pink)[0];
      if (!dflt || (cand && cand.fam.pink > dflt.fam.pink)) dflt = cand;
    }
    assert.ok(dflt && dflt.best === 'pink' && dflt.fam.pink >= 40 && dflt.fam.cbOrange <= 2,
      '默认杂兵弹像素 = 原生粉红（' + (dflt ? JSON.stringify(dflt.fam) : '未采样') + '）→ 默认外观不变');
    pp = null;
    for (let i = 0; i < 3 && !(pp && pp.best === 'green' && pp.fam.green >= 40 && pp.fam.cbOrange <= 2); i++) {
      if (i > 0) await b0.page.evaluate('window.NV_CHEAT.pk("T")');
      await b0.page.waitForTimeout(150);
      pp = await probePick(b0.page, 0);
    }
    assert.ok(pp && pp.best === 'green' && pp.fam.green >= 40 && pp.fam.cbOrange <= 2, '默认 T 拾取物 = 原生绿（' + (pp ? JSON.stringify(pp.fam) : 'null') + '）');
    await b0.ctx.close();
    // ② 色盲模式开启（neonvoid_cfg 注入）：杂兵弹 → 橙像素；BOSS 弹 → 蓝像素；拾取物 T → 橙
    const b1 = await boot(browser, base, { ls: { neonvoid_cfg: JSON.stringify({ cb: 1 }) } });
    await startModeByKey(b1.page, '7');
    await b1.page.waitForTimeout(300);
    assert.eq((await b1.snap()).cfgCb, 1, 'cfg cb=1 已读入');
    let mobOK = false, mobDetail = '';
    for (let i = 0; i < 3 && !mobOK; i++) {
      await b1.page.evaluate('window.NV_CHEAT.shot()');
      await b1.page.waitForTimeout(250);
      pr = await probeEB(b1.page);
      const mob = pr.slice().sort((a, b) => (b.fam.cbOrange + b.fam.orange) - (a.fam.cbOrange + a.fam.orange))[0];
      mobOK = !!mob && (mob.best === 'cbOrange' || mob.best === 'orange') && mob.fam.cbOrange + mob.fam.orange >= 40 && mob.fam.pink <= 2;
      mobDetail = mob ? JSON.stringify(mob.fam) : 'none';
    }
    assert.ok(mobOK, '色盲杂兵弹 = 橙像素（3 轮最佳 ' + mobDetail + '）');
    await b1.page.evaluate('window.NV_CHEAT.bshot()'); // bd=1 弹自 (60,80) 匀速右飞，拖尾蓝线
    await b1.page.waitForTimeout(350);
    pr = await probeEB(b1.page);
    const bsb = pr.filter(p => p.bd === 1).sort((a, b) => b.fam.blue - a.fam.blue)[0];
    assert.ok(bsb && bsb.best === 'blue' && bsb.fam.blue >= 12 && bsb.sh === 4, '色盲 BOSS 弹 = 蓝像素 + 菱形位（' + (bsb ? JSON.stringify(bsb.fam) + ' sh=' + bsb.sh : '未采样') + '）');
    await b1.page.evaluate('window.NV_CHEAT.pk("T")');
    await b1.page.waitForTimeout(150);
    let pkOK = false, pkDetail = '';
    for (let i = 0; i < 3 && !pkOK; i++) {
      if (i > 0) await b1.page.evaluate('window.NV_CHEAT.pk("T")');
      await b1.page.waitForTimeout(150);
      pp = await probePick(b1.page, (await b1.snap()).picks.length - 1);
      pkOK = !!pp && (pp.best === 'cbOrange' || pp.best === 'orange') && pp.fam.cbOrange + pp.fam.orange >= 40 && pp.fam.pink <= 2;
      pkDetail = pp ? JSON.stringify(pp.fam) : 'null';
    }
    assert.ok(pkOK, '色盲 T 拾取物 = 橙系（3 轮最佳 ' + pkDetail + '）');
    await b1.ctx.close();
    // ③ 真实 BOSS 出招路径：BOSS 连战 → updBoss 出招段 bd=1 + 形状位（菱/反弹三角）→ 外环弹取色 = 蓝
    const b2 = await boot(browser, base, { ls: { neonvoid_cfg: JSON.stringify({ cb: 1 }) } });
    await startModeByKey(b2.page, '3');
    await b2.page.waitForFunction('window.NV_SNAP().ebS.some(b => b[0] === 1)', null, { timeout: 25000 });
    sn = await b2.snap();
    const bossB = sn.ebS.filter(b => b[0] === 1);
    assert.ok(bossB.length > 0, 'BOSS 弹（bd=1）在屏（真实 updBoss 路径）');
    assert.ok(bossB.every(b => b[5] === 4 || b[5] === 3), 'BOSS 弹形状位 = 4（菱）/3（反弹三角）');
    let hitB = 0;
    for (let i = 0; i < 4 && !hitB; i++) {
      await b2.page.waitForTimeout(600);
      hitB = (await probeEB(b2.page)).filter(p => p.bd === 1 && p.best === 'blue' && p.fam.blue >= 12).length;
    }
    assert.ok(hitB >= 1, '真实 BOSS 弹外环取色 = 蓝（4 轮采样命中 ' + hitB + '）');
    await b2.ctx.close();
    // ④ 设置页开关 + 记忆入 cfg：S 打开设置 → 点「色盲模式·开」→ CFG 即变 + localStorage 落盘 + 重载仍为开
    const b3 = await boot(browser, base);
    await b3.page.keyboard.press('S');
    await b3.waitStage('set');
    const btns3 = await b3.page.evaluate('window.NV_BTN()');
    const cbOn = btns3.btns.find(x => x.act === 'cfg:cb:1');
    const cbOff = btns3.btns.find(x => x.act === 'cfg:cb:0');
    assert.ok(cbOn && cbOff, '设置页存在「色盲模式」关/开选项（实测 rect ' + JSON.stringify(cbOff || null) + '）');
    assert.eq((await b3.snap()).cfgCb, 0, '点击前默认关');
    await b3.page.mouse.click(cbOn.x + cbOn.w / 2, cbOn.y + cbOn.h / 2);
    await b3.page.waitForTimeout(120);
    assert.eq((await b3.snap()).cfgCb, 1, '点击「开」立即生效');
    const stored = JSON.parse(await b3.page.evaluate('localStorage.getItem("neonvoid_cfg")'));
    assert.eq(stored.cb, 1, '记忆入 neonvoid_cfg');
    // 重载同一页面（localStorage 按 context 隔离，新开 context 不共享）→ 色盲模式留存生效
    await b3.page.reload({ waitUntil: 'load' });
    await b3.page.waitForFunction('typeof window.NV_SNAP === "function"', null, { timeout: 20000 });
    await b3.page.waitForTimeout(300);
    assert.eq((await b3.snap()).cfgCb, 1, '重载后色盲模式仍为开（留存生效）');
    await b3.ctx.close();
  });

  /* ================= [A11Y-T44] 触屏目标 ≥44px ================= */
  s.test('触屏 44px：全阶段按钮 touch rect ≥44 实测（NV_BTN）+ chips/模式/结算/重抽钮外扩点按行为验证', async () => {
    // ① 逐阶段实测：每颗按钮的触屏生效矩形（44px 外扩，与命中共用 touchRect）短边 ≥44
    const stages = [
      ['mode', null],
      ['players', async b => { await b.page.keyboard.press('Digit1'); }],
      ['guide', async b => { await b.page.keyboard.press('KeyG'); }],
      ['ach', async b => { await b.page.keyboard.press('KeyA'); }],
      ['set', async b => { await b.page.keyboard.press('KeyS'); }],
      ['credits', async b => { await b.page.keyboard.press('KeyC'); }],
      ['brb', async b => { await b.page.keyboard.press('KeyB'); }]
    ];
    for (const [name, setup] of stages) {
      const b = await boot(browser, base);
      if (setup) await setup(b);
      await b.page.waitForTimeout(200);
      const vb = await b.page.evaluate('window.NV_BTN()');
      assert.ok(vb.btns.length >= 1, name + '：按钮存在（' + vb.btns.length + ' 颗）');
      for (const bt of vb.btns) {
        assert.ok(bt.tw >= 44 && bt.th >= 44, name + '「' + bt.l + '」touch rect ' + bt.tw + '×' + bt.th + ' ≥44（视觉 ' + bt.w + '×' + bt.h + '）');
      }
      await b.ctx.close();
    }
    // ② hash 形态页：ghost / duel / duelres
    const code = codec.bountyPack({ lv: new Array(NC).fill(0), wave: 3, score: 900, grazes: 2, chain: 0 });
    const hashPages = [
      ['ghost', '#bounty=' + code],
      ['duel', '#duel=' + codec.duelPack({ seed: 0x1234, lv: new Array(NC).fill(0), cap: 5 })],
      ['duelres', '#duelres=' + codec.duelScorePack({ seed: 7, cap: 5, lv: new Array(NC).fill(0), score: 500, wave: 2, won: false, rank: 'C' })]
    ];
    for (const [tag, hash] of hashPages) {
      const b = await boot(browser, base, { hash });
      const vb = await b.page.evaluate('window.NV_BTN()');
      assert.ok(vb.btns.length >= 2, tag + '：按钮存在');
      for (const bt of vb.btns) assert.ok(bt.tw >= 44 && bt.th >= 44, tag + '「' + bt.l + '」touch rect ' + bt.tw + '×' + bt.th + ' ≥44');
      await b.ctx.close();
    }
    // ③ 行为验证（chips 视觉 h26）：chip 下缘外点按（外扩带 my=9 内）→ 设置页打开。
    // [R19-CRED] col1 扩为 4 行（行距 32：12/44/76/108）后，设置 chip 下缘 102..108 是与「关于」chip
    // 的 6px 间隙带——点按取「距视觉矩形最近者」（pickTouchBtn 距离判定）：下缘外 2px 处
    // d(set)=2 < d(关于)=4 确定性命中设置 chip；旧 +6px 落点恰为关于 chip 视觉上缘（d=0）会被夺走。
    const bc = await boot(browser, base);
    const vb0 = await bc.page.evaluate('window.NV_BTN()');
    const chip = vb0.btns.find(x => x.act === 'set');
    assert.ok(chip && chip.h < 44, '设置 chip 视觉高 ' + (chip ? chip.h : '?') + ' <44（依赖外扩命中）');
    assert.ok(chip.th >= 44, 'chip touch rect ' + chip.th + ' ≥44');
    await bc.page.touchscreen.tap(Math.round(chip.x + chip.w / 2), Math.round(chip.y + chip.h + 2)); // [R19-CRED] 下缘外 2px：d(set)=2 < d(关于)=4 确定性命中（旧 +6px 落点恰为关于 chip 上缘）
    await bc.waitStage('set');
    // ④ 模式按钮外扩（844×390 压行后 ≈39 高 <44）：下缘外 2px 点按 → 进入选人页
    await bc.page.keyboard.press('Escape');
    await bc.waitStage('mode');
    const vb1 = await bc.page.evaluate('window.NV_BTN()');
    const modeBtn = vb1.btns.find(x => x.act === 'mode:classic');
    assert.ok(modeBtn && modeBtn.h < 44, '模式钮视觉高 ' + (modeBtn ? modeBtn.h : '?') + ' <44（横屏压缩）');
    await bc.page.touchscreen.tap(Math.round(modeBtn.x + modeBtn.w / 2), Math.round(modeBtn.y + modeBtn.h + 2));
    await bc.waitStage('players');
    // ⑤ 结算按钮外扩（视觉 h32）：report 钮上缘外 5px 点按 → 战报进剪贴板
    await bc.page.keyboard.press('Enter');
    await bc.waitState('playing');
    await forceOver(bc);
    // 无头环境 rAF 节流，固定 1200ms 不保证 G.over > 0.7（按钮带解锁）→ 直接等按钮带出现
    await bc.page.waitForFunction('window.NV_BTN().btns.length > 0', null, { timeout: 10000 });
    const vb2 = await bc.page.evaluate('window.NV_BTN()');
    assert.eq(vb2.state, 'over', '结算态');
    const rep = vb2.btns.find(x => x.act === 'report');
    assert.ok(rep && rep.h < 44, '结算钮视觉高 ' + (rep ? rep.h : '?') + ' <44');
    await bc.page.touchscreen.tap(Math.round(rep.x + rep.w / 2), Math.round(rep.y - 5));
    const clip = await waitClipboard(bc.page);
    assert.ok(clip.indexOf('NEON VOID') >= 0 || clip.indexOf('虚空') >= 0, '外扩点按拿到战报（' + clip.slice(0, 40) + '…）');
    // ⑥ 升级重抽钮（160×30）外扩：重开一局 → xp 触发三选一 → 点 reroll 上缘外 → rerolls 2→1
    await bc.page.keyboard.press('KeyT');
    await bc.waitStage('mode');
    await startModeByKey(bc.page, '1');
    await bc.page.evaluate('window.NV_CHEAT.xp()');
    await bc.waitState('levelup');
    const vb3 = await bc.page.evaluate('window.NV_BTN()');
    const rr = vb3.btns.find(x => x.act === 'reroll');
    assert.ok(rr && rr.h < 44, '重抽钮视觉高 ' + (rr ? rr.h : '?') + ' <44');
    assert.ok(rr.th >= 44, '重抽钮 touch rect ' + rr.th + ' ≥44');
    await bc.page.touchscreen.tap(Math.round(rr.x + rr.w / 2), Math.round(rr.y - 5));
    await bc.page.waitForTimeout(150);
    assert.eq((await bc.snap()).rerolls, 1, '外扩点按触发重抽（rerolls 2→1）');
    await bc.ctx.close();
  });

  /* ================= [R14-HOV] 触屏 stuck hover 清零 + 触屏仿真完整一局 ================= */
  s.test('触屏完整一局（844×390 仿真）：鼠标 hover 白圈→触屏清除（像素实测）· 摇杆/技能/升级选卡/波次闸/结算重启全触屏路径 · 零 pageerror', async () => {
    const b = await boot(browser, base); // boot 即横屏 844×390 + hasTouch
    // 画布内取色（game 坐标 == canvas 像素坐标，DPR=1）：按钮上缘描边行
    const edgeRows = (b2, x0, x1, y0, y1) => b2.page.evaluate(([a0, a1, b0, b1]) => {
      const cv = document.getElementById('nv-canvas');
      const w = a1 - a0, h = b1 - b0;
      const d = cv.getContext('2d').getImageData(a0, b0, w, h).data;
      let maxMin = 0;
      for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
        const i = (yy * w + xx) * 4;
        maxMin = Math.max(maxMin, Math.min(d[i], d[i + 1], d[i + 2]));
      }
      return maxMin; // 描边白圈 → min(R,G,B)≈255；普通描边 tb.c → min=R 通道（<100）
    }, [x0, x1, y0, y1]);

    // ① 初态：触屏机从未有鼠标 → hover 态不成立（mouse 初值 (400,250) 不得点亮白圈）
    let snap = await b.snap();
    assert.ok(!snap.msIn, '初态 mouse.inside=false（实测 ' + snap.msIn + '）');
    assert.eq(snap.tm, false, '初态非触屏模式');
    const vb0 = await b.page.evaluate('window.NV_BTN()');
    const cbtn = vb0.btns.find(x => x.act === 'mode:classic');
    assert.ok(cbtn, 'mode 页经典战役按钮存在');
    const ex0 = Math.round(cbtn.x + 10), ex1 = Math.round(cbtn.x + 34), ey = Math.floor(cbtn.y); // 上缘描边窗口
    // ② 桌面鼠标真实悬停 → 白圈在位（[FIX-HOV1] 桌面行为逐像素不变的正面验证）
    await b.page.mouse.move(Math.round(cbtn.x + cbtn.w / 2), Math.round(cbtn.y + cbtn.h / 2));
    await b.page.waitForTimeout(150);
    snap = await b.snap();
    assert.ok(snap.msIn, '鼠标移入画布后 mouse.inside=true');
    const whiteHover = await edgeRows(b, ex0, ex1, ey, ey + 2);
    assert.ok(whiteHover >= 230, '悬停时按钮上缘为白圈描边（maxMin=' + whiteHover + ' ≥230）');
    // ③ 混合设备关键场景：手指按下未抬起（pointerleave 不触发）→ 旧实现白圈滞留；
    //    [FIX-HOV1] 触屏 pointerdown 同步清 hover 态 → 圈立即消失
    await b.page.dispatchEvent('#nv-canvas', 'pointerdown',
      { pointerType: 'touch', pointerId: 5, isPrimary: true, clientX: 60, clientY: 370, bubbles: true }); // mode 页左下角无按钮区 → titleAct(null) 无副作用
    await b.page.waitForTimeout(120);
    snap = await b.snap();
    assert.ok(!snap.msIn, '触屏 pointerdown（未抬起，pointerleave 未触发）即清 hover 态（实测 ' + snap.msIn + '）');
    assert.eq(snap.tm, true, '触屏已激活 touchMode');
    const whiteDown = await edgeRows(b, ex0, ex1, ey, ey + 2);
    assert.ok(whiteDown < 230, '手指按下期间白圈已消失（maxMin=' + whiteDown + ' <230，回落 tb.c 描边）');
    await b.page.dispatchEvent('#nv-canvas', 'pointerup',
      { pointerType: 'touch', pointerId: 5, isPrimary: true, clientX: 60, clientY: 370, bubbles: true });
    await b.page.waitForTimeout(100);
    // ③b 抬起后（pointerleave 路径）hover 态保持不成立
    snap = await b.snap();
    assert.ok(!snap.msIn, '触屏抬起后 hover 态仍不成立');
    const whiteAfter = await edgeRows(b, ex0, ex1, ey, ey + 2);
    assert.ok(whiteAfter < 230, '触屏抬起后白圈仍消失（maxMin=' + whiteAfter + ' <230）');

    // ④ 先触屏进设置页开「波间暂停」→ 波次闸必现（顺带覆盖设置页触屏路径）
    const vbS = await b.page.evaluate('window.NV_BTN()');
    const setChip = vbS.btns.find(x => x.act === 'set');
    assert.ok(setChip, '顶右「⚙ 设置 SETTINGS」chip 存在');
    await b.page.touchscreen.tap(Math.round(setChip.x + setChip.w / 2), Math.round(setChip.y + setChip.h / 2));
    await b.waitStage('set');
    const vbW = await b.page.evaluate('window.NV_BTN()');
    const wOn = vbW.btns.find(x => x.act === 'cfg:wgate:1'); // 波间暂停 · 开
    assert.ok(wOn, '设置页「波间暂停 · 开」按钮存在');
    await b.page.touchscreen.tap(Math.round(wOn.x + wOn.w / 2), Math.round(wOn.y + wOn.h / 2));
    await b.page.waitForTimeout(150);
    snap = await b.snap();
    assert.ok(!snap.msIn, '设置页触屏操作后 hover 态仍不成立');
    const backBtn = vbW.btns.find(x => x.act === 'back');
    assert.ok(backBtn, '设置页「ESC · 返回」存在');
    await b.page.touchscreen.tap(Math.round(backBtn.x + backBtn.w / 2), Math.round(backBtn.y + backBtn.h / 2));
    await b.waitStage('mode');

    // ⑤ 触屏选模式 → 单人出击
    await b.page.touchscreen.tap(Math.round(cbtn.x + cbtn.w / 2), Math.round(cbtn.y + cbtn.h / 2));
    await b.waitStage('players');
    const vb1 = await b.page.evaluate('window.NV_BTN()');
    const solo = vb1.btns.find(x => x.act === 'psolo');
    assert.ok(solo, '选人页「1 · 单人出击」存在');
    await b.page.touchscreen.tap(Math.round(solo.x + solo.w / 2), Math.round(solo.y + solo.h / 2));
    await b.waitState('playing');
    assert.eq((await b.snap()).tm, true, '对局中保持触屏模式（准星永不绘制）');

    // ⑥ 摇杆注入 ×3（左半屏起手，三段拖移——与 monkey 同款真实 pointer 事件路径）
    for (let j = 0; j < 3; j++) {
      const jx = 120 + j * 60, jy = 200;
      await b.page.dispatchEvent('#nv-canvas', 'pointerdown',
        { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: jx, clientY: jy, bubbles: true });
      for (let m2 = 1; m2 <= 3; m2++) {
        await b.page.dispatchEvent('#nv-canvas', 'pointermove',
          { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: jx + m2 * 20, clientY: jy - m2 * 12, bubbles: true });
        await b.page.waitForTimeout(25);
      }
      await b.page.dispatchEvent('#nv-canvas', 'pointerup',
        { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: jx + 60, clientY: jy - 36, bubbles: true });
      await b.page.waitForTimeout(60);
    }
    snap = await b.snap();
    assert.ok(snap.msIn === false, '对局中触屏注入后 hover 态仍不成立');
    // 技能按钮触屏点按（touchBtns 右下角：冲刺 » / 超载 ⚡）
    await b.page.touchscreen.tap(808, 330); // dash
    await b.page.waitForTimeout(120);
    await b.page.touchscreen.tap(746, 282); // overdrive
    await b.page.waitForTimeout(120);
    // ⑦ 升级三选一：xp 触发 → 触屏点卡片本体（≥44 不外扩）→ 回到对局
    await b.page.evaluate('window.NV_CHEAT.xp()');
    await b.waitState('levelup');
    const vb2 = await b.page.evaluate('window.NV_BTN()');
    const card = vb2.btns.find(x => x.act === 'card:1');
    assert.ok(card, '升级卡片存在');
    await b.page.touchscreen.tap(Math.round(card.x + card.w / 2), Math.round(card.y + card.h / 2));
    await b.waitState('playing');

    // ⑧ 波次闸（波间暂停已开）：轮询驱动——肃清 → 触屏点「▶ 继续作战」；自然升级随时插队 → 点卡片；
    //    先阵亡则直接进结算。75s 预算（第 1~2 波自动火力即可肃清）
    const dl0 = Date.now();
    let sawWgate = false;
    while (Date.now() - dl0 < 75000) {
      const st = (await b.snap()).state;
      if (st === 'over') break;
      if (st === 'wgate') {
        sawWgate = true;
        const vbg = await b.page.evaluate('window.NV_BTN()');
        const go = vbg.btns.find(x => x.act === 'go');
        assert.ok(go, '波次闸「▶ 继续作战」存在');
        await b.page.touchscreen.tap(Math.round(go.x + go.w / 2), Math.round(go.y + go.h / 2));
        await b.page.waitForTimeout(250);
        assert.eq((await b.snap()).state, 'playing', '触屏点按继续作战 → 回到对局');
        continue;
      }
      if (st === 'levelup') {
        const vbc = await b.page.evaluate('window.NV_BTN()');
        const c2 = vbc.btns.find(x => x.act === 'card:1') || vbc.btns[0];
        await b.page.touchscreen.tap(Math.round(c2.x + c2.w / 2), Math.round(c2.y + c2.h / 2));
        await b.page.waitForTimeout(250);
        continue;
      }
      await b.page.waitForTimeout(400);
    }
    assert.ok(sawWgate, '波次闸出现过（波间暂停开启后肃清必停闸）');
    // ⑨ 结算屏（速死走真实 recordScore 链路）→ [R14-OVER] 触屏点「⌂ 主界面」回标题（此前触屏只能重开）
    await forceOver(b);
    await b.page.waitForFunction('window.NV_BTN().btns.length > 0', null, { timeout: 10000 });
    const vbO = await b.page.evaluate('window.NV_BTN()');
    const home = vbO.btns.find(x => x.act === 'title');
    assert.ok(home, '结算屏「⌂ 主界面 · T」按钮存在（R14-OVER）');
    await b.page.touchscreen.tap(Math.round(home.x + home.w / 2), Math.round(home.y + home.h / 2));
    await b.waitStage('mode');
    snap = await b.snap();
    assert.ok(!snap.msIn, '回主界面后 hover 态仍不成立（无鼠标）');
    assert.eq(b.errors.length, 0, '全程零 pageerror（' + (b.errors[0] || '无') + '）');
    await b.shot('r14-touch-fullround-over');
    await b.ctx.close();
  });

  /* ================= [A11Y-MONKEY] 随机输入压力（[R13-MONKEY] 加长版 5 分钟 + resize/visibility） ================= */
  s.test('monkey：5 分钟随机点击/按键/摇杆注入 + 间歇 resize/visibility 切换 — 零 pageerror · 进程存活 · 可退回标题', async () => {
    const b = await boot(browser, base);
    const SEED = 0x00C0FFEE, rng = monkeyRng(SEED);
    let W2 = VIEW.width, H2 = VIEW.height;
    const KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0',
      'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyP', 'KeyM', 'KeyT', 'KeyQ', 'KeyE', 'KeyX', 'KeyR', 'KeyB', 'KeyC',
      'KeyG', 'KeyV', 'KeyF', 'Enter', 'Space', 'Escape', 'ShiftLeft', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Backspace'];
    const t0 = Date.now(), DUR = 300000; // [R13-MONKEY] 5 分钟随机注入（R12 版 3 分钟加长）
    let ops = 0, lastHealth = t0, lastResize = t0, lastVis = t0, resizes = 0, visSwaps = 0, visHidden = false;
    // resize 轮换序列：基准横屏 ↔ 矮横屏 ↔ 高一点横屏（每次真实触发 window.resize → 画布重建/去抖路径）
    const SIZES = [[844, 390], [700, 360], [900, 420], [844, 320]];
    // visibility 切换：改写 document.hidden 并派发真实 visibilitychange 事件——命中游戏真监听
    // （playing 时自动 setPause + AudioContext suspend，恢复后由输入继续），是后台/前台的实机路径
    const setVis = async hidden => {
      await b.page.evaluate(h => {
        Object.defineProperty(document, 'hidden', { value: h, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
    };
    while (Date.now() - t0 < DUR) {
      const r = rng();
      if (r < 0.32) { // 随机鼠标点击
        await b.page.mouse.click(Math.floor(rng() * W2), Math.floor(rng() * H2));
      } else if (r < 0.50) { // 随机触屏点按
        await b.page.touchscreen.tap(Math.floor(rng() * W2), Math.floor(rng() * H2));
      } else if (r < 0.78) { // 随机按键
        await b.page.keyboard.press(KEYS[Math.floor(rng() * KEYS.length)]);
      } else if (r < 0.92) { // 摇杆注入：触屏 pointerdown + 三段拖移 + pointerup（左半屏起手）
        const jx = Math.floor(rng() * W2 * 0.5), jy = Math.floor(40 + rng() * (H2 - 80));
        const dx2 = Math.floor((rng() - 0.5) * 120), dy2 = Math.floor((rng() - 0.5) * 120);
        await b.page.dispatchEvent('#nv-canvas', 'pointerdown',
          { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: jx, clientY: jy, bubbles: true });
        for (let m = 1; m <= 3; m++) {
          await b.page.dispatchEvent('#nv-canvas', 'pointermove',
            { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: jx + Math.round(dx2 * m / 3), clientY: jy + Math.round(dy2 * m / 3), bubbles: true });
          await b.page.waitForTimeout(25);
        }
        await b.page.dispatchEvent('#nv-canvas', 'pointerup',
          { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: jx + dx2, clientY: jy + dy2, bubbles: true });
      } else { // 鼠标移动（瞄准路径）
        await b.page.mouse.move(Math.floor(rng() * W2), Math.floor(rng() * H2));
      }
      ops++;
      if (Date.now() - lastHealth > 15000) { // 每 15s 心跳：页面进程存活（NV_SNAP 可响应）
        await b.snap();
        lastHealth = Date.now();
      }
      if (Date.now() - lastVis > 15000) { // [R13-MONKEY] 每 ~15s 前台/后台切换
        visHidden = !visHidden;
        await setVis(visHidden);
        visSwaps++;
        lastVis = Date.now();
      }
      if (Date.now() - lastResize > 25000) { // [R13-MONKEY] 每 ~25s 视口 resize（含 844×320 极矮档）
        const sz = SIZES[resizes % SIZES.length];
        await b.page.setViewportSize({ width: sz[0], height: sz[1] });
        W2 = sz[0]; H2 = sz[1];
        resizes++;
        lastResize = Date.now();
      }
    }
    await setVis(false); // 收尾回前台，退回标题路径才有焦点
    const dur = ((Date.now() - t0) / 1000).toFixed(1);
    // 断言一：零 pageerror（含 resize/visibility 期间的异常）
    assert.deep(b.errors, [], '5 分钟注入（' + ops + ' ops / ' + dur + 's, seed=' + SEED + '，resize×' + resizes + ' visibility×' + visSwaps + '）零未捕获异常');
    // 断言二：进程存活（主循环仍在出帧、快照可取）
    await b.page.setViewportSize({ width: VIEW.width, height: VIEW.height }); // 回基准视口再体检
    const sn = await b.snap();
    assert.ok(sn && typeof sn.state === 'string', '进程存活：NV_SNAP 返回 state=' + sn.state);
    // 断言三：可正常退回标题（真实键盘路径，见 backToTitle）
    const fin = await backToTitle(b);
    assert.eq(fin.state, 'title', '退回标题态');
    assert.eq(fin.tStage, 'mode', '退回模式选择页');
    assert.deep(b.errors, [], '退回过程亦零异常');
    await b.shot('monkey-final-title');
    await b.ctx.close();
  });

  /* ================= [FIX-CFG2]/[FIX-GEOM1]+[R13-GEOM1] 设置页实机（渲染标签 = 实际行为） ================= */
  s.test('[R20-CFG] 设置页实机：11 行（双滑条/三档/开关）· 震动三档往返 + 高亮像素落在「强」· 滑条点轨即设 + 末行不压返回钮', async () => {
    const b = await boot(browser, base);
    await b.page.mouse.click(773, 89); // ⚙ 设置 chip（W-130..W-12, y 76..102）
    await b.waitStage('set');
    await b.page.mouse.move(10, 10);
    await b.page.waitForTimeout(250);
    const sg = (await b.snap()).sgeom;
    assert.ok(sg && sg.compact, '844×390 命中 compact 几何');
    assert.ok(sg.pitch >= sg.h, '行盒不交叠（pitch ' + sg.pitch.toFixed(2) + ' ≥ 行高 ' + sg.h + '，[R20-CFG] 11 行收薄后仍成立）');
    const cfgAll = (await b.page.evaluate('window.NV_BTN()')).btns.filter(x => x.act && x.act.indexOf('cfg') === 0);
    const esc = (await b.page.evaluate('window.NV_BTN()')).btns.find(x => x.act === 'back');
    assert.ok(esc, '「ESC · 返回」按钮在位');
    // [R20-SLIDER] 双滑条行：整轨一个按钮（cfgs:bgm / cfgs:se），轨道宽 230（844×390 半屏档）
    const slBg = cfgAll.find(x => x.act === 'cfgs:bgm');
    const slSe = cfgAll.find(x => x.act === 'cfgs:se');
    assert.ok(slBg && slSe, 'BGM/SE 双滑条行在位（整轨按钮）');
    assert.ok(Math.abs(slBg.w - 230) < 1 && Math.abs(slSe.w - 230) < 1, '滑条轨道宽 230（sliderW 同源）');
    assert.ok(Math.abs(slBg.y - sg.y0) < 2 && Math.abs(slSe.y - (sg.y0 + sg.pitch)) < 2, '滑条行 0/1 与 setGeom 行几何同源对齐');
    // [R20-CFG] 11 行结构：bgm/sl · se/sl · wgate · fx · shake(3) · scan · killcam · shadow · cb · jdz(3) · jsens(3)
    assert.eq(cfgAll.filter(x => x.act.indexOf('cfg:shake:') === 0).length, 3, '屏幕震动 3 选项（关/弱/强）');
    assert.eq(cfgAll.filter(x => x.act.indexOf('cfg:jdz:') === 0).length, 3, '摇杆死区 3 选项（小/标准/大）');
    assert.eq(cfgAll.filter(x => x.act.indexOf('cfg:jsens:') === 0).length, 3, '摇杆灵敏度 3 选项（低/标准/高）');
    assert.eq(cfgAll.filter(x => x.act.indexOf('cfg:killcam:') === 0).length, 2, '结算击杀镜头 2 选项（关/开）');
    assert.eq(cfgAll.filter(x => x.act.indexOf('cfg:cb:') === 0).length, 2, '色盲模式 2 选项（既有行不动）');
    // [R13-GEOM1] 回归线延续：末行（摇杆灵敏度）行盒底边必须让出「ESC · 返回」按钮上沿
    const jsensRow = cfgAll.filter(x => x.act.indexOf('cfg:jsens:') === 0);
    const lastBottom = Math.max(...jsensRow.map(x => x.y + x.h));
    assert.ok(lastBottom <= esc.y, '末行（摇杆灵敏度）底边 ' + lastBottom.toFixed(1) + ' ≤ 返回钮上沿 ' + esc.y + '（11 行几何回归）');
    // CFGS 行序（unit 侧钉住数组本体）：4 shake / 5 scan；选项按钮 x 固定 W/2+10+oi*68, w62
    const btnStat = (x0, x1, yT, h) => b.page.evaluate(([a, c, d, w]) => {
      const img = document.getElementById('nv-canvas').getContext('2d').getImageData(a, c, w, d).data;
      let maxRB = -999;
      for (let j = 0; j < img.length; j += 4) maxRB = Math.max(maxRB, img[j] - img[j + 2]);
      return maxRB; // 高亮 #ffc233 → R-B=204；未选 #5a7090 → R-B≈-54
    }, [x0, yT, h, x1 - x0]);
    const rowY = i => [Math.round(sg.y0 + i * sg.pitch), sg.h];
    const oi0 = 432, oi1 = 500, oi2 = 568, w = 62;
    const readRow = async (i, third) => {
      const [yT, h] = rowY(i);
      return { a: await btnStat(oi0, oi0 + w, yT, h), b: await btnStat(oi1, oi1 + w, yT, h), c: third ? await btnStat(oi2, oi2 + w, yT, h) : null };
    };
    const cls = rb => rb > 100 ? 'Y' : 'g';
    // 缺键默认：shake=2 → 高亮在 oi2（「强」=旧「开」全额强度）；scan=1 → oi1（「开」，[FIX-CFG2] 不动）
    let st = await readRow(4, true);
    assert.eq(cls(st.a) + cls(st.b) + cls(st.c), 'ggY', 'shake 默认值 2 → 「强」高亮（[R20-CFG] 回填=旧行为）');
    st = await readRow(5);
    assert.eq(cls(st.a) + cls(st.b), 'gY', 'scan 默认值 1 → 「开」高亮（既有语义不动）');
    // 点击往返：shake 关→0 / 弱→1 / 强→2
    const cfgRead = () => b.page.evaluate('JSON.parse(localStorage.getItem("neonvoid_cfg")||"{}")');
    const shakeY = rowY(4)[0] + Math.floor(sg.h / 2);
    await b.page.mouse.click(oi0 + w / 2, shakeY); await b.page.mouse.move(10, 10); await b.page.waitForTimeout(150);
    assert.eq((await cfgRead()).shake, 0, 'shake 点「关」→ 0');
    await b.page.mouse.click(oi1 + w / 2, shakeY); await b.page.mouse.move(10, 10); await b.page.waitForTimeout(150);
    assert.eq((await cfgRead()).shake, 1, 'shake 点「弱」→ 1');
    await b.page.mouse.click(oi2 + w / 2, shakeY); await b.page.mouse.move(10, 10); await b.page.waitForTimeout(150);
    assert.eq((await cfgRead()).shake, 2, 'shake 点「强」→ 2');
    st = await readRow(4, true);
    assert.eq(cls(st.a) + cls(st.b) + cls(st.c), 'ggY', 'shake=2 渲染高亮在「强」');
    // scan 语义往返（[FIX-CFG2] 契约：真值闸门 DOM 生效）
    const scanDisp = () => b.page.evaluate('getComputedStyle(document.querySelector(".nv-scan")).display');
    const scanY = rowY(5)[0] + Math.floor(sg.h / 2);
    await b.page.mouse.click(oi1 + w / 2, scanY); await b.page.mouse.move(10, 10); await b.page.waitForTimeout(150);
    assert.eq((await cfgRead()).scan, 1, '点「开」→ CFG.scan=1');
    assert.ok(await scanDisp() !== 'none', 'CFG.scan=1 → 扫描线显示（真值闸门生效）');
    await b.page.mouse.click(oi0 + w / 2, scanY); await b.page.mouse.move(10, 10); await b.page.waitForTimeout(150);
    assert.eq((await cfgRead()).scan, 0, '点「关」→ CFG.scan=0');
    assert.eq(await scanDisp(), 'none', 'CFG.scan=0 → 扫描线隐藏');
    // killcam 行（[R20-KC]）：默认开 → 点「关」落 0 → 再点回开
    const kcY = rowY(6)[0] + Math.floor(sg.h / 2);
    await b.page.mouse.click(oi0 + w / 2, kcY); await b.page.mouse.move(10, 10); await b.page.waitForTimeout(150);
    assert.eq((await cfgRead()).killcam, 0, 'killcam 点「关」→ 0');
    await b.page.mouse.click(oi1 + w / 2, kcY); await b.page.mouse.move(10, 10); await b.page.waitForTimeout(150);
    assert.eq((await cfgRead()).killcam, 1, 'killcam 点「开」→ 1');
    // 摇杆行往返（[R20-JOY]）
    const jdzY = rowY(9)[0] + Math.floor(sg.h / 2);
    await b.page.mouse.click(oi2 + w / 2, jdzY); await b.page.mouse.move(10, 10); await b.page.waitForTimeout(150);
    assert.eq((await cfgRead()).jdz, 2, 'jdz 点「大」→ 2');
    await b.page.mouse.click(oi1 + w / 2, jdzY); await b.page.mouse.move(10, 10); await b.page.waitForTimeout(150);
    assert.eq((await cfgRead()).jdz, 1, 'jdz 点「标准」→ 1（=旧硬编码 12px）');
    // [R20-SLIDER] 滑条点轨即设：轨道 [432, 662]，0.3 位置 → 3；左缘 → 0；右缘 → 10；落盘即持久化
    // 点击坐标走画布实际视口偏移换算（NV_BTN 是画布坐标，stage 有 1px 边框时不与视口重合）
    const cvOff = await b.page.evaluate('(() => { const r = document.getElementById("nv-canvas").getBoundingClientRect(); return [r.left, r.top]; })()');
    const slTap = async (frac, btn) => {
      await b.page.mouse.click(Math.round(cvOff[0] + btn.x + btn.w * frac), Math.round(cvOff[1] + btn.y + btn.h / 2));
      await b.page.mouse.move(10, 10); await b.page.waitForTimeout(150);
    };
    await slTap(0.3, slBg);
    assert.eq((await cfgRead()).bgm, 3, 'BGM 滑条点 30% 处 → 3（0-10 档线性换算）');
    await slTap(0.55, slSe);
    assert.eq((await cfgRead()).se, 6, 'SE 滑条点 55% 处 → 6');
    await slTap(0, slBg);
    assert.eq((await cfgRead()).bgm, 0, 'BGM 滑条点左缘 → 0（全静）');
    await slTap(1, slBg);
    assert.eq((await cfgRead()).bgm, 10, 'BGM 滑条点右缘 → 10（满档）');
    const saved = await cfgRead();
    assert.ok(saved.bgm === 10 && saved.se === 6 && saved.shake === 2 && saved.jdz === 1, '全部设置项已落盘 localStorage（自动保存契约）');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.shot('set-rows-844x390');
    await b.ctx.close();
    // [R21-SLIDE2] 三档视口滑条胶囊剖面：844×320（crowd 极矮档 pitch=14，旧胶囊 18px 压下一行 ~4px）
    // → 胶囊底边 ≤ 下一行行盒顶（NV_BTN 矩形与绘制同源，压行 4px 修复的直接证据）。
    // 844×390 对照（pitch≈17.3 → 胶囊 17）与桌面 1280×720（pitch 40 → 胶囊 18 不变）同测；
    // 44px 命中不回退（touchRect 外扩与视觉矩形解耦）逐档实测；字形零碰撞由「行盒相接不交叠」
    // + 12.5px 标签（左半）/胶囊（右半）水平分带结构保证，截图留目检。
    const slideProfile = async (tag, vp) => {
      const b2 = await boot(browser, base, { vp });
      await b2.page.keyboard.press('KeyS');
      await b2.waitStage('set');
      await b2.page.mouse.move(10, 10);
      await b2.page.waitForTimeout(250);
      const sg2 = (await b2.snap()).sgeom;
      const btns2 = (await b2.page.evaluate('window.NV_BTN()')).btns.filter(x => x.act && x.act.indexOf('cfg') === 0);
      const slBg2 = btns2.find(x => x.act === 'cfgs:bgm');
      const slSe2 = btns2.find(x => x.act === 'cfgs:se');
      const row2 = btns2.filter(x => x.act === 'cfg:wgate:0' || x.act === 'cfg:wgate:1');
      assert.ok(slBg2 && slSe2 && row2.length === 2, tag + '：滑条与下一行（波间暂停）按钮在位');
      const nextTop = Math.min(...row2.map(x => x.y));
      assert.ok(slBg2.y + slBg2.h <= slSe2.y + 0.5, tag + '：bgm 胶囊底 ' + (slBg2.y + slBg2.h).toFixed(1) + ' ≤ se 行顶 ' + slSe2.y.toFixed(1) + '（旧 18px 胶囊压行 ~4px 已收）');
      assert.ok(slSe2.y + slSe2.h <= nextTop + 0.5, tag + '：se 胶囊底 ' + (slSe2.y + slSe2.h).toFixed(1) + ' ≤ wgate 行顶 ' + nextTop.toFixed(1));
      assert.ok(slBg2.h <= sg2.pitch + 0.5, tag + '：胶囊高 ' + slBg2.h + ' ≤ 行距 ' + sg2.pitch.toFixed(2) + '（钳制生效）');
      // 44px 命中不回退：胶囊视觉高变化不改外扩命中（touchRect 与视觉矩形解耦）
      assert.ok(slBg2.th >= 44 && slBg2.tw >= 44 && slSe2.th >= 44, tag + '：滑条 touch rect ≥44（' + slBg2.tw + '×' + slBg2.th + '）');
      for (const r2 of row2) assert.ok(r2.th >= 44 && r2.tw >= 44, tag + '：选项胶囊 touch rect ≥44');
      await b2.shot('r21-slide-' + tag);
      await b2.ctx.close();
    };
    await slideProfile('844x320', { width: 844, height: 320 });
    await slideProfile('844x390', VIEW);
    await slideProfile('1280x720', { width: 1280, height: 720 });
  });

  /* ================= [R20-WONHD] 胜局结算头延迟入场 / [R20-KC] 击杀镜头开关 / [R20-JOY] 摇杆三档 ================= */
  s.test('[R20-WONHD] 胜局结算头延迟入场：横幅存活期大标题/★新纪录让位（boss 单场 + brb 连胜两路径），横幅自灭后淡入补位', async () => {
    const band = (page, x0, y0, x1, y1) => page.evaluate(([a, c, d, e]) => {
      const img = document.getElementById('nv-canvas').getContext('2d').getImageData(a, c, d - a, e - c).data;
      let mx = 0;
      for (let i = 0; i < img.length; i += 4) mx = Math.max(mx, (img[i] + img[i + 1] + img[i + 2]) / 3);
      return mx;
    }, [x0, y0, x1, y1]);
    // 「未入场」断言的采样器：6 次取最小——爆散余烬粒子是瞬态过客，标题不入场则带内只剩
    // 暗罩下的星点/网格基线（实测 ~84）；「已补位」断言取 6 次最大——★新纪录有 0.6..1.0 呼吸透明度
    const bandMin = async (page, x0, y0, x1, y1) => {
      let mn = 999;
      for (let i = 0; i < 6; i++) {
        mn = Math.min(mn, await band(page, x0, y0, x1, y1));
        await page.waitForTimeout(100);
      }
      return mn;
    };
    const bandMax = async (page, x0, y0, x1, y1) => {
      let mx = 0;
      for (let i = 0; i < 6; i++) {
        mx = Math.max(mx, await band(page, x0, y0, x1, y1));
        await page.waitForTimeout(100);
      }
      return mx;
    };
    // ★新纪录行专用：金色像素计数（R-B ≥ 60 且 R ≥ 120）——亮度会被 0.6..1.0 呼吸透明度调制，
    // 金色色 signature 不随呼吸消失（alpha 0.6 时 R≈156/B≈40 仍命中）；网格青/星点白 R-B<0 不计入
    const goldCount = async (page, x0, y0, x1, y1) => page.evaluate(([a, c, d, e]) => {
      const img = document.getElementById('nv-canvas').getContext('2d').getImageData(a, c, d - a, e - c).data;
      let n = 0;
      for (let i = 0; i < img.length; i += 4) if (img[i] - img[i + 2] >= 60 && img[i] >= 120) n++;
      return n;
    }, [x0, y0, x1, y1]);
    const W = 844, H = 390;
    const titleY = Math.round(H * 0.22);
    const ny = Math.max(H * 0.325, H * 0.22 + 52); // ★新纪录行位（spY+18 链，与渲染同式）
    // ---- 路径 1：残影讨伐单场胜（boss 连战单场不清 winGame——bn>=6 才翻胜局；ghost 单 BOSS 即胜，
    //      且横幅副题窄「GHOST SLAIN · 击杀链 +1」±73，★带右段可与横幅字身隔离）----
    const code20 = codec.bountyPack({ lv: [2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], wave: 7, score: 5000, grazes: 10, chain: 2 });
    const b = await boot(browser, base, { hash: '#bounty=' + code20 });
    await b.page.keyboard.press('Enter');
    await b.waitState('playing');
    assert.ok((await b.snap()).boss, '残影 BOSS 在场');
    await b.page.evaluate('window.NV_CHEAT.hp1()');
    await b.waitState('over', 30000);
    let sn = await b.snap();
    assert.ok(sn.won && sn.banner && sn.banner.prio === 2, '胜局横幅（prio2）在场 t=' + (sn.banner && sn.banner.t));
    // 等 winGame 白闪（flash 0.85 全屏白）与 BOSS 爆散粒子衰减后再采样；横幅 t≈1s 仍在存活期。
    // 「未入场」断言取 6 次采样的最小值——爆散余烬粒子是瞬态过客，标题不入场则带内长期纯暗。
    await b.page.waitForTimeout(900);
    sn = await b.snap();
    assert.ok(sn.banner && sn.banner.t < 2.0, '采样仍在横幅存活期（t=' + sn.banner.t.toFixed(2) + ' < 2.0s）');
    // 大标题上缘带（H*0.22-24..-6）：横幅带（H*0.3±20=97..137）之上，只有结算大标题会画在这里
    let headMax = await bandMin(b.page, W / 2 - 90, titleY - 24, W / 2 + 90, titleY - 6);
    assert.ok(headMax < 120, '横幅存活期结算大标题未入场（带上缘 6 采样 min ' + headMax.toFixed(1) +
      ' < 120=星点/网格基线，修前此处与横幅同名叠印至 ~166+）');
    // ★新纪录行带（x 320..524 = ★ 文本实测跨度 319..524，y 129..144 = 17px 字身）：金色像素计数。
    // ghost 横幅为薄荷色（R-B<0 不计入）、主文字身 ≤137 与本带相接但色 signature 不同——双保险
    let goldN = await goldCount(b.page, 320, Math.round(ny) - 9, 524, Math.round(ny) + 6);
    assert.ok(goldN < 8, '横幅存活期 ★新纪录行未入场（金色像素 ' + goldN + ' < 8）');
    // [R21-WONHD2] 荣誉榜行带（ly2 = max(H*0.378, spBottom+9)，844×390 = 155.8 ±8 → 147.8..163.8；
    // 与横幅副题带 144.5..157.5 相交——pre-existing 叠印修复的双窗实测窗）：金色像素计数。
    // 横幅副题色 rgba(207,232,255)（R-B<0）不进金 signature；荣誉行金 rgba(255,220,140)（R-B=115）在位可计。
    const ly2 = Math.max(H * 0.378, Math.round(ny) + 9 + 9); // 与渲染同式：★行 spBottom=ny+9 → 荣誉行 ≥spBottom+9
    let honGold = await goldCount(b.page, 300, Math.round(ly2) - 8, 545, Math.round(ly2) + 8);
    assert.ok(honGold < 8, '横幅存活期荣誉榜行未入场（金色像素 ' + honGold + ' < 8，[R21-WONHD2] whd 门让位）');
    // 横幅自灭（t≈2.3s）→ 头部 0.4s 淡入补位
    await b.page.waitForFunction('window.NV_SNAP().banner === null', null, { timeout: 6000 });
    await b.page.waitForTimeout(550);
    assert.eq((await b.snap()).banner, null, '横幅已自灭');
    headMax = await bandMax(b.page, W / 2 - 90, titleY - 24, W / 2 + 90, titleY - 6);
    assert.ok(headMax >= 150, '横幅自灭后结算大标题已补位（gold 字身 avg ~167 / mint ~201，6 采样 max ' + headMax.toFixed(1) + ' ≥ 150）');
    goldN = await goldCount(b.page, 320, Math.round(ny) - 9, 524, Math.round(ny) + 6);
    assert.ok(goldN >= 40, '★新纪录行已补位入场（金色像素 ' + goldN + ' ≥ 40，呼吸谷 alpha0.6 仍命中 signature）');
    honGold = await goldCount(b.page, 300, Math.round(ly2) - 8, 545, Math.round(ly2) + 8);
    assert.ok(honGold >= 40, '荣誉榜行自灭后随头部淡入补位（金色像素 ' + honGold + ' ≥ 40，[R21-WONHD2]）');
    await b.shot('r21-won-head-after-banner');
    await b.ctx.close();
    // ---- 路径 2：brb 连胜 2 场（连胜路径同一守卫；至横幅自灭标题带再亮）----
    const b2 = await boot(browser, base, { ls: { neonvoid_rush: JSON.stringify({ order: [0, 1], tier: 0 }) } });
    await b2.page.keyboard.press('b');
    await b2.waitStage('brb');
    await b2.page.keyboard.press('Enter');
    await b2.waitState('playing');
    const dismissLevelup = async () => {
      const s = await b2.snap();
      if (s.state === 'levelup') { await b2.page.keyboard.press('Digit1'); return true; }
      return false;
    };
    await b2.page.evaluate('window.NV_CHEAT.hp1()');
    for (let i = 0; i < 90; i++) {
      if (await dismissLevelup()) { await b2.page.waitForTimeout(150); continue; }
      const s = await b2.snap();
      if (s.wave === 2 && s.boss) break;
      if (s.state === 'over') throw new Error('第 1 场后误入结算（won=' + s.won + '）');
      await b2.page.waitForTimeout(500);
    }
    await b2.page.evaluate('window.NV_CHEAT.hp1()');
    for (let i = 0; i < 40; i++) {
      if (await dismissLevelup()) { await b2.page.waitForTimeout(150); continue; }
      if ((await b2.snap()).state === 'over') break;
      await b2.page.waitForTimeout(500);
    }
    sn = await b2.snap();
    assert.ok(sn.state === 'over' && sn.won, '连胜 2 场真实胜局路径');
    await b2.page.waitForTimeout(900); // 同路径 1：等白闪/爆散衰减，横幅 t≈1s 仍在存活期
    sn = await b2.snap();
    assert.ok(sn.banner && sn.banner.t < 2.0, '连胜结算横幅存活期采样（t=' + sn.banner.t.toFixed(2) + '）');
    await b2.shot('r21-won-head-streak2-banner-window'); // 目检：横幅存活期结算头让位现场
    headMax = await bandMin(b2.page, W / 2 - 90, titleY - 24, W / 2 + 90, titleY - 6);
    assert.ok(headMax < 120, '连胜路径横幅存活期大标题同样让位（6 采样 min ' + headMax.toFixed(1) + ' < 120）');
    // [R21-WONHD2] 连胜路径荣誉行双窗：brb 胜局 lbRank=1（新档）→ 荣誉行横幅期让位、自灭后补位
    const ny2 = Math.max(H * 0.325, H * 0.22 + 52);
    const ly2b = Math.max(H * 0.378, Math.round(ny2) + 9 + 9);
    let honGold2 = await goldCount(b2.page, 300, Math.round(ly2b) - 8, 545, Math.round(ly2b) + 8);
    assert.ok(honGold2 < 8, '连胜路径横幅存活期荣誉行未入场（金色像素 ' + honGold2 + ' < 8）');
    await b2.page.waitForFunction('window.NV_SNAP().banner === null', null, { timeout: 6000 });
    await b2.page.waitForTimeout(550);
    headMax = await bandMax(b2.page, W / 2 - 90, titleY - 24, W / 2 + 90, titleY - 6);
    assert.ok(headMax >= 150, '连胜路径横幅自灭后大标题补位（6 采样 max ' + headMax.toFixed(1) + ' ≥ 150）');
    honGold2 = await goldCount(b2.page, 300, Math.round(ly2b) - 8, 545, Math.round(ly2b) + 8);
    assert.ok(honGold2 >= 40, '连胜路径荣誉行自灭后补位（金色像素 ' + honGold2 + ' ≥ 40，[R21-WONHD2]）');
    await b2.shot('r21-won-head-streak2');
    assert.deep(b2.errors, [], '连胜路径无未捕获异常');
    await b2.ctx.close();
  });
  s.test('[R20-KC] 结算击杀镜头开关：默认开（KILLCAM 回放层在场）→ 设置关（直接进结算，回放层消失）', async () => {
    // 回放层标记带：「⟲ 击杀回放 · KILLCAM」标签左段（x 65..225，ky=按钮带顶-13，[R15-FIX1] 让位公式）
    const kcBand = async b => {
      for (let i = 0; i < 12; i++) { // 结算按钮带 over>0.7 才出现 → 轮询到非空再取 y
        const btns = (await b.page.evaluate('window.NV_BTN()')).btns;
        if (btns.length && btns[0] && btns[0].y) {
          return b.page.evaluate(([btnY]) => {
            const ky = Math.min(390 - 44, btnY - 13); // 844×390 基准视口（触屏 canvas 铺满）
            const img = document.getElementById('nv-canvas').getContext('2d').getImageData(65, Math.round(ky) - 8, 160, 16).data;
            let mx = 0;
            for (let j = 0; j < img.length; j += 4) mx = Math.max(mx, (img[j] + img[j + 1] + img[j + 2]) / 3);
            return mx;
          }, [btns[0].y]);
        }
        await b.page.waitForTimeout(250);
      }
      throw new Error('结算按钮带 3s 内未出现（over>0.7 门）');
    };
    // ① 默认开：真实死亡 → 结算屏 KILLCAM 回放层在场
    const b = await boot(browser, base);
    await startModeByKey(b.page, '1');
    await b.waitState('playing');
    await b.page.evaluate('window.NV_CHEAT.kill()');
    await b.waitState('over', 20000);
    assert.eq((await b.snap()).cfg.killcam, 1, 'killcam 缺省=开（旧行为）');
    const onMax = await kcBand(b);
    assert.ok(onMax > 200, '默认开：击杀回放标签白字在场（max ' + onMax.toFixed(1) + ' > 200）');
    await b.shot('r20-killcam-on');
    // ② 设置页关掉：直接进结算，回放层整层消失
    await b.page.waitForTimeout(900);
    await b.page.keyboard.press('KeyT');
    await b.waitStage('mode');
    await b.page.keyboard.press('KeyS');
    await b.waitStage('set');
    const kcOff = (await b.page.evaluate('window.NV_BTN()')).btns.find(x => x.act === 'cfg:killcam:0');
    assert.ok(kcOff, '设置页「结算击杀镜头 · 关」在位');
    await b.page.mouse.click(kcOff.x + kcOff.w / 2, kcOff.y + kcOff.h / 2);
    await b.page.waitForTimeout(200);
    assert.eq(JSON.parse(await b.page.evaluate('localStorage.getItem("neonvoid_cfg")')).killcam, 0, 'killcam=0 落盘');
    await b.page.keyboard.press('Escape');
    await b.waitStage('mode');
    await startModeByKey(b.page, '1');
    await b.waitState('playing');
    await b.page.evaluate('window.NV_CHEAT.kill()');
    await b.waitState('over', 20000);
    assert.eq((await b.snap()).cfg.killcam, 0, 'killcam=0 生效');
    const offMax = await kcBand(b);
    // 关闭后带内只剩背景网格线（实测基线 ~152）与结算按钮上沿：无白字标签（开态实测 ~255）
    assert.ok(offMax < 190, '关闭后直接进结算：回放标签消失（max ' + offMax.toFixed(1) + ' < 190，网格基线 ~152）');
    await b.shot('r20-killcam-off');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
  });
  s.test('[R20-JOY] 摇杆死区/灵敏度实机（844×390 触屏）：大死区 15px 不起手 · 小死区起手 · 低灵敏半程减速 / 高灵敏全速', async () => {
    // 单次注入采样：触屏 pointerdown 左半屏起手 + pointermove 按住 dx 位移 → 600ms 后采样船体位移。
    // 途中若弹升级三选一（击杀涨 XP）update 冻结会污染位移 → 状态不符 playing 即整例重试（≤3 次）。
    const drift = async (cfg, dx) => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const b = await boot(browser, base, { ls: { neonvoid_cfg: JSON.stringify(cfg) } });
        await startModeByKey(b.page, '1');
        await b.waitState('playing');
        const jx = 150, jy = 200;
        const p0 = await b.page.evaluate('window.NV_SNAP().pp');
        await b.page.dispatchEvent('#nv-canvas', 'pointerdown',
          { pointerType: 'touch', pointerId: 9, isPrimary: true, clientX: jx, clientY: jy, bubbles: true });
        await b.page.dispatchEvent('#nv-canvas', 'pointermove',
          { pointerType: 'touch', pointerId: 9, isPrimary: true, clientX: jx + dx, clientY: jy, bubbles: true });
        await b.page.waitForTimeout(600);
        const st = (await b.snap()).state;
        const p1 = await b.page.evaluate('window.NV_SNAP().pp');
        await b.page.dispatchEvent('#nv-canvas', 'pointerup',
          { pointerType: 'touch', pointerId: 9, isPrimary: true, clientX: jx + dx, clientY: jy, bubbles: true });
        const d = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
        await b.ctx.close();
        if (st === 'playing') return d;
      }
      throw new Error('3 次注入均被升级/波次窗打断（位移采样失败）');
    };
    const dDzBig = await drift({ jdz: 2, jsens: 2 }, 15);   // 大死区 22px：15px 位移不起手
    const dDzSmall = await drift({ jdz: 0, jsens: 2 }, 15); // 小死区 6px：15px 起手全速
    const dSlow = await drift({ jdz: 1, jsens: 0 }, 30);    // 标准 12 + 低灵敏：30px → 0.375 系数
    const dFast = await drift({ jdz: 1, jsens: 2 }, 30);    // 标准 12 + 高灵敏（旧默认）：30px 全速
    assert.ok(dDzBig < 3, '大死区（jdz=大 22px）：15px 摇杆位移不起手（位移 ' + dDzBig.toFixed(1) + 'px < 3）');
    assert.ok(dDzSmall > 40, '小死区（jdz=小 6px）：同 15px 起手全速（位移 ' + dDzSmall.toFixed(1) + 'px > 40）');
    assert.ok(dFast > 100, '高灵敏（jsens=高）：30px 全速（位移 ' + dFast.toFixed(1) + 'px > 100）');
    assert.ok(dSlow > 15 && dSlow < dFast * 0.75, '低灵敏（jsens=低）：30px 走 0.375 系数曲线（位移 ' +
      dSlow.toFixed(1) + 'px ∈ (15, ' + (dFast * 0.75).toFixed(0) + ')，方向不变只缩速度）');
  });

  /* ================= [FIX-DUEL1] 对决构建页实机（波次上限标签呼吸间距 ≥10px） ================= */
  s.test('对决构建页实机：档位按钮带 →「波次上限」标签 → 初始构筑标题，亮像素剖面三段分离', async () => {
    const b = await boot(browser, base);
    await b.page.mouse.click(647, 64); // ⚔ 种子对决 chip
    await b.waitStage('duel');
    await b.page.waitForTimeout(250);
    // x 340..505 覆盖 10 波/15 波按钮与居中标签；y 124..235 覆盖按钮带/标签/构筑标题/卡首行
    const rows = await b.page.evaluate(() => {
      const img = document.getElementById('nv-canvas').getContext('2d').getImageData(340, 124, 165, 111).data;
      const out = [];
      for (let y = 0; y < 111; y++) {
        let m = 0;
        for (let x = 0; x < 165; x++) {
          const i = (y * 165 + x) * 4;
          m = Math.max(m, img[i] + img[i + 1] + img[i + 2]);
        }
        out.push({ y: 124 + y, on: m > 260 });
      }
      return out;
    });
    const runs = [];
    for (const r of rows) {
      if (r.on && (!runs.length || runs[runs.length - 1].end < r.y - 1)) runs.push({ start: r.y, end: r.y });
      else if (r.on) runs[runs.length - 1].end = r.y;
    }
    const s = JSON.stringify(runs);
    assert.ok(runs.length >= 3, '至少三段亮带（档位按钮/波次上限标签/构筑标题）实测 ' + s);
    assert.ok(runs[0].end <= 152, '首段=档位按钮带（底 ≤ H*0.055+130=151.5）实测 ' + s);
    const gap1 = runs[1].start - runs[0].end - 1;
    assert.ok(gap1 >= 10, '档位按钮→「波次上限」标签暗隙 ≥10px（[FIX-DUEL1]，旧版 ~2px）实测 ' + gap1 + 'px ' + s);
    const gap2 = runs[2].start - runs[1].end - 1;
    assert.ok(gap2 >= 4, '标签→「初始构筑」标题暗隙 ≥4px（旧版两行整段叠印）实测 ' + gap2 + 'px ' + s);
    assert.deep(b.errors, [], '无未捕获异常');
    await b.shot('duel-band-844x390');
    await b.ctx.close();
  });
  s.test('[T73-COMPACT] 极矮档 844×320 构筑网格双布局：桌面信箱式回落 7 列+卡名缩字号不跨格 · 移动全幅 10 列维持 · 两布局网格底均让位按钮带', async () => {
    // 测试员 t73 实测：桌面信箱式（无触屏，画布 min(96vw,153.6vh)=491.5×307.2）下 10 列变体
    // 格宽 ~37.6px < 60px 的 4 字卡名 → 名字溢出相邻格叠打不可读。修复=窄画布（W<760）回落
    // 7 列×3 行 + 头部紧凑化（去两行提示/SEED 13px/按钮带 h22/gy0=0.055H+130）+ 卡名按格宽
    // 缩字号 f2=min(15,floor((chw-8)/4))；移动全幅（W≥760）10 列×2 行与格宽逐像素不变。
    const probe = async (tag, opts, expCols, expMinW) => {
      const b = await boot(browser, base, opts);
      // ⚔ 种子对决 chip：NV_BTN 是画布坐标，桌面信箱式需加 getBoundingClientRect 偏移
      const hit = await b.page.evaluate(() => {
        const chip = window.NV_BTN().btns.find(x => (x.l || '').indexOf('种子对决') >= 0);
        if (!chip) return null;
        const r = document.getElementById('nv-canvas').getBoundingClientRect();
        return { x: r.left + chip.x + chip.w / 2, y: r.top + chip.y + chip.h / 2 };
      });
      assert.ok(hit, tag + '：种子对决 chip 在场');
      await b.page.mouse.click(hit.x, hit.y);
      await b.waitStage('duel');
      await b.page.mouse.move(10, 10);
      await b.page.waitForTimeout(200);
      const m = await b.page.evaluate(() => {
        const cards = window.NV_BTN().btns.filter(x => (x.act || '').indexOf('dcard:') === 0);
        const acts = window.NV_BTN().btns.filter(x => x.act === 'dgo');
        return {
          n: cards.length,
          cols: [...new Set(cards.map(x => Math.round(x.x * 10) / 10))].length,
          rows: [...new Set(cards.map(x => x.y))].length,
          minW: Math.round(Math.min(...cards.map(x => x.w)) * 10) / 10,
          gridBottom: Math.round(Math.max(...cards.map(x => x.y + x.h)) * 10) / 10,
          bandTop: Math.min(...acts.map(x => x.y))
        };
      });
      assert.eq(m.n, 20, tag + '：20 张构筑卡在位');
      assert.eq(m.cols, expCols, tag + '：列数 = ' + expCols);
      assert.eq(m.rows, Math.ceil(20 / expCols), tag + '：行数 = ' + Math.ceil(20 / expCols));
      assert.ok(m.minW >= expMinW, tag + '：格宽 ≥' + expMinW + '（实测 ' + m.minW + '，旧 10 列窄画布仅 ~37.6px）');
      assert.ok(m.gridBottom <= m.bandTop - 4, tag + '：网格底 ' + m.gridBottom + ' ≤ 按钮带顶-4（' + (m.bandTop - 4).toFixed(1) + '）');
      // 名字形像素不跨格：名字行亮字形连续段 ≤ 格宽-6（相邻卡名间必有暗隙——t73b 叠打的反证）
      const px = await b.page.evaluate(() => {
        const cards = window.NV_BTN().btns.filter(x => (x.act || '').indexOf('dcard:') === 0);
        const cv = document.getElementById('nv-canvas');
        const c2 = cv.getContext('2d');
        const minW = Math.min(...cards.map(x => x.w));
        const ys = [...new Set(cards.map(x => x.y))];
        let worst = 0;
        for (const y0 of ys) {
          const bh = Math.round(cards[0].h * 0.6);
          const band = c2.getImageData(0, Math.max(0, Math.round(y0 + 2)), cv.width, bh).data;
          let s2 = -1;
          for (let x2 = 0; x2 <= cv.width; x2++) {
            let bright = false;
            if (x2 < cv.width) for (let yy = 0; yy < bh; yy++) {
              const i = (yy * cv.width + x2) * 4;
              if (band[i] > 150 && band[i + 1] > 150 && band[i + 2] > 150) { bright = true; break; }
            }
            if (bright && s2 < 0) s2 = x2;
            if ((!bright || x2 === cv.width - 1) && s2 >= 0) { worst = Math.max(worst, x2 - s2); s2 = -1; }
          }
        }
        return { worst, limit: Math.round(minW - 6) };
      });
      assert.ok(px.worst <= px.limit, tag + '：名字字形最宽连续段 ' + px.worst + 'px ≤ 格宽-6（' + px.limit + 'px）不跨格不叠打');
      assert.deep(b.errors, [], tag + '：无未捕获异常');
      await b.shot('t73-duel-' + tag);
      await b.ctx.close();
    };
    await probe('desk-844x320', { vp: { width: 844, height: 320 }, noTouch: true }, 7, 55);  // 信箱式 7 列（格宽 56.2 · f2=12 → 名字 48px）
    await probe('touch-844x320', { vp: { width: 844, height: 320 } }, 10, 70);               // 移动全幅 10 列（格宽 72.8 · f2=15 不变）
    await probe('touch-844x390', {}, 7, 100);                                                // 常规档回归（844×390 7 列不变）
  });

  /* ================= [R13-MIGRATE] 存档迁移实机（旧档一包加载 → 兼容 + 自愈 + 落盘迁移） ================= */
  s.test('存档迁移实机：v1 悬赏码 + 旧 lb/dstat/duels/shadow 一包旧档 → 零异常加载 + 自愈就位 + 对局落盘迁移', async () => {
    // 手工构造 v1 悬赏码（19 字节布局：ver=1, 9 卡, wave 9, score 0x1234, grazes 3, chain 1, xor）
    const mkV1 = () => {
      const n = 9, b = new Array(1 + n + 9).fill(0);
      b[0] = 1; b[1] = 3; b[2] = 4;
      b[1 + n] = 0; b[2 + n] = 9;
      b[3 + n] = 0x00; b[4 + n] = 0x12; b[5 + n] = 0x34;
      b[6 + n] = 0; b[7 + n] = 3;
      b[8 + n] = 1;
      let x = 0; for (let i = 0; i < b.length - 1; i++) x ^= b[i];
      b[b.length - 1] = x;
      return codec.b64uEnc(b);
    };
    const d = (off) => { const t = new Date(); t.setDate(t.getDate() + off); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
    const yday = d(-1);
    const legacyLs = {
      // v1.3 时代荣誉榜行（无 m 模式标注 / c 为真值布尔）
      neonvoid_lb: JSON.stringify([{ n: 'OLD1', s: 5000, w: 3, c: 1 }, { n: 'OLD2', s: 900, w: 1 }]),
      // v1.4 时代 dstat（无 mcombo，best 缺 c/t）
      neonvoid_dstat: JSON.stringify({ last: '2026-11-01', streak: 2, best: { s: 1234, w: 2 } }),
      // v1.5 早期对决史行（无 opp/res/deck/t）
      neonvoid_duels: JSON.stringify([{ seed: 99, cap: 5, me: { s: 100 } }]),
      // v1.5 早期影子档（缺 v 字段 / 条目缺 sc·w）
      neonvoid_shadow: JSON.stringify({ days: { [yday]: { s: [100, 80, 0, 200, 120, 1] } } }),
      // [R20-CFG] v1.5.8- 旧设置档：仅 mute/shake 布尔 + sfx/mus 三档（无 bgm/se 双滑条键）
      neonvoid_cfg: JSON.stringify({ mute: 1, shake: 1, sfx: 1, mus: 1 })
    };
    const v1code = mkV1();
    const b = await boot(browser, base, { hash: '#bounty=' + v1code, ls: legacyLs });
    assert.deep(b.errors, [], '一包旧档 + v1 码加载零异常（自愈兜底全程无抛错）');
    assert.eq((await b.snap()).tStage, 'ghost', 'v1 悬赏码直达残影页（历史版本兼容加载）');
    // ① v1 码真实入局：BOSS 血量 = ghostStats(v1 数据).hp
    const gd = codec.bountyUnpack(v1code);
    assert.ok(gd && gd.wave === 9 && gd.score === 0x1234, 'v1 码解码正确（wave 9 / score 4660）');
    await b.page.keyboard.press('Enter');
    await b.waitState('playing');
    const sn0 = await b.snap();
    assert.ok(sn0.boss && sn0.boss[3] === codec.ghostStats(gd).hp, 'v1 悬赏 BOSS 血量吻合（兼容数据真实流入对局）');
    // ② 退回标题 → 每日挑战 players 页：旧 shadow 档自愈出「召唤昨日之影」开关（缺 sc/w 条目被补全）
    await b.page.keyboard.press('KeyP');
    await b.waitState('paused');
    await b.page.keyboard.press('KeyT');
    await b.waitStage('mode');
    await b.page.keyboard.press('5');
    await b.waitStage('players');
    const sh = (await b.page.evaluate('window.NV_BTN()')).btns.find(x => x.act === 'shsum');
    assert.ok(sh, '旧 shadow 档自愈后「召唤昨日之影」开关出现');
    await b.page.mouse.click(sh.x + sh.w / 2, sh.y + sh.h / 2);
    await b.page.keyboard.press('1');
    await b.waitState('playing');
    const sn1 = await b.snap();
    assert.eq(sn1.shadowRun, true, '影子对照局开启');
    assert.ok(sn1.shadowRef && sn1.shadowRef.sc === 0 && sn1.shadowRef.n >= 2, '缺 sc/w 条目补 0（sc=0, 采样保留 n=' + (sn1.shadowRef ? sn1.shadowRef.n : '?') + '）');
    // ③ 打完一局 → recordScore：dstat 由旧形态迁移落盘为全 4 字段
    await forceOver(b);
    const dsRaw = JSON.parse(await b.page.evaluate('localStorage.getItem("neonvoid_dstat")'));
    assert.ok(typeof dsRaw.mcombo === 'number', 'dstat 落盘补全 mcombo（旧档迁移到新形态）');
    assert.ok(typeof dsRaw.best.c === 'number' && typeof dsRaw.best.t === 'number', 'dstat.best 补全 c/t');
    // ④ duels 旧行兼容保留在档（seed 99 原样保存——不破坏旧档），内存侧已迁移成全字段形态驱动 UI
    const duelsRaw = JSON.parse(await b.page.evaluate('localStorage.getItem("neonvoid_duels")'));
    assert.ok(duelsRaw.length === 1 && duelsRaw[0].seed === 99, '旧 duels 行原样保留（迁移不破坏旧档）');
    const snDuel = await b.snap();
    assert.ok(snDuel.duels.length === 1 && snDuel.duels[0].seed === 99 && snDuel.duels[0].me === 100 && snDuel.duels[0].res === '',
      '内存侧 duels 旧行迁移为全字段形态（seed 99 / me 100 / res 待判定）');
    // ⑤ lb 旧行迁移：新记录入榜后全行带 m/c
    const lbRaw = JSON.parse(await b.page.evaluate('localStorage.getItem("neonvoid_lb")'));
    assert.ok(lbRaw.length >= 2 && lbRaw.every(r => typeof r.m === 'string' && typeof r.c === 'number'), 'lb 旧行（缺 m/c）已迁移补全');
    // ⑥ [R20-CFG] 旧设置档（仅 mute/shake 布尔 + sfx/mus 三档）→ 双滑条/三档映射：
    //    mute:1 静音意图 → BGM/SE 落 0；shake:1（旧「开」=全额强度）→「强」2；sfx/mus 死键清除
    const snCfg = await b.snap();
    assert.eq(snCfg.cfg.bgm, 0, '旧档 mute:1 → BGM 双滑条 0（静音意图等价迁移）');
    assert.eq(snCfg.cfg.se, 0, '旧档 mute:1 → SE 双滑条 0');
    assert.eq(snCfg.cfg.shake, 2, '旧档 shake:1（开）→ 三档「强」2（不静默降档）');
    assert.eq(snCfg.cfg.killcam, 1, '缺键 killcam 回填开（旧行为）');
    assert.eq(snCfg.cfg.jdz, 1, '缺键 jdz 回填标准（旧硬编码 12px）');
    assert.eq(snCfg.cfg.jsens, 2, '缺键 jsens 回填高（旧行为=过死区即全速）');
    // 设置页落盘后迁移形态固化：旧 sfx/mus 键不再回写
    await b.page.waitForTimeout(1000); // 结算入场动画走完（KeyT 需 over>0.7）
    await b.page.keyboard.press('KeyT'); // 结算 → 主界面
    await b.waitStage('mode');
    await b.page.keyboard.press('KeyS');
    await b.waitStage('set');
    const wgBtn = (await b.page.evaluate('window.NV_BTN()')).btns.find(x => x.act === 'cfg:wgate:1');
    assert.ok(wgBtn, '迁移后设置页正常渲染（波间暂停行在位）');
    await b.page.mouse.click(wgBtn.x + wgBtn.w / 2, wgBtn.y + wgBtn.h / 2);
    await b.page.waitForTimeout(200);
    const cfgRaw = JSON.parse(await b.page.evaluate('localStorage.getItem("neonvoid_cfg")'));
    assert.ok(cfgRaw.bgm === 0 && cfgRaw.se === 0 && cfgRaw.shake === 2, '设置落盘为迁移后形态（bgm 0 / se 0 / shake 2）');
    assert.ok(!('sfx' in cfgRaw) && !('mus' in cfgRaw), '旧代 sfx/mus 死键不再回写');
    assert.deep(b.errors, [], '全程零异常');
    await b.ctx.close();
  });

  /* ================= [R15] 手感层 + 色盲×FPS 组合矩阵 ================= */
  /* 擦弹环带采样器：gshot 布弹后逐帧（rAF）累计 max(gzRaw/gz/金环覆盖)，遇波次闸（state!=playing
     会冻结 update → 平滑值滞留）即止——原始检测值按帧取 max，规避波次清屏时序竞态（full suite 实测复现）。
     金环判定排除任一在场弹幕（ebS）/拾取物（picks）16px 邻域（色盲板杂兵弹同为橙金系，不能让它顶替环带），
     再按 8 象限计覆盖：虚线环带+4 刻度块跨全部象限，单发弹簇最多占 1-2 象限，无法伪造环带。 */
  const grazeBandProbe = (page) => page.evaluate(() => new Promise(res => {
    window.NV_CHEAT.gshot();
    let maxRaw = 0, maxGz = 0, maxGold = 0, maxOct = 0, n = 0;
    const goldScan = () => {
      const cv = document.getElementById('nv-canvas');
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      const s = window.NV_SNAP();
      const W = cv.width;
      const near = (x, y, arr, r2) => arr.some(p => { const dx = p[0] - x, dy = p[1] - y; return dx * dx + dy * dy < r2; });
      const ebs = s.ebS.map(b => [b[2], b[3]]);
      const pks = s.picks.map(p => [p[1], p[2]]);
      const oct = new Array(8).fill(0);
      let n2 = 0;
      for (let dy = -52; dy <= 52; dy++) for (let dx = -52; dx <= 52; dx++) {
        const x = Math.round(s.pp[0] + dx), y = Math.round(s.pp[1] + dy);
        if (x < 0 || y < 0 || x >= W || y >= cv.height) continue;
        const dd = dx * dx + dy * dy;
        if (dd < 100 || dd > 2704) continue;
        if (near(x, y, ebs, 256) || near(x, y, pks, 256)) continue; // 16px 邻域内是弹/拾取物，不算环带
        const i = (y * W + x) * 4;
        // 低 alpha（~0.37）叠加暗底后金带 ≈ (100,91,37)：g-b 显著、r 不低于 g
        if (d[i + 1] > d[i + 2] + 25 && d[i] > 70 && d[i] >= d[i + 1] - 15) {
          n2++;
          oct[((Math.atan2(dy, dx) / (Math.PI / 4) + 8) | 0) % 8] += 1;
        }
      }
      return { n: n2, oct: oct.filter(c => c >= 2).length };
    };
    const tick = () => {
      const s = window.NV_SNAP();
      maxRaw = Math.max(maxRaw, s.gzRaw || 0);
      maxGz = Math.max(maxGz, s.gz);
      const g = goldScan();
      maxGold = Math.max(maxGold, g.n);
      maxOct = Math.max(maxOct, g.oct);
      n++;
      if ((maxGold >= 25 && maxOct >= 5 && maxRaw >= 0.5) || n >= 45 || s.state !== 'playing') res({ maxRaw, maxGz, maxGold, maxOct, n, state: s.state });
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
  s.test('手感层回归：擦弹预警环带（默认/色盲金带）· 死亡演出窗（deadT + 窗内禁暂停）· BOSS 出场镜头与血条受击白影 · 连杀中断播报', async () => {
    // ① 擦弹预警环带（默认板）：gshot 静止弹落 1.32×grazeR → gz 逼近度上行（不触发擦弹）
    const b0 = await boot(browser, base);
    await startModeByKey(b0.page, '7'); // 擦弹专精
    await b0.page.waitForTimeout(2800); // 开波横幅退场
    const g0 = await grazeBandProbe(b0.page);
    assert.ok(g0.maxRaw > 0.5 || g0.maxGz > 0.3,
      '擦弹预警逼近度上行（gshot 弹在环带内）: gzRaw=' + g0.maxRaw + ' gz=' + g0.maxGz + ' @ ' + g0.n + ' 帧(state=' + g0.state + ')');
    assert.deep(b0.errors, [], '无未捕获异常');
    await b0.ctx.close();
    // ② 色盲板环带：CBPAL.graze 金黄（#ffe233）→ 玩家环带内金色像素在位（黄-蓝轴全色觉可读）
    const b1 = await boot(browser, base, { ls: { neonvoid_cfg: JSON.stringify({ cb: 1 }) } });
    await startModeByKey(b1.page, '7');
    await b1.page.waitForTimeout(2800);
    const g1 = await grazeBandProbe(b1.page);
    assert.ok(g1.maxGold >= 25 && g1.maxOct >= 5,
      '色盲模式预警环带 = 金色像素环（排除在场弹/拾取物邻域 + 8 象限覆盖 ≥5）: goldPx=' + g1.maxGold + ' oct=' + g1.maxOct + ' @ ' + g1.n + ' 帧(state=' + g1.state + ')');
    assert.deep(b1.errors, [], '无未捕获异常');
    await b1.ctx.close();
    // ③ 死亡演出窗：kill() → deadT>0（慢动作渐隐窗）→ 窗内按 P 被忽略 → 正常进结算（[R15-FIX2]）
    const b2 = await boot(browser, base);
    await startModeByKey(b2.page, '1');
    await b2.page.waitForTimeout(2500);
    await b2.page.evaluate('window.NV_CHEAT.kill()');
    let seenDead = 0;
    for (let i = 0; i < 10; i++) {
      const s = await b2.snap();
      if (s.deadT > 0) { seenDead = s.deadT; break; }
      await b2.page.waitForTimeout(30);
    }
    assert.ok(seenDead > 0, '死亡演出窗可见（NV_SNAP.deadT>0）: deadT=' + seenDead);
    await b2.page.keyboard.press('KeyP'); // 演出窗内按暂停 → 必须被忽略
    await b2.page.waitForTimeout(700);
    const st2 = await b2.snap();
    assert.eq(st2.state, 'over', '演出窗内按 P 被忽略 → 正常进入结算');
    assert.eq(st2.deadT, 0, '演出窗归零');
    assert.deep(b2.errors, [], '无未捕获异常');
    await b2.ctx.close();
    // ④ BOSS 出场演出：st=enter（光柱/条纹入场镜头）→ idle 切换；血条受击白影 hpGhost>hp
    const b3 = await boot(browser, base);
    await startModeByKey(b3.page, '3');
    let entered = false, exited = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 20000 && !exited) {
      const s = await b3.snap();
      if (s.boss && s.boss[1] === 'enter') entered = true;
      else if (s.boss && entered && s.boss[1] !== 'enter') exited = true;
      await b3.page.waitForTimeout(60);
    }
    assert.ok(entered && exited, 'BOSS 入场镜头（st=enter）→ 战斗态切换（落位冲击）');
    const geo = await b3.page.evaluate(() => { const r = document.getElementById('nv-canvas').getBoundingClientRect(); return { ox: r.left, oy: r.top }; });
    const sb = await b3.snap();
    if (sb.boss) await b3.page.mouse.move(geo.ox + sb.boss[4], geo.oy + sb.boss[5]); // 准星压 BOSS → 自动开火命中
    const ghostSeen = await b3.page.evaluate(() => new Promise(res => {
      const seq = [];
      const tick = () => {
        const s = window.NV_SNAP();
        if (s.boss) seq.push([s.boss[2], s.boss[6]]);
        const hit = seq.find(x => x[1] > x[0]);
        if (hit || seq.length >= 220) res({ hit: hit || null, n: seq.length });
        else requestAnimationFrame(tick);
      };
      tick();
    }));
    assert.ok(ghostSeen.hit && ghostSeen.hit[1] > ghostSeen.hit[0],
      'BOSS 血条受击白影（hpGhost>hp，rAF 逐帧采样）: gap=' + (ghostSeen.hit ? ghostSeen.hit[1] - ghostSeen.hit[0] : '未捕获') + ' @ ' + ghostSeen.n + ' 帧');
    assert.deep(b3.errors, [], '无未捕获异常');
    await b3.ctx.close();
    // ⑤ 连杀中断播报：combo(14) 超时 → 顶部播报；combo(5) 不播报（[R15-RHYTHM] 阈值 12）
    const b4 = await boot(browser, base);
    await startModeByKey(b4.page, '1');
    await b4.page.waitForTimeout(2500);
    await b4.page.evaluate('window.NV_CHEAT.combo(14)');
    await b4.page.waitForTimeout(300);
    const s4 = await b4.snap();
    assert.ok(s4.qToast && s4.qToast.indexOf('连击中断') >= 0, '连击≥12 超时中断 → 顶部播报: ' + s4.qToast);
    await b4.page.waitForTimeout(2800); // 上一条 toast 退场（2.6s 自灭）
    await b4.page.evaluate('window.NV_CHEAT.combo(5)');
    await b4.page.waitForTimeout(300);
    const s5 = await b4.snap();
    assert.ok(!(s5.qToast && s5.qToast.indexOf('连击中断') >= 0), '低连击（<12）中断不播报');
    assert.deep(b4.errors, [], '无未捕获异常');
    await b4.ctx.close();
  });
  s.test('[R17-GRAZEFX] 擦弹成功瞬间反馈闭环：gshotIn → grazes++ + 落点火花迸发像素（A/B 差分）· 预警环带仍在位', async () => {
    const b = await boot(browser, base);
    await startModeByKey(b.page, '7'); // 擦弹专精（开火封印 · 擦弹即得分）：grazes 断言面干净
    await b.page.waitForTimeout(800);
    const s0 = await b.snap();
    assert.eq(s0.grazes, 0, '开局 grazes=0');
    // A 帧：无火花基线 → B 帧：gshotIn 静止弹放进 0.8×grazeR → 下帧真实擦弹成功路径
    const partsA = (await b.snap()).partsN; // 无火花基线
    await b.page.evaluate('window.NV_CHEAT.gshotIn()'); // 静止弹放进 0.8×grazeR → 下帧真实擦弹成功
    await b.page.waitForTimeout(150);
    const sB = await b.snap();
    assert.ok(sB.grazes >= 1, '擦弹成功计数（grazes 0→' + sB.grazes + '，预警环带内真实成功路径）');
    assert.ok(sB.partsN > partsA, '落点火花迸发（粒子 ' + partsA + '→' + sB.partsN + '，L0 全效 8 向）');
    // 成功音调节流窗：grzPingT 共享节流（0.06s 内多弹不爆音）——快照面无直接字段，unit 静态断言钉住源码
    const sC = await b.snap();
    assert.ok(sC.gz >= 0 && sC.gzRaw >= 0, '预警环带逼近度断言面仍在位（gz=' + sC.gz + '）');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
  });
  s.test('[R17-GLOW] 连杀里程碑边缘光晕：触发亮起+自然衰减 · 被压播报降级 toast（音画同步）· 色盲换板 · L1+ 跳过', async () => {
    const b = await boot(browser, base);
    await startModeByKey(b.page, '1'); // 经典
    await b.page.waitForTimeout(1200);
    assert.ok((await b.snap()).msGlowT === 0, '无里程碑时光晕窗为 0（事件驱动零常驻，默认外观不变）');
    await b.page.evaluate('window.NV_CHEAT.mile(10)'); // 走真实 milestones()：×10 里程碑
    await b.page.waitForTimeout(120);
    const s1 = await b.snap();
    assert.ok(s1.msGlowT > 0 && s1.msGlowT <= 0.9, '里程碑触发光晕窗亮起（msGlowT=' + s1.msGlowT + ' ∈ (0,0.9]）');
    assert.ok(s1.msGlowC === '#ffc233', '默认里程碑光晕色 #ffc233: ' + s1.msGlowC);
    // 自然衰减：decay 每帧递减，1.2s 后归零
    await b.page.waitForTimeout(1200);
    assert.ok((await b.snap()).msGlowT === 0, '光晕自然衰减归零（不滞留）');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
    // ② 被压播报降级 toast（音画同步）：brb BOSS 出场横幅（prio 2，展开期 2.3s）压住里程碑
    //    （prio 0）→ banner 返回 false → 降级 toast「连击大师 · ×10」补可视化，光晕照常
    const bb = await boot(browser, base, { ls: { neonvoid_rush: JSON.stringify({ order: [0], tier: 0 }) } });
    await bb.page.keyboard.press('b');
    await bb.waitStage('brb');
    await bb.page.keyboard.press('Enter');
    await bb.waitState('playing');
    for (let i = 0; i < 30; i++) { if ((await bb.snap()).boss) break; await bb.page.waitForTimeout(150); }
    assert.ok((await bb.snap()).boss, 'BOSS 在场（出场名横幅 prio 2 播报中）');
    await bb.page.evaluate('window.NV_CHEAT.mile(10)');
    await bb.page.waitForTimeout(120);
    const s2 = await bb.snap();
    assert.ok(s2.msGlowT > 0, '光晕照常亮起（横幅压制不影响光晕）');
    assert.ok(s2.qToast && s2.qToast.indexOf('连击大师') >= 0, '被压播报降级 toast 补可视化（音画同步）: ' + s2.qToast);
    assert.deep(bb.errors, [], '无未捕获异常');
    await bb.ctx.close();
    // ② 色盲换板：cb=1 → msGlowC = CBPAL.graze 金黄
    const bcb = await boot(browser, base, { ls: { neonvoid_cfg: JSON.stringify({ cb: 1 }) } });
    await startModeByKey(bcb.page, '1');
    await bcb.page.waitForTimeout(1000);
    await bcb.page.evaluate('window.NV_CHEAT.mile(10)');
    await bcb.page.waitForTimeout(100);
    const scb = await bcb.snap();
    assert.ok(scb.msGlowT > 0, '色盲模式光晕窗亮起');
    assert.ok(scb.msGlowC === '#ffe233', '色盲换板 CBPAL.graze 金黄: ' + scb.msGlowC);
    await bcb.ctx.close();
    // ③ L1+ 跳过：锁 L2 → 光晕不亮（低档位省一笔全屏径向渐变），横幅/播报保留
    const bl2 = await boot(browser, base, { ls: { neonvoid_cfg: JSON.stringify({ fx: 2 }) } });
    await startModeByKey(bl2.page, '1');
    await bl2.page.waitForTimeout(800);
    await bl2.page.evaluate('window.NV_CHEAT.mile(10)');
    await bl2.page.waitForTimeout(100);
    const sl2 = await bl2.snap();
    assert.eq(sl2.msGlowT, 0, 'L2 光晕跳过（低档仅承诺静态外的高级特效减载）');
    await bl2.ctx.close();
  });
  s.test('[R17-MEM] 跨局记忆泄漏清零：经典局到过的连杀档不再让 BOSS 局里程碑哑火（G.ms 随局复位）', async () => {
    // 局 A：经典局置连击 10 → 里程碑入 G.ms 去重表 → 结束
    const ba = await boot(browser, base);
    await startModeByKey(ba.page, '1');
    await ba.page.waitForTimeout(1000);
    for (let i = 0; i < 20; i++) { if ((await ba.snap()).state === 'playing') break; if ((await ba.snap()).state === 'levelup') await ba.page.keyboard.press('Digit1'); await ba.page.waitForTimeout(200); }
    await ba.page.evaluate('window.NV_CHEAT.mile(10)');
    await ba.page.waitForTimeout(100);
    assert.ok((await ba.snap()).msGlowT > 0, 'A 局里程碑播报在位');
    await ba.page.evaluate('window.NV_CHEAT.kill()'); // 速死走 recordScore → 结算
    await ba.waitState('over', 15000);
    await ba.page.waitForTimeout(1400); // 结算屏 CTA/输入门 G.over>0.7 解锁（立即按 T 会被门吃掉）
    await ba.page.keyboard.press('KeyT'); // 回标题
    await ba.waitStage('mode', 8000);
    await ba.ctx.close();
    // 局 B：BOSS 连战局同一连杀档（×10）必须重新播报+光晕（若 G.ms 未随局复位则哑火）
    const bb = await boot(browser, base, { ls: { neonvoid_rush: JSON.stringify({ order: [0], tier: 0 }) } });
    await bb.page.keyboard.press('b');
    await bb.waitStage('brb');
    await bb.page.keyboard.press('Enter');
    await bb.waitState('playing');
    await bb.page.waitForTimeout(800);
    const glowBefore = (await bb.snap()).msGlowT;
    await bb.page.evaluate('window.NV_CHEAT.mile(10)');
    await bb.page.waitForTimeout(120);
    const sb = await bb.snap();
    assert.ok(sb.msGlowT > 0 && glowBefore === 0, 'B 局 ×10 里程碑重新亮起（G.ms 随局复位，跨局记忆泄漏清零）');
    assert.deep(bb.errors, [], '无未捕获异常');
    await bb.ctx.close();
  });
  s.test('色盲模式 × FPS 降级组合矩阵：cb=1 下 L0→L1→L2→回升全链路（治理器 + 弹幕上限 + 色盲橙弹像素逐档核验）', async () => {
    // 治理器迁移钩子成对重发（同画质三档用例），色盲像素断言逐档重采——色盲换板与降档治理互不干扰
    const b = await boot(browser, base, { ls: { neonvoid_cfg: JSON.stringify({ cb: 1 }) } });
    await startModeByKey(b.page, '7'); // 擦弹专精：第 1 波即出杂兵弹
    await b.page.waitForFunction('window.NV_SNAP().ebN > 0', null, { timeout: 25000 });
    const LOW = 'window.NV_CHEAT.fps(30); window.NV_CHEAT.lowNow()';
    const HIGH = 'window.NV_CHEAT.fps(60); window.NV_CHEAT.highNow()';
    // 逐档像素断言：静止杂兵弹外环 = 色盲橙（#ffa02e 系；ELEG8 换板不随画质档位漂移）
    const cbOrangeAtTier = async (tag) => {
      for (let i = 0; i < 3; i++) {
        await b.page.evaluate('window.NV_CHEAT.shot()');
        await b.page.waitForTimeout(300);
        const pr = await probeEB(b.page);
        const mob = pr.slice().sort((x, y) => (y.fam.cbOrange + y.fam.orange) - (x.fam.cbOrange + x.fam.orange))[0];
        if (mob && (mob.best === 'cbOrange' || mob.best === 'orange') && mob.fam.cbOrange + mob.fam.orange >= 30 && mob.fam.pink <= 2) return mob;
      }
      return null;
    };
    let sn = await b.snap();
    assert.eq(sn.cfgCb, 1, '色盲开关读入');
    assert.eq(sn.tier, 0, '起点 L0（自动档）');
    let mob = await cbOrangeAtTier('L0');
    assert.ok(mob, 'L0 色盲杂兵弹 = 橙像素（' + (mob ? JSON.stringify(mob.fam) : '未采样') + '）');
    await waitTier(b, 1, LOW);
    sn = await b.snap();
    assert.eq(sn.ebCap, 400, 'L1 弹幕上限 400');
    assert.ok(sn.qToast && sn.qToast.indexOf('画质降档 · L1') >= 0, 'L1 降档提示');
    mob = await cbOrangeAtTier('L1');
    assert.ok(mob, 'L1 色盲杂兵弹仍 = 橙像素');
    await waitTier(b, 2, LOW);
    sn = await b.snap();
    assert.eq(sn.ebCap, 300, 'L2 弹幕上限 300');
    assert.ok(sn.qToast && sn.qToast.indexOf('弹幕上限 300') >= 0, 'L2 降档提示');
    mob = await cbOrangeAtTier('L2');
    assert.ok(mob, 'L2 色盲杂兵弹仍 = 橙像素（L2 星尘减载/背景静态化不侵弹幕板）');
    await waitTier(b, 1, HIGH);
    sn = await b.snap();
    assert.ok(sn.qToast && sn.qToast.indexOf('回升') >= 0, '回升提示（方向感知）');
    await waitTier(b, 0, HIGH);
    sn = await b.snap();
    assert.eq(sn.ebCap, 400, '回升 L0 弹幕上限 400');
    assert.eq(sn.tier, 0, '回到 L0');
    assert.deep(b.errors, [], '全矩阵零未捕获异常');
    await b.ctx.close();
  });

  /* ================= 性能基线（采样写入测试输出：控制台表 + perf-baseline.json） ================= */
  const PERF = { env: { node: process.version, viewport: '844x390', dpr: 1, date: new Date().toISOString() },
    boot: [], heap: null, swOfflineMs: null, marathon: null, swUpgrade: null };
  s.test('性能基线：10 形态逐一 boot ≤2s（导航起 → 形态就绪，逐形态采样）', async () => {
    // 7 模式（键盘 → 对局就绪）+ 残影/构建器/种子对决三个入口页 + 对决结果页——与 boot 回归同一形态集
    const FORMS = [
      ['classic', 'mode', '1', null], ['endless', 'mode', '2', null], ['boss', 'mode', '3', null],
      ['chaos', 'mode', '4', null], ['daily', 'mode', '5', null], ['versus', 'mode', '6', null], ['graze', 'mode', '7', null],
      ['ghost', 'stage:ghost', null, { hash: '#bounty=' + codec.bountyPack({ lv: new Array(NC).fill(0), wave: 3, score: 100, grazes: 0, chain: 0 }) }],
      ['brb', 'stage:brb', 'b', { ls: { neonvoid_rush: JSON.stringify({ order: [0], tier: 0 }) } }],
      ['duel', 'stage:duel', null, { chip: true }],
      ['duelres', 'stage:duelres', null, { hash: '#duelres=' + codec.duelScorePack({ seed: 1, cap: 10, lv: new Array(NC).fill(0), score: 100, wave: 1, won: false, rank: 'D' }) }]
    ];
    for (const [name, kind, key, opts] of FORMS) {
      const t0 = Date.now();
      const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, hasTouch: true });
      if (opts && opts.ls) for (const [k, v] of Object.entries(opts.ls)) {
        await ctx.addInitScript(([k2, v2]) => { try { localStorage.setItem(k2, v2); } catch (e) {} }, [k, v]);
      }
      const page = await ctx.newPage();
      await page.goto(base + '/index.html' + (opts && opts.hash || ''), { waitUntil: 'load' });
      await page.waitForFunction('typeof window.NV_SNAP === "function"', null, { timeout: 20000 });
      const msSnap = Date.now() - t0;
      if (kind === 'mode') { // 模式形态：数字 → 单人 → 对局就绪
        await page.keyboard.press(key);
        await page.waitForFunction('window.NV_SNAP().tStage === "players"', null, { timeout: 8000 });
        await page.keyboard.press('1');
        await page.waitForFunction('window.NV_SNAP().state === "playing"', null, { timeout: 8000 });
      } else if (kind === 'stage:brb') {
        await page.keyboard.press(key);
        await page.waitForFunction('window.NV_SNAP().tStage === "brb"', null, { timeout: 8000 });
      } else if (kind === 'stage:duel') {
        await page.mouse.click(647, 64);
        await page.waitForFunction('window.NV_SNAP().tStage === "duel"', null, { timeout: 8000 });
      } else { // stage:ghost / stage:duelres —— hash 直达，就绪即形态
        await page.waitForFunction('window.NV_SNAP().tStage === "' + kind.slice(6) + '"', null, { timeout: 8000 });
      }
      const ms = Date.now() - t0;
      PERF.boot.push({ form: name, ready: kind === 'mode' ? 'playing' : kind.slice(6), snapMs: msSnap, bootMs: ms });
      console.log('  · boot ' + name.padEnd(8) + ' ' + msSnap + 'ms(snap) / ' + ms + 'ms(ready)');
      assert.ok(ms <= 2000, name + ' boot ' + ms + 'ms ≤ 2000ms');
      await ctx.close();
    }
  });
  s.test('性能基线：对局 30s JS heap 增长 ≤5MB（classic 实机 + CDP 强制 GC 双端采样）', async () => {
    const b = await boot(browser, base);
    await startModeByKey(b.page, '1');
    const client = await b.ctx.newCDPSession(b.page);
    await client.send('HeapProfiler.enable');
    const gcRead = async () => {
      await client.send('HeapProfiler.collectGarbage');
      await client.send('HeapProfiler.collectGarbage');
      await b.page.waitForTimeout(120);
      return b.page.evaluate('performance.memory.usedJSHeapSize');
    };
    const h0 = await gcRead();
    const samples = [{ t: 0, mb: +(h0 / 1048576).toFixed(2) }];
    for (let i = 1; i <= 6; i++) { // 30s 自然对局（出兵/受击/死亡→结算均为正常流），每 5s 采样
      await b.page.waitForTimeout(5000);
      samples.push({ t: i * 5, mb: +((await b.page.evaluate('performance.memory.usedJSHeapSize')) / 1048576).toFixed(2) });
    }
    const h1 = await gcRead();
    const growthMB = +((h1 - h0) / 1048576).toFixed(2);
    PERF.heap = { startMB: samples[0].mb, endGCMB: +(h1 / 1048576).toFixed(2), growthMB, samples };
    console.log('  · heap 30s：' + samples[0].mb + 'MB → ' + (h1 / 1048576).toFixed(2) + 'MB（GC 后），增长 ' + growthMB + 'MB');
    assert.ok(growthMB <= 5, '30s heap 增长 ' + growthMB + 'MB ≤ 5MB');
    await b.ctx.close();
  });
  s.test('性能基线：SW 离线启动 ≤3s（先在线装 SW → 断网重载 → NV_SNAP 就绪）', async () => {
    const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(base + '/index.html', { waitUntil: 'load' });
    await page.waitForFunction('typeof window.NV_SNAP === "function"', null, { timeout: 20000 });
    await page.waitForFunction('navigator.serviceWorker.controller !== null', null, { timeout: 15000 }); // install+claim 完成
    await ctx.setOffline(true);
    const t1 = Date.now();
    await page.goto(base + '/index.html', { waitUntil: 'load' });
    await page.waitForFunction('typeof window.NV_SNAP === "function"', null, { timeout: 10000 });
    const ms = Date.now() - t1;
    const sn = await page.evaluate('window.NV_SNAP()');
    PERF.swOfflineMs = ms;
    console.log('  · SW 离线启动 ' + ms + 'ms（state=' + sn.state + '）');
    assert.ok(ms <= 3000, '离线启动 ' + ms + 'ms ≤ 3000ms');
    assert.ok(sn && sn.state, '离线启动后页面可交互（NV_SNAP 可读）');
    await ctx.close();
  });

  /* ================= [R16-MARATHON] 连局压测：同一页面连续 10 局完整对局 =================
     局单（ask 口径「10 形态抽 6 + 每日 + 种子对决」再补抽 2 形态补满 10 局）：
     classic/endless/boss/chaos/graze/versus（10 形态抽 6）→ 每日 → 种子对决 → ghost 残影悬赏 → brb 连战。
     关键属性：全程同一 context 同一页面（不重导航、不清内存、localStorage 连续落盘），每局都是
     完整链路：开局 → 自然对局（出兵/开火/升级/受击真实路径）→ kill 循环走 recordScore → 结算屏 → T 回标题。
     断言：① 全程零 pageerror；② CDP 强制 GC 口径 heap 增长 ≤8MB（首局前 vs 末局后）；③ 压测后
     SW 离线启动 ≤3s 不劣化（压测期间 stale-while-revalidate 反复 cache.put 覆写不得破坏离线缓存）。 */
  async function marathonLaunch(b, g) {
    if (g.kind === 'digit') { // 主菜单模式卡：数字 → 选人页 → 单人出击
      await b.page.keyboard.press(g.digit);
      await b.waitStage('players');
      await b.page.keyboard.press('1');
      await b.waitState('playing');
    } else if (g.kind === 'hash') { // 四码入口页：清旧 hash（保证 hashchange 必触发）→ 新码直达 → Enter 出击
      await b.page.evaluate(h => { location.hash = ''; location.hash = h; }, '#' + g.prefix + g.code);
      await b.waitStage(g.stage);
      await b.page.keyboard.press('Enter');
      await b.waitState('playing');
    } else { // 构建器（B 键 → 确认页 → Enter 出击）
      await b.page.keyboard.press(g.key);
      await b.waitStage('brb');
      await b.page.keyboard.press('Enter');
      await b.waitState('playing');
    }
  }
  async function marathonRound(b, g) {
    const t0 = Date.now();
    await marathonLaunch(b, g);
    const startMs = Date.now() - t0;
    let over = null, kills = 0, levels = 0, gates = 0;
    while (Date.now() - t0 < 90000) {
      const sn = await b.snap();
      if (sn.state === 'over') { over = sn; break; }
      if (sn.state === 'levelup') { levels++; await b.page.keyboard.press('Digit1'); await b.page.waitForTimeout(220); continue; }
      if (sn.state === 'wgate') { // 波间暂停默认关；防御性走闸（触屏点「▶ 继续作战」，无钮时键盘兜底）
        gates++;
        const vb = await b.page.evaluate('window.NV_BTN()');
        const go = vb.btns.find(x => x.act === 'go');
        if (go) await b.page.touchscreen.tap(Math.round(go.x + go.w / 2), Math.round(go.y + go.h / 2));
        else await b.page.keyboard.press('Enter');
        await b.page.waitForTimeout(220);
        continue;
      }
      if (sn.state === 'playing' && Date.now() - t0 - startMs >= (g.runMs || 2600) && (!g.waitScore || sn.score > 0)) {
        kills++;
        await b.page.evaluate('window.NV_CHEAT.kill()');
        await b.page.waitForTimeout(650);
        continue;
      }
      await b.page.waitForTimeout(280);
    }
    assert.ok(over, g.tag + '：90s 内完成对局进入结算屏（kills=' + kills + ' levels=' + levels + ' gates=' + gates + '）');
    assert.eq(over.mode, g.tag, g.tag + '：结算屏模式吻合');
    assert.ok(Number.isFinite(over.wave) && Number.isFinite(over.score) && over.score >= 0, g.tag + '：结算数据可读（wave=' + over.wave + ' score=' + over.score + '）');
    await b.page.waitForTimeout(900); // G.over>0.7 结算热键解锁
    await b.page.keyboard.press('KeyT'); // 「⌂ 主界面 · T」真实键盘路径回标题
    await b.waitStage('mode');
    return { tag: g.tag, mode: over.mode, score: over.score, wave: over.wave, kills, levels, gates, ms: Date.now() - t0 };
  }
  s.test('连局压测：同一页面连续 10 局（10 形态抽 6 + 每日 + 种子对决 + 补抽 2 形态）— 零 pageerror · heap ≤8MB · SW 离线 ≤3s 不劣化', async () => {
    const duelCode = codec.duelPack({ seed: 0x16D11E5, lv: [1].concat(new Array(NC - 1).fill(0)), cap: 5 });
    const bountyCode = codec.bountyPack({ lv: [2, 1].concat(new Array(NC - 2).fill(0)), wave: 4, score: 3000, grazes: 5, chain: 1 });
    const GAMES = [
      { tag: 'classic', kind: 'digit', digit: '1', runMs: 2600 },
      { tag: 'endless', kind: 'digit', digit: '2', runMs: 2600 },
      { tag: 'boss',    kind: 'digit', digit: '3', runMs: 2600 },
      { tag: 'chaos',   kind: 'digit', digit: '4', runMs: 2600 },
      { tag: 'graze',   kind: 'digit', digit: '7', runMs: 2600 },
      { tag: 'versus',  kind: 'digit', digit: '6', runMs: 2600 },
      { tag: 'daily',   kind: 'digit', digit: '5', runMs: 2600 },
      { tag: 'duel',    kind: 'hash', prefix: 'duel=', stage: 'duel', code: duelCode, waitScore: true, runMs: 1200 },
      { tag: 'ghost',   kind: 'hash', prefix: 'bounty=', stage: 'ghost', code: bountyCode, runMs: 2200 },
      { tag: 'brb',     kind: 'key', key: 'b', runMs: 2200 }
    ];
    const b = await boot(browser, base, { ls: { neonvoid_rush: JSON.stringify({ order: [0], tier: 0 }) } }); // brb 局需要 ≥1 BOSS 的构建档
    await b.page.waitForFunction('navigator.serviceWorker.controller !== null', null, { timeout: 15000 }); // 先在线装 SW（压测后离线启动要靠它）
    const client = await b.ctx.newCDPSession(b.page);
    await client.send('HeapProfiler.enable');
    const gcRead = async () => { // CDP 双次强制 GC → 稳定口径（同 30s heap 基线用例）
      await client.send('HeapProfiler.collectGarbage');
      await client.send('HeapProfiler.collectGarbage');
      await b.page.waitForTimeout(150);
      return b.page.evaluate('performance.memory.usedJSHeapSize');
    };
    const h0 = await gcRead();
    const samples = [{ game: 'start', mb: +(h0 / 1048576).toFixed(2) }];
    const reports = [];
    for (const g of GAMES) {
      const rep = await marathonRound(b, g);
      reports.push(rep);
      samples.push({ game: g.tag, mb: +((await b.page.evaluate('performance.memory.usedJSHeapSize')) / 1048576).toFixed(2) });
      console.log('  · 第 ' + reports.length + '/10 局 ' + g.tag.padEnd(8) + ' score=' + String(rep.score).padStart(7) + '  wave=' + rep.wave + '  kills=' + rep.kills + ' levels=' + rep.levels + '  ' + (rep.ms / 1000).toFixed(1) + 's');
    }
    const h1 = await gcRead();
    const growthMB = +((h1 - h0) / 1048576).toFixed(2);
    console.log('  · heap：' + samples[0].mb + 'MB → ' + (h1 / 1048576).toFixed(2) + 'MB（GC 后），10 局增长 ' + growthMB + 'MB');
    // 断言一：10 局链路完整性（每局真实结算 + 落盘链路 + 回标题）
    assert.eq(reports.length, 10, '10 局全部走完（开局→对局→结算→回标题）');
    for (const rep of reports) assert.ok(rep.ms > 3000, rep.tag + '：单局耗时 ' + (rep.ms / 1000).toFixed(1) + 's（自然对局+结算链路完整）');
    assert.deep(b.errors, [], '连续 10 局零 pageerror（' + (b.errors[0] || '无') + '）');
    // 断言二：对局落盘真实发生（recordScore 链路 10 次的存档证据）
    const dstatNow = JSON.parse(await b.page.evaluate('localStorage.getItem("neonvoid_dstat")||"null"'));
    const duelsNow = JSON.parse(await b.page.evaluate('localStorage.getItem("neonvoid_duels")||"[]"'));
    assert.ok(dstatNow && dstatNow.best && dstatNow.best.s > 0, 'dstat 今日最佳已落盘（recordScore 证据）');
    assert.ok(duelsNow.length >= 1 && duelsNow[0].me && duelsNow[0].me.s > 0, '种子对决成绩入对决史（me.s=' + (duelsNow[0] && duelsNow[0].me ? duelsNow[0].me.s : '?') + '）');
    // 断言三：heap 增长 ≤8MB（CDP 强制 GC 口径，首局前 vs 末局后）
    PERF.marathon = { games: reports.length, heapStartMB: +(h0 / 1048576).toFixed(2), heapEndGCMB: +(h1 / 1048576).toFixed(2), growthMB, samples, pageerrors: b.errors.length, perGame: reports };
    assert.ok(growthMB <= 8, '10 局 heap 增长 ' + growthMB + 'MB ≤ 8MB');
    // 断言四：压测后 SW 离线启动 ≤3s 不劣化（同一 context 断网重载 → NV_SNAP 就绪）
    await b.ctx.setOffline(true);
    const t1 = Date.now();
    await b.page.goto(base + '/index.html', { waitUntil: 'load' });
    await b.page.waitForFunction('typeof window.NV_SNAP === "function"', null, { timeout: 10000 });
    const offlineMs = Date.now() - t1;
    const snOff = await b.page.evaluate('window.NV_SNAP()');
    PERF.marathon.offlineMs = offlineMs;
    console.log('  · 压测后 SW 离线启动 ' + offlineMs + 'ms（基线套件 ' + (PERF.swOfflineMs != null ? PERF.swOfflineMs + 'ms' : '未采样') + '，state=' + snOff.state + '）');
    assert.ok(offlineMs <= 3000, '压测后离线启动 ' + offlineMs + 'ms ≤ 3000ms（不劣化）');
    assert.ok(snOff && snOff.state === 'title', '离线启动后游戏可交互（title）');
    assert.deep(b.errors, [], '离线重载亦零 pageerror');
    await b.shot('r16-marathon-done');
    await b.ctx.close();
  });

  /* ================= [R16-SWUPG] SW 升级路径：旧缓存版本 → 发布新版 → 接管后资源全部为新版 =================
     sw.js 版本纪律的端到端验证（[FIX-SW1]）：临时 fixture 目录先落「旧版」（index.html <html> 注入
     data-nvswup="old" 标记 + sw.js CACHE=upg-old）→ 起 no-store 服务装旧 SW（stale-while-revalidate：
     缓存命中=旧版字节）；磁盘置换为「新版」（data-nvswup="new" + CACHE=upg-new）→ reload 触发
     sw.js 更新检查（no-store 每次导航必拉新，字节不同即 update found，无头实测 ~3s 后 install、
     ~5s 后 activate 清旧缓存）→ 新 SW install（CORE 缓存=新版字节）→ skipWaiting → activate →
     clients.claim 接管。断言接管后三路资源全部为新版：caches.keys() 只余新缓存 / 缓存内 index.html=
     新版字节 / 经 SW fetch handler 的响应=新版，且导航文档本体=新版、游戏可交互、零 pageerror。
     轮询用 evaluate+caches.keys() 直读（waitForFunction 字符串谓词对 Promise 表达式不等待——实测假阳性）。 */
  async function waitCacheKeys(page, want, ms, tag) {
    const t0 = Date.now();
    for (;;) {
      const ks = await page.evaluate('caches.keys()');
      if (ks.length === want.length && want.every(k => ks.indexOf(k) >= 0)) return Date.now() - t0;
      if (Date.now() - t0 > ms) throw new Error(tag + '：caches.keys() 未在 ' + ms + 'ms 内变为 ' + JSON.stringify(want) + '（实测 ' + JSON.stringify(ks) + '）');
      await page.waitForTimeout(150);
    }
  }
  s.test('SW 升级路径：旧版缓存接管 → 发布新版 → skipWaiting 接管后缓存/网络/导航三路资源全部为新版', async () => {
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'nv-swupg-'));
    const srcIdx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const srcSw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const writeVer = v => {
      assert.ok(srcIdx.indexOf('<html lang="zh-CN">') >= 0, 'index.html <html> 标记锚点在位（fixture 从真实 index.html 派生）');
      assert.ok(/const CACHE = 'neon-void-v\d+'/.test(srcSw), 'sw.js CACHE 版本行在位（fixture 从真实 sw.js 派生）');
      fs.writeFileSync(path.join(fixture, 'index.html'), srcIdx.replace('<html lang="zh-CN">', '<html lang="zh-CN" data-nvswup="' + v + '">'));
      fs.writeFileSync(path.join(fixture, 'sw.js'), srcSw.replace(/const CACHE = 'neon-void-v\d+'/, "const CACHE = 'neon-void-upg-" + v + "'; // [R16-SWUPG] fixture"));
    };
    writeVer('old');
    const fsrv = await serveStatic(fixture);
    const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, hasTouch: true });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(String((e && e.message) || e)));
    try {
      // ① 旧版接管基线
      await page.goto(fsrv.base + '/index.html', { waitUntil: 'load' });
      await page.waitForFunction('typeof window.NV_SNAP === "function"', null, { timeout: 20000 });
      await page.waitForFunction('navigator.serviceWorker.controller !== null', null, { timeout: 15000 });
      await waitCacheKeys(page, ['neon-void-upg-old'], 15000, '旧版 install');
      const oldHit = await page.evaluate("fetch('./index.html?r=' + Date.now()).then(r => r.text())");
      assert.ok(oldHit.indexOf('data-nvswup="old"') >= 0 && oldHit.indexOf('data-nvswup="new"') < 0, '旧版接管基线：经 SW fetch handler 命中旧版缓存（stale-while-revalidate）');
      // ② 发布新版：磁盘置换 → reload 触发 sw.js 更新检查 → 新 SW 装/接管（本次导航文档仍由旧缓存供页）
      writeVer('new');
      const t0 = Date.now();
      await page.reload({ waitUntil: 'load' });
      await page.waitForFunction('typeof window.NV_SNAP === "function"', null, { timeout: 20000 });
      const takeoverMs = await waitCacheKeys(page, ['neon-void-upg-new'], 20000, '新版接管');
      // ③ 接管断言：缓存名 / 缓存字节 / fetch 响应 / 导航文档 四路全为新版
      const keys = await page.evaluate('caches.keys()');
      assert.deep(keys, ['neon-void-upg-new'], '接管后 caches.keys() 只余新版（activate 已清旧缓存）');
      const cached = await page.evaluate("caches.match('./index.html', { ignoreSearch: true }).then(r => r ? r.text() : '')");
      assert.ok(cached.indexOf('data-nvswup="new"') >= 0 && cached.indexOf('data-nvswup="old"') < 0, '新缓存内 index.html = 新版字节（install addAll 落的是新版）');
      const viaSw = await page.evaluate("fetch('./index.html?r2=' + Date.now()).then(r => r.text())");
      assert.ok(viaSw.indexOf('data-nvswup="new"') >= 0 && viaSw.indexOf('data-nvswup="old"') < 0, '接管后经 SW fetch handler 的响应 = 新版');
      await page.reload({ waitUntil: 'load' });
      await page.waitForFunction('typeof window.NV_SNAP === "function"', null, { timeout: 20000 });
      assert.eq(await page.evaluate('document.documentElement.getAttribute("data-nvswup")'), 'new', '接管后导航文档本体 = 新版（不再吃旧缓存）');
      const sn = await page.evaluate('window.NV_SNAP()');
      assert.ok(sn && sn.state === 'title', '升级接管后游戏可交互（NV_SNAP.state=title）');
      assert.deep(errs, [], 'SW 升级全程零 pageerror');
      PERF.swUpgrade = { old: 'neon-void-upg-old', new: 'neon-void-upg-new', takeoverMs, keys, docNew: true };
      console.log('  · SW 升级接管 ' + takeoverMs + 'ms（旧缓存已清；缓存/网络/导航三路资源=新版）');
    } finally {
      await ctx.close();
      fsrv.srv.close();
      try { fs.rmSync(fixture, { recursive: true, force: true }); } catch (e) {}
    }
  });

  /* ================= [R18b] 特效交互收口回归：BOSS 态 toast 让位 ⏱ / 升级屏成就弹窗与经验条避让卡排 ================= */
  s.test('[R18b-QT5] BOSS 血条在场 toast 让位 ⏱@48：⏱@37 字身像素 A/B 不被胶囊切（844×390）', async () => {
    const b = await boot(browser, base);
    await b.page.keyboard.press('3');
    await b.page.waitForFunction('window.NV_SNAP().tStage === "players"', null, { timeout: 8000 });
    await b.page.keyboard.press('1');
    await b.waitState('playing');
    await b.page.waitForFunction('!!window.NV_SNAP().boss', null, { timeout: 15000 });
    await b.page.waitForTimeout(3600); // 出场演出（st=enter）结束 → 血条在场、⏱ 移到 37（drawTimer bossBar 分支）
    const grabBand = `(() => {
      const cv = document.querySelector('canvas'); const c2 = cv.getContext('2d');
      const grab = (x, y, w, h) => { const d = c2.getImageData(x, y, w, h).data; let s = 0, mx = 0;
        for (let i = 0; i < d.length; i += 4) { const v = (d[i]+d[i+1]+d[i+2])/3; s += v; if (v > mx) mx = v; }
        return [ +(s/(d.length/4)).toFixed(1), mx ]; };
      return grab;
    })()`;
    const timerOnly = await b.page.evaluate(`${grabBand}(382, 28, 120, 16)`); // 无 toast 基线：⏱ 字身带 28..44
    await b.page.evaluate('window.NV_CHEAT.toast()');
    await b.page.waitForFunction('window.NV_SNAP().qToast !== null', null, { timeout: 5000 });
    await b.page.waitForTimeout(320); // 0.25s 淡入完成
    const timerBand = await b.page.evaluate(`${grabBand}(382, 28, 120, 16)`); // 有 toast：胶囊让位 48，⏱ 带应保留字身亮度
    const pillBand = await b.page.evaluate(`${grabBand}(332, 50, 180, 20)`);  // 胶囊新带 48..72 本体
    assert.ok(timerBand[1] >= timerOnly[1] * 0.85, `⏱ 字身带不被胶囊切：max ${timerOnly[1]} → ${timerBand[1]}（≥85% 保留）`);
    assert.ok(pillBand[1] > 150, '胶囊本体在 48..72 带可见（max=' + pillBand[1] + '）');
    await b.shot('r18b-boss-toast48');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
  });
  s.test('[R18b-ACH2] 升级屏成就弹窗整窗暂隐 → 选卡续播 + [R18b-XPB] 844×320 经验条避让卡排（844×390 对照保留）', async () => {
    const grabBand = `(() => {
      const cv = document.querySelector('canvas'); const c2 = cv.getContext('2d');
      const grab = (x, y, w, h) => { const d = c2.getImageData(x, y, w, h).data; let s = 0, mx = 0;
        for (let i = 0; i < d.length; i += 4) { const v = (d[i]+d[i+1]+d[i+2])/3; s += v; if (v > mx) mx = v; }
        return [ +(s/(d.length/4)).toFixed(1), mx ]; };
      return grab;
    })()`;
    // ① 844×390：真实 unlock() → playing 弹窗亮 → xp() 进 levelup 弹窗带熄灭（暂隐）→ 选卡回 playing 续播
    const b = await boot(browser, base);
    await startModeByKey(b.page, '1');
    await b.page.evaluate('window.NV_CHEAT.unlock()');
    await b.page.waitForFunction('window.NV_SNAP().achPopN === 1', null, { timeout: 5000 });
    await b.page.waitForTimeout(500); // 弹窗 0.35s 滑入动画完成（x 从屏外滑到 W-210）
    const popVisible = await b.page.evaluate(`${grabBand}(684, 145, 130, 45)`); // 面板带（playing 应亮）
    assert.ok(popVisible[1] > 90, 'playing 态成就弹窗可见（max=' + popVisible[1] + '）');
    await b.page.evaluate('window.NV_CHEAT.xp()');
    await b.waitState('levelup');
    await b.page.waitForTimeout(250);
    assert.eq((await b.snap()).achPopN, 1, 'levelup 内弹窗仍在（[R18b-ACH2] 计时冻结不空转消失）');
    const popHidden = await b.page.evaluate(`${grabBand}(684, 145, 130, 45)`); // levelup 应暗（整窗暂隐）
    assert.ok(popHidden[1] < 60, 'levelup 态弹窗带熄灭（暂隐，max=' + popHidden[1] + '）');
    await b.shot('r18b-levelup-achpop-hidden');
    await b.page.keyboard.press('1'); // 选卡回 playing → 弹窗从冻结点续播
    await b.waitState('playing');
    await b.page.waitForTimeout(200);
    const popResumed = await b.page.evaluate(`${grabBand}(684, 145, 130, 45)`);
    assert.ok(popResumed[1] > 90, '选卡后弹窗续播（max=' + popResumed[1] + '）');
    assert.deep(b.errors, [], '无未捕获异常');
    await b.ctx.close();
    // ② 844×320（vert 极端收缩）：levelup 经验条暂隐（xpBarN=0 直读 + 选卡回 playing 恢复真绘）；
    //    844×390 横排对照：levelup 条带像素可见 + xpBarN=1
    const b2 = await boot(browser, base, { vp: { width: 844, height: 320 } });
    await startModeByKey(b2.page, '1');
    // xpBarN 是每帧瞬态真绘旗（drawXPBar 每帧先置 false 再置 true；title 态 drawHUD 不跑 →
    // 开局首个 playing 渲染帧之前 undefined→0）。waitState('playing') 的 rAF 轮询与首个 playing
    // 帧的 drawHUD 存在竞态：快照若落在首帧前读到 0（2026-11-21 测试机实机复现一次）。
    // 等旗置 1（下一帧即真；若回归使 playing 态持续暂隐则 5s 超时照红）——暂隐契约由下方
    // levelup xpBarN=0 断言独立守护，此处等待不弱化判定。
    await b2.page.waitForFunction('window.NV_SNAP().xpBarN === 1', null, { timeout: 5000 });
    assert.eq((await b2.snap()).xpBarN, 1, '320 对局态经验条真绘');
    await b2.page.evaluate('window.NV_CHEAT.xp()');
    await b2.waitState('levelup');
    await b2.page.waitForTimeout(300);
    assert.eq((await b2.snap()).xpBarN, 0, '844×320 升级屏经验条避让卡排（xpBarN=0 暂隐；条带整段被卡面板覆盖，像素不可隔离 → 直读真绘旗）');
    await b2.shot('r18b-levelup-320-xpbar-yield');
    await b2.page.keyboard.press('1'); // 选卡回 playing → 经验条恢复
    await b2.waitState('playing');
    await b2.page.waitForTimeout(150);
    assert.eq((await b2.snap()).xpBarN, 1, '320 选卡后经验条恢复真绘');
    assert.deep(b2.errors, [], '无未捕获异常');
    await b2.ctx.close();
    const b3 = await boot(browser, base); // 844×390 对照（横排卡布局净空充足 → 不触发避让）
    await startModeByKey(b3.page, '1');
    await b3.page.evaluate('window.NV_CHEAT.xp()');
    await b3.waitState('levelup');
    await b3.page.waitForTimeout(300);
    assert.eq((await b3.snap()).xpBarN, 1, '844×390 升级屏经验条保留（xpBarN=1；levelup 时 xp 已入 pending，条体只剩低α轨道 → 像素断言不可靠，直读真绘旗）');
    assert.deep(b3.errors, [], '无未捕获异常');
    await b3.ctx.close();
  });

  const r = await s.run();
  // 性能基线落盘：测试工件目录（NV_E2E_SHOTS）+ 控制台汇总，供后续轮次对比回归
  try {
    fs.writeFileSync(path.join(SHOTS, 'perf-baseline.json'), JSON.stringify(PERF, null, 1));
    console.log('性能基线 → ' + path.join(SHOTS, 'perf-baseline.json'));
  } catch (e) { console.log('性能基线落盘失败（不影响判定）: ' + e.message); }
  await browser.close();
  srv.close();
  console.log('截图/工件目录: ' + SHOTS);
  process.exit(r.fails.length ? 1 : 0);
})().catch(e => { console.error('E2E 框架级失败:', e); process.exit(1); });
