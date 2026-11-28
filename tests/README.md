# Neon Void 自动化测试（tests/）

零依赖单文件游戏的回归测试基建。**被测对象是 index.html 本体**：单测直接从源码按名字提取真实的
函数/声明/内联逻辑块执行（不是手抄复刻），e2e 用 playwright 无头浏览器走真实页面路径。

## 一键运行

```bash
node tests/run-all.js        # unit + e2e 顺序执行，任一失败退出码非零
```

只跑单侧：

```bash
node tests/unit.test.js      # 无浏览器，node 直跑，秒级
node tests/e2e.test.js       # playwright headless，约 11~13 分钟（含 5 分钟 monkey + 连局压测 + 性能基线）
```

环境要求：Node ≥ 18；e2e 需要 playwright 浏览器，按以下顺序解析——
本仓库 `node_modules` 的 `playwright`/`playwright-core` → 全局 npm 的
`@playwright/cli` 内置 `playwright-core`（Windows/macOS 常见位置）→ 浏览器优先内置
chromium，缺失时回落系统 Chrome（`channel: 'chrome'`）→ Edge（`channel: 'msedge'`）。
任一路径可用即可，无需额外安装。

e2e 截图/工件目录由环境变量指定（缺省系统临时目录 `neon-void-e2e-shots`）：

```bash
NV_E2E_SHOTS=./shots node tests/e2e.test.js
```

## 三件套

| 文件 | 作用 |
| --- | --- |
| `_lib.js` | 共享库：源码提取器（字符串/注释/正则字面量感知的括号配对）、四码/RSTATE/画质/留存的沙箱、迷你测试框架与断言。dstat 切片沙箱与切片本体共用同一注入 Date（跨日 time-bomb 防御）；`NV_E2E_ONLY=子串` 过滤器供调试 |
| `unit.test.js` | 63+41 项：#bounty/#rush/#duel/#duelres 四码编解码往返 + 坏码拒绝 + 三码互斥解析为 null；RSTATE（mulberry32）同 seed 确定性；dstat 连续挑战天数边界（recordScore 真实源码切片 + 可注入日期，任意日历日可跑）；画质档位状态机（setTier + 主循环治理器真实源码切片）；overTitle 七形态（[R21-WEEKLY] 增周卷通关）；**设置页 CFGS 开关语义**（[R20-CFG] 二值行 o[1] 必须=「开」· shake 三档回填=强 · bgm/se 双滑条无 o · mute 行收编但 CFG.mute 消费点在位）；**setGeom 全视口扫描 H=300..900（11 行）**（行盒不交叠/不压副标题/返回按钮/榜块标题，[FIX-GEOM1]+[R13-GEOM1]+[R20-CFG] 行改造后 compact/桌面行盒收薄）；**[R13-MIGRATE] 存档迁移矩阵 9 类**（悬赏码 v1/v2 布局 + 裸 hash 旧链接 + rush v1/duel v1/duelres v1 兼容解析与未知版本拒绝 + 旧荣誉榜 loadLB 补全/重置 + dstat 早期形态 + shadow 历史形态 + duels 旧行 + **⑨ 旧档仅含 mute/shake 布尔字段 → migrateCfg 双滑条/三档映射**，兼容加载 + 坏形状自愈）；另附 41 项源码静态断言（宣传语口径/结算让位/hp1 钩子/对决页标签呼吸间距/setGeom 常量/发版纪律 CACHE=20 与 v1.6.0 同步/[R14-PROMO] 三条分享码 toast 完整口径/[R14-HOV] hover 门+混合设备还原/[R14-OVER] 结算主界面钮/[R14-LOGO1] 小窗 logo 让位/[R14-COPY] 设置页文案/[R15-*] 手感层与状态闸静态断言/[R16-COS] 关于页 ⚡ 矮视口让位兜底/[R17-*] 记忆与手感层静态断言（[R17-PHANTOM] waveLogic 局内翻态守卫/[R17-IBUF] 演出窗缓冲三闸/[R17-GRAZEFX] 擦弹成功火花+音调闭环/[R17-GLOW] 里程碑光晕三重门/[R17-AVSYNC] banner 让位返回值+降级 toast）/[R18-QT3·LV2·DEPTH·BOOM] 特效层静态断言（toast 落点分支/层级后移、升级卡排矮横屏收编、深度动画三档门、分帧爆散双路径推进）/[R19-QT4] 极矮屏卡排让位 toast 胶囊带（钳位 +48/行距 6）·[R19-CRED] 关于页纯触屏入口 chip（col1 第 4 行）/[R18b-QT5·ACH2·XPB] 特效交互收口（BOSS 血条在场 toast 让位 ⏱@48 同源判据/升级屏成就弹窗暂隐+计时冻结/经验条避让卡排真绘旗）/**[R19-MEMLOOP] 两代成果共存防护**（R17 七标记 + R18 九标记同屏在位 + banner 返回值/startGame·goTitle 复位清单/blur·visibility 清键——陈旧基线合并再次吃掉任何一代即当场红）/**[R21-CARDS] 构筑卡 20**（池大小/k 唯一/w∈(0,0.07]/权重和恰为 1/权重轮盘与 GRAZE_NO 收编静态面/GHOST_MAP 同宽）**+[R21-SYN] 协同 3 组**（表值=机制：applyUpgrade 真实切片实测暴击×贯穿双向 +6%/级、rewind+2 重抽、shield 入手即挂盾）**+[R21-WEEKLY] 每周挑战**（weekKey ISO 周一为界 W01/W53 年界 · weekSeed 同周恒定/跨周不同/32 位 · weeklyDeck 4 卡各 2 级不耗 RSTATE · startGame 周播种与 recordScore 周榜落盘静态切片 · MODES 8 模式/键 8/MODE_TAG WEEKLY）**+[R21-CODEC] 悬赏码 v4/对决码 v2 旧码兼容**（v3 24B/v1 21B·26B 兼容解析+未知版本拒绝）**+[R21-WONHD2]/[R21-SLIDE2]/[R21-CBFLAKE] 静态面**（荣誉行/周榜行 whd 门锚定 · 滑条胶囊钳进行距 · 弹点候选避让右上带）） |
| `e2e.test.js` | 11 形态逐一 boot（8 模式键盘路径 + 残影/构建器/种子对决三个入口页 + 对决结果页）、四码加载路径逐字段核对、每日挑战同日确定性（dseed 帧序无关）、画质三档切换（手动锁档 + NV_CHEAT 治理器，fps/low·high 成对重发）、种子对决全链路（构建→码→开局→成绩码→对决史→判胜负）、昨日之影采样与回放、ghost/brb 胜局实机、**色盲模式**（默认外观像素不变 + 开启后弹幕蓝橙/拾取物换板取色断言 + 设置页记忆）、**[R18-FX] 特效开关**（星野漂移/网格深呼吸 L0 开 → L2 冻结（低档仅静态）· 扫描线转场 0.3s 引信走真实 startWave 路径 · [R18-QT3] toast 避让落点 844×390 像素剖面（levelup 落副标题带且不被遮罩压暗）· BOSS 分帧爆散队列逐波引信 + 粒子峰值 ≤ 预算 + 残影死亡数据流字符流）、**触屏 44px**（全阶段 touch rect 实测 + 外扩点按行为）、**[R14-HOV] 触屏完整一局**（844×390 仿真：鼠标 hover 白圈像素实测 → 触屏按下即清（pointerleave 不可达路径）· 摇杆/技能/升级选卡/波次闸/结算「⌂ 主界面」全触屏路径 · 零 pageerror）、**设置页实机**（[R20-CFG] 11 行结构 + 震动三档往返·高亮像素落「强」+ scan 语义往返 + [R20-SLIDER] BGM/SE 双滑条点轨即设与落盘 + killcam/摇杆行 + 末行不压返回钮）、**对决构建页亮像素剖面**（档位按钮→标签暗隙 ≥10px）· **[T73-COMPACT] 极矮档构筑网格双布局**（844×320 桌面信箱式（无触屏，画布 491.5×307.2）回落 7 列×3 行+卡名按格宽缩字号——名字字形连续段 ≤ 格宽-6 不跨格不叠打（旧 10 列 ~37.6px 格 60px 卡名叠打清零）+ 网格底让位按钮带 ≥4 · 移动全幅 10 列×2 行与格宽逐像素不变 · 844×390 常规档回归）、**[R13-MIGRATE] 存档迁移实机**（v1 悬赏码 + 旧 lb/dstat/duels/shadow/cfg 一包旧档 → 零异常加载 + 自愈就位 + 对局落盘迁移 + [R20-CFG] mute/shake 布尔旧档 → 双滑条/三档映射落盘）、**[R17-PHANTOM] 连胜局结算场次**（ghost/brb 胜局 wave/boss/lb rec.w 逐项核对 + brb 连胜 2 场无第 3 场幻影）、**[R17-IBUF] 演出窗技能缓冲**（升级窗/波次闸窗内 Q/E 缓存 inBufN → 窗末首帧 riftCd/odCd 落表释放）、**[R17-GRAZEFX] 擦弹成功反馈闭环**（gshotIn → grazes++ + 火花迸发粒子 A/B 差分）、**[R17-GLOW] 里程碑边缘光晕**（触发亮起/自然衰减/brb 出场横幅压制时降级 toast 音画同步/色盲换板/L1+ 跳过）、**[R17-MEM] 跨局记忆泄漏清零**（A 局里程碑档位不再让 B 局哑火）、**[R20] 记忆科学二期**（[R20-WONHD] 胜局结算头延迟入场：boss 单场 + brb 连胜 2 场两路径实测——横幅存活期大标题/★新纪录带像素 A/B（<60 暗）→ 横幅自灭后补位（>120 亮）· [R20-KC] 结算击杀镜头开关：默认开 KILLCAM 标签在场 → 关直接进结算回放层消失 · [R20-JOY] 摇杆死区/灵敏度三档实机：大死区 15px 不起手/小死区起手/低灵敏 0.375 系数 vs 高灵敏全速（触屏 pointer 注入位移采样））、**[R21] 考试模式与词库扩充**（8 模式 boot（键盘 8 = 每周挑战）· **[R21-WEEKLY] 每周挑战**：同周确定性（dseed/词条/限定构筑/波次构成两次 boot 一致，dseed=weekSeed 同源）+ 跨周种子不同（addInitScript Date 偏移注入下一 ISO 周）+ 周榜落盘/结算周榜行金色像素/D 复制周成绩码（duelScoreUnpack seed=周种子 · cap15）· **[R21-WONHD2] 荣誉榜行纳入 whd 门**：ghost 单场 + brb 连胜两路径横幅期/自灭后双窗金色像素 A/B · **[R21-SLIDE2] 滑条胶囊三档视口剖面**（844×320 胶囊底≤下一行行盒顶（旧 18px 压行 ~4px 清零）· 44px 命中不回退）· **[R21-CBFLAKE] 色盲采样收口**：采样带排除右上成就弹窗带/HUD 带与横幅带 + 「数据层在场但取色全零=光栅滞后」全零读重发采样（≤4 次）——waitFreshFrame 超时返回布尔不再兜底放行旧帧）、**[R18b] 特效交互收口**（[R18b-QT5] BOSS 血条在场 toast 让位 ⏱@48 的 ⏱ 字身像素 A/B（≥85% 保留）· [R18b-ACH2] 升级屏成就弹窗暂隐→选卡续播（NV_CHEAT.unlock 真实 unlock 路径 + achPopN 断言面）· [R18b-XPB] 844×320 升级屏经验条避让卡排 xpBarN=0 → 选卡恢复=1，844×390 对照保留）、**性能基线**（10 形态 boot ≤2s / 对局 30s JS heap 增长 ≤5MB（CDP 强制 GC）/ SW 离线启动 ≤3s；采样写 `perf-baseline.json` 工件）、**[R16-MARATHON] 连局压测**（同一页面连续 10 局完整对局：10 形态抽 6 + 每日 + 种子对决 + 补抽 2 形态，每局开局→自然对局→kill 走 recordScore→结算→T 回标题，全程零 pageerror + CDP 强制 GC 口径 heap 增长 ≤8MB + 对局落盘证据 + 压测后 SW 离线启动 ≤3s 不劣化）、**[R16-SWUPG] SW 升级路径**（fixture 目录旧版缓存接管 → 磁盘置换发布新版 → reload 触发 sw.js 更新检查 → skipWaiting/activate/claim 接管后 caches.keys() 只余新缓存 + 缓存内字节/fetch 响应/导航文档三路全为新版 + 零 pageerror）、**monkey**（[A11Y-MONKEY]+[R13-MONKEY] **5 分钟**随机点击/按键/摇杆注入 + 每 ~15s 前台/后台 visibility 切换 + 每 ~25s 视口 resize（含 844×320 极矮档），零 pageerror + 进程存活 + 可退回标题，seed=0x00C0FFEE 可重放） |
| `run-all.js` | 一键运行器：process.chdir 到仓库根，顺序跑 unit + e2e，汇总退出码 |

## 验收钩子（index.html 内，生产路径零调用）

- `window.NV_SNAP()` — 只读快照：state/mode/won/wave/score/muts/queue/enemies/boss/duelRun/
  duels/shadowRef/shSampN/tier/ebCap/qToast/cfgCb/cfg（[R20-CFG] 全量设置快照只读副本）/banner（[R20-WONHD] 在场横幅 t/d/prio）/dseed/wkRank·week·dstat.week（[R21-WEEKLY] 周榜断言面）/sgeom（设置页几何本体：crowd/hdrY/y0/pitch/h/honFit）/
  ebS（弹幕样本：bd=BOSS 标记/bo=反弹/sh=色盲形状/c=原始色）/pp（飞船位）/picks（拾取物样本）等，e2e 的断言全部走它。
- `window.NV_BTN()` — 只读按钮矩形：当前状态所有画布按钮的视觉矩形（x/y/w/h）与触屏生效的
  44px 外扩矩形（tx/ty/tw/th，与命中共用 touchRect），触屏审计用例直接实测它。
- `window.NV_CHEAT.*` — 测试专用写钩子：`xp()` 触发升级、`fps(f)` 模拟帧率、
  `lowNow()/highNow()` 直接满足降/回升持时、`kill()` 速死走 recordScore、
  `hp1()` 把当前 BOSS/残影血量置 1（走真实受击死亡→winGame 路径）、`tier()` 读档位、
  `pk(k)` 投放拾取物（色盲拾取板断言）、`shot()` 原地悬停杂兵弹（自动避开敌我实体）、`mile(n)` 置连击走真实 milestones()（里程碑光晕/音画同步断言，绕开自然连击竞态）、`gshotIn()` 静止弹放进 0.8×擦弹半径（下一帧走真实擦弹成功路径）、
  `bshot()` 匀速 BOSS 弹（bd=1 绘制路径断言）。

## 调试过滤

`NV_E2E_ONLY=子串 node tests/e2e.test.js` 只跑名字含该子串的用例（全量口径不变，run-all 不受影响）。

## 存档迁移矩阵（[R13-MIGRATE]，本轮新增维度）

构造历史存档/历史码布局 ≥8 种，逐一断言「兼容加载 + 坏形状自愈」，unit 与 e2e 双层：

| # | 历史形态 | 断言 |
| --- | --- | --- |
| ① | 悬赏码 v1（19 字节 9 卡布局） | `#bounty=` 页面路径可解析，缺省新卡位视为 0，ghostStats 下游可消费 |
| ② | 悬赏码 v2（22 字节 12 卡布局） | 同上 |
| ③ | 裸 hash 旧悬赏链接（无 `#bounty=` 前缀） | 旧分享链接仍可加载 |
| ④ | rush/duel/duelres 旧版布局（[R21-CODEC] duel v1=14 卡位 21B / duelres v1=14 卡位 26B；当前 duel v2=27B / duelres v2=32B / bounty v4=30B） | 当前版本码可解；旧版码（缺省新卡位视为 0）兼容解析；未知版本号（ver=9）拒绝——不半残不炸 |
| ⑤ | 旧荣誉榜行缺 `m`/`c` 字段（v1.3 时代） | loadLB 补 `classic`/归一 0；坏形状行整表重置 + removeItem 落盘自愈 |
| ⑥ | dstat 早期形态（无 `mcombo`，best 缺 `c`/`t`；[R21-WEEKLY] 周维度坏形状） | sanitizeDstat 补全 4 字段（[R21-WEEKLY] week 坏形状 → null，下一局按当前周重建）；数组/标量/非法 JSON → 全默认 |
| ⑦ | shadow 历史形态（缺 `v`/条目缺 `sc`·`w`/NaN·null 样本/超窗口） | sanitizeShadow 自愈为 `{v:1,days:{…}}`；坏条目整条丢弃；7 天环形裁剪 |
| ⑧ | duels 旧行（无 `opp`/`res`/`deck`/`t`，cap 越界，>12 条） | sanitizeDuels 补全/收口/封顶；seed 非数行整行丢弃 |
| ⑨ | [R20-CFG] 旧设置档仅含 `mute`/`shake` 布尔字段（v1.5.8- 音量滑条前一代） | migrateCfg：`mute:1` → BGM/SE 双滑条落 0（静音意图吸收，mute 归 0）；`mute:0`/缺 sfx·mus → 满档 10；sfx/mus 三档线性映射（低≈4/正常=10/关=0）；`shake:1`（开=全额强度）→「强」2 不静默降档；新代档（有 bgm/se）原样信任 |
| 实机 | 一包旧档 + v1 悬赏码真实 boot | 零 pageerror；v1 码入局血量吻合；影子开关自愈出现；对局落盘后 dstat/lb 已是全字段形态、duels 旧档原样保留；[R20-CFG] 旧 cfg 迁移（bgm/se 0 · shake 2）+ 设置页落盘为迁移形态、sfx/mus 死键不回写 |

## 注意事项

- e2e 的 context 带 `hasTouch: true`：命中游戏的移动端横屏媒体查询，画布铺满 844×390
  （桌面 `pointer:fine` 会退回 16:10 信箱式布局，不是真机形态）。
- 「每日同日确定性」对比的是帧序无关的量：dseed（种子输入快照）、词条（startGame 同步抽取）、
  波次 1 构成（未出生队列 + 在场敌人的类型多重集）。
- 四码的编码/解码在 Node 侧用 `_lib.js` 提取的同一套编解码器完成，e2e 只用它们构造
  测试输入与解析剪贴板产物，页面侧走真实 hash 载入路径。
- monkey 的 visibility 切换通过改写 `document.hidden` + 派发真实 `visibilitychange`
  命中游戏监听器（playing 时自动暂停 + 音频挂起）；resize 走 `setViewportSize`
  真实触发 window.resize（画布重建/去抖路径）。
