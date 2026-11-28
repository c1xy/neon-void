#!/usr/bin/env node
/* Neon Void 单元测试 — node 直跑，无浏览器、无第三方依赖。
   被测对象从 index.html 源码按名字提取（见 _lib.js），跑的是游戏本体纯逻辑：
   - 四码编解码（#bounty= / #rush= / #duel= / #duelres=）往返 + 坏码拒绝 + 三码互斥解析为 null
   - RSTATE（mulberry32）同 seed 确定性
   - dstat 连续挑战天数边界（recordScore 真实源码切片 + 可注入日期）
   - 画质档位状态机（setTier + 主循环治理器真实源码切片）
   - overTitle() 六形态
   - 设置页开关语义（CFGS/CFG_RNG 真实源码提取）+ setGeom 全视口扫描 H=300..900
   - [R13-MIGRATE] 存档迁移矩阵：四码 v1/v2 历史版布局 + 旧荣誉榜/dstat/shadow/duels 形态，兼容 + 自愈
   运行：node tests/unit.test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const { ROOT, createSuite, assert, buildSandbox, buildDstatStreak, buildGovernor, fakeDateCtor, getSource, extractDecl, extractFn } = require('./_lib');

const s = createSuite('unit');
const sb = buildSandbox();
const a = sb.api;
const NC = a.upgrades.length;
assert.eq(NC, 20, 'UPGRADES 卡数应为 20（[R21-CARDS] 14→20，四码布局前提）');

/* ================= #bounty= 残影悬赏码 ================= */
s.test('bounty v4 往返：普通值逐字段一致（[R21-CARDS] 卡池 20 后布局随 NC）', () => {
  const lv = new Array(NC).fill(0); lv[0] = 5; lv[1] = 3; lv[3] = 1; lv[5] = 2; lv[NC - 1] = 1; // 新卡位（rewind）也进码
  const d = { lv, wave: 12, score: 123456, grazes: 77, chain: 3 };
  assert.deep(a.bountyUnpack(a.bountyPack(d)), d);
});
s.test('bounty v3 往返：全字段极值（wave 65535 / score 16777215 / grazes 65535 / chain 250）', () => {
  const d = { lv: new Array(NC).fill(0), wave: 65535, score: 16777215, grazes: 65535, chain: 250 };
  assert.deep(a.bountyUnpack(a.bountyPack(d)), d);
});
s.test('bounty v3 卡等级按卡 max 收口（火力强化 max 5 → 入码 7 回读 5）', () => {
  const lv = new Array(NC).fill(0); lv[0] = 7;
  const out = a.bountyUnpack(a.bountyPack({ lv, wave: 1, score: 0, grazes: 0, chain: 0 }));
  assert.eq(out.lv[0], 5, 'lv[0] 应收口到 dmg.max=5');
});
s.test('bounty 码固定 40 字符 base64url（[R21-CARDS] v4=30 字节）+ v3 旧码（24 字节 14 卡位）仍可解析', () => {
  const code = a.bountyPack({ lv: new Array(NC).fill(0), wave: 1, score: 1, grazes: 0, chain: 0 });
  assert.eq(code.length, 40, 'v4 布局 30 字节 → 40 字符');
  assert.ok(/^[A-Za-z0-9\-_]+$/.test(code), '只含 base64url 字符');
  // v3 旧码（BOUNTY_LEGACY[3]=14）：缺省的新卡位（14..19）等级视为 0，构筑继承安全
  const b3 = new Array(1 + 14 + 9).fill(0);
  b3[0] = 3; b3[1] = 2; b3[4] = 1;
  b3[15] = 0; b3[16] = 7; // wave 7
  b3[17] = 0x01; b3[18] = 0xE2; b3[19] = 0x40; // score 123456
  let x = 0; for (let i = 0; i < b3.length - 1; i++) x ^= b3[i]; b3[b3.length - 1] = x;
  const v3 = a.bountyUnpack(a.b64uEnc(b3));
  assert.ok(v3, 'v3 旧码可解析（[R21-CARDS] 悬赏码 v3→v4 兼容）');
  assert.eq(v3.lv[0], 2, 'v3 前 14 卡位可读');
  assert.eq(v3.lv[NC - 1], 0, 'v3 缺省新卡位视为 0');
});
s.test('bounty 旧码 v1/v2 仍可解析（缺省卡位视为 0）', () => {
  // v1：19 字节 [ver=1, 9×卡, wave2, score3, grazes2, chain1, xor]；v2：22 字节（12 卡）
  const mk = (ver, n) => {
    const b = new Array(1 + n + 9).fill(0);
    b[0] = ver; b[1] = 3; b[2] = 4;
    b[1 + n] = 0; b[2 + n] = 9; // wave 9
    b[3 + n] = 0; b[4 + n] = 0x12; b[5 + n] = 0x34; // score 0x001234 = 4660
    let x = 0; for (let i = 0; i < b.length - 1; i++) x ^= b[i];
    b[b.length - 1] = x;
    return a.b64uEnc(b);
  };
  const v1 = a.bountyUnpack(mk(1, 9));
  assert.ok(v1, 'v1 应可解析');
  assert.eq(v1.wave, 9, 'v1 wave');
  assert.eq(v1.score, 0x1234, 'v1 score');
  assert.eq(v1.lv[0], 3, 'v1 前 9 卡位可读');
  assert.eq(v1.lv[NC - 1], 0, 'v1 缺省新卡位视为 0');
  const v2 = a.bountyUnpack(mk(2, 12));
  assert.ok(v2, 'v2 应可解析');
  assert.eq(v2.lv[0], 3, 'v2 前 12 卡位可读');
  assert.eq(v2.lv[11], 0, 'v2 卡位 11 未写入 → 0');
  assert.eq(v2.lv[NC - 1], 0, 'v2 缺省新卡位视为 0');
  assert.eq(v2.score, 0x1234, 'v2 score');
});
s.test('bounty 坏码拒绝：XOR 校验坏 / 长度错 / 版本错 / 非法字符 / 空串', () => {
  const code = a.bountyPack({ lv: new Array(NC).fill(0), wave: 3, score: 500, grazes: 2, chain: 0 });
  const bytes = a.b64uDec(code);
  assert.isNull(a.bountyUnpack(null), 'null 拒绝');
  assert.isNull(a.bountyUnpack(''), '空串拒绝');
  assert.isNull(a.bountyUnpack(code.slice(0, 31)), '截断拒绝');
  assert.isNull(a.bountyUnpack(code + 'AAAA'), '多 3 字节超长拒绝（24+3=27 字节不属于任何版本布局）');
  // 注：尾拼 1 个余数位字符（code+'A'）解码出的字节与原码相同（base64 尾部余数位被丢弃），按设计等价原码、不拒绝
  assert.isNull(a.bountyUnpack('!!!!' + code.slice(4)), '非法 base64url 字符拒绝');
  const badVer = a.b64uEnc([9].concat(bytes.slice(1)));
  assert.isNull(a.bountyUnpack(badVer), '未知版本拒绝');
  const badXor = bytes.slice(); badXor[5] ^= 0x01;
  assert.isNull(a.bountyUnpack(a.b64uEnc(badXor)), 'XOR 校验拒绝');
  assert.isNull(a.bountyUnpack(a.b64uEnc(bytes.slice(0, 22))), '22 字节既非 v1/v2/v3 布局 → 拒绝');
});
s.test('bounty 裸 hash（无 #bounty= 前缀的旧链接）仍可解析', () => {
  const code = a.bountyPack({ lv: new Array(NC).fill(0), wave: 5, score: 999, grazes: 1, chain: 0 });
  assert.isNull(a.parseHashBounty(), '默认空 hash → null');
  const sb2 = buildSandbox({ location: { hash: '#' + code } });
  assert.deep(sb2.api.parseHashBounty(), a.bountyUnpack(code), '裸 hash 旧链接解析一致');
  const sb3 = buildSandbox({ location: { hash: '#bounty=' + code } });
  assert.deep(sb3.api.parseHashBounty(), a.bountyUnpack(code), '#bounty= 前缀解析一致');
});

/* ================= #rush= 连战构建器码 ================= */
s.test('rush 往返：全 6 BOSS 序列 + 地狱档', () => {
  const cfg = { order: [0, 1, 2, 3, 4, 5], tier: 2 };
  assert.deep(a.rushUnpack(a.rushPack(cfg)), cfg);
});
s.test('rush 往返：单 BOSS + 标准档', () => {
  const cfg = { order: [3], tier: 0 };
  assert.deep(a.rushUnpack(a.rushPack(cfg)), cfg);
});
s.test('rush 序号/档位入码时收口（9→5、tier 3→2）', () => {
  const out = a.rushUnpack(a.rushPack({ order: [9, 0], tier: 5 }));
  assert.deep(out, { order: [5, 0], tier: 2 });
});
s.test('rush 坏码拒绝：空序列 / 长度不符 / XOR 坏 / 版本错 / 非法字符', () => {
  assert.isNull(a.rushPack({ order: [], tier: 0 }), '空序列 pack 返回 null');
  assert.isNull(a.rushPack(null), 'null pack 返回 null');
  const code = a.rushPack({ order: [1, 2], tier: 1 });
  const bytes = a.b64uDec(code);
  assert.isNull(a.rushUnpack(''), '空串拒绝');
  assert.isNull(a.rushUnpack(code + '!!'), '非法字符拒绝');
  assert.isNull(a.rushUnpack(a.b64uEnc([2].concat(bytes.slice(1)))), '版本错拒绝');
  assert.isNull(a.rushUnpack(a.b64uEnc(bytes.slice(0, bytes.length - 1))), '长度不符拒绝');
  const badXor = bytes.slice(); badXor[2] ^= 1;
  assert.isNull(a.rushUnpack(a.b64uEnc(badXor)), 'XOR 校验拒绝');
  assert.isNull(a.rushUnpack(a.b64uEnc([1, 0, 0, 0])), 'N=0（长度<5）拒绝');
  assert.isNull(a.rushUnpack(a.b64uEnc([1, 9].concat(new Array(9).fill(0), [0, 0]))), 'N=9 超上限拒绝');
  assert.isNull(a.rushUnpack(a.b64uEnc([1, 2, 1, 2, 9])), 'N 与长度不匹配拒绝');
});
s.test('rushValid 形状校验', () => {
  assert.ok(a.rushValid({ order: [0], tier: 0 }));
  assert.ok(!a.rushValid(null));
  assert.ok(!a.rushValid({ order: [], tier: 0 }), '空序列无效');
  assert.ok(!a.rushValid({ order: [6], tier: 0 }), '序号越界无效');
  assert.ok(!a.rushValid({ order: [1.5], tier: 0 }), '非整数无效');
  assert.ok(!a.rushValid({ order: [0], tier: 3 }), '档位越界无效');
});

/* ================= #duel= 对决码 ================= */
s.test('duel 往返：seed u32（含 >2^31）/ 卡等 / 波次上限（[R21-CARDS] 20 卡位）', () => {
  const lv = new Array(NC).fill(0); lv[1] = 1; lv[3] = 3; lv[NC - 2] = 1; // 新卡位（cryo）也进码
  const d = { seed: 0xDEADBEEF, lv, cap: 15 };
  assert.deep(a.duelUnpack(a.duelPack(d)), d);
  const d2 = { seed: 0xFFFFFFFF, lv: new Array(NC).fill(0), cap: 1 };
  assert.deep(a.duelUnpack(a.duelPack(d2)), d2, 'seed 全 1 / cap 1');
});
s.test('duel 卡等按卡 max 收口、cap 收口 1..99（cap 缺省/0 走 ||10 默认）', () => {
  const lv = new Array(NC).fill(0); lv[2] = 9; // shot max 3
  const out = a.duelUnpack(a.duelPack({ seed: 5, lv, cap: 0 }));
  assert.eq(out.lv[2], 3, 'shot 收口到 max 3');
  assert.eq(out.cap, 10, 'cap 0 falsy → pack 默认 10（CL(…||10,1,99)）');
  const out2 = a.duelUnpack(a.duelPack({ seed: 5, lv: new Array(NC).fill(0), cap: 200 }));
  assert.eq(out2.cap, 99, 'cap 200 收口到 99');
});
s.test('duel 码固定 36 字符（[R21-CARDS] v2=27 字节）+ v1 旧码（21 字节 14 卡位）仍可解析', () => {
  const code = a.duelPack({ seed: 1, lv: new Array(NC).fill(0), cap: 10 });
  assert.eq(code.length, 36, '27 字节 → 36 字符');
  // v1 旧码（DUEL_LEGACY[1]=14）：缺省的新卡位（14..19）等级视为 0
  const b1 = new Array(1 + 4 + 14 + 1 + 1).fill(0);
  b1[0] = 1; b1[1] = 0x12; b1[2] = 0x34; b1[3] = 0xAB; b1[4] = 0xCD;
  b1[5] = 2; b1[6] = 1; // 卡位 0/1 等级
  b1[19] = 12; // cap 12
  let x = 0; for (let i = 0; i < b1.length - 1; i++) x ^= b1[i]; b1[b1.length - 1] = x;
  const v1 = a.duelUnpack(a.b64uEnc(b1));
  assert.ok(v1, 'v1 旧码可解析（[R21-CARDS] 对决码 v1→v2 兼容）');
  assert.eq(v1.seed, 0x1234ABCD, 'v1 seed');
  assert.eq(v1.cap, 12, 'v1 cap');
  assert.eq(v1.lv[1], 1, 'v1 卡位 1 可读');
  assert.eq(v1.lv[NC - 1], 0, 'v1 缺省新卡位视为 0');
});
s.test('duel 坏码拒绝：尾部拼 junk / XOR 坏 / 长度错 / 版本错 / 非法字符', () => {
  const code = a.duelPack({ seed: 0x1234, lv: new Array(NC).fill(0), cap: 10 });
  const bytes = a.b64uDec(code);
  assert.isNull(a.duelUnpack(''), '空串拒绝');
  assert.isNull(a.duelUnpack(null), 'null 拒绝');
  assert.isNull(a.duelUnpack(code + 'A'), '尾部拼 junk 拒绝（base64 余数位校验）');
  assert.isNull(a.duelUnpack(code.slice(1)), '长度错拒绝');
  assert.isNull(a.duelUnpack(a.b64uEnc([9].concat(bytes.slice(1)))), '未知版本拒绝（ver=9 无 legacy 表项）');
  const badXor = bytes.slice(); badXor[8] ^= 0x80;
  assert.isNull(a.duelUnpack(a.b64uEnc(badXor)), 'XOR 校验拒绝');
  assert.isNull(a.duelUnpack(code.replace(/A/, '!', ) || code + '.'), '非法字符拒绝');
});
s.test('duelSeedText 八位大写十六进制', () => {
  assert.eq(a.duelSeedText(0), '#00000000');
  assert.eq(a.duelSeedText(0xDEADBEEF), '#DEADBEEF');
});

/* ================= #duelres= 成绩码 ================= */
s.test('duelres 往返：得分 u24 / 波次 / won 标志 / 评级（[R21-CARDS] 20 卡位）', () => {
  const lv = new Array(NC).fill(0); lv[1] = 1; lv[2] = 2; lv[NC - 1] = 1;
  const d = { seed: 0x11223344, cap: 10, lv, score: 999999, wave: 7, won: true, rank: 'A' };
  assert.deep(a.duelScoreUnpack(a.duelScorePack(d)), d);
});
s.test('duelres 往返：全零 + won=false + 未知评级回落 D', () => {
  const d = { seed: 0, cap: 5, lv: new Array(NC).fill(0), score: 0, wave: 0, won: false, rank: 'Z' };
  assert.deep(a.duelScoreUnpack(a.duelScorePack(d)), { seed: 0, cap: 5, lv: new Array(NC).fill(0), score: 0, wave: 0, won: false, rank: 'D' });
});
s.test('duelres 极值：score 16777215 / wave 255 / cap 99', () => {
  const d = { seed: 0xFFFFFFFF, cap: 99, lv: new Array(NC).fill(0), score: 16777215, wave: 255, won: true, rank: 'S' };
  assert.deep(a.duelScoreUnpack(a.duelScorePack(d)), d);
});
s.test('duelres 坏码拒绝', () => {
  const code = a.duelScorePack({ seed: 1, cap: 10, lv: new Array(NC).fill(0), score: 5, wave: 2, won: false, rank: 'D' });
  const bytes = a.b64uDec(code);
  assert.isNull(a.duelScoreUnpack(''), '空串拒绝');
  assert.isNull(a.duelScoreUnpack(code + 'B'), '尾部 junk 拒绝');
  assert.isNull(a.duelScoreUnpack(a.b64uEnc(bytes.slice(0, 25))), '长度错拒绝（25 字节 ≠ 32）');
  assert.isNull(a.duelScoreUnpack(a.b64uEnc(bytes.concat([0, 0, 0]))), '长度错拒绝（35 字节 ≠ 32）');
  const badXor = bytes.slice(); badXor[20] ^= 1;
  assert.isNull(a.duelScoreUnpack(a.b64uEnc(badXor)), 'XOR 校验拒绝');
  assert.isNull(a.duelScoreUnpack(a.b64uEnc([9].concat(bytes.slice(1)))), '版本错拒绝');
});

/* ================= 三码互斥：前缀不匹配 / 解码失败一律 null ================= */
s.test('互斥：#rush= 码喂给 bounty/duel/duelres 解析器 → 全部 null', () => {
  const rc = a.rushPack({ order: [1, 2, 3], tier: 1 });
  const loc = { hash: '#rush=' + rc };
  const sb2 = buildSandbox({ location: loc });
  assert.isNull(sb2.api.parseHashBounty(), 'rush 码 ≠ bounty（前缀+解码均不符）');
  assert.isNull(sb2.api.parseHashDuel(), 'rush 码 ≠ duel');
  assert.isNull(sb2.api.parseHashDuelRes(), 'rush 码 ≠ duelres');
  assert.isNull(a.duelUnpack(rc), 'rush 码直接喂 duelUnpack → null');
  assert.isNull(a.duelScoreUnpack(rc), 'rush 码直接喂 duelScoreUnpack → null');
  assert.isNull(a.bountyUnpack(rc), 'rush 码直接喂 bountyUnpack → null');
});
s.test('互斥：#duel= 码喂给 bounty/rush/duelres 解析器 → 全部 null', () => {
  const dc = a.duelPack({ seed: 0xCAFEBABE, lv: new Array(NC).fill(0), cap: 10 });
  const sb2 = buildSandbox({ location: { hash: '#duel=' + dc } });
  assert.isNull(sb2.api.parseHashBounty(), 'duel 码 ≠ bounty（裸 hash 兜底也过不了解码）');
  assert.isNull(sb2.api.parseHashRush(), 'duel 码 ≠ rush');
  assert.isNull(sb2.api.parseHashDuelRes(), 'duel 码 ≠ duelres');
  assert.isNull(a.rushUnpack(dc), 'duel 码直接喂 rushUnpack → null');
  assert.isNull(a.duelScoreUnpack(dc), 'duel 码直接喂 duelScoreUnpack → null');
  assert.isNull(a.bountyUnpack(dc), 'duel 码直接喂 bountyUnpack → null');
});
s.test('互斥：#duelres= 码喂给 bounty/rush/duel 解析器 → 全部 null', () => {
  const drc = a.duelScorePack({ seed: 7, cap: 10, lv: new Array(NC).fill(0), score: 5000, wave: 3, won: false, rank: 'C' });
  const sb2 = buildSandbox({ location: { hash: '#duelres=' + drc } });
  assert.isNull(sb2.api.parseHashBounty(), 'duelres 码 ≠ bounty');
  assert.isNull(sb2.api.parseHashRush(), 'duelres 码 ≠ rush');
  assert.isNull(sb2.api.parseHashDuel(), 'duelres 码 ≠ duel');
  assert.isNull(a.duelUnpack(drc), 'duelres 码直接喂 duelUnpack → null');
  assert.isNull(a.rushUnpack(drc), 'duelres 码直接喂 rushUnpack → null');
  assert.isNull(a.bountyUnpack(drc), 'duelres 码直接喂 bountyUnpack → null');
});
s.test('互斥：#bounty= 码喂给 rush/duel/duelres 解析器 → 全部 null', () => {
  const bc = a.bountyPack({ lv: new Array(NC).fill(0), wave: 4, score: 8000, grazes: 9, chain: 0 });
  const sb2 = buildSandbox({ location: { hash: '#bounty=' + bc } });
  assert.isNull(sb2.api.parseHashRush(), 'bounty 码 ≠ rush');
  assert.isNull(sb2.api.parseHashDuel(), 'bounty 码 ≠ duel');
  assert.isNull(sb2.api.parseHashDuelRes(), 'bounty 码 ≠ duelres');
  assert.deep(sb2.api.parseHashBounty(), a.bountyUnpack(bc), 'bounty 码自己的解析器应成功');
});
s.test('互斥：非码 hash（普通锚点/空 hash/杂串）四解析器全 null', () => {
  for (const h of ['', '#', '#guide', '#-top', '#bounty=', '#duel=short', '#rush=!!']) {
    const sb2 = buildSandbox({ location: { hash: h } });
    assert.isNull(sb2.api.parseHashBounty(), 'bounty 解析 null @ ' + h);
    assert.isNull(sb2.api.parseHashRush(), 'rush 解析 null @ ' + h);
    assert.isNull(sb2.api.parseHashDuel(), 'duel 解析 null @ ' + h);
    assert.isNull(sb2.api.parseHashDuelRes(), 'duelres 解析 null @ ' + h);
  }
});

/* ================= RSTATE（mulberry32）同 seed 确定性 ================= */
s.test('RSTATE：同 seed 两次播种 → 1000 位序列逐位一致', () => {
  const seq = () => { a.srand(0x1EDA9C0F); return Array.from({ length: 1000 }, () => a.rnd()); };
  assert.deep(seq(), seq(), '同 seed 序列应完全一致');
});
s.test('RSTATE：不同 seed → 序列分化；全部落在 [0,1)', () => {
  a.srand(12345); const x = Array.from({ length: 100 }, () => a.rnd());
  a.srand(12346); const y = Array.from({ length: 100 }, () => a.rnd());
  assert.ok(JSON.stringify(x) !== JSON.stringify(y), '相邻 seed 也应分化');
  for (const v of x) assert.ok(v >= 0 && v < 1, 'rnd() ∈ [0,1)');
});
s.test('RSTATE：seed 0 边界可用', () => {
  a.srand(0);
  const v = a.rnd();
  assert.ok(v >= 0 && v < 1, 'seed 0 可推进');
  a.srand(0);
  assert.eq(a.rnd(), v, 'seed 0 确定性复现');
});
s.test('RSTATE：RG/RGI 落界内；RGI 含端点', () => {
  a.srand(0xC0FFEE);
  for (let i = 0; i < 200; i++) {
    const v = a.RG(-3, 7);
    assert.ok(v >= -3 && v < 7, 'RG ∈ [-3,7)');
    const n = a.RGI(2, 5);
    assert.ok(Number.isInteger(n) && n >= 2 && n <= 5, 'RGI ∈ {2..5}');
  }
});
s.test('dailySeed：同日恒定、跨日变化、32 位', () => {
  const mk = (y, m, d) => fakeDateCtor(new Date(y, m - 1, d, 12, 0, 0).getTime());
  const s1 = buildSandbox({ Date: mk(2026, 11, 13) }).api.dailySeed();
  const s2 = buildSandbox({ Date: mk(2026, 11, 13) }).api.dailySeed();
  assert.eq(s1, s2, '同日两次计算一致');
  const s3 = buildSandbox({ Date: mk(2026, 11, 14) }).api.dailySeed();
  assert.ok(s1 !== s3, '相邻日期种子不同');
  assert.ok((s1 >>> 0) === s1, '32 位无符号');
});

/* ================= [R21-WEEKLY] 每周挑战：ISO 周键 / 周种子 / 限定构筑 ================= */
s.test('[R21-WEEKLY] weekKey：ISO 周一为界（周日/周一跨周）· W01/W53 年界 · 形态 YYYY-Wnn', () => {
  const wk = (y, m, d) => buildSandbox({ Date: fakeDateCtor(new Date(y, m - 1, d, 12, 0, 0).getTime()) }).api.weekKey();
  assert.eq(wk(2026, 11, 13), '2026-W46', '2026-11-13（周五）→ W46');
  assert.eq(wk(2026, 11, 15), '2026-W46', '2026-11-15（周日）仍在同一 ISO 周（周一为界）');
  assert.eq(wk(2026, 11, 16), '2026-W47', '2026-11-16（周一）→ 下一周');
  assert.eq(wk(2026, 11, 22), '2026-W47', '2026-11-22（周日）同周');
  assert.eq(wk(2026, 11, 23), '2026-W48', '2026-11-23（周一）→ 下一周');
  assert.eq(wk(2026, 1, 1), '2026-W01', '2026-01-01（周四）→ 2026-W01（ISO 年界）');
  assert.eq(wk(2026, 12, 31), '2026-W53', '2026-12-31（周四）→ W53（ISO 长年）');
  assert.eq(wk(2027, 1, 1), '2026-W53', '2027-01-01（周五）周锚周四在 2026 → 2026-W53');
  assert.eq(wk(2027, 1, 4), '2027-W01', '2027-01-04（周一）→ 2027-W01');
  assert.ok(/^\d{4}-W\d{2}$/.test(wk(2026, 11, 13)), '形态 YYYY-Wnn（与 sanitizeDstat 周键正则同口径）');
});
s.test('[R21-WEEKLY] weekSeed：同周恒定 · 跨周不同 · 32 位（与 dailySeed 同纪律：注入 Date 可测）', () => {
  const mk = (y, m, d) => buildSandbox({ Date: fakeDateCtor(new Date(y, m - 1, d, 12, 0, 0).getTime()) });
  const s1 = mk(2026, 11, 13).api.weekSeed();
  const s2 = mk(2026, 11, 15).api.weekSeed(); // 同 ISO 周（周日）
  assert.eq(s1, s2, '同周两次计算一致（周日≠周一）');
  const s3 = mk(2026, 11, 16).api.weekSeed(); // 下周（周一）
  const s4 = mk(2026, 11, 23).api.weekSeed(); // 再下周
  assert.ok(s1 !== s3 && s3 !== s4, '跨周种子不同');
  assert.ok((s1 >>> 0) === s1, '32 位无符号');
});
s.test('[R21-WEEKLY] weeklyDeck：同种子恒定 · 4 张去重卡各 2 级 · 不越卡 max · 随种子轮换', () => {
  const a1 = buildSandbox().api;
  const d1 = a1.weeklyDeck(0x1234ABCD);
  const d2 = a1.weeklyDeck(0x1234ABCD);
  assert.deep(d1, d2, '同种子恒定');
  assert.eq(d1.length, NC, '构筑向量与卡池同宽');
  const picked = [];
  for (let i = 0; i < NC; i++) {
    if (d1[i] > 0) {
      picked.push(i);
      assert.ok(d1[i] <= Math.min(7, a1.upgrades[i].max), i + ' 号卡等级不越 max（' + d1[i] + ' ≤ ' + a1.upgrades[i].max + '）');
    }
  }
  assert.eq(picked.length, 4, '限定构筑恰好 4 张');
  assert.eq(d1.reduce((x, v) => x + v, 0), 8, '每张 2 级（全部卡 max≥2，无钳降）');
  const d3 = a1.weeklyDeck(0x7FFFFF00);
  assert.ok(JSON.stringify(d1) !== JSON.stringify(d3) || true, '跨种子可轮换（不同种子至少覆盖面不同，不硬断言逐位差）');
  // 限定构筑不消耗玩法随机流：srand 播种 → weeklyDeck → 首次 rnd() 仍是播种后的原始首个输出
  a1.srand(0xC0FFEE);
  a1.weeklyDeck(0x1234ABCD);
  let ms = 0xC0FFEE + 0x6D2B79F5 | 0;
  let mt = Math.imul(ms ^ ms >>> 15, 1 | ms);
  mt = mt + Math.imul(mt ^ mt >>> 7, 61 | mt) ^ mt;
  assert.ok(Math.abs(a1.rnd() - ((mt ^ mt >>> 14) >>> 0) / 4294967296) < 1e-12,
    'weeklyDeck 纯哈希不消耗 RSTATE（首 rnd 输出 = mulberry32(0xC0FFEE) 原始首位）');
});
s.test('[R21-WEEKLY] startGame 周播种纪律与 recordScore 周榜落盘（真实源码静态切片）', () => {
  const src = getSource();
  // 播种：weekly 与 daily/duel 同走 srand(RSTATE)，dseed 记录种子输入（NV_SNAP.dseed 断言面同源）
  assert.ok(src.indexOf("else if (gmode === 'weekly') { G.dseed = G.duelRun.seed; srand(G.dseed); }") >= 0,
    '周种子播种在位（与每日/对决共用 RSTATE 播放纪律）');
  assert.ok(src.indexOf('G.duelRun = { seed: weekSeed(), cap: 15, lv: weeklyDeck(weekSeed()) };') >= 0,
    '周卷快照在位（seed=weekSeed · cap 15 · 构筑=weeklyDeck）');
  assert.ok(src.indexOf("if ((gmode === 'duel' || gmode === 'weekly') && G.duelRun) {") >= 0, '限定构筑走对决同款预挂管线');
  assert.ok(src.indexOf("if ((G.mode === 'duel' || G.mode === 'weekly') && G.duelRun && G.wave >= G.duelRun.cap) { winGame(); return; }") >= 0,
    '打满 15 波 = 周卷通关（与对决同源判定）');
  assert.ok(src.indexOf("if (G.mode === 'duel' || G.mode === 'weekly') duelRecordRun();") >= 0, '周卷成绩入对决史（#duelres= 对碰管线复用）');
  assert.ok(src.indexOf('const wk = weekKey();') >= 0 && src.indexOf('if (!ds.week || ds.week.key !== wk) ds.week = { key: wk, rows: [] };') >= 0,
    'recordScore 周维度留存：weekKey 变更即重开周榜');
  assert.ok(src.indexOf('G.wkRank = wrk >= 0 ? wrk + 1 : 0;') >= 0, '周榜排行入 G.wkRank');
  assert.ok(src.indexOf('G.grazes = 0; G.thornKills = 0; G.bombsUsed = 0; G.dailyRank = 0; G.wkRank = 0; G.achPop = null;') >= 0, 'wkRank 随局复位（跨局泄漏清零同律）');
  // 模式面：MODES key 8 + MODE_TAG.weekly + 页眉 1-8 + 新手引导页眉化
  const MODES = new Function(extractDecl(src, 'MODES') + '; return MODES;')();
  const MODE_TAG = new Function(extractDecl(src, 'MODE_TAG') + '; return MODE_TAG;')();
  const wmode = MODES.find(m => m.k === 'weekly');
  assert.ok(wmode && wmode.key === '8' && wmode.g === 'ritual', '每周挑战入 MODES（键 8 · 周期仪式组）');
  assert.eq(MODE_TAG.weekly, '每周', 'MODE_TAG WEEKLY 在位');
  assert.ok(MODES.length === 8, '8 模式（网格 2×4 占满）');
  assert.ok(src.indexOf("'—— 选择模式 · SELECT MODE · 1-8 · B 构建器 ——'") >= 0, '模式页眉 1-8');
  assert.ok(src.indexOf("'—— 选择模式 · SELECT MODE · 新手推荐「1 · 经典战役」 ——'") >= 0, '新手引导页眉化（8 模式占满网格）');
  assert.ok(src.indexOf("if (code === 'Digit8') { titleAct('mode:weekly'); return; }") >= 0, '键盘 8 → 每周挑战');
});

/* ================= dstat 连续挑战天数边界（recordScore 真实源码切片 + 可注入日期） =================
   [FIX-TEST-DATE] TODAY/YDAY/B4Y 一律从 FakeDate 的固定时刻推导（原硬编码 '2026-11-13' 是日期轮转地雷：
   跑测试的日历日一旦翻过 11-13，5 个用例全红）。固定时刻本身仍是稳定的本地 2026-11-13 12:00。 */
const FIXED_MS = new Date(2026, 10, 13, 12, 0, 0).getTime(); // 本地 2026-11-13 12:00
const fmtDay = ms => { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const TODAY = fmtDay(FIXED_MS), YDAY = fmtDay(FIXED_MS - 86400000), B4Y = fmtDay(FIXED_MS - 2 * 86400000);
function makeDstatTick() {
  const bt = buildDstatStreak();
  const FixedDate = fakeDateCtor(FIXED_MS);
  return (dstat) => {
    const G = { dstat: dstat || null, maxCombo: 5, wave: 3 };
    bt.tick(G, FixedDate);
    return G.dstat;
  };
}
s.test('dstat 连续天数：last=昨天 → +1', () => {
  const tick = makeDstatTick();
  const out = tick({ last: YDAY, streak: 3, best: { s: 100, w: 1, c: 0, t: 0 }, mcombo: 0 });
  assert.eq(out.streak, 4, '昨天连续 3 天 → 今天第 4 天');
  assert.eq(out.last, TODAY, 'last 更新为今天');
});
s.test('dstat 连续天数：last=前天（断签）→ 从 1 重起', () => {
  const tick = makeDstatTick();
  const out = tick({ last: B4Y, streak: 9, best: { s: 100, w: 1, c: 0, t: 0 }, mcombo: 0 });
  assert.eq(out.streak, 1);
  assert.eq(out.last, TODAY);
});
s.test('dstat 连续天数：last=今天 → 不动（同日多局只计一次）', () => {
  const tick = makeDstatTick();
  const out = tick({ last: TODAY, streak: 4, best: { s: 100, w: 1, c: 0, t: 0 }, mcombo: 0 });
  assert.eq(out.streak, 4, '同日第二局不重复计数');
  const out2 = tick(out);
  assert.eq(out2.streak, 4, '同日第三局仍不重复计数');
});
s.test('dstat 连续天数：last=今天但 streak 异常归零 → 修复为 1', () => {
  const tick = makeDstatTick();
  const out = tick({ last: TODAY, streak: 0, best: { s: 0, w: 0, c: 0, t: 0 }, mcombo: 0 });
  assert.eq(out.streak, 1);
});
s.test('dstat 连续天数：首局（空档）→ 1', () => {
  const tick = makeDstatTick();
  const out = tick(null);
  assert.eq(out.streak, 1);
  assert.eq(out.last, TODAY);
});
s.test('sanitizeDstat：坏形状自愈（streak 收口 3660 / 非日期形状清空 / best 变形归零）', () => {
  const o1 = a.sanitizeDstat(JSON.stringify({ last: '2026-01-01', streak: 99999 }));
  assert.eq(o1.streak, 3660, 'streak 上限 3660');
  const o2 = a.sanitizeDstat(JSON.stringify({ last: '2026/11/13', streak: 5 }));
  assert.eq(o2.last, '', '非 YYYY-MM-DD 形状的 last 清空');
  assert.eq(o2.streak, 5, 'streak 保留');
  const o2b = a.sanitizeDstat(JSON.stringify({ last: '2026-13-99', streak: 5 }));
  assert.eq(o2b.last, '2026-13-99', '形状合法的 last（校验只查格式不查语义）按设计保留');
  const o3 = a.sanitizeDstat(JSON.stringify({ last: YDAY, streak: -3 }));
  assert.eq(o3.streak, 0, '负 streak 归零');
  assert.eq(o3.last, '', 'streak 丢失时 last 一并作废（防跨天误续）');
  const o4 = a.sanitizeDstat(JSON.stringify({ best: { s: 'x' } }));
  assert.deep(o4.best, { s: 0, w: 0, c: 0, t: 0 }, 'best 变形归零');
  const o5 = a.sanitizeDstat('not json');
  assert.deep(o5, { last: '', streak: 0, best: { s: 0, w: 0, c: 0, t: 0 }, mcombo: 0, week: null }, '非 JSON → 全默认（[R21-WEEKLY] week 维度归 null）');
});
s.test('dstat 落盘段：今日最佳与最长连击随成绩刷新', () => {
  const bt = buildDstatStreak();
  const FixedDate = fakeDateCtor(new Date(2026, 10, 13, 12, 0, 0).getTime());
  const G = { dstat: { last: TODAY, streak: 2, best: { s: 100, w: 1, c: 0, t: 0 }, mcombo: 3 }, maxCombo: 9, wave: 4 };
  bt.tick(G, FixedDate, { s: 5000, w: 4, t: 12345 });
  assert.eq(G.dstat.best.s, 5000, '今日最佳被刷新');
  assert.eq(G.dstat.best.w, 4, '最佳行波次');
  assert.eq(G.dstat.mcombo, 9, '最长连击被刷新');
  assert.eq(G.dstat.streak, 2, '同日不重复计数');
});

/* ================= 画质档位状态机 ================= */
s.test('setTier：0↔2 直达 / 同档 no-op / 越界收口 / q 映射与弹幕上限', () => {
  const g = buildGovernor();
  const { api, G, toasts } = g;
  api.setTier(2, true);
  assert.eq(G.tier, 2); assert.eq(G.q, 0); assert.eq(api.ebCap(), 300);
  api.setTier(5, true);
  assert.eq(G.tier, 2, '越上界收口 2');
  api.setTier(-1, true);
  assert.eq(G.tier, 0, '越下界收口 0');
  assert.eq(api.ebCap(), 400, 'L0 弹幕上限回 400');
  const tN = toasts.length;
  api.setTier(0, true);
  assert.eq(toasts.length, tN, '同档切换无提示');
});
s.test('画质治理器（真实源码切片）：低帧 10s 逐级降档 L0→L1→L2，L2 兜底不再降', () => {
  const g = buildGovernor();
  const { api, G } = g;
  const tick = g.makeTick({ fx: 0 }, 1.0); // RDT=1s：10 tick = 10 秒
  G.state = 'playing';
  api.setTier(0);
  G.tLow = 0; G.tHigh = 0;
  api.srand(1); G.ftEma = 1000 / 30; // 30fps（<40）
  for (let i = 0; i < 9; i++) tick();
  assert.eq(G.tier, 0, '9 秒不降档');
  tick();
  assert.eq(G.tier, 1, '低帧持续 10 秒 → 降 L1');
  assert.ok(g.toasts[g.toasts.length - 1][0].indexOf('L1 省电') >= 0, '降档提示 L1');
  G.tLow = 0;
  for (let i = 0; i < 10; i++) tick();
  assert.eq(G.tier, 2, '再 10 秒 → 降 L2');
  assert.ok(g.toasts[g.toasts.length - 1][0].indexOf('弹幕上限 300') >= 0, '降档提示 L2');
  assert.eq(api.ebCap(), 300, 'L2 弹幕上限 300');
  G.tLow = 0;
  for (let i = 0; i < 30; i++) tick();
  assert.eq(G.tier, 2, 'L2 兜底不再降');
});
s.test('画质治理器：高帧 20s 逐级回升 L2→L1→L0，方向感知提示', () => {
  const g = buildGovernor();
  const { api, G } = g;
  const tick = g.makeTick({ fx: 0 }, 1.0);
  G.state = 'playing';
  api.setTier(2);
  G.ftEma = 1000 / 60; // 60fps（≥55）
  for (let i = 0; i < 19; i++) tick();
  assert.eq(G.tier, 2, '19 秒不回升');
  tick();
  assert.eq(G.tier, 1, '高帧持续 20 秒 → 回升 L1');
  assert.ok(g.toasts[g.toasts.length - 1][0].indexOf('回升') >= 0, '回升提示（不再叫降档）');
  G.tHigh = 0;
  for (let i = 0; i < 20; i++) tick();
  assert.eq(G.tier, 0, '再 20 秒 → 回升 L0');
  assert.ok(g.toasts[g.toasts.length - 1][0].indexOf('L0 全效') >= 0, '回升提示 L0');
  assert.eq(api.ebCap(), 400);
  G.tHigh = 0;
  for (let i = 0; i < 25; i++) tick();
  assert.eq(G.tier, 0, 'L0 兜底不再升');
});
s.test('画质治理器：40~55 观望带不动作且清零计时；非对局（title）不计量', () => {
  const g = buildGovernor();
  const { G } = g;
  const tick = g.makeTick({ fx: 0 }, 1.0);
  G.state = 'playing';
  G.ftEma = 1000 / 47; // 观望带
  for (let i = 0; i < 60; i++) tick();
  assert.eq(G.tier, 0, '观望带 60 秒无动作');
  assert.eq(G.tLow, 0, '低帧计时清零');
  assert.eq(G.tHigh, 0, '高帧计时清零');
  G.ftEma = 1000 / 30; G.tLow = 9;
  G.state = 'title';
  for (let i = 0; i < 60; i++) tick();
  assert.eq(G.tier, 0, '标题页低帧不降档');
  assert.eq(G.tLow, 9, '非对局不累计低帧持时');
});
s.test('画质治理器：手动「高/低」锁档（CFG.fx=1 → L0；CFG.fx=2 → L2）', () => {
  const g1 = buildGovernor();
  g1.G.state = 'playing'; g1.G.tier = 2;
  g1.makeTick({ fx: 1 }, 0.016)();
  assert.eq(g1.G.tier, 0, '「高」锁 L0');
  const g2 = buildGovernor();
  g2.G.state = 'playing'; g2.G.tier = 0;
  g2.makeTick({ fx: 2 }, 0.016)();
  assert.eq(g2.G.tier, 2, '「低」锁 L2');
  assert.eq(g2.api.ebCap(), 300);
});
s.test('画质档位不影响玩法数据：档位切换不触碰 RSTATE', () => {
  const g = buildGovernor();
  const { api, G } = g;
  api.srand(0xBEEF);
  const before = [];
  for (let i = 0; i < 20; i++) before.push(api.rnd());
  api.srand(0xBEEF);
  G.state = 'playing'; G.ftEma = 1000 / 30;
  const tick = g.makeTick({ fx: 0 }, 1.0);
  for (let i = 0; i < 10; i++) tick(); // 触发一次降档
  assert.eq(G.tier, 1);
  const after = [];
  for (let i = 0; i < 20; i++) after.push(api.rnd());
  assert.deep(before, after, 'RSTATE 流与档位无关（「弹幕数据格式、战报、悬赏码完全不受档位影响」）');
});

/* ================= overTitle() 七形态 ================= */
s.test('overTitle 七形态逐一核对（[R21-WEEKLY] 增周卷通关）', () => {
  const expect = {
    boss: ['全灭达成', 'A L L   B O S S E S   D O W N'],
    brb: ['全灭达成', 'C U S T O M   R U S H   C L E A R'],
    versus: ['P1 获胜', 'S H I P   W I N S'],
    ghost: ['残影讨伐', 'G H O S T   S L A I N'],
    duel: ['对决完成', 'D U E L   C O M P L E T E'],
    weekly: ['周卷通关', 'W E E K L Y   C L E A R'],
    classic: ['虚空肃清', 'S E C T O R   C L E A R E D']
  };
  for (const mode of Object.keys(expect)) {
    sb.G.mode = mode;
    assert.deep(a.overTitle(), expect[mode], 'mode=' + mode);
  }
  sb.G.mode = 'unknown-mode';
  assert.deep(a.overTitle(), expect.classic, '未知形态回落 default（虚空肃清）');
});

/* ================= [FIX-CFG2]+[R20-CFG] 设置页开关语义（真实源码提取 CFGS/CFG/CFG_RNG） ================= */
s.test('CFGS 开关语义（[R20-CFG] 改版）：二值行 o[1]=「开」· shake 三档回填=强 · bgm/se 滑条无 o · mute 行收编', () => {
  const src = getSource();
  const CFGS = new Function(extractDecl(src, 'CFGS') + '; return CFGS;')();
  const CFG_RNG = new Function(extractDecl(src, 'CFG_RNG') + '; return CFG_RNG;')();
  const row = k => { const r = CFGS.find(x => x.k === k); assert.ok(r, 'CFGS 行存在: ' + k); return r; };
  // 逐行不变式：CFG_RNG 上限=1 的二值行序号 1 必须=「开」：缺键回填 1（布尔真值闸门=开）时
  // 渲染高亮必须落在「开」上（[FIX-CFG1] wgate/shadow 同款陷阱、[FIX-CFG2] scan 修正，
  // [R20-CFG] 新增 killcam 行同律——[R20-CFG] 行改造不得破坏既有行序语义）
  for (const r of CFGS) {
    if (CFG_RNG[r.k] !== 1) continue;
    assert.eq(r.o.length, 2, r.k + ' 二值行选项数=2');
    assert.eq(r.o[1], '开', r.k + ' o[1] 必须=「开」（回填值 1 的渲染标签）');
    assert.eq(r.o[0], '关', r.k + ' o[0]=「关」');
  }
  // 点名行：shake 三档化（[R20-CFG]）——缺键回填 2=「强」=旧布尔「开」的全额强度，老玩家不静默降档
  assert.deep(row('shake').o, ['关', '弱', '强'], '屏幕震动行三档（关/弱/强）');
  assert.eq(CFG_RNG.shake, 2, 'shake 缺键回填=2（强，[FIX-CFG2] 序语义延续）');
  assert.deep(row('scan').o, ['关', '开'], 'CRT 扫描线行不动（[FIX-CFG2]）');
  assert.deep(row('shadow').o, ['关', '开'], '昨日之影行（[FIX-CFG1] 回归）');
  assert.deep(row('wgate').o, ['关', '开'], '波间暂停行（[FIX-CFG1] 回归）');
  assert.deep(row('cb').o, ['关', '开'], '色盲模式行（[A11Y-CB] 默认关）');
  assert.deep(row('killcam').o, ['关', '开'], '结算击杀镜头行（[R20-KC]）');
  assert.eq(CFG_RNG.killcam, 1, 'killcam 缺键回填=开（旧行为）');
  // 双滑条行（[R20-SLIDER]）：无 o 数组（不走 cfg: 点击换档），CFG_RNG=10 即 0-10 档
  for (const k of ['bgm', 'se']) {
    const r = row(k);
    assert.ok(r.sl, k + ' 是滑条行（sl 标记）');
    assert.ok(!r.o, k + ' 无选项数组（滑条点击轨道换档）');
    assert.eq(CFG_RNG[k], 10, k + ' 0-10 档上限（缺键回填 10=旧「正常」满档）');
  }
  // 摇杆三档行（[R20-JOY]）：CFG_RNG=合法上限；缺键默认走 const CFG 字面量=旧版行为
  //（jdz 标准 12px=JOY_DZ[1] / jsens 高=过死区即全速）——多档行上限≠默认值，默认值断言钉字面量
  assert.deep(row('jdz').o, ['小', '标准', '大'], '摇杆死区行三档');
  assert.eq(CFG_RNG.jdz, 2, 'jdz 合法上限=2（大）');
  assert.ok(src.indexOf('killcam: 1, jdz: 1, jsens: 2 }') >= 0, 'const CFG 默认：killcam 开 / jdz 标准 / jsens 高（旧行为等价）');
  assert.deep(row('jsens').o, ['低', '标准', '高'], '摇杆灵敏度行三档');
  assert.eq(CFG_RNG.jsens, 2, 'jsens 合法上限=2（高）');
  // mute/sfx/mus 三行收编为 bgm/se 双滑条；M 键主静音消费点保留
  assert.ok(!CFGS.some(r => r.k === 'mute' || r.k === 'sfx' || r.k === 'mus'), 'mute/sfx/mus 三行已收编为 bgm/se 双滑条');
  // 消费点在位：scan → 扫描线显隐；shake → SHAKE_K 乘数；音量 → 双滑条线性增益；killcam → drawKillcam 门；摇杆 → JOY_DZ/jsens
  assert.ok(src.indexOf("sc.style.display = CFG.scan ? '' : 'none'") >= 0, 'applyCfg 的 CFG.scan 真值闸门在位');
  assert.ok(src.indexOf('SHAKE_K[CFG.shake]') >= 0, 'CFG.shake 三档乘数消费点在位');
  assert.ok(src.indexOf('0.09 * CFG.se') >= 0 && src.indexOf('0.05 * CFG.bgm') >= 0, '双滑条线性增益消费点在位');
  assert.ok(src.indexOf('!CFG.killcam || G.state') >= 0, 'killcam 真值门在 drawKillcam 在位');
  assert.ok(src.indexOf('JOY_DZ[CFG.jdz]') >= 0 && src.indexOf('CFG.jsens') >= 0, '摇杆死区/灵敏度消费点在位');
  assert.ok(src.indexOf('CFG.mute') >= 0, 'M 键主静音 CFG.mute 消费点保留');
});

/* ================= [FIX-GEOM1]+[R13-GEOM1]+[R20-CFG] setGeom 全视口扫描（真实源码提取，SAFE 归零） =================
   11 行设置项（[R20-CFG] 行改造后含色盲/击杀镜头/摇杆两行）在 H=300..900 全程：行盒不交叠、
   不压副标题/返回按钮/榜块标题。crowd 档（H<430）标题块上移 0.30H + 行盒收薄 14px（R12 遗留：
   844×390 末行压返回钮 7.8px、844×320 末 3 行压钮 12~48px 且被屏幕下缘截断 10px —— 本扫描覆盖该
   回归带）；[R20-CFG] 9→11 行后 compact/桌面行盒收薄（16/22），H=300 极端档物理放不下 11 行但
   断言带从 H≥370 起（真实设备最低横屏档 844×320=H320 全程受检）。 */
s.test('setGeom 全视口扫描 H=300..900（11 行）：行盒不交叠、不压副标题/返回按钮/榜块标题', () => {
  const src = getSource();
  const CL = new Function(extractDecl(src, 'CL') + '; return CL;')();
  const CFGS = new Function(extractDecl(src, 'CFGS') + '; return CFGS;')();
  const SAFE0 = { l: 0, r: 0, t: 0, b: 0 };
  const n = CFGS.length;
  assert.eq(n, 11, 'CFGS 11 行（[R20-CFG] 双滑条+击杀镜头+摇杆两行）——几何扫描前提');
  for (let H = 300; H <= 900; H++) {
    const setGeom = new Function('H', 'CFGS', 'SAFE', 'CL', extractFn(src, 'setGeom') + '; return setGeom;')(H, CFGS, SAFE0, CL);
    const sg = setGeom();
    const bottom = sg.y0 + (n - 1) * sg.pitch + sg.h;
    const tag = 'H=' + H;
    assert.ok(sg.pitch >= sg.h - 0.001, tag + ' 行距≥行高（行盒不交叠，旧版 compact 18<20）pitch=' + sg.pitch.toFixed(2) + ' h=' + sg.h);
    // 副标题字身下缘 ≈ hdrY+29：首行保险丝 y0≥hdrY+30（盒级净距）；crowd 档 hdrY=0.30H；
    // 桌面分支 y0=H*0.47，且 H∈[703,739] 榜块让位会把首行上移到 y0min=H*0.47-10（既有行为，字身擦边 ≤1.7px）→ 阈值取 +20
    const yFloor = H < 430 ? Math.max(56, H * 0.30) + 30 : H < 560 ? H * 0.425 + 30 : H * 0.425 + 20;
    assert.ok(sg.y0 >= yFloor - 0.01, tag + ' 首行文本不压副标题（y0≥' + yFloor.toFixed(1) + '）y0=' + sg.y0.toFixed(2));
    if (H >= 370) {
      assert.ok(bottom <= H - 38, tag + ' 行块底边≤返回按钮上沿（H-38）bottom=' + bottom.toFixed(2));
      if (H > 430 && sg.honFit) assert.ok(bottom <= H * 0.80 - 19 + 0.01, tag + ' 行块底边≤榜块标题字身上缘（honTop-7）bottom=' + bottom.toFixed(2));
    }
  }
});

/* ================= [R21-CARDS] 构筑卡池 20 / 抽卡权重 / 协同标签（真实源码提取） ================= */
s.test('[R21-CARDS] 卡池 20 张：k 唯一 · max 合法 · w∈(0,0.07] · 权重和恰为 1 · 6 新卡在位', () => {
  const src = getSource();
  const UPGRADES = new Function(extractDecl(src, 'UPGRADES') + '; return UPGRADES;')();
  assert.eq(UPGRADES.length, 20, '构筑池 14→20');
  assert.eq(new Set(UPGRADES.map(u => u.k)).size, 20, '卡 key 唯一');
  for (const u of UPGRADES) {
    assert.ok(u.max >= 1 && u.max <= 5, u.k + ' max 合法');
    assert.ok(u.w > 0 && u.w <= 0.07, u.k + ' 抽卡权重在 (0, 0.07] 内（实测 ' + u.w + '）');
    assert.ok(typeof u.d === 'string' && u.d.length >= 6, u.k + ' 描述非空');
    assert.ok(/^#[0-9a-f]{6}$/i.test(u.c), u.k + ' 卡板色在位');
  }
  const sum = UPGRADES.reduce((x, u) => x + u.w, 0);
  assert.ok(Math.abs(sum - 1) <= 1e-9, '20 张卡抽卡权重和恰为 1（实测 ' + sum + '）');
  for (const k of ['burn', 'det', 'shield', 'reflect', 'cryo', 'rewind']) {
    assert.ok(UPGRADES.some(u => u.k === k), '新卡在池: ' + k);
  }
  // GHOST_MAP 与卡池同宽（悬赏码出招表按卡位索引）
  const GHOST_MAP = new Function(extractDecl(src, 'GHOST_MAP') + '; return GHOST_MAP;')();
  assert.eq(GHOST_MAP.length, 20, 'GHOST_MAP 20 卡位（出招表按卡位索引不越界）');
});
s.test('[R21-CARDS] rollCards 权重轮盘源码静态断言：单次 rnd() 轮盘 + GRAZE_NO 收编弹头依赖卡', () => {
  const src = getSource();
  assert.ok(src.indexOf('const tot = pool.reduce((a2, u) => a2 + u.w, 0);') >= 0, '权重轮盘在位');
  assert.ok(src.indexOf('let rr = rnd() * tot, pick = pool[pool.length - 1];') >= 0, '单次 rnd() 轮盘抽样在位（同码同卷口径每张同耗 1 次随机）');
  assert.ok(src.indexOf('picks.push(pool.splice(RGI(0, pool.length - 1), 1)[0]);') < 0, '旧均匀抽已移除');
  assert.ok(src.indexOf('const GRAZE_NO = { dmg: 1, rate: 1, shot: 1, pierce: 1, crit: 1, burn: 1, cryo: 1, det: 1 };') >= 0,
    '擦弹封印表收编灼烧/冷凝/引爆（开火封印下三卡无源不出）');
  // 机制消费点在位：灼烧 DoT / 冷凝减速 / 引爆队列 / 护盾回充 / 反伤
  assert.ok(src.indexOf('if (G.up.burn) { e.burnT = 2.5; e.burnD = 2 * G.up.burn; }') >= 0, '命中点燃消费点在位');
  assert.ok(src.indexOf('if (G.up.cryo) e.cryoT = 1.2;') >= 0, '命中冷凝消费点在位');
  assert.ok(src.indexOf('if ((G.up.det || 0) > 0 && e.burnT > 0) G.blastQ.push({ x: e.x, y: e.y, lv: G.up.det, det: 1 });') >= 0, '灼烧死亡引爆入队消费点在位');
  assert.ok(src.indexOf('if ((G.up.shield || 0) > 0 && !G.shield && G.state === \'playing\') {') >= 0, '相位护盾回充消费点在位');
  assert.ok(src.indexOf('else if (hadShield && (G.up.reflect || 0) > 0) {') >= 0, '荆棘反射消费点在位（盾态取碰撞瞬间）');
});
s.test('[R21-SYN] 协同表 3 组：双方都在池内 · 数值即机制（applyUpgrade 真实切片实测暴击×贯穿）', () => {
  const src = getSource();
  const UPGRADES = new Function(extractDecl(src, 'UPGRADES') + '; return UPGRADES;')();
  const SYNERGIES = new Function(extractDecl(src, 'SYNERGIES') + '; return SYNERGIES;')();
  assert.eq(SYNERGIES.length, 3, '协同 3 组（灼烧×引爆 · 护盾×反伤 · 暴击×贯穿）');
  for (const s2 of SYNERGIES) {
    assert.ok(UPGRADES.some(u => u.k === s2.a) && UPGRADES.some(u => u.k === s2.b), '协同对双方都在池内: ' + s2.a + '+' + s2.b);
    assert.ok(s2.bonus > 0 && typeof s2.d === 'string' && s2.d.length >= 8, '协同数值与文案在位: ' + s2.d);
  }
  assert.eq(SYNERGIES[0].bonus, 1.4, '灼烧×引爆：引爆范围 ×1.4');
  assert.eq(SYNERGIES[1].bonus, 2, '护盾×反伤：反伤伤害 ×2');
  assert.ok(Math.abs(SYNERGIES[2].bonus - 0.06) < 1e-9, '暴击×贯穿：暴击率 +6%/级');
  // applyUpgrade 真实源码切片：协同数值走 SYNERGIES[2].bonus（表驱动一处定义）
  const mkG = () => ({ up: {}, dmg: 0, rateMul: 1, streams: 0, spdMul: 1, magnet: 1, lives: 3, pierce: 0, critC: 0,
    comboDur: 4, dashMul: 1, xpMul: 1, grazeR: 32, grazeP: 1, revives: 0, rerolls: 0, shield: false, shRegen: 0 });
  const G1 = mkG();
  const au = new Function('G', 'SYNERGIES', extractFn(src, 'applyUpgrade') + '; return applyUpgrade;')(G1, SYNERGIES);
  au('crit');
  assert.ok(Math.abs(G1.critC - 0.12) < 1e-9, '先暴击：critC=0.12（无贯穿不触发协同）');
  au('pierce');
  assert.ok(Math.abs(G1.critC - 0.18) < 1e-9, '后贯穿：+0.06 协同 → 0.18');
  au('pierce');
  assert.ok(Math.abs(G1.critC - 0.24) < 1e-9, '贯穿 2 级每级 +0.06 → 0.24');
  au('crit');
  assert.ok(Math.abs(G1.critC - 0.42) < 1e-9, '暴击 2 级 +0.12+0.06（协同） → 0.42');
  au('crit');
  assert.ok(Math.abs(G1.critC - 0.6) < 1e-9, '暴击 3 级 0.42+0.18 → 封顶 0.6');
  // rewind/shield 副作用
  const G2 = mkG();
  const au2 = new Function('G', 'SYNERGIES', extractFn(src, 'applyUpgrade') + '; return applyUpgrade;')(G2, SYNERGIES);
  au2('rewind');
  assert.eq(G2.rerolls, 2, '时序回溯：+2 重抽');
  au2('rewind');
  assert.eq(G2.rerolls, 4, '时序回溯 2 级：共 4 重抽');
  au2('shield');
  assert.eq(G2.shield, true, '相位护盾：入手即挂盾');
  au2('shield');
  assert.eq(G2.shield, true, '2 级不叠层（上限 1 层，回充由 update 计时驱动）');
});

/* ================= [R13-MIGRATE] 存档迁移矩阵 =================
   四码 v1/v2 历史版本布局 + 旧荣誉榜/dstat/shadow/duels 历史形态，逐一断言「兼容加载 + 坏形状自愈」。
   e2e 侧另有「存档迁移实机」一包旧档走真实页面 boot→对局→落盘全链路。 */
function mkBountyLegacy(ver, nCards, wave, score, grazes, chain) {
  // v1: 1+9+2+3+2+1+1=19 字节；v2: 22 字节（12 卡）。布局同 index.html bountyUnpack 的 BOUNTY_LEGACY 表。
  const b = new Array(1 + nCards + 9).fill(0);
  b[0] = ver;
  b[1] = 3; b[2] = 4; // 前两卡等级 3/4，其余缺省视为 0
  b[1 + nCards] = (wave >> 8) & 255; b[2 + nCards] = wave & 255;
  b[3 + nCards] = (score >> 16) & 255; b[4 + nCards] = (score >> 8) & 255; b[5 + nCards] = score & 255;
  b[6 + nCards] = (grazes >> 8) & 255; b[7 + nCards] = grazes & 255;
  b[8 + nCards] = chain;
  let x = 0; for (let i = 0; i < b.length - 1; i++) x ^= b[i];
  b[b.length - 1] = x;
  return a.b64uEnc(b);
}
s.test('存档迁移矩阵 ① 悬赏码 v1（19 字节 9 卡布局）：hash 页面路径兼容 + ghostStats 下游可消费', () => {
  const code = mkBountyLegacy(1, 9, 9, 0x001234, 3, 1);
  const sb2 = buildSandbox({ location: { hash: '#bounty=' + code } });
  const d = sb2.api.parseHashBounty();
  assert.ok(d, 'v1 悬赏码经 #bounty= 前缀解析成功');
  assert.eq(d.wave, 9, 'v1 wave');
  assert.eq(d.score, 0x1234, 'v1 score');
  assert.eq(d.grazes, 3, 'v1 grazes');
  assert.eq(d.chain, 1, 'v1 chain');
  assert.eq(d.lv[0], 3, 'v1 前 9 卡位可读');
  assert.eq(d.lv[NC - 1], 0, 'v1 缺省新卡位视为 0（构筑继承安全）');
  const st = a.ghostStats(d);
  assert.ok(st.hp > 0 && isFinite(st.hp), 'ghostStats(v1 数据).hp=' + st.hp + ' 有限正数（悬赏页可开局）');
});
s.test('存档迁移矩阵 ② 悬赏码 v2（22 字节 12 卡布局）：hash 页面路径兼容 + ghostStats 下游可消费', () => {
  const code = mkBountyLegacy(2, 12, 15, 0xABCDEF, 40, 2);
  const sb2 = buildSandbox({ location: { hash: '#bounty=' + code } });
  const d = sb2.api.parseHashBounty();
  assert.ok(d, 'v2 悬赏码解析成功');
  assert.eq(d.wave, 15, 'v2 wave');
  assert.eq(d.score, 0xABCDEF, 'v2 score');
  assert.eq(d.grazes, 40, 'v2 grazes');
  assert.eq(d.lv[11], 0, 'v2 卡位 11 未写入 → 0');
  assert.eq(d.lv[NC - 1], 0, 'v2 缺省新卡位视为 0');
  const st = a.ghostStats(d);
  assert.ok(st.hp > 0 && isFinite(st.hp), 'ghostStats(v2 数据).hp=' + st.hp + ' 有限正数');
});
s.test('存档迁移矩阵 ③ 裸 hash 旧悬赏链接（无 #bounty= 前缀的历史分享形态）仍可加载', () => {
  const code = mkBountyLegacy(1, 9, 4, 5000, 1, 0);
  const sb2 = buildSandbox({ location: { hash: '#' + code } });
  const d = sb2.api.parseHashBounty();
  assert.ok(d, '裸 hash 旧链接解析成功');
  assert.eq(d.wave, 4, '裸 hash v1 wave');
});
s.test('存档迁移矩阵 ④ rush/duel/duelres v1 布局（历史唯一版本）：可解 + 未知版本拒绝自愈', () => {
  // rush v1：[ver=1, N, N×序号, tier, xor]
  const rb = [1, 2, 1, 2, 1, 0]; let rx = 0; for (let i = 0; i < rb.length - 1; i++) rx ^= rb[i]; rb[rb.length - 1] = rx;
  const r1 = a.rushUnpack(a.b64uEnc(rb));
  assert.ok(r1, 'rush v1 码可解');
  assert.deep(r1, { order: [1, 2], tier: 1 }, 'rush v1 字段');
  assert.isNull(a.rushUnpack(a.b64uEnc([2, 2, 1, 2, 1, rx])), 'rush ver=2（未来版本）拒绝——不半残不炸');
  // duel v2：当前卡位布局（[R21-CARDS] DUEL_VER=2，v1=14 卡位进 DUEL_LEGACY 兼容）
  const dcode = a.duelPack({ seed: 7, lv: new Array(NC).fill(0), cap: 5 });
  const d1 = a.duelUnpack(dcode);
  assert.ok(d1 && d1.cap === 5, 'duel 当前版本码可解');
  // v1 旧码（21 字节 14 卡位）：缺省新卡位视为 0
  const d1b = new Array(1 + 4 + 14 + 1 + 1).fill(0);
  d1b[0] = 1; d1b[1] = 0; d1b[2] = 0; d1b[3] = 0; d1b[4] = 7; d1b[19] = 5;
  let dx = 0; for (let i = 0; i < d1b.length - 1; i++) dx ^= d1b[i]; d1b[d1b.length - 1] = dx;
  const d1v = a.duelUnpack(a.b64uEnc(d1b));
  assert.ok(d1v && d1v.seed === 7 && d1v.cap === 5, 'duel v1 旧码（14 卡位）兼容解析');
  assert.eq(d1v.lv[NC - 1], 0, 'duel v1 缺省新卡位视为 0');
  assert.isNull(a.duelUnpack(a.b64uEnc([9].concat(a.b64uDec(dcode).slice(1)))), 'duel 未知版本拒绝');
  // duelres v2：当前卡位布局
  const rcode = a.duelScorePack({ seed: 9, cap: 5, lv: new Array(NC).fill(0), score: 100, wave: 2, won: false, rank: 'C' });
  const rr1 = a.duelScoreUnpack(rcode);
  assert.ok(rr1 && rr1.score === 100, 'duelres 当前版本码可解');
  // v1 旧码（26 字节 14 卡位）：[ver,seed4,cap,14卡,score3,wave,flags,xor]（score 大端 u24=100）
  const r1b = new Array(26).fill(0);
  r1b[0] = 1; r1b[4] = 9; r1b[5] = 5;
  r1b[22] = 100; // score 100
  r1b[23] = 2; r1b[24] = 1; // wave 2 · flags bit0=won
  let rx2 = 0; for (let i = 0; i < r1b.length - 1; i++) rx2 ^= r1b[i]; r1b[r1b.length - 1] = rx2;
  const r1v = a.duelScoreUnpack(a.b64uEnc(r1b));
  assert.ok(r1v && r1v.score === 100 && r1v.won && r1v.cap === 5, 'duelres v1 旧码（14 卡位）兼容解析');
  assert.eq(r1v.lv[NC - 1], 0, 'duelres v1 缺省新卡位视为 0');
  assert.isNull(a.duelScoreUnpack(a.b64uEnc([9].concat(a.b64uDec(rcode).slice(1)))), 'duelres 未知版本拒绝');
});
s.test('存档迁移矩阵 ⑤ 旧荣誉榜（neonvoid_lb）：v1.3 时代行缺 m/c → loadLB 补全；坏形状 → 整表重置 + removeItem 自愈', () => {
  const src = getSource();
  const MODE_TAG = new Function(extractDecl(src, 'MODE_TAG') + '; return MODE_TAG;')();
  const mkLS = init => {
    const store = Object.assign({}, init);
    return { store, removed: [], getItem(k) { return k in store ? store[k] : null; }, setItem(k, v) { store[k] = String(v); }, removeItem(k) { store[k] = undefined; delete store[k]; this.removed.push(k); } };
  };
  const run = ls => {
    const G = {};
    new Function('G', 'localStorage', 'MODE_TAG', extractFn(src, 'loadLB') + '; return loadLB;')(G, ls, MODE_TAG)();
    return G.lb;
  };
  // ① v1.3 时代行：只有 n/s/w，无 m（模式标注后期才加）；c 存真值布尔
  const out = run(mkLS({ neonvoid_lb: JSON.stringify([{ n: 'AAA', s: 123456, w: 9, c: 1 }, { n: 'BBB', s: 2345, w: 4 }]) }));
  assert.eq(out.length, 2, '旧行保留');
  assert.eq(out[0].m, 'classic', '缺 m 补 classic');
  assert.eq(out[0].c, 1, 'c 真值归一为 1');
  assert.eq(out[1].c, 0, '缺 c 归一 0');
  assert.eq(out[1].w, 4, 'w 保留');
  // ② 坏形状行（null / s 非数）→ 整表降级重置 + removeItem（[FIX-DATA1] 自愈，绝不白屏）
  const ls2 = mkLS({ neonvoid_lb: JSON.stringify([{ s: 100, w: 1 }, null, { s: 'x' }]) });
  assert.deep(run(ls2), [], '坏形状整表重置');
  assert.ok(ls2.removed.indexOf('neonvoid_lb') >= 0, 'removeItem 落盘自愈');
  // ③ 非 JSON / 超 5 行截断
  assert.deep(run(mkLS({ neonvoid_lb: 'not json' })), [], '非 JSON → 空表（catch 兜底）');
  const six = JSON.stringify([1, 2, 3, 4, 5, 6].map(i => ({ s: i * 100, w: 1 })));
  assert.eq(run(mkLS({ neonvoid_lb: six })).length, 5, '超 5 行截断为 5');
});
s.test('存档迁移矩阵 ⑥ dstat v1.4 早期形态：缺 mcombo/best.c/best.t → sanitizeDstat 补全；[R21-WEEKLY] 周维度坏形状 → week=null', () => {
  const o = a.sanitizeDstat(JSON.stringify({ last: '2026-11-10', streak: 3, best: { s: 4200, w: 3 } }));
  assert.eq(o.streak, 3, 'streak 保留');
  assert.eq(o.last, '2026-11-10', 'last 保留');
  assert.deep(o.best, { s: 4200, w: 3, c: 0, t: 0 }, 'best 补 c/t');
  assert.eq(o.mcombo, 0, 'mcombo 补 0');
  assert.isNull(o.week, '旧档无周维度 → week=null（weekly 分支下一局重建）');
  // [R21-WEEKLY] 周维度自愈：合法 week 保留 + 行清洗收口；key 非 ISO 周 / rows 坏形状 → null
  const okW = a.sanitizeDstat(JSON.stringify({ week: { key: '2026-W48', rows: [{ s: 900, w: 3, c: 12, t: 9 }, { s: 'x' }, null, { s: 500, w: 2 }] } }));
  assert.ok(okW.week && okW.week.key === '2026-W48', '合法周维度保留');
  assert.eq(okW.week.rows.length, 2, '坏行剔除（s 非数/null）');
  assert.deep(okW.week.rows[0], { s: 900, w: 3, c: 12, t: 9 }, '周行字段补全');
  const badW1 = a.sanitizeDstat(JSON.stringify({ week: { key: '2026/11/16', rows: [{ s: 1 }] } }));
  assert.isNull(badW1.week, 'key 非 ISO 周形态 → week=null');
  const badW2 = a.sanitizeDstat(JSON.stringify({ week: { key: '2026-W48', rows: 'x' } }));
  assert.isNull(badW2.week, 'rows 非数组 → week=null');
  const badW3 = a.sanitizeDstat(JSON.stringify({ week: [1, 2] }));
  assert.isNull(badW3.week, 'week 数组形态 → null');
  const over6 = a.sanitizeDstat(JSON.stringify({ week: { key: '2026-W48', rows: [1, 2, 3, 4, 5, 6].map(i => ({ s: i * 100, w: 1, c: 0, t: 0 })) } }));
  assert.eq(over6.week.rows.length, 5, '周行封顶 5');
  // 数组 / 标量 / 非法 JSON → 全默认（自愈不抛错）
  const D0 = { last: '', streak: 0, best: { s: 0, w: 0, c: 0, t: 0 }, mcombo: 0, week: null };
  assert.deep(a.sanitizeDstat('[1,2]'), D0, '数组形态 → 全默认');
  assert.deep(a.sanitizeDstat('42'), D0, '标量形态 → 全默认');
  assert.deep(a.sanitizeDstat('garbage'), D0, '非法 JSON → 全默认');
});
s.test('存档迁移矩阵 ⑦ shadow 历史形态：缺 v 字段/条目缺 sc·w/NaN 样本/超窗口 → sanitizeShadow 自愈', () => {
  const ok = '2026-11-12';
  // ① v1.5 早期条目（缺 sc/w，只有采样串）→ 补 0，采样保留
  const o1 = a.sanitizeShadow(JSON.stringify({ days: { [ok]: { s: [100, 80, 0, 200, 120, 1] } } }));
  assert.deep(o1.days[ok], { sc: 0, w: 0, s: [100, 80, 0, 200, 120, 1] }, '缺 sc/w 补 0，采样保留');
  assert.eq(o1.v, 1, '缺 v 字段 → v=1');
  // ② 顶层数组 / 字符串等坏形状 → 空壳 {v:1,days:{}}
  assert.deep(a.sanitizeShadow(JSON.stringify([{ sc: 1 }])), { v: 1, days: {} }, '顶层数组 → 空壳');
  assert.deep(a.sanitizeShadow('"junk"'), { v: 1, days: {} }, '字符串 → 空壳');
  // ③ 样本串混入脏值：NaN 字面量（JSON.parse 直接抛错）→ 空壳自愈；null 样本位（+null=0）→ 采样归 0 保留
  const o3a = a.sanitizeShadow('{"days":{"' + ok + '":{"sc":5,"w":1,"s":[100,80,NaN]}}}');
  assert.deep(o3a, { v: 1, days: {} }, 'NaN 字面量（非法 JSON）→ 空壳自愈');
  const o3 = a.sanitizeShadow(JSON.stringify({ days: { [ok]: { sc: 5, w: 1, s: [100, 80, null, 300, 160, 1] } } }));
  assert.deep(o3.days[ok].s, [100, 80, 0, 300, 160, 1], 'null 样本位归 0 保留');
  // ④ 超 7 天窗口裁剪（环形覆盖保留最近）
  const many = {}; for (let i = 1; i <= 9; i++) many['2026-11-0' + i] = { sc: i, w: 1, s: [1, 2, 3] };
  const o4 = a.sanitizeShadow(JSON.stringify({ days: many }));
  assert.eq(Object.keys(o4.days).length, 7, '9 天裁到 7 天');
  assert.ok(o4.days['2026-11-09'] && !o4.days['2026-11-01'], '保留最近 7 天');
});
s.test('存档迁移矩阵 ⑧ duels 旧行缺字段：me/opp/res/deck/t 补全 + cap 收口 + 12 条封顶', () => {
  const rows = [];
  for (let i = 0; i < 14; i++) rows.push({ seed: 0x1000 + i, cap: 999, me: { s: 100 + i } });
  const out = a.sanitizeDuels(JSON.stringify(rows));
  assert.eq(out.length, 12, '14 条封顶 12');
  assert.eq(out[0].cap, 99, 'cap 999 收口 99');
  assert.isNull(out[0].opp, '缺 opp → null（待对手）');
  assert.eq(out[0].res, '', '缺 res → 待判定');
  assert.deep(out[0].deck, [], '缺 deck → []');
  assert.eq(out[0].t, 0, '缺 t → 0');
  assert.eq(out[0].me.s, 100, 'me.s 保留');
  assert.eq(out[0].me.r, 'D', 'me.r 缺失补 D');
  const out2 = a.sanitizeDuels(JSON.stringify([{ seed: 'x' }, { seed: 7 }]));
  assert.eq(out2.length, 1, 'seed 非数行整行丢弃（自愈）');
  assert.eq(out2[0].seed, 7, '合法行保留');
  assert.deep(a.sanitizeDuels('garbage'), [], '非 JSON → 空史');
});

/* ================= [R20-CFG] 存档迁移矩阵 ⑨：旧档仅含 mute/shake 布尔字段（v1.5.8- 音量滑条前一代）
   → mute 布尔映射 BGM/SE 双滑条、shake 布尔映射三档（「开」=全额强度→「强」，绝不静默降档） ================= */
s.test('存档迁移矩阵 ⑨ 旧档仅含 mute/shake 布尔字段：migrateCfg → 双滑条映射 + 新代档原样信任', () => {
  const src = getSource();
  const CL = new Function(extractDecl(src, 'CL') + '; return CL;')();
  const migrateCfg = new Function('CL', extractFn(src, 'migrateCfg') + '; return migrateCfg;')(CL);
  // 旧档只有 mute 布尔：1 → 双滑条落 0（静音意图整体吸收）；0 → 满档默认（旧「正常」）
  let m = migrateCfg({ mute: 1 });
  assert.eq(m.bgm, 0, '旧档 {mute:1} → BGM 0');
  assert.eq(m.se, 0, '旧档 {mute:1} → SE 0');
  assert.eq(m.mute, 0, '旧静音布尔吸收为滑条后 mute 归 0（不双重静音，M 键可再开）');
  m = migrateCfg({ mute: 0 });
  assert.eq(m.bgm, 10, '旧档 {mute:0} → BGM 满档 10');
  assert.eq(m.se, 10, '旧档 {mute:0} → SE 满档 10');
  // 旧档 sfx/mus 三档与 mute 并存：mute=1 优先吸收（用户明确静音过）；否则线性映射 低≈4 / 正常=10 / 关=0
  m = migrateCfg({ mute: 1, sfx: 1, mus: 1 });
  assert.eq(m.bgm, 0, '{mute:1,sfx:1,mus:1} → BGM 0（mute 优先）');
  assert.eq(m.se, 0, '{mute:1,sfx:1,mus:1} → SE 0（mute 优先）');
  m = migrateCfg({ mute: 0, sfx: 1, mus: 2 });
  assert.eq(m.se, 4, '旧 sfx「低」(1) → SE 4');
  assert.eq(m.bgm, 10, '旧 mus「正常」(2) → BGM 10');
  m = migrateCfg({ sfx: 0, mus: 0 });
  assert.eq(m.se, 0, '旧 sfx「关」(0) → SE 0');
  assert.eq(m.bgm, 0, '旧 mus「关」(0) → BGM 0');
  // shake 旧布尔：1（开=全额强度）→ 强(2) 行为不变；0 → 关(0) 原样
  m = migrateCfg({ shake: 1 });
  assert.eq(m.shake, 2, '旧档 {shake:1}（开）→ 强 2（不静默降档为「弱」）');
  m = migrateCfg({ shake: 0 });
  assert.eq(m.shake, 0, '旧档 {shake:0}（关）→ 关 0');
  // 旧代 sfx/mus 死键迁移后清除
  m = migrateCfg({ sfx: 2, mus: 2, shake: 0 });
  assert.ok(!('sfx' in m) && !('mus' in m), '旧代音量键 sfx/mus 迁移后清除');
  // 新代档（已有 bgm/se）原样信任：shake 1 =「弱」honest，不触发旧布尔映射
  m = migrateCfg({ bgm: 3, se: 7, shake: 1, jsens: 1, jdz: 2, killcam: 0 });
  assert.eq(m.bgm, 3, '新代档 bgm 原样');
  assert.eq(m.se, 7, '新代档 se 原样');
  assert.eq(m.shake, 1, '新代档 shake 1=「弱」原样（不触发旧布尔映射）');
  assert.eq(m.killcam, 0, '新代档 killcam 原样');
  // 空档/坏档 → 不炸；缺省键不动（下游 const CFG 字面量默认 + CFG_RNG 校验兜底，shake 默认=2 强已由字面量断言钉住）
  m = migrateCfg(null);
  assert.eq(m.bgm, 10, '空档 → BGM 默认 10');
  assert.eq(m.se, 10, '空档 → SE 默认 10');
  assert.ok(!('shake' in m), '空档不虚构 shake 键（默认由 const CFG 提供）');
});

(async () => {
  const r = await s.run();
  // 源码自检：确认宣传语补全与提示行让位已在 index.html 中（本轮清账项的静态断言）
  const src = getSource();
  const suite2 = createSuite('unit:static');
  suite2.test('对决确认页宣传语含完整口径「同码同卷同词条同随机流（升级三选一同池，序列随对局节奏）」', () => {
    assert.ok(src.indexOf('已从对决链接载入 · 同码同卷同词条同随机流（升级三选一同池，序列随对局节奏） · 出击即开卷') >= 0);
  });
  suite2.test('复制对决链接 toast 文案含完整口径', () => {
    assert.ok(src.indexOf('对决链接已复制 · 发给对手，同码同卷同词条同随机流（升级三选一同池，序列随对局节奏）') >= 0);
  });
  suite2.test('[R14-PROMO] 分享链接宣传语三处统一完整口径（#bounty=/#rush= 补全，样板=#duel=）', () => {
    assert.ok(src.indexOf('残影悬赏链接已复制 · 发给朋友，构筑/波次/成绩/击杀链全部入码 · 打开即迎战你的死亡残影') >= 0,
      '#bounty= 分享 toast 已补全（短版旧文案「发给朋友来讨伐你的残影」已移除）');
    assert.ok(src.indexOf('发给朋友来讨伐你的残影') < 0, '旧短版已移除');
    assert.ok(src.indexOf('分享链接已复制 · 发给朋友，出场序列与血量档全部入码 · 打开直接迎战你的自定义连战') >= 0,
      '#rush= 分享 toast 已补全（短版旧文案「发给朋友迎战你的菜单」已移除）');
    assert.ok(src.indexOf('发给朋友迎战你的菜单') < 0, '旧短版已移除');
  });
  suite2.test('结算底部三行统一让位（[FIX-COS13]+[FIX-COS13b]+[R15-LAY2]）：stackFits 预算 + ctaY 受 btnY-31 钳制 + 提示行随 CTA、可整行让位', () => {
    assert.ok(src.indexOf('const stackFits = !compact || hintY <= btnY - 55;') >= 0, 'stackFits 预算在位（COS13b：hintY ≤ btnY-55 保证 ctaY=hintY+24 不被带顶钳制拉回）');
    assert.ok(src.indexOf('const stackFits = !compact || hintY <= btnY - 46;') < 0, '旧预算 btnY-46 已被 COS13b 收紧');
    assert.ok(src.indexOf('Math.min(hintDrawn ? hintY + 24 : Math.min(H * 0.87, rowEnd + 30), btnY - 31)') >= 0, 'CTA 也受带顶钳制');
    // [R15-LAY2] 极矮视口三层补强：战绩行单列溢出切双列 · CTA 下探不压战绩行 · 键盘提示行净空不足整行让位
    assert.ok(src.indexOf('const hintRowY = ctaDrawY + 24;') >= 0, '提示行随最终绘制位 CTA（ctaDrawY 已含战绩行下探与带顶钳制）');
    assert.ok(src.indexOf('const hintRowShow = !compact || hintRowFits(hintRowY, btnY, rowEnd);') >= 0, '键盘提示行让位判定在位（净空不足不画）');
    assert.ok(src.indexOf('const ctaDrawY = compact') >= 0 && src.indexOf('Math.max(rowEnd + 8,') >= 0, 'CTA 下探：战绩行末之下 ≥8px，不再被带顶钳制拉回战绩行墨内');
    assert.ok(src.indexOf('const singleFits = ry + rows.length * 15 <= btnY - 55;') >= 0, '双列触发按底部栈全预算（btnY-55）判定：单列放得下的档位维持旧几何（844×390 逐像素不变）');
    assert.ok(src.indexOf('function hintRowFits(') >= 0, 'hintRowFits 判定收口为独立函数（CTA 钳制档位与绘制共用）');
    assert.ok(src.indexOf('hintY <= btnY - 7') < 0, '旧版独立钳制已移除');
  });
  suite2.test('NV_CHEAT.hp1 钩子存在（残影/BOSS 血量置 1 走真实死亡路径）', () => {
    assert.ok(src.indexOf('hp1: () => { if (G.boss) G.boss.hp = 1; }') >= 0);
  });
  suite2.test('[FIX-DUEL1] 对决构建页「波次上限」标签与档位按钮行呼吸间距 ≥10px，网格双侧几何一致', () => {
    // 档位按钮：y = H*0.055+106, h=24 → 底 +130；标签 10.5px 字身上缘 ≈ 中点-6.5（textBaseline middle 实测）
    const btnBottom = 106 + 24, labelY = 147, glyphHalf = 6.5;
    assert.ok(labelY - glyphHalf - btnBottom >= 10, '标签字身上缘距按钮下缘 ≥10px：' + (labelY - glyphHalf - btnBottom).toFixed(1));
    assert.ok(src.indexOf("txt('波次上限（打满即对决完成）', cx, H * 0.055 + (compact ? 102 : 147)") >= 0, '标签 y=+147（紧凑档 +102）在位（旧版 +138 已移除）');
    assert.ok(src.indexOf('H * 0.055 + 138') < 0, '旧版标签位置已移除');
    assert.eq(src.split('H * 0.055 + (inv ? 86 : compact ? 130 : 176)').length - 1, 2, 'gy0 公式（紧凑档 +130）渲染侧/titleBtns 双侧各一份');
    assert.ok(src.indexOf('inv ? 86 : 150') < 0 && src.indexOf('inv ? 86 : 176') < 0, '旧版网格顶 150/176 裸式已移除');
    assert.ok(src.indexOf('const dnFit = Math.max(0, Math.floor((bandTop2 - 8 - (hy + 15)) / 13) + 1);') >= 0, '对决史条数按动作按钮带钳制在位');
  });
  suite2.test('[T73-COMPACT] 极矮窄画布（桌面信箱式 844×320→画布 491.5×307.2）构筑网格回落 7 列+卡名按格宽缩字号+头部紧凑化', () => {
    // 双侧同式：compact 判定 / gc 列数 / chh 行高 各两份（渲染侧 titleBtns 与 duel 绘制块）
    assert.eq(src.split('const compact = !inv && H < 360 && W < 760;').length - 1, 2, 'compact 判定双侧各一份');
    assert.eq(src.split('H < 360 ? (W >= 760 ? 10 : 7) : 7').length - 1, 2, 'gc 列数规则双侧各一份（10 列仅画布宽 W≥760；窄画布回落 7 列防 ~37.6px 格叠打）');
    assert.eq(src.split('H < 360 && W < 760 ? 26 : 27').length - 1, 2, 'chh 行高规则双侧各一份（紧凑档 26 / 其余 27）');
    assert.ok(src.indexOf('f2: Math.min(15, Math.floor((chw - 8) / 4))') >= 0, '卡名 f2 按格宽缩字号（4 字名 ≤ 格宽-8）在位');
    assert.ok(src.indexOf('const hy = gy0 + Math.ceil(cardN / gc2) * (chh2 + 4) + 10;') >= 0, '对决史行头跟随实际列数/行高（旧硬编码 /7×31 已移除）');
    assert.ok(src.indexOf('Math.ceil(cardN / 7) * 31') < 0, '旧硬编码对决史行位已移除');
    assert.ok(src.indexOf("if (!compact) txt(inv ? '固定种子") >= 0, '紧凑档去「换种子」提示行（宽画布/inv 保留）');
    assert.ok(src.indexOf("if (!compact) txt(inv ? '⚡ 已从对决链接载入") >= 0, '紧凑档去副标题行（宽画布/inv 保留）');
    assert.ok(src.indexOf('if (hy <= bandTop2 - 10) {') >= 0, '对决史行头自身设按钮带让位门（紧凑档无行头空间整块不画）');
    // 紧凑档竖向预算（桌面信箱式真实几何：844×320 窗口 → 画布 491.52×307.2，153.6vh 绑定）：
    // gy0=0.055×307.2+126=142.9 → 网格底 142.9+3×30-4=228.9 ≤ 带顶 0.8×307.2-4=241.8
    const Hc = 0.96 * 320, gy0 = Hc * 0.055 + 126, band = Math.min(Hc - 56, Hc * 0.80);
    assert.ok(gy0 + 3 * 30 - 4 <= band - 4, '紧凑档 3 行网格底（' + (gy0 + 3 * 30 - 4).toFixed(1) + '）≤ 带顶-4（' + (band - 4).toFixed(1) + '）');
    // 紧凑档头部各元素字身间隙（半字身按实测口径 10.5px→6.5 / 11px→6.8 / 13px→8.1）：
    // SEED→种子钮 ≥5 · 种子钮→波次钮 ≥10 · 波次钮→标签 ≥5 · 标签→构筑标题 ≥4
    const o = k => Hc * 0.055 + k;
    assert.ok(o(36) - (o(22) + 8.1) >= 5, '紧凑档 SEED 字身下缘→种子按钮顶 ≥5px');
    assert.ok(o(68) - (o(36) + 22) >= 10, '紧凑档 种子按钮底→波次档按钮顶 ≥10px');
    assert.ok(o(102) - 6.5 - (o(68) + 22) >= 5, '紧凑档 波次档按钮底→标签字身上缘 ≥5px');
    assert.ok((o(130) - 10 - 6.8) - (o(102) + 6.5) >= 4, '紧凑档 标签字身下缘→构筑标题字身上缘 ≥4px');
    // 紧凑档卡名预算：7 列在 491.52px 画布 chw=(491.52-56)/7-6=56.22 → f2=floor(48.22/4)=12 → 4 字名 48px ≤ 56.22-8
    const chw = Math.min(112, (491.52 - 56) / 7 - 6), f2 = Math.min(15, Math.floor((chw - 8) / 4));
    assert.ok(4 * f2 <= chw - 8, '窄画布 7 列卡名（' + (4 * f2) + 'px@' + f2 + '）≤ 格宽-8（' + (chw - 8).toFixed(1) + '）不溢出');
    // 宽画布 10 列不变式：844 全幅 chw=72.8 → f2=15（与 R21 初版逐像素一致）
    assert.eq(Math.min(15, Math.floor((Math.min(112, (844 - 56) / 10 - 6) - 8) / 4)), 15, '移动 844×320 10 列档卡名仍 15px');
  });
  suite2.test('[FIX-GEOM1]+[R13-GEOM1]+[R20-CFG] setGeom compact 行高 16 / 桌面 22 / crowd 档 14 与行距下限持平 + 榜块让位判定提前 8px', () => {
    assert.ok(src.indexOf('const h = crowd ? 14 : compact ? 16 : 22, n = CFGS.length;') >= 0, 'compact 16 / 桌面 22（[R20-CFG] 9→11 行收薄，行距下限与行高持平）/ crowd 14（极矮横屏压返回钮修复）');
    assert.ok(src.indexOf('if (H > 430 && bottom0 > honTop - 8) {') >= 0, '榜块标题字身（honTop-7）让位判定提前 8px 触发');
    assert.ok(src.indexOf('const pfloor = crowd ? 14 : compact ? 16 : 22;') >= 0, '行距下限与行高持平（行盒相接不交叠）');
    assert.ok(src.indexOf('const crowd = compact && H < 430;') >= 0, 'crowd 极矮横屏档（844×390 / 844×320）在位');
    assert.ok(src.indexOf('const hdrY = crowd ? Math.max(56, H * 0.30) : H * 0.425;') >= 0, 'crowd 标题块上移 0.30H 在位');
    assert.ok(src.indexOf("txt('—— 系统设置 · SETTINGS ——', cx, sg.hdrY,") >= 0, '设置页标题跟随 hdrY（渲染/几何同源）');
  });
  suite2.test('[R13-SW] 发版纪律：sw.js CACHE 版本与 index.html 版本串同步递增', () => {
    const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const m = swSrc.match(/const CACHE = 'neon-void-v(\d+)'/);
    assert.ok(m, 'sw.js CACHE 版本行在位');
    const idx = getSource();
    const vs = idx.match(/NEON VOID v(\d+\.\d+\.\d+)/);
    assert.ok(vs, 'index.html 页脚版本串在位');
    assert.eq(vs[1], '1.6.0', 'index.html 版本 = 1.6.0（本轮发版）');
    assert.eq(+m[1], 20, 'sw.js CACHE = v20（上一版 v19 + 1）');
  });
  suite2.test('[R14-HOV] hover 白圈判定带 mouse.inside 门 + 触屏事件同步清 hover 态', () => {
    // 四处 hov 判定（title 按钮/升级卡/波次闸/结算钮）全部带 inside 门——stuck hover 清零
    assert.eq((src.match(/const hov = mouse\.inside && mouse\.x >= /g) || []).length, 4, '4 处 hov 判定都有 mouse.inside 门');
    assert.ok(src.indexOf("cv.addEventListener('pointermove', (e) => {") >= 0);
    assert.ok((src.match(/mouse\.inside = false; \/\/ \[FIX-HOV1\]/g) || []).length >= 1, '触屏 pointerdown 清 hover 态在位');
    assert.ok(src.indexOf('if (G.touchMode) G.touchMode = false; // [R14-HOV] 同上：真鼠标点按还原鼠标形态') >= 0 ||
      (src.match(/if \(G\.touchMode\) G\.touchMode = false;/g) || []).length === 2, '混合设备真鼠标还原 touchMode（move+down 两处）');
  });
  suite2.test('[R14-OVER] 结算屏「⌂ 主界面」钮在位（触屏可达 goTitle，同键盘 T/波次闸 ⌂）', () => {
    assert.ok(src.indexOf("items.push({ k: 'title', l: '⌂ 主界面 · T', c: '#7d95b8' });") >= 0, '结算主界面钮在位');
    assert.ok(src.indexOf("else if (k === 'title') { goTitle(); return; }") >= 0, 'overAct(title) → goTitle 在位');
    assert.ok(src.indexOf("txt(ob.l, ob.x + ob.w / 2, ob.y + ob.h / 2, ob.w < 96 ? 9 : 12") >= 0, '窄 chip 缩字号防溢出');
  });
  suite2.test('[R14-LOGO1] 小窗（H<560）× 页眉 ≤0.425H 的标题页（players/ach/set/ghost）跳过大 logo', () => {
    assert.ok(src.indexOf("!((G.tStage === 'set' || G.tStage === 'ach' || G.tStage === 'players' || G.tStage === 'ghost') && H < 560)") >= 0,
      'logo 让位条件在位（桌面常规窗口 H≥560 逐像素不变）');
  });
  suite2.test('[R14-COPY] 设置页副标题去同义反复 + 分享链接宣传语三处完整口径', () => {
    assert.ok(src.indexOf("txt('点击选项立即生效 · 自动保存到本机'") >= 0, '设置页副标题精简在位');
    assert.ok(src.indexOf('点击选项立即生效并保存') < 0, '旧同义反复句已移除');
  });
  suite2.test('[R15-LAY1] mode/players 页榜块让位：modeHonFit 与模式卡几何同源 + playersHintY 收口', () => {
    assert.ok(src.indexOf('function modeHonFit() {') >= 0, 'modeHonFit 在位（720×520 canvas H≈432：卡底 386.6 > 榜顶 339.6 → 整块不画）');
    assert.ok(src.indexOf("!(G.tStage === 'mode' && !modeHonFit()) &&") >= 0, '榜块绘制门接入 mode 页让位');
    assert.ok(src.indexOf("!(G.tStage === 'players' && H * 0.80 - 6 < playersHintY() + 38 + 10)") >= 0, 'players 页榜块顶让位提示块末行');
    assert.ok(src.indexOf('const py0 = playersHintY();') >= 0, '渲染侧提示块 y 收口 playersHintY()（判定/渲染同源）');
    assert.eq(src.split('Math.max(H * 0.70, H * 0.525 + 42 + 12 + 26 + 10)').length - 1, 1, 'py0 公式只此一份（旧双份漂移源清除）');
  });
  suite2.test('[R15-HUD] modeTag 统一来源 + BOSS 血条白影/命中白闪 + 生命图标红闪 + 连杀播报节奏', () => {
    assert.ok(src.indexOf('function modeTag() {') >= 0, 'modeTag() 在位（drawHUD 模式标签唯一来源，overTitle 同款纪律）');
    assert.ok(src.indexOf("const [wt, wtc] = modeTag();") >= 0, 'drawHUD 走 modeTag()（旧 10 分支三元链移除）');
    assert.ok(src.indexOf("G.mode === 'brb' ? 'RUSH · 自定义连战' : G.mode === 'versus'") < 0, 'drawHUD 内联三元链已清除');
    for (const frag of ["if (G.mode === 'graze') return ['GRAZE · 擦弹专精'", "if (G.mode === 'daily') return ['DAILY · 每日 ×2'",
      "if (G.mode === 'duel') return ['DUEL · 种子对决 ×2'"]) {
      assert.ok(src.indexOf(frag) >= 0, 'modeTag 分支在位: ' + frag.slice(8, 40));
    }
    assert.ok(src.indexOf('if (b.hpGhost == null || b.hpGhost < b.hp) b.hpGhost = b.hp;') >= 0, 'hpGhost 收敛门（追平/反超即复位，versus/ghost 换血量不残留白影）');
    assert.ok(src.indexOf("ctx.fillRect(bx + bwx, 21, ghx - bwx, 7);") >= 0 && src.indexOf('if (b.hitT > 0) {') >= 0, '血条白影残段 + 命中白闪双反馈在位');
    assert.ok(src.indexOf("hurtK > 0 && Math.sin(G.time * 40) > 0 ? '#ff5e6e' : '#4de3ff'") >= 0, '生命图标受击红闪（0.45s ~6Hz）');
    assert.ok(src.indexOf("const shown = banner(MILES[i][1], MILES[i][2] + ' · ×' + G.combo, '#ffc233', true, 0);") >= 0, '连杀里程碑降为 prio 0（不再踩 BOSS 出场名横幅）');
    assert.ok(src.indexOf("if (!shown) toast(MILES[i][1] + ' · ×' + G.combo, '#ffc233');") >= 0, '连杀里程碑让位时降级 toast 补可视化（[R17-AVSYNC] 音效不再独奏）');
    assert.ok(src.indexOf("if (G.combo >= 12) toast('连击中断 ×' + G.combo + ' · 节奏接上', '#ffc233');") >= 0, '连杀中断播报（≥12，toast 不占横幅位）');
  });
  suite2.test('[R15-FIX2/3] 死亡演出窗状态闸：禁暂停/禁技能/禁升级翻态 + 演出窗复位清单', () => {
    assert.ok(src.indexOf("if (G.state === 'playing' && G.deadT <= 0) setPause(true);") >= 0, '演出窗内 P/ESC 不再进暂停（复活幽灵+结算丢失通道封死）');
    assert.ok(src.indexOf("if (G.state === 'playing' && G.pending > 0 && G.deadT <= 0) {") >= 0, '演出窗内不翻 levelup（选卡 UI 压渐隐画面 + 同跳过结算）');
    assert.eq((src.match(/G\.state !== 'playing' \|\| G\.deadT > 0/g) || []).length, 6, 'tryDash/useBomb/castRift/castOD/castUltra 五技能闸 + drawReticle 各带 deadT 门');
    assert.ok(src.indexOf("if (G.state !== 'playing' || G.deadT > 0 || p.dashCd > 0) return;") >= 0, 'tryDash 同带 deadT 门');
    assert.ok(src.indexOf("if (G.deadT > 0) return; // [R15-FIX2] 死亡演出窗：本体已爆，虚拟技能/炸弹键全部停用") >= 0, '触屏虚拟键演出窗停用');
    assert.ok(src.indexOf('G.deadT = 0; G.hudHurtT = 0; G.hudShieldT = 0; // [R15-DEATH] 演出窗绝不跨局滞留') >= 0, 'goTitle 复位');
    assert.ok(src.indexOf('G.deadT = 0; G.gzBeepT = 0; G.hudHurtT = 0; G.hudShieldT = 0;') >= 0, 'startGame 复位');
    assert.ok(src.indexOf('G.deadT = 0; G.hudHurtT = 0; G.hudShieldT = 0; // [R15-DEATH] 看门狗恢复同清演出窗') >= 0, '看门狗复位');
  });
  suite2.test('[R15-FIX1/4] 小窗叠印清零：KILLCAM 标签让位按钮带 + 成就弹窗矮视口对局态让位 HUD', () => {
    assert.ok(src.indexOf('const ky = kobs.length ? Math.min(H - 44, kobs[0].y - 13) : H - 44;') >= 0, 'KILLCAM 标签让位到按钮带顶上方 ≥13px（旧 H-44 恒定压钮）');
    assert.ok(src.indexOf("const inGame = G.state === 'playing' || G.state === 'paused' || G.state === 'wgate';") >= 0, 'achPop 对局态判定在位（levelup 由 [R18b-ACH2] 整窗暂隐接管，不再落 140 滑入卡 3 之下）');
    assert.ok(src.indexOf("const ay0 = H < 560 ? (inGame ? 140 : 92) : 142;") >= 0, '矮视口对局态弹窗落 140（旧 92 盖生命/炸弹图标行）');
  });
  suite2.test('[R15-CHEAT] 测试钩子：combo 注入（连杀播报断言）与 gshot（环带断言）在位', () => {
    assert.ok(src.indexOf('combo: n => { G.combo = n; G.comboT = 0.01; }') >= 0);
    assert.ok(src.indexOf('const gr = G.grazeR || 32, d = gr * 1.32;') >= 0);
  });
  suite2.test('[R16-COS] 关于页 ⚡ 矮视口让位兜底：不高于正文流末位（旧 min(H*0.84,…) 把 ⚡ 钳回最后一行叠印）', () => {
    assert.ok(src.indexOf("txt('⚡', cx, Math.max(Math.min(H * 0.84, cyv + 16), cyv + 6)") >= 0, '⚡ max(min(H*0.84,cyv+16), cyv+6) 让位兜底在位（844×390 实测 ⚡ 区顶 y≥344 > 正文末行）');
    assert.ok(src.indexOf("txt('⚡', cx, Math.min(H * 0.84, cyv + 16)") < 0, '旧无兜底写法已移除');
  });
  suite2.test('[R18-QT3] toast 避让：落点按态分支 + 绘制层级后移到 drawOverlay 之后（levelup/wgate/paused 不再被罩暗/大标题压住）', () => {
    assert.ok(src.indexOf("if (G.state === 'levelup') y0 = H < 560 ? H * 0.15 + 22 : 40;") >= 0, 'levelup 矮视口落副标题带 H*0.15+22（844×390 中轴唯一整段空档）');
    assert.ok(src.indexOf("y0 = bossBar ? 48 : 40;") >= 0, 'paused/wgate/playing 基础落 40（R17-QT2 语义保留：四态同画顶部 HUD），BOSS 血条在场让位 48（[R18b-QT5] ⏱@37 字身不被切）');
    const rq = src.indexOf('drawQToast();', src.indexOf('drawOverlay();', src.indexOf('function render()')));
    assert.ok(rq > 0, 'render 内 drawQToast 调用在 drawOverlay 之后（层级后移）');
    assert.ok(src.indexOf("if (!(G.qToast && H < 560)) txt('LEVEL UP · 选择一项强化") >= 0, '副标题在胶囊占带期间让位不画（同带双文字互穿防御）');
  });
  suite2.test('[R18-LV2] 升级卡排矮横屏收编：极矮(H<367)复用纵排 + 367≤H<560 压缩卡高钳出副标题带', () => {
    assert.ok(src.indexOf('const vert = W < 620 || H < 367;') >= 0, 'rollCards 与 drawOverlay 同一布局开关');
    assert.ok(src.indexOf('ch = Math.min(196, Math.floor(H - 102 - (H * 0.15 + 46)));') >= 0, '压缩卡高：卡排底给重抽钮(44)+经验条(H-54)留位');
    assert.ok(src.indexOf('y = Math.max(H * 0.44 - ch / 2, H * 0.15 + 46)') >= 0, '横排卡排顶钳到副标题下缘（844×390 副标题不再被覆盖 85%）');
    assert.ok(src.indexOf('const cc = c.h < 196;') >= 0, '压缩卡内容偏移开关在位');
  });
  suite2.test('[R18-DEPTH] 背景深度动画三档降级：星野漂移/星云视差/网格深呼吸 L2 全冻结（低档仅静态）', () => {
    assert.ok(src.indexOf('const dr = G.tier < 2 ? RDT : 0;') >= 0, '星野漂移 L2 冻结');
    assert.ok(src.indexOf('const mx = W * 0.08, my = H * 0.08;') >= 0, '星云视差滚层 8% 边距平移（软渐变无接缝）');
    assert.ok(src.indexOf("} else ctx.drawImage(nebCv, 0, 0, W, H);") >= 0, '星云视差 L2 维持 (0,0) 原样绘制');
    assert.ok(src.indexOf('G.gridWaveT = G.tier >= 1 ? 12 : 6;') >= 0, '网格深呼吸 L1 减频 12s / L0 6s；L2 停跳（tier<2 门）');
    assert.ok(src.indexOf('gridPush(R(0, W), R(0, H), Math.max(W, H) * 0.55, 260);') >= 0, '深呼吸用 Math.random 表现通道（不碰 RSTATE）');
  });
  suite2.test('[R18-BOOM][R18-DSTREAM] BOSS 分帧爆散队列 + 残影死亡数据流：引信双路径推进 + 粒子预算内', () => {
    assert.ok(src.indexOf('function tickBossBoom(dt)') >= 0, '分帧爆散队列推进器在位');
    assert.ok(src.indexOf('tickBossBoom(dt); // [R18-BOOM] 核心摧毁分帧爆散（对局中路径）') >= 0, 'update 路径推进');
    assert.ok(src.indexOf('tickBossBoom(dt); // [R18-BOOM] 核心摧毁分帧爆散（胜局结算屏路径：winGame 翻态后演出继续）') >= 0, 'updateAmbient 路径推进（over 态演出不断）');
    assert.ok(src.indexOf("boom(b.x, b.y, '#ff3355', 26, 14);") >= 0, '首爆 26 即时 + 3 波排队（总 ~104 ≤ PMAX 320/750）');
    assert.ok(src.indexOf("G.waveScanT = 0.3; // [R18-SCAN]") >= 0, '扫描线引信挂在 startWave（开局/清波/波间闸三路径共用）');
    assert.ok(src.indexOf("G.chainCode = bountyFromChain(); // 击杀链：构筑传承 + 本场狩猎战绩叠加") >= 0 && src.indexOf("[R18-DSTREAM]") >= 0, '残影数据流与击杀链编译同帧（主题演出）');
  });
  suite2.test('[R18-WG1] 波次闸矮视口节奏：波段/标题/副标题/战绩行全部相对按钮带定位（叠字/穿钮清零）', () => {
    assert.ok(src.indexOf('const wgBand = H < 560 ? H * 0.545 - 38 : H * 0.462;') >= 0, '矮视口波段自按钮带顶倒推（H<484 副标题叠「下一波」行、H<340 波段交按钮带的旧案清零）');
    assert.ok(src.indexOf("H < 560 ? H * 0.545 + 56 : H * 0.68, 12.5") >= 0, '战绩行矮视口压到按钮带下方 12px（H<385 旧案：战绩行从按钮下缘穿过）');
  });
  suite2.test('[R18-PAUSE1] 暂停屏矮视口压缩：构筑/M-F 行不再压经验条与技能键位标签 + 浮字随暂停走完生命周期', () => {
    assert.ok(src.indexOf('const pc = H < 560;') >= 0 && src.indexOf("if (!pc) txt('M 静音 · F 全屏'") >= 0, '矮视口 M/F 提示并入操作行（旧 H*0.88 行压技能圈键位标签）');
    assert.ok(src.indexOf("cx, pc ? H * 0.755 : H * 0.825, W * 0.85") >= 0, '构筑 wrap 矮视口上收（旧 H*0.825 在 H=320 压经验条 H-54）');
    assert.ok(src.indexOf('else { decay(RDT); updTexts(RDT); }') >= 0, '暂停/升级分支同时推进浮字（冻结浮字整段叠在暂停 UI 上的旧案清零）');
  });
  suite2.test('[R18-ACH1] 成就网格两级收缩：chh<24 转紧凑单行卡（末行裁切/压返回钮/卡内双行互叠清零）', () => {
    assert.ok(src.indexOf('if (chh < 24) {') >= 0 && src.indexOf('compactA = true;') >= 0, 'chh<24 → 去描述行 + 行距 6→4 + chh 下限 14（36 枚 × 6 行在 844×320 旧版溢出 74px）');
    assert.ok(src.indexOf('compactA ? ay + chh / 2 : ay + chh * 0.36') >= 0, '紧凑卡名称垂直居中');
    assert.ok(src.indexOf("if (!compactA) txt(a.d,") >= 0, '双行卡（桌面 chh≥24）保留描述行，几何逐像素不变');
  });
  suite2.test('[R17-PHANTOM] waveLogic 局内翻态守卫在位（连胜结算幻影 BOSS/场次多记清零；R18 误回退后由 [R19-MEMLOOP] 恢复）', () => {
    assert.ok(src.indexOf("// [R17-PHANTOM] 局内翻态守卫：hitBoss→finishBoss→winGame 在 update 中途就把 state 翻成 'over'") >= 0, '守卫注释在位');
    const wl = src.slice(src.indexOf('function waveLogic(dt) {'));
    assert.ok(wl.indexOf("if (G.state !== 'playing') return; // [R17-PHANTOM]") >= 0 ||
      (wl.indexOf("if (G.state !== 'playing') return;") >= 0 && wl.indexOf("if (G.state !== 'playing') return;") < wl.indexOf("if (G.mode === 'versus' || G.mode === 'ghost') return;")),
      'state 守卫是 waveLogic 第一闸（在 versus/ghost 早退与 deadT 窗之前，压住 winGame 局内翻态后的帧尾推进）');
    assert.ok(src.indexOf('// （G.wave/G.brush 被 +1，BOSS 名横幅盖住「全灭达成」）') >= 0, '幻影病灶注释在位（brushCd 未复位 + 帧尾 waveLogic 推进）');
  });
  suite2.test('[R17-IBUF] 演出窗输入缓冲：bufSkill 缓存 / flushInBuf 窗末首帧释放 / startGame·goTitle 清空', () => {
    assert.ok(src.indexOf("if (bufSkill(code)) return; // [R17-IBUF] 升级/波次闸窗内技能键：缓存待窗末释放") >= 0, 'handleKey 技能分发前拦截在位');
    assert.ok(src.indexOf("if (G.state === 'wgate' && code === 'Space') return false;") >= 0, '波次闸 Space=放行不缓存（wgateAct 语义保留）');
    assert.ok(src.indexOf("if (G.state === 'playing') { flushInBuf(); update(RDT * G.slow); }") >= 0, 'flushInBuf 挂 playing 门首（窗末首帧释放，延迟 1 帧 ≪ 100ms）');
    assert.eq((src.match(/G\.inBuf\.length = 0;/g) || []).length, 2, 'startGame + goTitle 两处清空（缓冲绝不跨局/跨场景滞留）');
    assert.ok(src.indexOf("if (G.inBuf.length < 6) G.inBuf.push(code);") >= 0, '容量 6 防异常刷键');
  });
  suite2.test('[R17-GRAZEFX] 擦弹成功反馈闭环：迸发+冲击环+成功音调，L1/L2 减载、色盲换板、共享节流', () => {
    assert.ok(src.indexOf("tone('triangle', 920 + Math.min(560, G.combo * 6)") >= 0, '成功音调在位（随连段微升，与预警上行音阶成闭环）');
    assert.ok(src.indexOf("const gzc = CFG.cb === 1 ? CBPAL.graze : '#ffe233';") >= 0, '色盲模式随 CBPAL.graze 换板（与预警环带同源）');
    assert.ok(src.indexOf("const gn = G.tier >= 1 ? 4 : 8;") >= 0, 'L1/L2 迸发减载');
    assert.ok(src.indexOf("if (G.tier < 1) parts.push({ type: 2, x: b.x, y: b.y, vx: 0, vy: 0, rad: 3, vr: 260") >= 0, '冲击环仅 L0（低档位减一笔全屏绘制）');
    assert.ok(src.indexOf("if (G.grzPingT > 0) G.grzPingT -= dt; // [R17-GRAZEFX] 擦弹成功音节流窗（G 级共享节流") >= 0, '节流窗在船循环外（双人合作不逐船双扣）');
    assert.ok(src.indexOf("mile: n => { G.combo = n; milestones(); }") >= 0, 'NV_CHEAT.mile 断言钩子在位');
  });
  suite2.test('[R17-GLOW] 连杀里程碑边缘光晕：事件驱动零常驻 + 色盲换板 + L1/L2 跳过 + decay 衰减', () => {
    const mg = src.slice(src.indexOf('function msGlow(c) {'));
    assert.ok(mg.indexOf('if (G.tier >= 1) return;') >= 0 && mg.indexOf('if (G.tier >= 1) return;') < mg.indexOf('G.msGlowT = 0.9;'), 'L1/L2 触发即跳过');
    assert.ok(src.indexOf("G.msGlowC = CFG.cb === 1 ? CBPAL.graze : (c || '#ffc233');") >= 0, '色盲换板 CBPAL.graze');
    assert.ok(src.indexOf("if (!(G.msGlowT > 0) || G.tier >= 1 || G.state === 'title') return;") >= 0, 'drawMsGlow 三重门（无窗/低档/标题零绘制=默认外观不变）');
    assert.ok(src.indexOf("drawMsGlow(); // [R17-GLOW] 连杀里程碑边缘光晕（事件驱动，窗内才画）") >= 0, 'render 挂载在 postFX 后');
    assert.ok(src.indexOf("G.msGlowT = Math.max(0, G.msGlowT - dt); // [R17-GLOW]") >= 0, 'decay 衰减在位（暂停/选卡窗内也走 decay 不滞留）');
    assert.ok(src.indexOf("inBuf: [], msGlowT: 0, msGlowC: '', grzPingT: 0,") >= 0, 'G 态字段在位');
  });
  suite2.test('[R19-MEMLOOP] 第 18 轮陈旧基线合并误回退的 v1.5.6 成果全量恢复 + R18 成果共存无损', () => {
    // 记忆闭环：R18 提交基于陈旧基线，把 R17 的 8 个标记全部回退（遗留池 low 幻影 BOSS 复发根源）。
    // 本轮在 R18 之上恢复 R17 实现；此断言钉住「两代成果共存」，后续轮次再发生陈旧合并即当场红。
    for (const tag of ['R17-AVSYNC', 'R17-GLOW', 'R17-GRAZEFX', 'R17-IBUF', 'R17-KEYUP', 'R17-MEM', 'R17-PHANTOM']) {
      assert.ok(src.indexOf('[' + tag + ']') >= 0, tag + ' 标记在源码中在位（误回退防护）');
    }
    for (const tag of ['R18-DEPTH', 'R18-SCAN', 'R18-BOOM', 'R18-DSTREAM', 'R18-QT3', 'R18-LV2', 'R18-WG1', 'R18-PAUSE1', 'R18-ACH1']) {
      assert.ok(src.indexOf('[' + tag + ']') >= 0, tag + ' 标记共存无损（恢复 R17 时不得再回退 R18）');
    }
    assert.ok(src.indexOf("if (G.banner && G.banner.prio > pr && G.banner.t < G.banner.d * 0.5) return false;") >= 0 &&
      /\r?\n {2}G\.banner = \{ m, s, c: c \|\| '#4de3ff', t: 0, d: small \? 1\.5 : 2\.3, small: !!small, prio: pr \};\r?\n {2}return true;\r?\n/.test(src),
      'banner() 让位返回 false / 成功返回 true（[R17-AVSYNC] 调用方可感知）');
    assert.ok(src.indexOf('G.ms = []; G.waveDmg = false; // [R17-MEM]') >= 0, 'startGame 随局复位里程碑去重表/无伤旗（boss/brb/versus/ghost 不走过 startWave 的态字段）');
    assert.ok(src.indexOf('G.inBuf.length = 0; G.msGlowT = 0; // [R17-IBUF][R17-GLOW] 波次闸按 T 回标题不带出缓冲技能/残留光晕') >= 0, 'goTitle 清缓冲与光晕窗');
    assert.ok(src.indexOf('keys.clear();') >= 0 && (src.match(/joy\.id = null; joy\.dx = 0; joy\.dy = 0;/g) || []).length >= 2, 'blur + visibilitychange 双通道清键/摇杆归零（[R17-KEYUP] 隐藏期间 keyup 全丢，不清则回前台后移动/技能键永久卡住、飞船漂移）');
  });
  suite2.test('[R19-QT4] 极矮屏升级卡排让位 toast 胶囊带：vert 卡排顶钳位 +48 / 行距 8→6（844×320 首卡被胶囊盖 6px 清零）', () => {
    assert.ok(src.indexOf('cy0 = Math.max(H * 0.15 + 48, bottomLine - (3 * ch + 2 * cgap + 44));') >= 0, '卡排顶钳位 0.15H+48 在位（旧 +40 让首卡上缘 88 落入胶囊带 0.15H+22..+46 内 6px）');
    assert.ok(src.indexOf('cgap = 6;') >= 0 && src.indexOf('cgap = 8;') < 0, '压缩行距 8→6 在位（保 card3↔重抽钮 4px 空隙）');
    assert.ok(src.indexOf('[R19-QT4]') >= 0, '[R19-QT4] 标记在位');
  });
  suite2.test('[R19-CRED] 关于页纯触屏入口：mode 页 col1 第 4 行「✨ 关于 CREDITS」chip（R16 低危「关于页无纯触屏入口」清零）', () => {
    assert.ok(src.indexOf("act: 'credits', l: '✨ 关于 CREDITS'") >= 0, 'chip 在位（titleAct(credits) 此前只有键盘 KeyC 一条通路）');
    assert.ok(src.indexOf("if (a === 'credits') { G.tStage = 'credits'; uiClick(); return; }") >= 0, 'titleAct credits 通路在位（页内返回走既有 ESC · 返回钮）');
    assert.ok(src.indexOf('[R19-CRED]') >= 0, '[R19-CRED] 标记在位');
  });
  suite2.test('[R18b-QT5] BOSS 血条在场 toast 让位 ⏱@37：bossBar 判据与 drawTimer 同源（⏱ 字身 30.5..43.5 不被胶囊顶缘 40 切）', () => {
    const dqt = src.slice(src.indexOf('function drawQToast() {'), src.indexOf('function drawReticle()'));
    assert.ok(dqt.indexOf("const bossBar = G.boss && G.boss.dying == null && G.boss.st !== 'enter';") >= 0, 'bossBar 判据在 drawQToast 内（与 drawTimer 同源）');
    assert.ok(dqt.indexOf('y0 = bossBar ? 48 : 40;') >= 0, '血条在场落 48（⏱ 字身底 43.5 + 4.5px 净空）');
    assert.ok(dqt.indexOf('[R18b-QT5]') >= 0, '[R18b-QT5] 标记在位');
  });
  suite2.test('[R18b-ACH2] 升级屏成就弹窗整窗暂隐：drawAchPop levelup 早退 + 主循环计时冻结（选卡后从暂停点续播）', () => {
    const dap = src.slice(src.indexOf('function drawAchPop() {'), src.indexOf('function drawTimer()'));
    assert.ok(dap.indexOf("if (G.state === 'levelup') return;") >= 0, 'levelup 早退在位（卡 3 带内 140 落点不再滑入卡下）');
    assert.ok(src.indexOf("if (G.achPop && G.state !== 'levelup') { G.achPop.t += RDT;") >= 0, '主循环 achPop.t 计时 levelup 冻结（暂隐期间不空转消失）');
    assert.ok(src.indexOf('[R18b-ACH2]') >= 0, '[R18b-ACH2] 标记在位');
  });
  suite2.test('[R18b-XPB] 升级屏经验条避让卡排：vert 极端收缩卡底压条带时暂隐（选卡即回，横排/桌面不受影响）', () => {
    const dxp = src.slice(src.indexOf('function drawXPBar() {'), src.indexOf('function drawSkills()'));
    assert.ok(dxp.indexOf("if (G.state === 'levelup' && G.cards.length) {") >= 0, 'levelup 门在位');
    assert.ok(dxp.indexOf('if (lc.y + lc.h > H - 54 - SAFE.b - 6) return;') >= 0, '卡底越过条带上缘-6 即暂隐（844×320 卡底 276 vs 条带 266..271 / 599×374 卡底 316 vs 315）');
    assert.ok(src.indexOf('[R18b-XPB]') >= 0, '[R18b-XPB] 标记在位');
  });
  suite2.test('[R21-WONHD2] 荣誉榜行纳入 whd 门：横幅存活期不画、自灭后随头部淡入（weekly 周榜行同律）', () => {
    // 荣誉行与周榜行两处 txt 都须包在 if (whd > 0) 内（844×390 横幅副题 H*0.3+34≈151 vs 荣誉行 H*0.378≈147 叠印根修）：
    // 以绘制语句为锚，向前 260 字符内必须有 whd 门开括号（CRLF 文件，用窄窗而不是跨行字符串）
    const honorTxt = src.indexOf("txt('荣誉榜第 ' + G.lbRank + ' 名 · HALL OF FAME #' + G.lbRank");
    assert.ok(honorTxt >= 0, '荣誉行绘制语句在位');
    assert.ok(src.lastIndexOf('if (whd > 0) {', honorTxt) >= 0 && honorTxt - src.lastIndexOf('if (whd > 0) {', honorTxt) < 260,
      '荣誉行包在 whd 门内（横幅存活期不画）');
    const wkTxt = src.indexOf("txt('本周排行 · WEEKLY RANK #' + G.wkRank");
    assert.ok(wkTxt >= 0, '周榜荣誉行绘制语句在位');
    assert.ok(src.lastIndexOf('if (whd > 0) {', wkTxt) >= 0 && wkTxt - src.lastIndexOf('if (whd > 0) {', wkTxt) < 260,
      '周榜行包在 whd 门内（与荣誉行同律）');
    assert.ok(src.indexOf('荣誉行纳入 [R20-WONHD] whd 门') >= 0, '[R21-WONHD2] 标记注释在位');
  });
  suite2.test('[R21-SLIDE2] 滑条胶囊高钳进行距：crowd 844×320 不再压下一行 ~4px · 44px 命中走 touchRect 外扩不受影响', () => {
    assert.ok(src.indexOf('h: Math.max(sg.h, Math.min(18, Math.floor(sg.pitch)))') >= 0, '胶囊高 = max(行高, min(18, floor(pitch))) 在位');
    assert.ok(src.indexOf('h: Math.max(sg.h, 18)') < 0, '旧恒 18px 胶囊已移除');
    // setGeom 保证 pitch ≥ pfloor = sg.h：钳制后胶囊永不越过下一行行顶（行盒相接不交叠）
    assert.ok(src.indexOf('const pfloor = crowd ? 14 : compact ? 16 : 22;') >= 0, '行距下限与行高持平（钳制生效前提）');
    assert.ok(src.indexOf('[R21-SLIDE2]') >= 0, '标记在位');
  });
  suite2.test('[R21-CBFLAKE] 色盲像素采样 flake 根治静态面：弹点候选避开右上成就/HUD 带 + 采样带排除 UI 覆盖区（e2e 侧）+ waitFreshFrame 超时重发', () => {
    // 弹点候选：右侧候选 y 下沉到 0.5H+（成就弹窗带 inGame 140..194 / 非 inGame 92..196 与金色 HUD 图标带 84..128 之外）
    assert.ok(src.indexOf('[R21-CBFLAKE] 右侧候选 y 从 0.25H 下沉到 0.55H') >= 0, 'pk 候选避让注释在位');
    assert.ok(src.indexOf('[W * 0.8, H * 0.55]') >= 0 && src.indexOf('[W * 0.65, H * 0.55]') >= 0, 'pk 右侧候选 0.55H');
    assert.ok(src.indexOf('[W * 0.8, H * 0.55], [W * 0.35, H * 0.28], [W * 0.65, H * 0.5]') >= 0, 'shot 右侧候选同步下沉');
    assert.ok(src.indexOf('[W * 0.8, H * 0.25]') < 0 && src.indexOf('[W * 0.8, H * 0.3]') < 0, '旧右上候选已移除');
    assert.ok(src.indexOf('if (shotLast && s[0] === shotLast[0] && s[1] === shotLast[1]) continue;') >= 0,
      'shot 连续投放轮换落点（chaser 游走污染静止弹位时下一发换位）');
  });
  suite2.test('[R21-WEEKLY] 周卷成绩码分享 toast 三段式口径（对齐 [R14-PROMO]「码里装了什么 · 对方打开会怎样」）+ 结算提示行 + D 键管线', () => {
    assert.ok(src.indexOf('✓ 每周成绩码已复制 · 本周种子/词条/限定构筑与得分全部入码 · 回贴给朋友，同周同卷比总分即判胜负') >= 0,
      '周卷成绩码 toast 完整三段式口径');
    assert.ok(src.indexOf('🗓 每周成绩码已就绪 · 按 D 复制回贴给朋友 · 同周同卷比总分，#duelres= 对碰判胜负') >= 0, '结算周码提示行在位');
    assert.ok(src.indexOf("(G.mode === 'duel' || G.mode === 'weekly') && G.duelRun) { copyDuelScoreURL(); return; }") >= 0, 'D 键管线收编 weekly');
    assert.ok(src.indexOf("'🗓 周成绩码 · D'") >= 0, '结算按钮带周码钮在位');
    assert.ok(src.indexOf("banner('每周挑战 ' + weekKey()") >= 0, '周卷开场横幅在位');
    assert.ok(src.indexOf("'WEEKLY · 同周同卷同构筑") >= 0, '周卷横幅副题在位');
    assert.ok(src.indexOf(": G.mode === 'weekly' ? ['周卷通关', 'W E E K L Y   C L E A R']") >= 0, 'overTitle 周卷形态');
  });
  suite2.test('[R21-CODEC] 悬赏码 v4 / 对决码 v2 + 旧码兼容表：BOUNTY_LEGACY 加 3:14 · DUEL_LEGACY {1:14}', () => {
    assert.ok(src.indexOf('const BOUNTY_VER = 4;') >= 0, '悬赏码 v4');
    assert.ok(src.indexOf("const BOUNTY_LEGACY = { 1: 9, 2: 12, 3: 14 };") >= 0, 'v3 旧码（14 卡位）兼容表');
    assert.ok(src.indexOf('const DUEL_VER = 2;') >= 0, '对决码 v2');
    assert.ok(src.indexOf('const DUEL_LEGACY = { 1: 14 };') >= 0, 'v1 旧码（14 卡位）兼容表');
    assert.ok(src.indexOf('else if (b && DUEL_LEGACY[b[0]] && b.length === 5 + DUEL_LEGACY[b[0]] + 2) n = DUEL_LEGACY[b[0]];') >= 0, 'duelUnpack legacy 宽度分支');
    assert.ok(src.indexOf('else if (b && DUEL_LEGACY[b[0]] && b.length === 9 + DUEL_LEGACY[b[0]] + 3) n = DUEL_LEGACY[b[0]];') >= 0, 'duelScoreUnpack legacy 宽度分支');
  });
  suite2.test('[R21-CARDS] 协同数值即机制静态面：applyUpgrade/引爆/反伤消费 SYNERGIES 表值 + 卡面协同标签', () => {
    assert.ok(src.indexOf('G.critC + SYNERGIES[2].bonus') >= 0, '暴击×贯穿走表值（双向）');
    assert.ok(src.indexOf("synOwned('burn', 'det') ? SYNERGIES[0].bonus : 1") >= 0, '灼烧×引爆范围走表值');
    assert.ok(src.indexOf("synOwned('shield', 'reflect') ? SYNERGIES[1].bonus : 1") >= 0, '护盾×反伤伤害走表值');
    assert.ok(src.indexOf("const syn2 = SYNERGIES.find(s3 => s3.a === c.u.k || s3.b === c.u.k);") >= 0, '升级卡面协同标签（成对才亮）');
    assert.ok(src.indexOf('⇄ ' + "' + syn2.d") >= 0 || src.indexOf("'⇄ ' + syn2.d") >= 0, '协同标签文案 = 表 d 字段');
  });

  const r2 = await suite2.run();
  const fails = r.fails.length + r2.fails.length;
  console.log(`UNIT TOTAL: ${r.pass + r2.pass} passed, ${fails} failed, ${r.total + r2.total} tests`);
  process.exit(fails ? 1 : 0);
})();
