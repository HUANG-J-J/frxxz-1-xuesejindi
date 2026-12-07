'use strict';
// 血色禁地 —— 主逻辑。固定 60Hz 逻辑步长 + 渲染插值；对象池；空间网格；低分辨率像素画布整数放大。

const $ = s => document.querySelector(s);
const STEP = 1 / 60;
const HALF = 230, TOP_Y = 30, BOTTOM_Y = 5000;
// 禁地入口：禁制在 y = 2，上面是禁地外的石台（各派弟子在那里等），李化元骑龙悬在更上方
const OUTSIDE_TOP = -70, DRAGON_Y = -66, CAM_TOP = -150;
// 毒瘴边：两侧各自弯曲（离中线 HALF-22 ～ HALF+22），伤害判定和画面用同一条线
function edgeX(y, side) { return HALF + Math.sin(y * .011 + (side > 0 ? 0 : 2.1)) * 15 + Math.sin(y * .037 + (side > 0 ? 1.3 : 4)) * 7; }
function inMiasma(x, y, pad = 0) { return Math.abs(x) > edgeX(y, x < 0 ? -1 : 1) - pad; }
// 高低差（学星露谷）：地图按 12×12 的格子记地势。贴边的大块高地（+1，有的上面再叠一层 +2）、路中间往下陷的洼地（-1）。
// 高地南面、洼地北面是两格高的崖壁（实心），只能走台阶上下；高低不同的两格之间互相挡着
const TC = 12, TFC = 2, TGX = -HALF - 84, TCOLS = Math.ceil((2 * HALF + 168) / TC), TROWS = Math.ceil((BOTTOM_Y + 40) / TC);
const TKIND = new Uint8Array(TCOLS * TROWS);          // 0 能走 · 1 崖壁 · 2 台阶
const TREG = new Int16Array(TCOLS * TROWS).fill(-1);  // 属于哪块地势（-1 = 平地）
const REG = [];
// side：贴哪边；w：从毒瘴边往里伸多宽；sub：上面再叠一层；pit：洼地（x0～x1）
const REG_DEF = [
  { side: 1, y0: 360, y1: 720, w: 200 },
  { pit: true, x0: -110, x1: 30, y0: 860, y1: 990 },
  { side: -1, y0: 1080, y1: 1470, w: 195, sub: { y0: 1140, y1: 1330, w: 140 } },
  { side: 1, y0: 1720, y1: 2130, w: 210, sub: { y0: 1780, y1: 1980, w: 145 } },
  { pit: true, x0: 40, x1: 160, y0: 2190, y1: 2300 },
  { side: -1, y0: 2770, y1: 3110, w: 185 },
  { pit: true, x0: 60, x1: 170, y0: 2830, y1: 2930 },
  { side: 1, y0: 3330, y1: 3710, w: 205, sub: { y0: 3390, y1: 3590, w: 145 } },
  { pit: true, x0: -40, x1: 90, y0: 3880, y1: 4000 },
  { side: -1, y0: 4120, y1: 4570, w: 210, sub: { y0: 4190, y1: 4420, w: 150 } },
];
const lvOfReg = g => g < 0 ? 0 : REG[g].lv;
function addReg(def, lv, parent) {
  const id = REG.length, Rg = { id, lv, parent, pit: !!def.pit, cols: [], edges: [] };
  let c0, c1;
  if (def.pit) { c0 = Math.floor((def.x0 - TGX) / TC); c1 = Math.floor((def.x1 - TGX) / TC); }
  else { const ci = Math.floor((def.side * (HALF - def.w) - TGX) / TC); if (def.side < 0) { c0 = 0; c1 = ci; } else { c0 = ci; c1 = TCOLS - 1; } }
  const R0 = Math.round(def.y0 / TC), R1 = Math.round(def.y1 / TC), H = R1 - R0, n = Math.max(1, c1 - c0), sd = def.y0 * .013;
  const pc = parent >= 0 ? REG[parent].cols : null;
  for (let c = c0; c <= c1; c++) {
    // t：0 = 贴边那头，1 = 伸进路中间的尖；洼地两头都收圆
    const t = def.pit ? Math.abs((c - c0) / n * 2 - 1) : def.side < 0 ? (c - c0) / n : (c1 - c) / n, q = t > .68 ? ((t - .68) / .32) ** 2 : 0;
    let ra = R0 + Math.round(q * H * .3 + 1.2 + Math.sin(c * .45 + sd) * 1.2), rb = R1 - Math.round(q * H * .24 + 1.2 + Math.sin(c * .38 + sd * 2.3) * 1.2);
    if (pc) { const p = pc.find(k => k.c === c); if (!p) continue; ra = Math.max(ra, p.ra + 2); rb = Math.min(rb, p.rb - TFC - 2); }
    if (rb - ra < TFC + 2) continue;
    Rg.cols.push({ c, ra, rb, st: false, t });
  }
  if (Rg.cols.length < 5) return -1;
  // 台阶：三列宽。高地开在靠路中间那段的南面崖壁上，洼地开在北面崖壁正中
  let si = 1;
  if (def.pit) si = Math.max(1, Math.min(Rg.cols.length - 2, Rg.cols.length >> 1));
  else { let best = 1e9; for (let i = 1; i < Rg.cols.length - 1; i++) { const d = Math.abs(Rg.cols[i].t - (def.stT || .6)); if (d < best) { best = d; si = i; } } }
  const sc = Rg.cols.slice(si - 1, si + 2);
  if (def.pit) { const m = Math.max(...sc.map(k => k.ra)); for (const k of sc) { k.ra = m; k.st = true; } }
  else { const m = Math.min(...sc.map(k => k.rb)); for (const k of sc) { k.rb = m; k.st = true; } }
  const f0 = def.pit ? sc[0].ra : sc[0].rb - TFC + 1, top = f0 * TC, bot = (f0 + TFC) * TC, x0 = TGX + sc[0].c * TC, x1 = TGX + (sc[2].c + 1) * TC;
  Rg.st = { x0, x1, cx: (x0 + x1) / 2, top, bot, inY: def.pit ? bot + 8 : top - 8, outY: def.pit ? top - 8 : bot + 8 };
  Rg.y0 = Math.min(...Rg.cols.map(k => k.ra)) * TC; Rg.y1 = (Math.max(...Rg.cols.map(k => k.rb)) + 1) * TC;
  REG.push(Rg);
  for (const k of Rg.cols) for (let r = k.ra; r <= k.rb; r++) {
    const i = r * TCOLS + k.c, face = def.pit ? r < k.ra + TFC : r > k.rb - TFC;
    TKIND[i] = face ? (k.st ? 2 : 1) : 0; TREG[i] = id;
  }
  return id;
}
function buildTerrain() {
  for (const d of REG_DEF) {
    const id = addReg(d, d.pit ? -1 : 1, -1);
    if (d.sub && id >= 0) addReg({ ...d.sub, side: d.side, stT: .82 }, 2, id);
  }
  // 边沿：两块能走、但高低不同的格子之间，高的一侧描亮线、低的一侧压一道暗影
  const lvAt = (c, r) => { if (c < 0 || r < 0 || c >= TCOLS || r >= TROWS) return 0; const i = r * TCOLS + c; return TKIND[i] ? null : lvOfReg(TREG[i]); };
  for (let r = 0; r < TROWS; r++) for (let c = 0; c < TCOLS; c++) {
    const a = lvAt(c, r); if (a === null) continue;
    for (const [dc, dr] of [[1, 0], [0, 1]]) {
      const b = lvAt(c + dc, r + dr); if (b === null || b === a) continue;
      const ia = TREG[r * TCOLS + c], ib = c + dc < TCOLS && r + dr < TROWS ? TREG[(r + dr) * TCOLS + c + dc] : -1, own = Math.max(ia, ib);
      if (own >= 0) REG[own].edges.push({ vert: dc === 1, x: TGX + (c + dc) * TC, y: (r + dr) * TC, hi: b > a ? 1 : -1 });
    }
  }
}
function tIdx(x, y) { const c = Math.floor((x - TGX) / TC), r = Math.floor(y / TC); return c < 0 || r < 0 || c >= TCOLS || r >= TROWS ? -1 : r * TCOLS + c; }
// 这一格 o 能不能站：崖壁不行；台阶只连着它两头那两层；别的格子要和 o 同一层（站在台阶上时两头都算）
function tOk(o, i) {
  if (i < 0) return o.lv === 0 || (o.onSt >= 0 && lvOfReg(REG[o.onSt].parent) === 0);
  const k = TKIND[i]; if (k === 1) return false;
  const g_ = TREG[i];
  if (k === 2) { const Q = REG[g_]; return o.lv === Q.lv || o.lv === lvOfReg(Q.parent); }
  const l = lvOfReg(g_);
  if (l === o.lv) return true;
  if (o.onSt >= 0) { const Q = REG[o.onSt]; return l === Q.lv || l === lvOfReg(Q.parent); }
  return false;
}
// 刚刷出来、或被脚本直接挪了位置：按脚下那格定层；卡在崖壁里就挪到最近能站的格子
function settle(o) {
  let i = tIdx(o.x, o.y);
  if (i >= 0 && TKIND[i] === 1) {
    out: for (let d = 1; d < 8; d++) for (const [dx, dy] of [[0, d], [0, -d], [d, 0], [-d, 0]]) {
      const j = tIdx(o.x + dx * TC, o.y + dy * TC); if (j < 0 || TKIND[j] !== 1) { o.x += dx * TC; o.y += dy * TC; o.px = o.x; o.py = o.y; i = j; break out; }
    }
  }
  const g_ = i < 0 ? -1 : TREG[i];
  o.onSt = i >= 0 && TKIND[i] === 2 ? g_ : -1; o.reg = o.onSt >= 0 ? REG[g_].parent : g_; o.lv = lvOfReg(o.reg);
}
function nudge(o) {
  for (let d = 1; d <= 3; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
    const x = o.x + dx * TC, y = o.y + dy * TC; if (tOk(o, tIdx(x, y))) { o.x = o.px = x; o.y = o.py = y; return true; }
  }
  return false;
}
function terrainMove(o, r) {
  if (o.lv === undefined) settle(o);
  if (!tOk(o, tIdx(o.x, o.y))) {
    if (tOk(o, tIdx(o.x, o.py))) o.y = o.py;
    else if (tOk(o, tIdx(o.px, o.y))) o.x = o.px;
    else if (tOk(o, tIdx(o.px, o.py))) { o.x = o.px; o.y = o.py; }
    else if (o === P || !nudge(o)) settle(o);
  }
  const c0 = Math.floor((o.x - r - TGX) / TC), c1 = Math.floor((o.x + r - TGX) / TC), r0 = Math.floor((o.y - r) / TC), r1 = Math.floor((o.y + r) / TC);
  for (let rr = Math.max(0, r0); rr <= Math.min(TROWS - 1, r1); rr++) for (let c = Math.max(0, c0); c <= Math.min(TCOLS - 1, c1); c++) {
    const j = rr * TCOLS + c; if (!tOk(o, j)) pushRect(o, r, TGX + c * TC, rr * TC, TC, TC);
  }
  let i = tIdx(o.x, o.y);
  if (!tOk(o, i)) { o.x = o.px; o.y = o.py; i = tIdx(o.x, o.y); if (!tOk(o, i)) { settle(o); return; } }
  const k = i < 0 ? 0 : TKIND[i];
  if (k === 2) o.onSt = TREG[i];
  else { o.onSt = -1; o.reg = i < 0 ? -1 : TREG[i]; o.lv = lvOfReg(o.reg); }
}
// 每格能站的高度区间 [lo, hi]：平地/顶面是 [l, l]，台阶连着两头 [低, 高]，崖壁 99（谁都不连）
const TLO = new Int8Array(TCOLS * TROWS), THI = new Int8Array(TCOLS * TROWS);
function buildSpans() {
  for (let i = 0; i < TLO.length; i++) {
    const k = TKIND[i], g_ = TREG[i];
    if (k === 1) { TLO[i] = 99; THI[i] = -99; continue; }
    if (k === 2) { const a = REG[g_].lv, b = lvOfReg(REG[g_].parent); TLO[i] = Math.min(a, b); THI[i] = Math.max(a, b); continue; }
    TLO[i] = THI[i] = lvOfReg(g_);
  }
}
// ---- 寻路：以韩立脚下那格为起点，往上下各 FR 行做一遍 BFS，记下每格到韩立要走几步（高低不同的格子不连，台阶连两头）----
// 妖物：步数和直线格距差不多（中间没挡着）就直冲；否则沿步数递减的方向走，绕坑、上下台阶都对
const FR = 48, FH = FR * 2 + 1, FD = new Int16Array(TCOLS * FH), FQ = new Int32Array(TCOLS * FH);
let fRow0 = 0, fKey = -2, fT = -9;
const fLo = (r, c) => r < 0 || r >= TROWS ? 0 : TLO[r * TCOLS + c], fHi = (r, c) => r < 0 || r >= TROWS ? 0 : THI[r * TCOLS + c];
const fLink = (r1, c1, r2, c2) => fLo(r1, c1) <= fHi(r2, c2) && fLo(r2, c2) <= fHi(r1, c1);
function buildFlow() {
  const pc = Math.floor((P.x - TGX) / TC), pr = Math.floor(P.y / TC), key = pr * TCOLS + pc;
  if (key === fKey && G.t - fT < .5) return;
  fKey = key; fT = G.t; fRow0 = pr - FR; FD.fill(-1);
  if (pc < 0 || pc >= TCOLS || fLo(pr, pc) > fHi(pr, pc)) return;
  let h = 0, t = 0; const s = FR * TCOLS + pc; FD[s] = 0; FQ[t++] = s;
  while (h < t) {
    const li = FQ[h++], lr = (li / TCOLS) | 0, c = li - lr * TCOLS, r = lr + fRow0, d = FD[li] + 1;
    for (let k = 0; k < 4; k++) {
      const nc = c + (k === 0 ? 1 : k === 1 ? -1 : 0), nlr = lr + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (nc < 0 || nc >= TCOLS || nlr < 0 || nlr >= FH) continue;
      const ni = nlr * TCOLS + nc; if (FD[ni] >= 0 || !fLink(r, c, nlr + fRow0, nc)) continue;
      FD[ni] = d; FQ[t++] = ni;
    }
  }
}
const FLOW = [0, 0];
// 正面撞上树干 / 大石头：沿着它的切线绕过去（选和想走的方向更顺的那一侧）
function avoidSolid(e, vx, vy) {
  const C = 80, sp = Math.hypot(vx, vy) || 1;
  for (let iy = Math.floor((e.y - 30) / C); iy <= Math.floor((e.y + 30) / C); iy++) for (let ix = Math.floor((e.x - 30) / C); ix <= Math.floor((e.x + 30) / C); ix++) {
    const d = decoAt(ix, iy); if (!d || !d.r) continue;
    const dx = e.x - d.x, dy = e.y - (d.y - 2), dist = Math.hypot(dx, dy) || .01;
    if (dist > d.r + e.r + 6 || vx * dx + vy * dy > 0) continue;
    const tx = -dy / dist, ty = dx / dist, s = tx * vx + ty * vy >= 0 ? 1 : -1;
    FLOW[0] = tx * s * sp; FLOW[1] = ty * s * sp; return FLOW;
  }
  return null;
}
// 从 (c, r) 往步数更少的邻格走一步（斜走不抄崖角；一样少时挑更朝韩立的）；没路返回 -1，否则返回 r * TCOLS + c
function flowStep(c, r) {
  const lr = r - fRow0, D0 = FD[lr * TCOLS + c], dx0 = P.x - (TGX + (c + .5) * TC), dy0 = P.y - (r + .5) * TC, l0 = Math.hypot(dx0, dy0) || 1;
  let best = D0, bi = -1, bd = 1e9;
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const nc = c + dc, nlr = lr + dr; if (nc < 0 || nc >= TCOLS || nlr < 0 || nlr >= FH) continue;
    const Dn = FD[nlr * TCOLS + nc]; if (Dn < 0 || Dn >= D0 || Dn > best) continue;
    if (!fLink(r, c, r + dr, nc)) continue;
    if (dr && dc && !(fLink(r, c, r + dr, c) && fLink(r, c, r, nc) && fLink(r + dr, c, r + dr, nc) && fLink(r, nc, r + dr, nc))) continue;
    const al = -(dc * dx0 + dr * dy0) / (Math.hypot(dc, dr) * l0);
    if (Dn < best || al < bd) { best = Dn; bd = al; bi = (r + dr) * TCOLS + nc; }
  }
  return bi;
}
// 妖物到韩立的直线上每半格查一次：都是它这层能站的格子才算"中间没挡着"
function losClear(e) {
  const dx = P.x - e.x, dy = P.y - e.y, n = Math.ceil(Math.hypot(dx, dy) / (TC * .5));
  for (let k = 1; k < n; k++) if (!tOk(e, tIdx(e.x + dx * k / n, e.y + dy * k / n))) return false;
  return true;
}
// 妖物该往哪走：直线没挡着就直冲（返回 null）；挡着就沿步数往前看 3 格、对着那一格走（方向平顺，不在格子间来回抖）。
// 直线每 0.15 秒查一次；能直冲了也再照着寻路走 0.3 秒，别在"直冲 / 绕路"的边界上来回切（原来会左右来回摆）
function flowDir(e, sp, force) {
  const c = Math.floor((e.x - TGX) / TC), r = Math.floor(e.y / TC), lr = r - fRow0;
  if (c < 0 || c >= TCOLS || lr < 0 || lr >= FH) return null;
  const D0 = FD[lr * TCOLS + c]; if (D0 < 0) return null;
  if (force || (e.losT -= STEP) <= 0) { e.losT = .15; e.los = !force && losClear(e); }
  if (!e.los) e.flowT = .3;
  if (!(e.flowT > 0) || D0 <= 1) return null;
  let cc = c, cr = r;
  for (let k = 0; k < 3; k++) { const i = flowStep(cc, cr); if (i < 0) break; cr = (i / TCOLS) | 0; cc = i - cr * TCOLS; if (FD[(cr - fRow0) * TCOLS + cc] <= 1) break; }
  if (cc === c && cr === r) return null;
  const tx = TGX + (cc + .5) * TC - e.x, ty = (cr + .5) * TC - e.y, l = Math.hypot(tx, ty) || 1;
  FLOW[0] = tx / l * sp; FLOW[1] = ty / l * sp; return FLOW;
}
// 景物、物件别放在崖壁、台阶口、高低交界上
function terrBusy(x, y, pad = 0) {
  const c0 = Math.floor((x - pad - TGX) / TC), c1 = Math.floor((x + pad - TGX) / TC), r0 = Math.floor((y - pad) / TC), r1 = Math.floor((y + pad) / TC);
  let l0 = null;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (c < 0 || r < 0 || c >= TCOLS || r >= TROWS) { if (l0 === null) l0 = 0; else if (l0 !== 0) return true; continue; }
    const i = r * TCOLS + c; if (TKIND[i]) return true;
    const l = lvOfReg(TREG[i]); if (l0 === null) l0 = l; else if (l !== l0) return true;
  }
  for (const Q of REG) { const s = Q.st; if (x > s.x0 - 22 && x < s.x1 + 22 && y > s.top - 34 && y < s.bot + 34) return true; }
  return false;
}
// 圆和矩形碰撞：推到最近的一侧
function pushRect(o, r, x, y, w, h) {
  const bx1 = x + w, by1 = y + h, cx = clamp(o.x, x, bx1), cy = clamp(o.y, y, by1), dx = o.x - cx, dy = o.y - cy, d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return;
  if (d2 > 1e-6) { const d = Math.sqrt(d2), k = (r - d) / d; o.x += dx * k; o.y += dy * k; }
  else { const l = o.x - x, rr = bx1 - o.x, t = o.y - y, b = by1 - o.y, m = Math.min(l, rr, t, b); if (m === l) o.x = x - r; else if (m === rr) o.x = bx1 + r; else if (m === t) o.y = y - r; else o.y = by1 + r; }
}
function pushOut(o, r) { solidPush(o, r); terrainMove(o, r); }
// 妖物认路：和目标不在同一块地势上，先去台阶口。地势是一棵树（平地是根，高地上叠的那层是高地的孩子）
function isAnc(a, b) { for (let x = b; ; x = REG[x].parent) { if (x === a) return true; if (x < 0) return false; } }
function waypoint(o, rb) {
  const ra = o.reg === undefined ? -1 : o.reg; if (rb === undefined) rb = -1;
  if (ra === rb) return null;
  let Q, goIn;
  if (!isAnc(ra, rb)) { Q = REG[ra]; goIn = false; }
  else { let c = rb; while (REG[c].parent !== ra) c = REG[c].parent; Q = REG[c]; goIn = true; }
  const s = Q.st, inGap = o.x > s.x0 + 2 && o.x < s.x1 - 2 && o.y > s.top - 14 && o.y < s.bot + 14;
  return [s.cx, inGap === goIn ? s.inY : s.outY];
}
const LAIR = { x: 0, y: 4968 };
const ARENA = { x: 0, y: 7000, r: 176 };
const FENG_Y = 2500;
const GATES = [{ y: 1600, need: 13 }, { y: 3200, feng: true }, { y: 4800, need: 31 }];
const HERB_SPOTS = [[-90, 650], [120, 1250], [-140, 2050], [80, 2900], [-60, 3800], [130, 4450]];
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const TAU = Math.PI * 2;
buildTerrain();
buildSpans();

// ---------- 画布 ----------
const screen = $('#screen'), sctx = screen.getContext('2d', { alpha: false });
const low = document.createElement('canvas'), g = low.getContext('2d');
let W = 0, H = 0, LW = 0, LH = 0, K = 1, DPR = 1, tier = 0, camL = 0, camT = 0;
// S：每个世界单位占几个画布像素；VW/VH：视野的世界尺寸。新精灵按画布像素 1:1 画，保持像素清晰
let S = 1, VW = 0, VH = 0, camX = 0, camY = 0, ox = 0, oy = 0;
const VIEW_ART = 390, VIEW_WORLD = 250;
const TIER = { parts: [420, 240, 110], enemies: [320, 250, 180], nums: [1, 1, 0] };
function resize() {
  W = innerWidth; H = innerHeight; DPR = Math.min(devicePixelRatio || 1, 3);
  const pw = Math.round(W * DPR), ph = Math.round(H * DPR);
  screen.width = pw; screen.height = ph;
  K = Math.max(1, Math.round(Math.min(pw, ph) / VIEW_ART));
  LW = Math.ceil(pw / K); LH = Math.ceil(ph / K);
  S = Math.min(LW, LH) / VIEW_WORLD; VW = LW / S; VH = LH / S;
  low.width = LW; low.height = LH;
  g.imageSmoothingEnabled = false; sctx.imageSmoothingEnabled = false;
  document.documentElement.style.setProperty('--ui', clamp(Math.min(W, H) / 560, 1, 1.8).toFixed(3));
}
let winN = 0, winSum = 0, fastWins = 0, upWindows = 3, sinceUp = Infinity;
function sampleFrame(dt) {
  if (G.mode !== 'play') { winN = 0; winSum = 0; return; }
  winSum += Math.min(dt, .05);
  if (++winN < 40) return;
  const avg = winSum / winN; winN = 0; winSum = 0; sinceUp++;
  if (avg > .0185) {
    if (sinceUp <= 3) upWindows = Math.min(64, upWindows * 2);
    fastWins = 0; if (tier < 2) tier = Math.min(2, tier + (avg > .04 ? 2 : 1));
  } else {
    fastWins = avg < .0175 ? fastWins + 1 : 0;
    if (fastWins >= upWindows && tier > 0) { tier--; sinceUp = 0; fastWins = 0; }
  }
}

// ---------- 对象池 ----------
function Pool(make, n) { this.live = []; this.free = []; this.make = make; for (let i = 0; i < n; i++) this.free.push(make()); }
Pool.prototype.get = function () { const o = this.free.pop() || this.make(); o.dead = false; this.live.push(o); return o; };
Pool.prototype.sweep = function () { const L = this.live; for (let i = L.length - 1; i >= 0; i--) if (L[i].dead) { const o = L[i]; L[i] = L[L.length - 1]; L.pop(); this.free.push(o); } };
Pool.prototype.clear = function () { for (const o of this.live) this.free.push(o); this.live.length = 0; };
let uid = 1;
const enemies = new Pool(() => ({ dead: false, hits: null }), 400);
const shots = new Pool(() => ({ dead: false, hits: [] }), 160);
const ebullets = new Pool(() => ({ dead: false }), 120);
const drops = new Pool(() => ({ dead: false }), 300);
const parts = new Pool(() => ({ dead: false }), 420);
const fx = new Pool(() => ({ dead: false }), 60);
const nums = new Pool(() => ({ dead: false }), 50);
const puddles = [];
const npcs = [];

// ---------- 空间网格 ----------
const GC = 24, GN = 80, GHALF = GN * GC / 2;
const cellHead = new Int32Array(GN * GN), cellNext = new Int32Array(4096), NEAR = new Int32Array(1024);
let gx0 = 0, gy0 = 0;
function buildGrid() {
  cellHead.fill(-1); gx0 = P.x - GHALF; gy0 = P.y - GHALF;
  const E = enemies.live;
  for (let i = 0; i < E.length && i < 4096; i++) {
    const e = E[i]; if (e.dead) continue;
    const fx_ = (e.x - gx0) / GC, fy = (e.y - gy0) / GC;
    if (fx_ < 0 || fy < 0 || fx_ >= GN || fy >= GN) continue;
    const c = (fy | 0) * GN + (fx_ | 0);
    cellNext[i] = cellHead[c]; cellHead[c] = i;
  }
}
function nearby(x, y, r) {
  let n = 0; const E = enemies.live, m = r + 10;
  const x0 = Math.max(0, Math.floor((x - m - gx0) / GC)), x1 = Math.min(GN - 1, Math.floor((x + m - gx0) / GC));
  const y0 = Math.max(0, Math.floor((y - m - gy0) / GC)), y1 = Math.min(GN - 1, Math.floor((y + m - gy0) / GC));
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    let i = cellHead[cy * GN + cx];
    while (i >= 0) {
      const e = E[i], dx = e.x - x, dy = e.y - y, rr = r + e.r;
      if (!e.dead && dx * dx + dy * dy < rr * rr && n < NEAR.length) NEAR[n++] = i;
      i = cellNext[i];
    }
  }
  return n;
}

// ---------- 状态 ----------
const P = { x: 0, y: 0, px: 0, py: 0, hr: 3, hp: 100, maxHp: 100, inv: 0, fx: 1, fy: 0, face: 1, moving: false, walk: 0, guardCd: 0, hidden: false, auto: null, alpha: 1, slowT: 0 };
const G = { mode: 'title', phase: 'roam', lv: {}, evo: {}, wlist: [] };
const tmp2 = [0, 0];

// 经验表按机器人实测的经验收入反推：约 3 分钟五层、5 分钟七层、8 分钟十一层、10 分钟十三层
// 前 8 级加厚（2026-12-05）：原来 4、7、11 点经验，开局十几秒就连升，来不及反应
const XPT = [12, 18, 24, 30, 36, 44, 54, 64, 75, 95, 120, 150, 230, 240, 250, 260, 270, 280];
function xpNeed(lv) { return lv <= XPT.length ? XPT[lv - 1] : lv <= 30 ? 300 + (lv - 18) * 30 : lv <= 38 ? 330 : 900; }
function layerOf(lv) { return Math.min(13, Math.ceil(lv / 3)); }
function realmText(lv) {
  const L = layerOf(lv);
  if (lv >= 39) return '炼气十三层 · 圆满';
  return `炼气${CN13[L - 1]}层 · ${(lv - 1) % 3 + 1}/3`;
}
function recompute() {
  const l = id => G.lv[id] || 0;
  G.speed = 60 * (1 + .08 * l('steps')) * (G.boots ? 1.15 : 1);
  G.magnet = 26 * (1 + .25 * l('sense'));
  G.cdMul = 1 - .06 * l('qingyuan');
  G.regen = .2 * l('spring');
  G.xpMul = 1 + .1 * l('bottle');
  G.dodge = .05 * l('cloak');
  G.extra = l('beads');
  const old = P.maxHp; P.maxHp = 100 + 20 * l('pill');
  if (P.maxHp > old) P.hp += P.maxHp - old;
  hudCache.slots = null;
}
function resetGame() {
  enemies.clear(); shots.clear(); ebullets.clear(); drops.clear(); parts.clear(); fx.clear(); nums.clear();
  puddles.length = 0; npcs.length = 0;
  Object.assign(P, { x: -8, y: -18, px: -8, py: -18, hp: 100, maxHp: 100, inv: 0, fx: 0, fy: 1, face: 1, guardCd: 0, hidden: false, auto: null, alpha: 1, slowT: 0, lv: undefined, onSt: -1, reg: -1 });
  Object.assign(G, {
    phase: 'roam', t: 0, level: 1, xp: 0, xpNext: xpNeed(1), kills: 0, lv: {}, evo: {}, wlist: [], boots: false, pending: 0, chests: [],
    spawnAcc: 0, eliteT: 50, eliteFlip: 0, formT: 35, formN: 0, propN: 0, hitstop: 0, shake: 0, hurtT: 0, hurtA: 0, streak: 0, streakT: 0, pickStep: 0, pickT: 0, flashT: 0,
    miasmaT: 0, gateMsgT: 0, fengSpawned: false, fengDead: false, feng: null, boss: null, gatherT: 0, cs: null, snapshot: null, stamp: 1,
    maxDepth: 0, endT: 0, bossDeathT: 0, lairTriggered: false, died: false, herbs: [0, 0, 0], say: null, deepMark: 0, deepT: 0, capSayT: 0, umbHits: 0, miasSayT: 0, zjT: 0, end: null,
  });
  JIAO.segs.length = 0; JIAO.shed = null; JIAO.corpse = null;
  applyUpgrade('blink', true);
  recompute(); P.hp = P.maxHp;
  G.propN = 0; spawnProps();
  for (const [x, y] of HERB_SPOTS) { const d = drops.get(); Object.assign(d, { kind: 'rare', x, y, px: x, py: y, v: 0, pull: false, sp: 0, guarded: false }); }
  hudCache = {};
}

// ---------- 刷怪 ----------
function spawnEnemy(type, x, y) {
  const d = ENEMIES[type], e = enemies.get();
  const mul = d.boss || type === 'seg' ? 1 : 1 + Math.max(0, G.maxDepth) / 5000 * 1.5 + G.t / 600 * .8;
  Object.assign(e, {
    id: uid++, type, def: d, x, y, px: x, py: y, kx: 0, ky: 0, hp: d.hp * mul, maxHp: d.hp * mul, r: d.r, speed: d.speed * rand(.9, 1.1),
    dmg: d.dmg * (d.boss ? 1 : 1 + G.t / 900), mass: d.mass, flash: 0, slowT: 0, netT: 0, shieldCd: 0, flagCd: 0, face: 1, seed: Math.random() * 100,
    state: 'chase', st: rand(1, 2), ax: 0, ay: 0, ang: 0, cycle: 0, formT: 0, fv: null, fc: null, fsp: 0, kind: '', arena: false, shootT: rand(1.5, 3), owner: null, si: 0, stamp: 0, inv: false, umb: false, umbT: 3,
    fuT: 4, phase2: false, molted: false, lv: undefined, onSt: -1, reg: -1, blk: false, svx: 0, flowT: 0, los: true, losT: 0, chain: 0, chainOn: false, combo: 0, tx: 0, ty: 0, scale: 1, cast: 0, stoneT: 0, stoneCd: rand(3, 6), shotT: d.shot ? rand(d.shot.cd[0], d.shot.cd[1]) : 0,
  });
  return e;
}
function spawnPoint() {
  const R = Math.hypot(VW, VH) / 2 + 12;
  for (let k = 0; k < 10; k++) {
    const a = Math.random() * TAU, x = P.x + Math.cos(a) * R * rand(.95, 1.1), y = P.y + Math.sin(a) * R * rand(.95, 1.1);
    if (Math.abs(x) > HALF + 40 || y < TOP_Y - 20 || y > BOTTOM_Y + 10) continue;
    const ti = tIdx(x, y); if (ti >= 0 && TKIND[ti]) continue;
    tmp2[0] = x; tmp2[1] = y; return true;
  }
  return false;
}
function zone() { return P.y < 1600 ? 0 : P.y < 3200 ? 1 : 2; }
const MIX = [[['rat', 55], ['wolf', 45]], [['rat', 28], ['wolf', 40], ['toad', 24], ['beast', 8]], [['rat', 20], ['wolf', 26], ['toad', 24], ['beast', 16], ['centi', 14]]];
const ELITES = ['tianque', 'jujian', 'lsdu', 'lsjian'];
function pickType(z = zone()) {
  const m = MIX[z]; let s = 0; for (const [, v] of m) s += v;
  let r = Math.random() * s; for (const [k, v] of m) if ((r -= v) < 0) return k;
  return 'wolf';
}
function director(dt) {
  if (G.phase !== 'roam') return;
  const t = G.t, ph = t % 50;
  const wave = ph < 38 ? .55 + .45 * ph / 38 : ph < 42 ? 1.35 : .3;
  let target = (8 + t * .4 + G.maxDepth * .008) * wave;
  if (G.feng && !G.feng.dead) target *= .6;
  target = Math.min(target, TIER.enemies[tier]);
  G.spawnAcc += dt * (3 + t / 20);
  while (G.spawnAcc >= 1) { G.spawnAcc--; if (enemies.live.length - G.propN < target && spawnPoint()) spawnEnemy(pickType(), tmp2[0], tmp2[1]); }
  if ((G.formT -= dt) <= 0) { G.formT = rand(26, 38) * [1, .85, .7][zone()] * (1 - Math.min(.25, G.t / 2400)); if (!(G.feng && !G.feng.dead)) formation(); }
  if ((G.eliteT -= dt) <= 0) { G.eliteT = rand(45, 60); if (spawnPoint()) spawnEnemy(ELITES[G.eliteFlip++ % ELITES.length], tmp2[0], tmp2[1]); }
  if (!G.fengSpawned && P.y > FENG_Y) spawnFeng();
  if (G.level >= 39 && !(G.zjT > G.t)) { G.zjT = G.t + 30; say('（炼气已然圆满……该去找筑基丹的主药了。）', `玉髓芝、紫猴花、天灵果都在禁地最深处的石窟里，往南还有约 ${Math.max(0, Math.round((LAIR.y - P.y) / 10))} 丈`, 4); }
  for (const d of drops.live) if (d.kind === 'rare' && !d.guarded && Math.abs(d.y - P.y) < 150 && Math.abs(d.x - P.x) < 150) {
    d.guarded = true;
    const z = d.y < 1600 ? 0 : d.y < 3200 ? 1 : 2;
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; spawnEnemy(pickType(z), d.x + Math.cos(a) * 28, d.y + Math.sin(a) * 28); }
  }
}
// 像吸血鬼幸存者那样成阵出现：包围圈、兽潮横穿、兽群冲锋，三种轮着来，种类按区域
const FORM_TYPE = { ring: ['rat', 'wolf', 'centi'], stream: ['rat', 'wolf', 'wolf'], pack: ['rat', 'beast', 'beast'] };
function formation() {
  const z = zone(), kinds = z === 0 ? ['ring', 'stream'] : ['ring', 'stream', 'pack'], k = kinds[G.formN++ % kinds.length];
  const room = TIER.enemies[tier] - (enemies.live.length - G.propN); if (room < 8) return;
  const type = FORM_TYPE[k][z], one = (x, y) => { const e = spawnEnemy(type, x, y); e.formT = k === 'ring' ? 10 : 8; return e; };
  const late = 1 + Math.min(1, G.t / 600) * .5; // 越往后越多，十分钟时多一半
  if (k === 'ring') {
    const n = Math.min(room, Math.round([24, 30, 38][z] * late)), R = Math.hypot(VW, VH) / 2 + 6, cx = P.x, cy = P.y;
    for (let i = 0; i < n; i++) { const a = i / n * TAU, e = one(clamp(cx + Math.cos(a) * R, -HALF - 60, HALF + 60), Math.max(TOP_Y, cy + Math.sin(a) * R)); e.fc = [cx, cy]; e.fsp = 24 + z * 4; }
  } else if (k === 'stream') {
    // 深处（或七分钟后）两边同时冲过来
    const both = z === 2 || G.t > 420, n = Math.min(room, Math.round([24, 28, 36][z] * late)), sides = both ? [-1, 1] : [Math.random() < .5 ? -1 : 1];
    for (const side of sides) {
      const m = both ? n >> 1 : n, x0 = P.x + side * (VW / 2 + 16);
      for (let i = 0; i < m; i++) { const row = i % 3, e = one(x0 + side * ((i / 3) | 0) * 12, P.y - 40 + row * 40 + rand(-6, 6)); e.fv = [-side * (type === 'rat' ? 78 : 66), 0]; }
    }
  } else {
    const n = Math.min(room, [9, 15, 18][z] + Math.round((late - 1) * 12)), y0 = P.y + VH / 2 + 14;
    for (let i = 0; i < n; i++) { const e = one(P.x + ((i % 3) - 1) * 18, y0 + ((i / 3) | 0) * 16); e.fv = [0, -40]; }
  }
}
function spawnFeng() {
  G.fengSpawned = true;
  const e = spawnEnemy('feng', clamp(P.x * .5, -120, 120), P.y + 90);
  G.feng = e;
  say('又一个送死的。', '', 2.4, 'feng');
  Sound.telegraph(); hudCache.boss = null;
}

// ---------- 输入 ----------
const keys = new Set();
const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
const isTouch = matchMedia('(pointer: coarse)').matches;
let botInput = null;
function inputVec(out) {
  let x = 0, y = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) x--;
  if (keys.has('ArrowRight') || keys.has('KeyD')) x++;
  if (keys.has('ArrowUp') || keys.has('KeyW')) y--;
  if (keys.has('ArrowDown') || keys.has('KeyS')) y++;
  if (joy.id !== null) { const jx = (joy.x - joy.ox) / 40, jy = (joy.y - joy.oy) / 40, l = Math.hypot(jx, jy); if (l > .12) { x += jx / Math.max(1, l); y += jy / Math.max(1, l); } }
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  out[0] = x; out[1] = y; return l > 0;
}

// ---------- 主逻辑步 ----------
function step() {
  const dt = STEP;
  G.t += dt;
  savePrev();
  updatePlayer(dt);
  director(dt);
  updateEnemies(dt);
  updateJiaoChain();
  buildGrid();
  separate();
  if (!calmPhase()) updateWeapons(dt);
  updateShots(dt);
  updateEBullets(dt);
  updatePuddles(dt);
  updateDrops(dt);
  updateNpcs(dt);
  updateFx(dt);
  if (G.cs) csUpdate(dt);
  if (G.phase === 'intro') introUpdate(dt);
  enemies.sweep(); shots.sweep(); ebullets.sweep(); drops.sweep(); parts.sweep(); fx.sweep(); nums.sweep();
  if (G.streakT > 0 && (G.streakT -= dt) <= 0) G.streak = 0;
  if (G.say && (G.say.t -= dt) <= 0) G.say = null;
  // 一直不往下走：韩立催一句（被禁制挡着的时候不催，禁制自己会提示条件）
  if (G.phase === 'roam') {
    if (G.maxDepth > G.deepMark + 40) { G.deepMark = G.maxDepth; G.deepT = G.t; }
    else if (G.t - G.deepT > 35) {
      G.deepT = G.t;
      if (!GATES.some(gt => !gateOpen(gt) && gt.y > P.y && gt.y - P.y < 160)) say('在这儿耗着不是办法。', '筑基灵药在禁地深处，往下走');
    }
  }
  const intense = G.phase === 'boss' || (G.feng && !G.feng.dead) ? 2 : G.streak >= 150 ? 2 : G.streak >= 50 || G.t > 240 ? 1 : 0;
  Sound.setIntensity(intense);
  if (G.phase === 'gather' && (G.gatherT -= dt) <= 0) endGather();
  if (G.phase === 'won' && (G.bossDeathT -= dt) <= 0) startEnding();
  if (G.phase === 'ending' && G.end) endUpdate(dt);
  if (G.mode === 'play' && G.phase !== 'cutscene' && G.phase !== 'ending') {
    if (G.chests.length) openChest(G.chests.shift());
    else if (G.pending > 0 && G.phase !== 'won' && G.phase !== 'cutscene' && G.phase !== 'ending') openLevelUp();
  }
}
function savePrev() {
  P.px = P.x; P.py = P.y;
  for (const e of enemies.live) { e.px = e.x; e.py = e.y; }
  for (const s of shots.live) { s.px = s.x; s.py = s.y; }
  for (const b of ebullets.live) { b.px = b.x; b.py = b.y; }
  for (const d of drops.live) { d.px = d.x; d.py = d.y; }
  for (const n of npcs) { n.px = n.x; n.py = n.y; }
}
const iv = [0, 0];
function updatePlayer(dt) {
  if (P.auto) {
    const dx = P.auto[0] - P.x, dy = P.auto[1] - P.y, d = Math.hypot(dx, dy);
    if (d > 1.5) { iv[0] = dx / d; iv[1] = dy / d; P.moving = true; } else { iv[0] = iv[1] = 0; P.moving = false; }
  } else if (G.phase === 'cutscene' || G.phase === 'intro' || G.mode !== 'play') { iv[0] = iv[1] = 0; P.moving = false; }
  else if (botInput) { iv[0] = botInput[0]; iv[1] = botInput[1]; P.moving = iv[0] !== 0 || iv[1] !== 0; }
  else P.moving = inputVec(iv);
  if (P.moving) {
    const sp = P.auto ? (G.phase === 'cutscene' ? 120 : 60) : G.speed * (P.slowT > 0 ? .7 : 1);
    P.x += iv[0] * sp * dt; P.y += iv[1] * sp * dt;
    const l = Math.hypot(iv[0], iv[1]) || 1; P.fx = iv[0] / l; P.fy = iv[1] / l;
    if (Math.abs(iv[0]) > .1) P.face = iv[0] < 0 ? -1 : 1;
    P.walk += dt * 9;
  }
  // 边界
  if (G.phase === 'roam') {
    P.y = Math.max(TOP_Y, Math.min(BOTTOM_Y, P.y));
    P.x = clamp(P.x, -HALF - 90, HALF + 90);
    for (const gt of GATES) if (!gateOpen(gt) && P.y > gt.y - 5 && P.py <= gt.y - 5 + .01) { P.y = gt.y - 5; gateMsg(gt); }
    pushOut(P, P.hr + 2);
    G.maxDepth = Math.max(G.maxDepth, P.y);
    // 毒瘴：停留越久扣得越快；靠近或踩进去时韩立提一句
    if (inMiasma(P.x, P.y, 20) && !(G.miasSayT > G.t)) { G.miasSayT = G.t + 20; say(inMiasma(P.x, P.y) ? '（瘴气有毒，不能久待！）' : '（再往外就是毒瘴了。）', '', 2.2); }
    if (inMiasma(P.x, P.y)) {
      G.miasmaT += dt;
      const dps = 4 * Math.pow(2, G.miasmaT / .7);
      P.hp -= dps * dt; G.hurtA = P.x > 0 ? 0 : Math.PI; G.hurtT = Math.max(G.hurtT, .2);
      if (P.hp <= 0) { P.hp = 0; die(); }
    } else G.miasmaT = 0;
    if (!G.lairTriggered && Math.abs(P.x - LAIR.x) < 24 && P.y > LAIR.y - 18) enterLair();
  } else if (G.phase !== 'intro') {
    const dx = P.x - ARENA.x, dy = P.y - ARENA.y, d = Math.hypot(dx, dy), lim = ARENA.r - 6;
    if (d > lim) { P.x = ARENA.x + dx / d * lim; P.y = ARENA.y + dy / d * lim; }
  }
  if (P.inv > 0) P.inv -= dt;
  if (P.slowT > 0) { P.slowT -= dt; if (Math.random() < dt * 8) part(P.x + rand(-4, 4), P.y + rand(-6, 4), 0, -12, '#bfe8ff', .4); }
  if (P.guardCd > 0) P.guardCd -= dt;
  if (G.regen > 0 && P.hp < P.maxHp && P.hp > 0) P.hp = Math.min(P.maxHp, P.hp + G.regen * dt);
  if (P.hp < P.maxHp * .25 && P.hp > 0) Sound.heartbeat();
  if (G.hurtT > 0) G.hurtT -= dt;
  if (G.flashT > 0) G.flashT -= dt;
  G.shake *= .85;
}
function gateOpen(gt) { return gt.feng ? G.fengDead : G.level >= gt.need; }
function gateMsg(gt) {
  if (G.t - G.gateMsgT < 4) return;
  G.gateMsgT = G.t; Sound.gateBuzz();
  say(gt.feng ? '（禁制还封着……得先解决封岳。）' : `（这道禁制，修到${realmText(gt.need).split(' ')[0]}才进得去。）`, `现在是${realmText(G.level)}`, 3);
}
function hurtPlayer(dmg, fx_, fy, opts) {
  if (P.inv > 0 || P.hidden || G.mode !== 'play' || G.phase === 'won' || G.phase === 'cutscene' || P.hp <= 0) return;
  if (Math.random() < G.dodge) { P.inv = .25; Sound.dodge(); floatText(P.x, P.y - 10, '闪'); return; }
  if (P.hp < P.maxHp * .25) dmg *= .7; // 残血暗中减伤
  if (P.hp - dmg <= 0 && P.hp > P.maxHp * .1 && P.guardCd <= 0) {
    P.hp = 1; P.guardCd = 45; P.inv = 1.4; say('（好险……护体灵光替我挡了这一下。）', '', 2.4); burst(P.x, P.y, '#ffe080', 18, 70);
  } else { P.hp -= dmg; P.inv = .5; }
  G.hurtT = .45; G.hurtA = Math.atan2(fy - P.y, fx_ - P.x);
  G.shake = Math.max(G.shake, 3); G.hitstop = Math.max(G.hitstop, .05);
  Sound.hurt();
  if (P.hp <= 0) { P.hp = 0; die(); }
}

// ---------- 妖物 ----------
function updateEnemies(dt) {
  if (G.phase === 'roam' && REG.length) buildFlow();
  const E = enemies.live, far = Math.hypot(VW, VH) * .9;
  for (let i = 0; i < E.length; i++) {
    const e = E[i]; if (e.dead || e.def.ai === 'seg') continue;
    if (e.flash > 0) e.flash -= dt;
    if (e.def.ai === 'prop') continue;
    if (e.flashCd > 0) e.flashCd -= dt;
    if (e.slowT > 0) e.slowT -= dt;
    if (e.netT > 0) e.netT -= dt;
    if (e.shieldCd > 0) e.shieldCd -= dt;
    if (e.bladeCd > 0) e.bladeCd -= dt;
    if (e.flagCd > 0) e.flagCd -= dt;
    const dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy) || 1;
    if (!e.def.boss && G.phase === 'roam' && d > far) { if (spawnPoint()) { e.x = e.px = tmp2[0]; e.y = e.py = tmp2[1]; e.formT = 0; e.fv = e.fc = null; e.lv = undefined; } continue; }
    const sp = e.speed * (e.slowT > 0 ? .55 : 1) * (e.netT > 0 ? .06 : 1);
    let vx = dx / d * sp, vy = dy / d * sp;
    switch (e.def.ai) {
      case 'fly': { const w = Math.sin(G.t * 5 + e.seed) * .8; vx += -dy / d * sp * w; vy += dx / d * sp * w; break; }
      case 'hop': { const c = (G.t + e.seed) % .9; const m = c < .45 ? 1.7 : 0; vx *= m; vy *= m; break; }
      case 'ranged':
        if (d < 70) { vx = -vx * .7; vy = -vy * .7; }
        else if (d < 110) { const s = Math.sin(e.seed) > 0 ? 1 : -1; vx = -dy / d * sp * .6 * s; vy = dx / d * sp * .6 * s; }
        if (e.state === 'wind') { vx *= .1; vy *= .1; if ((e.st -= dt) <= 0) { enemyShot('orb', e.x, e.y, Math.atan2(dy, dx), 70, e.dmg, 4); e.state = 'chase'; e.shootT = rand(2.2, 2.8); } }
        else if ((e.shootT -= dt) <= 0 && d < 170) { e.state = 'wind'; e.st = .5; }
        break;
      case 'dasher':
        e.st -= dt;
        if (e.state === 'aim') { vx = vy = 0; if (e.st <= 0) { e.state = 'dash'; e.st = .45; } }
        else if (e.state === 'dash') { vx = e.ax * 150; vy = e.ay * 150; if (e.st <= 0) { e.state = 'rest'; e.st = .6; } }
        else if (e.state === 'rest') { vx *= .2; vy *= .2; if (e.st <= 0) { e.state = 'chase'; e.st = 1.5; } }
        else if (d < 90 && e.st <= 0) { e.state = 'aim'; e.st = .7; e.ax = dx / d; e.ay = dy / d; }
        break;
      case 'poison': // 灵兽山毒修：保持距离，毒针和毒雾交替
        if (d < 60) { vx = -vx * .7; vy = -vy * .7; }
        else if (d < 100) { const s = Math.sin(e.seed) > 0 ? 1 : -1; vx = -dy / d * sp * .6 * s; vy = dx / d * sp * .6 * s; }
        if (e.state === 'wind') {
          vx *= .1; vy *= .1;
          if ((e.st -= dt) <= 0) {
            const a = Math.atan2(dy, dx);
            if (e.cycle++ % 2) { const b = enemyShot('fog', e.x, e.y, a, 0, 0, 3); Object.assign(b, { sx: e.x, sy: e.y, tx: P.x, ty: P.y, t: 0, dur: .7, life: 2 }); }
            else for (let k = -1; k <= 1; k++) enemyShot('needle', e.x, e.y, a + k * .14, 105, e.dmg * .6, 2);
            e.state = 'chase'; e.shootT = rand(2.4, 3); e.cast = .3;
          }
        } else if ((e.shootT -= dt) <= 0 && d < 150) { e.state = 'wind'; e.st = .5; }
        break;
      case 'sweep': // 灵兽山剑修：贴身，蓄力后剑气横扫一圈
        e.st -= dt;
        if (e.state === 'wind') { vx = vy = 0; if (e.st <= 0) { if (d < SWEEP_R + P.hr) hurtPlayer(e.dmg, e.x, e.y); ringFx(e.x, e.y, SWEEP_R, '#bff0c8', .22); e.state = 'rest'; e.st = .6; e.cast = .3; } }
        else if (e.state === 'rest') { vx *= .2; vy *= .2; if (e.st <= 0) { e.state = 'chase'; e.st = 1.4; } }
        else if (d < SWEEP_R - 4 && e.st <= 0) { e.state = 'wind'; e.st = .45; }
        break;
      case 'feng': { const v = fengAI(e, dt, dx, dy, d, sp); vx = v[0]; vy = v[1]; break; }
      case 'jiao': { const v = jiaoAI(e, dt, dx, dy, d, sp); vx = v[0]; vy = v[1]; break; }
    }
    // 阵型：横穿的按固定速度直走，包围圈的往圈心收拢；时间到或收拢完了就恢复正常追人
    if (e.formT > 0) {
      e.formT -= dt;
      if (e.fv) { vx = e.fv[0]; vy = e.fv[1]; }
      else if (e.fc) { const fx = e.fc[0] - e.x, fy = e.fc[1] - e.y, fd = Math.hypot(fx, fy) || 1; if (fd < 26) e.formT = 0; else { vx = fx / fd * e.fsp; vy = fy / fd * e.fsp; } }
      if (e.blk && G.phase === 'roam') e.formT = 0;
      if (e.formT <= 0) e.fv = e.fc = null;
    }
    if (G.phase === 'roam' && !e.def.boss && e.state !== 'dash' && !(e.formT > 0) && REG.length) {
      const fv = flowDir(e, sp, e.blk); if (fv) { vx = fv[0]; vy = fv[1]; }
      if (e.blk) { const av = avoidSolid(e, vx, vy); if (av) { vx = av[0]; vy = av[1]; } }
    }
    if (e.cast > 0) e.cast -= dt;
    const sh = e.def.shot;
    if (sh && G.phase === 'roam' && (e.shotT -= dt) <= 0) {
      e.shotT = rand(sh.cd[0], sh.cd[1]);
      if (d < sh.range && d > 24) { const b = enemyShot(sh.kind, e.x, e.y, Math.atan2(dy, dx), sh.sp, e.dmg, 3); b.slow = sh.slow || 0; e.cast = .3; }
    }
    if (e.def.stone) {
      if (e.stoneT > 0) { e.stoneT -= dt; vx *= .3; vy *= .3; }
      else if ((e.stoneCd -= dt) <= 0) { e.stoneT = 1.8; e.stoneCd = rand(5, 7); burst(e.x, e.y, '#9a948a', 5, 30); }
    }
    e.x += (vx + e.kx) * dt; e.y += (vy + e.ky) * dt;
    e.kx *= .84; e.ky *= .84;
    if (G.phase === 'roam') {
      if (e.y < TOP_Y - 20) e.y = TOP_Y - 20;
      if (!e.def.boss) { e.x = clamp(e.x, -HALF - 80, HALF + 80); pushOut(e, e.r); const want = Math.hypot(vx, vy) * dt; e.blk = want > .2 && Math.hypot(e.x - e.px, e.y - e.py) < want * .4; }
    }
    // 朝向：看最近几帧真正往哪边走（被墙挡着原地抖不算），横向够快才翻面
    e.svx = e.svx * .8 + (e.x - e.px) / dt * .2;
    if (!e.def.boss && d < e.r + P.hr + 6) { if (dx * e.face < -4) e.face = -e.face; } // 贴身时面朝韩立（韩立明显换到另一边才翻），不跟着推挤翻面
    else if (e.def.boss ? Math.abs(vx) > 1 : Math.abs(e.svx) > 6) e.face = (e.def.boss ? vx : e.svx) < 0 ? -1 : 1;
    if (e.flowT > 0) e.flowT -= dt;
    if (d < e.r + P.hr && e.def.ai !== 'jiao') hurtPlayer(e.dmg, e.x, e.y);
  }
}
const SWEEP_R = 30;
// 敌方弹的发光色和拖尾色
const EB_GLOW = { orb: '160,120,255', fu: '255,200,80', wfire: '255,120,40', ice: '120,210,255', needle: '120,230,120', fknife: '220,230,255', venom: '170,80,220', fog: '120,200,80' };
const TRAIL = { orb: '#b8a0ff', fu: '#ffd860', wfire: '#ff9040', ice: '#c8f0ff' };
function enemyShot(kind, x, y, a, sp, dmg, r) {
  const b = ebullets.get();
  Object.assign(b, { kind, x, y, px: x, py: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 5, dmg, r, tx: 0, ty: 0, t: 0, dur: 0, slow: 0, arc: 14, boom: 0 });
  return b;
}
const bv = [0, 0];
function fengAI(e, dt, dx, dy, d, sp) {
  bv[0] = dx / d * sp; bv[1] = dy / d * sp;
  // 撑伞时有恃无恐会贴上来，给近战出手的机会；收伞时拉开距离丢暗器
  const want = e.umb ? 18 : 70;
  if (d < want - 15) { bv[0] *= -.8; bv[1] *= -.8; }
  else if (d < want + 25) { const s = Math.sin(G.t * .5) > 0 ? 1 : -1; bv[0] = -dy / d * sp * s; bv[1] = dx / d * sp * s; }
  // 黄罗伞：撑开 4 秒，收起 5 秒
  if ((e.umbT -= dt) <= 0) { e.umb = !e.umb; e.umbT = e.umb ? 4 : 5; if (e.umb) Sound.telegraph(); }
  if (e.state === 'wind') {
    bv[0] *= .2; bv[1] *= .2;
    if ((e.st -= dt) <= 0) { const a = Math.atan2(dy, dx); for (let k = -2; k <= 2; k++) enemyShot('fknife', e.x, e.y, a + k * .16, 95, 8, 3); e.state = 'chase'; e.shootT = 2.2; Sound.knife(); }
  } else if ((e.shootT -= dt) <= 0) { e.state = 'wind'; e.st = .35; }
  if (!e.umb && (e.fuT -= dt) <= 0) {
    e.fuT = 6;
    for (let k = 0; k < 3; k++) { const b = enemyShot('fu', e.x, e.y, Math.atan2(dy, dx) + (k - 1) * .9, 45, 10, 3); b.life = 4; }
  }
  return bv;
}

// ---------- 墨蛟 ----------
const JIAO = { segs: [], shed: null, corpse: null };
const SEG_N = 12, SEG_SP = 7;
function spawnJiao() {
  const e = spawnEnemy('jiao', ARENA.x, ARENA.y);
  e.state = 'emerge'; e.st = 1.1; e.inv = true; e.ang = -Math.PI / 2; e.scale = .2;
  G.boss = e;
  JIAO.segs.length = 0;
  for (let i = 0; i < SEG_N; i++) JIAO.segs.push({ x: e.x, y: e.y + i * 3 });
  for (const si of [2, 4, 6, 8]) { const p = spawnEnemy('seg', e.x, e.y); p.owner = e; p.si = si; }
  hudCache.boss = null;
  return e;
}
function updateJiaoChain() {
  const e = G.boss; if (!e || e.dead || !JIAO.segs.length) return;
  const S = JIAO.segs; S[0].x = e.x; S[0].y = e.y;
  for (let i = 1; i < S.length; i++) {
    const a = S[i - 1], b = S[i], dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
    if (d > SEG_SP) { b.x += dx * (d - SEG_SP) / d; b.y += dy * (d - SEG_SP) / d; }
  }
  for (const p of enemies.live) if (p.owner === e) { p.x = S[p.si].x; p.y = S[p.si].y; }
  if (JIAO.shed) { JIAO.shed.t -= STEP; if (JIAO.shed.t <= 0) JIAO.shed = null; }
}
const P2_MOVES = ['chain', 'combo', 'rain', 'spit', 'chain', 'slam', 'combo', 'rain'];
const COMBO = [{ w: .4, r: 40, dmg: 24 }, { w: 1.3, r: 72, dmg: 36, slow: true }, { w: .32, r: 40, dmg: 24 }];
function comboNext(e) {
  const c = COMBO[e.combo], lead = c.slow ? 0 : 12, tx = P.x + (P.x - P.px) * lead, ty = P.y + (P.y - P.py) * lead;
  const ox = tx - ARENA.x, oy = ty - ARENA.y, od = Math.hypot(ox, oy), m = ARENA.r - 20;
  e.state = 'combo'; e.st = c.w; e.tx = od > m ? ARENA.x + ox / od * m : tx; e.ty = od > m ? ARENA.y + oy / od * m : ty;
  Sound.telegraph();
}
function jiaoAI(e, dt, dx, dy, d, sp) {
  bv[0] = bv[1] = 0;
  e.st -= dt;
  const k = e.phase2 ? .8 : 1, spd = sp * (e.phase2 ? 1.3 : 1);
  const steer = (tx, ty, rate) => { const want = Math.atan2(ty, tx); let da = want - e.ang; da = Math.atan2(Math.sin(da), Math.cos(da)); e.ang += clamp(da, -rate * dt, rate * dt); };
  const touch = mul => { const s = JIAO.segs; for (let i = 0; i < s.length; i += 2) { const r = i === 0 ? 8 : 6; if ((s[i].x - P.x) ** 2 + (s[i].y - P.y) ** 2 < (r + P.hr) ** 2) { hurtPlayer(e.dmg * mul, s[i].x, s[i].y); break; } } };
  if (!e.molted && e.hp < e.maxHp * .5 && G.phase === 'boss') {
    e.molted = true; e.state = 'molt'; e.st = 1.6; e.inv = true;
    JIAO.shed = { t: 2.4, segs: JIAO.segs.map(s => ({ x: s.x, y: s.y })), ang: e.ang };
    G.hitstop = .14; G.shake = 7; G.flashT = .1; Sound.molt();
    banner('是墨蛟！', true, '黑鳞蟒蜕皮化蛟'); say('它竟是墨蛟……当心它的毒！', '', 2.6, 'nangong'); hudCache.boss = null;
    for (let i = 0; i < 40; i++) part(e.x + rand(-20, 20), e.y + rand(-20, 20), rand(-50, 50), rand(-50, 50), '#9a9aa4', rand(.4, .9), 2);
  }
  switch (e.state) {
    case 'emerge': if ((e.scale = Math.min(1, e.scale + dt * 1.2)) >= 1 && e.st <= 0) e.state = 'idle'; break;
    case 'idle': e.ang += Math.sin(G.t * 1.3) * .6 * dt; bv[0] = Math.cos(e.ang) * 8; bv[1] = Math.sin(e.ang) * 8; break;
    case 'script': if (e.ax || e.ay) { bv[0] = e.ax; bv[1] = e.ay; steer(e.ax, e.ay, 8); } break;
    case 'chase':
      steer(dx, dy, 2.6);
      bv[0] = Math.cos(e.ang) * spd; bv[1] = Math.sin(e.ang) * spd;
      touch(1);
      if (e.st <= 0) {
        const pick = e.phase2 ? P2_MOVES[e.cycle++ % P2_MOVES.length] : ['slam', 'dash', 'spit'][e.cycle++ % 3];
        if (pick === 'slam') { e.state = 'slam'; e.st = .9 * k; }
        else if (pick === 'dash' || pick === 'chain') { e.state = 'aim'; e.st = .8 * k; e.ax = dx / d; e.ay = dy / d; e.chainOn = pick === 'chain'; e.chain = e.chainOn ? 2 : 0; }
        else if (pick === 'combo') { e.combo = 0; comboNext(e); }
        else if (pick === 'rain') { e.state = 'rear'; e.st = .75; }
        else { e.state = 'spit'; e.st = .65 * k; e.ax = Math.atan2(dy, dx); }
        Sound.telegraph();
      }
      break;
    case 'slam':
      if (e.st <= 0) {
        if (Math.hypot(dx, dy) < 64 + P.hr) hurtPlayer(30, e.x, e.y);
        ringFx(e.x, e.y, 64, '#e8d8c0', .35); animFx('fx_dust', e.x, e.y, .45, 2.2); G.shake = Math.max(G.shake, 5); G.hitstop = Math.max(G.hitstop, .05); Sound.slam();
        e.state = 'rest'; e.st = .9;
      }
      break;
    case 'aim':
      if (e.st > .4 * k) { e.ax = e.ax * .9 + dx / d * .1; e.ay = e.ay * .9 + dy / d * .1; }
      steer(e.ax, e.ay, 10);
      if (e.st <= 0) { const l = Math.hypot(e.ax, e.ay) || 1; e.ax /= l; e.ay /= l; e.state = 'dash'; e.st = e.chainOn ? .5 : .6; Sound.roar(); }
      break;
    case 'dash': {
      // 连冲：一共三下，中间只停一眨眼重新瞄准，最后一下最快
      const v = e.chainOn ? (e.chain ? 260 : 320) : 230;
      bv[0] = e.ax * v; bv[1] = e.ay * v; touch(1.1);
      const ox = e.x - ARENA.x, oy = e.y - ARENA.y;
      if (e.st <= 0 || (Math.hypot(ox, oy) > ARENA.r - 14 && ox * e.ax + oy * e.ay > 0)) {
        G.shake = Math.max(G.shake, 3);
        if (e.chain > 0) { e.chain--; e.state = 'aim'; e.st = .36; e.ax = dx / d; e.ay = dy / d; Sound.telegraph(); }
        else { e.state = 'rest'; e.st = e.chainOn ? 1.2 : .9; e.chainOn = false; }
      }
      break;
    }
    case 'combo': {
      // 快慢击：快、慢（蓄满了还压着不砸）、快，三下砸在韩立脚下
      const c = COMBO[e.combo], tx = e.tx - e.x, ty = e.ty - e.y, td = Math.hypot(tx, ty) || 1;
      steer(tx, ty, 8);
      if (td > 26) { const v = Math.min(240, (td - 20) / Math.max(.12, e.st)); bv[0] = tx / td * v; bv[1] = ty / td * v; }
      if (e.st <= 0) {
        if (Math.hypot(P.x - e.tx, P.y - e.ty) < c.r + P.hr) hurtPlayer(c.dmg, e.tx, e.ty);
        ringFx(e.tx, e.ty, c.r, c.slow ? '#ffb0a0' : '#e8d8c0', .35); animFx('fx_dust', e.tx, e.ty, .45, c.r / 30);
        G.shake = Math.max(G.shake, c.slow ? 7 : 4); G.hitstop = Math.max(G.hitstop, .05); Sound.slam();
        if (++e.combo < COMBO.length) comboNext(e); else { e.state = 'rest'; e.st = 1.1; }
      }
      break;
    }
    case 'rear':
      // 毒雨：昂头蓄力，往韩立四周泼十团毒液，落点先亮紫圈
      if (e.st <= 0) {
        for (let n = 0; n < 10; n++) {
          const a = Math.random() * TAU, rr = n ? rand(16, 72) : 0;
          let tx = P.x + Math.cos(a) * rr, ty = P.y + Math.sin(a) * rr; const ox = tx - ARENA.x, oy = ty - ARENA.y, od = Math.hypot(ox, oy), m = ARENA.r - 16;
          if (od > m) { tx = ARENA.x + ox / od * m; ty = ARENA.y + oy / od * m; }
          const b = enemyShot('venom', e.x, e.y, 0, 0, 0, 3);
          Object.assign(b, { sx: e.x, sy: e.y, tx, ty, t: 0, dur: .8 + n * .06 + rand(0, .15), life: 3, arc: 46, boom: 21 });
        }
        Sound.spit(); e.state = 'rest'; e.st = 1.2;
      }
      break;
    case 'spit':
      if (e.st <= 0) {
        const cones = e.phase2 ? [-.35, .35] : [0];
        for (const c of cones) for (let n = 0; n < 6; n++) {
          const a = e.ax + c + rand(-.35, .35), dist = rand(40, 110);
          const b = enemyShot('venom', e.x, e.y, a, 0, 0, 3);
          b.tx = e.x + Math.cos(a) * dist; b.ty = e.y + Math.sin(a) * dist; b.sx = e.x; b.sy = e.y; b.t = 0; b.dur = rand(.55, .9); b.life = 2;
        }
        Sound.spit(); e.state = 'rest'; e.st = .9;
      }
      break;
    case 'rest':
      // 歇着也不僵：慢慢绕着游，身子跟着动
      steer(-dy, dx, 1.4); bv[0] = Math.cos(e.ang) * 16; bv[1] = Math.sin(e.ang) * 16;
      if (e.st <= 0) { e.state = 'chase'; e.st = 2 * k; }
      break;
    case 'molt': if (e.st <= 0) { e.inv = false; e.phase2 = true; e.state = 'chase'; e.st = 1; } break;
  }
  if (G.phase === 'boss' || G.phase === 'cutscene') {
    const ox = e.x + bv[0] * dt - ARENA.x, oy = e.y + bv[1] * dt - ARENA.y, od = Math.hypot(ox, oy);
    if (od > ARENA.r - 12) { bv[0] -= ox / od * 80; bv[1] -= oy / od * 80; }
  }
  return bv;
}
function separate() {
  const E = enemies.live, terr = G.phase === 'roam' && REG.length > 0;
  for (let i = 0; i < E.length; i++) {
    const a = E[i]; if (a.dead || a.def.boss || a.owner || a.def.prop) continue;
    const n = nearby(a.x, a.y, a.r); let c = 0;
    for (let k = 0; k < n && c < 6; k++) {
      const j = NEAR[k]; if (j <= i) continue;
      const b = E[j]; if (b.def.boss || b.owner || b.def.prop) continue;
      const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r, d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      if (d2 < .01) { const nx = b.x + rand(-1, 1); if (!terr || b.lv === undefined || tOk(b, tIdx(nx, b.y))) b.x = nx; continue; }
      const d = Math.sqrt(d2), o = (rr - d) * .5 / d, wa = b.mass / (a.mass + b.mass), wb = 1 - wa;
      const ax = a.x - dx * o * wa, ay = a.y - dy * o * wa, bx = b.x + dx * o * wb, by = b.y + dy * o * wb;
      if (!terr || a.lv === undefined || tOk(a, tIdx(ax, ay))) { a.x = ax; a.y = ay; }
      if (!terr || b.lv === undefined || tOk(b, tIdx(bx, by))) { b.x = bx; b.y = by; }
      c++;
    }
  }
}

// ---------- 伤害 ----------
const KILL_COL = { rat: '#c8402a', toad: '#7ab8d8', beast: '#6a5a4a', centi: '#2a2026', lsdu: '#4a8a5a', lsjian: '#4a8a5a' };
function hitEnemy(e, dmg, kx, ky, cls, stamp) {
  if (e.owner) { e = e.owner; kx = ky = 0; }
  if (e.dead || e.inv) return false;
  if (G.phase === 'cutscene' && e.def.boss) return false;
  if (stamp) { if (e.stamp === stamp) return false; e.stamp = stamp; }
  if (e.type === 'feng' && e.umb && cls === 'ranged') { e.flash = .05; Sound.deflect(); if (++G.umbHits === 10) say('（这黄罗伞，飞剑法器一概打不进……）', '贴身打他，或者用天雷子、金光砖', 4.5); part(e.x + rand(-6, 6), e.y - 4, rand(-30, 30), -30, '#ffe080', .25, 1); return false; }
  let v = dmg;
  if (e.type === 'feng' && cls === 'heavy') v *= 5;
  if (e.stoneT > 0) v *= .4;
  const crit = Math.random() < .08; if (crit) v *= 1.8;
  e.hp -= v;
  if (!e.def.boss) e.flash = .08; else if (!(e.flashCd > 0)) { e.flash = .05; e.flashCd = .25; }
  if (!e.def.boss) { e.kx += kx / e.mass; e.ky += ky / e.mass; }
  // 伤害数字：同一只妖物 0.25 秒内挨的伤害合成一个数往上加（暴击单独冒黄字），打到的一定有数，又不会刷屏
  if (!G.noNum && !e.def.prop) {
    let n = e.num;
    if (!crit && n && !n.dead && n.oid === e.id && !n.crit && n.life > .3) n.v += Math.round(v);
    else {
      if (nums.live.length < 50) n = nums.get();
      else { n = nums.live[0]; for (const m of nums.live) if (m.life < n.life) n = m; }
      n.x = e.x + rand(-3, 3); n.y = e.y - e.r - 3; n.life = .55; n.v = Math.round(v); n.crit = crit; n.text = null; n.dead = false; n.oid = e.id;
      if (!crit) e.num = n;
    }
  }
  Sound.hit(cls === 'heavy');
  if (parts.live.length < 300) for (let k = 0; k < 2; k++) part(e.x + rand(-2, 2), e.y - 3 + rand(-2, 2), rand(-60, 60), rand(-60, 20), k ? '#ffffff' : '#ffe8b0', .14, 1);
  if (NS.fx_hit && fx.live.length < 40 && Math.random() < .25) animFx('fx_hit', e.x, e.y - 3, .16, 1);
  if (e.hp <= 0) killEnemy(e);
  return true;
}
function stampNew() { return ++G.stamp; }
// 金光砖·山岳：范围内的小怪直接压死；精英、Boss 照常吃伤害
function smite(x, y, r, dmg) {
  const st = stampNew(), n = nearby(x, y, r); let hit = 0;
  for (let k = 0; k < n; k++) {
    const e = enemies.live[NEAR[k]], t = e.owner || e, big = t.def.boss || t.def.elite, dx = e.x - x, dy = e.y - y, d = Math.hypot(dx, dy) || 1;
    G.noNum = !big; // 秒杀的小怪不冒伤害数字（数字是它剩下的血，看着乱）
    if (hitEnemy(e, big ? dmg : t.hp + 1, dx / d * 160, dy / d * 160, 'heavy', st)) hit++;
  }
  G.noNum = false;
  return hit;
}
function aoe(x, y, r, dmg, kb, cls, stamp = stampNew()) {
  const n = nearby(x, y, r); let hit = 0;
  for (let k = 0; k < n; k++) {
    const e = enemies.live[NEAR[k]], dx = e.x - x, dy = e.y - y, d = Math.hypot(dx, dy) || 1;
    if (hitEnemy(e, dmg, dx / d * kb, dy / d * kb, cls, stamp)) hit++;
  }
  return hit;
}
function killEnemy(e) {
  e.dead = true;
  if (e.def.prop) { breakProp(e); return; }
  if (e.def.boss || e.def.elite) G.hitstop = Math.max(G.hitstop, e.def.boss ? .17 : .034);
  if (e.type === 'jiao') {
    for (const p of enemies.live) if (p.owner === e) p.dead = true;
    G.boss = null; G.shake = 10; G.flashT = .15; G.phase = 'won'; G.bossDeathT = 1.6;
    puddles.length = 0; ebullets.clear(); for (const f of fx.live) if (f.kind === 'net') f.dead = true;
    for (const s of JIAO.segs) burst(s.x, s.y, '#22363a', 6, 60);
    JIAO.corpse = { segs: JIAO.segs.map(s => ({ x: s.x, y: s.y })), ang: e.ang, p2: e.phase2 };
    Sound.roar(); hudCache.boss = null;
    return;
  }
  G.kills++; G.streak++; G.streakT = 1.6;
  if ([50, 150, 300].includes(G.streak)) banner(`连斩 ×${G.streak}`);
  if (e.def.xp) dropGem(e.x, e.y, e.def.xp);
  const col = KILL_COL[e.type] || '#8a3a2a';
  burst(e.x, e.y, col, e.def.boss ? 30 : e.def.elite ? 10 : 4, e.def.boss ? 90 : 50);
  Sound.kill();
  if (e.def.elite) dropItem('bag', e.x, e.y);
  else if (Math.random() < 1 / 220) dropItem('pill', e.x, e.y);
  if (e.type === 'feng') {
    G.fengDead = true; G.feng = null; G.shake = 8; hudCache.boss = null;
    dropItem('boots', e.x - 8, e.y); dropItem('bigbag', e.x + 8, e.y);
    banner('封岳伏诛 · 禁制已破', true);
  }
}
// ---------- 场景物件 ----------
const PROP_COL = { lantern: ['#6a6468', '#ffb050', '#3a3438'], jar: ['#7a5236', '#a87a4a', '#3a2418'], crystal: ['#4ac0e0', '#a0f0ff', '#8a6ad8'] };
function addProp(kind, x, y, arena) { const e = spawnEnemy('prop', x, y); e.kind = kind; e.arena = !!arena; G.propN++; return e; }
// 沿路摆：雾林石灯、浅滩陶瓮、碎岩谷灵石矿；禁制和洞口附近不放
function spawnProps() {
  for (let y = 170; y < BOTTOM_Y - 140; y += 120) {
    if (GATES.some(gt => Math.abs(y - gt.y) < 60) || Math.random() < .2) continue;
    const x = rand(-HALF + 50, HALF - 50), yy = y + rand(-30, 30), kind = yy < 1600 ? 'lantern' : yy < 3200 ? 'jar' : 'crystal';
    if (terrBusy(x, yy, 14) || solidNear(x, yy, 12) || enemies.live.some(e => e.def.prop && Math.hypot(e.x - x, e.y - yy) < 80)) continue;
    addProp(kind, x, yy);
  }
}
function breakProp(e) {
  G.propN--;
  const c = PROP_COL[e.kind] || PROP_COL.jar;
  burst(e.x, e.y - 4, c[0], 10, 70); burst(e.x, e.y - 4, c[1], 6, 50); burst(e.x, e.y, c[2], 4, 40);
  if (e.kind === 'crystal') addFx('flash', e.x, e.y - 4, { r: 12, col: '120,220,255', life: .2, max: .2 });
  Sound.hit(true);
  if (e.arena) { dropItem('pill', e.x, e.y); return; }
  const r = Math.random();
  if (r < .2) dropItem('pill', e.x, e.y);
  else if (r < .32) dropItem('lingzhu', e.x, e.y);
  else if (r < .4) dropItem('leizhu', e.x, e.y);
  else dropGem(e.x, e.y, Math.round(8 + Math.max(0, e.y) / 300));
}
function drawCrystal(x, y, white, k = 1) {
  const c = col => white ? '#fff6e8' : col;
  glow(x, y - 5, 9 * k, '120,220,255');
  g.fillStyle = c('#3a3438'); g.fillRect(x - 6, y + 1, 13, 3);
  g.fillStyle = c('#2a8ab0'); g.fillRect(x - 1, y - 12, 4, 14);
  g.fillStyle = c('#a0f0ff'); g.fillRect(x - 1, y - 12, 1, 13);
  g.fillStyle = c('#6a4ab8'); g.fillRect(x - 5, y - 6, 3, 8); g.fillRect(x + 4, y - 8, 3, 10);
  g.fillStyle = c('#c0a8ff'); g.fillRect(x - 5, y - 6, 1, 7); g.fillRect(x + 4, y - 8, 1, 9);
}
function drawProp(e) {
  const x = Math.round(e.rx), y = Math.round(e.ry), white = e.flash > 0, k = e.kind;
  if (NS['brk_' + k]) { shadowAt(x, y + 5, 12); drawNS('brk_' + k, 0, x, y + 5, false, white); return; }
  const c = col => white ? '#fff6e8' : col;
  shadowAt(x, y + 5, 10);
  if (k === 'lantern') {
    // 石灯：底座、灯柱、灯室（暖光闪）、顶盖
    glow(x + .5, y - 6, 10, '255,170,80');
    g.fillStyle = c('#4a4448'); g.fillRect(x - 4, y + 2, 9, 3);
    g.fillStyle = c('#6a6468'); g.fillRect(x - 1, y - 3, 3, 5);
    g.fillStyle = c('#5a5458'); g.fillRect(x - 4, y - 9, 9, 6);
    g.fillStyle = white ? '#fff6e8' : `rgb(255,${(170 + Math.sin(G.t * 9 + e.seed) * 40) | 0},80)`; g.fillRect(x - 2, y - 8, 5, 4);
    g.fillStyle = c('#3a3438'); g.fillRect(x - 6, y - 12, 13, 3); g.fillRect(x - 1, y - 14, 3, 2);
  } else if (k === 'jar') {
    // 陶瓮：鼓腹、窄口、封泥
    g.fillStyle = c('#5a3a28'); g.fillRect(x - 5, y - 6, 11, 10); g.fillRect(x - 4, y + 4, 9, 1); g.fillRect(x - 4, y - 7, 9, 1);
    g.fillStyle = c('#7a5236'); g.fillRect(x - 4, y - 5, 3, 8);
    g.fillStyle = c('#a87a4a'); g.fillRect(x - 5, y - 2, 11, 1);
    g.fillStyle = c('#3a2418'); g.fillRect(x - 2, y - 10, 5, 3);
    g.fillStyle = c('#6a6a50'); g.fillRect(x - 3, y - 11, 7, 2);
  } else drawCrystal(x, y, white);
}
// 聚灵珠：满地灵气全部吸来；天雷珠：屏幕里的妖物各挨一道雷
function useOrb(kind) {
  if (kind === 'lingzhu') {
    for (const d of drops.live) if (d.kind === 'gem') { d.pull = true; d.sp = Math.max(d.sp, 120); }
    say('（聚灵珠……四周的灵气都过来了。）', '', 2.2); Sound.evolve(); burst(P.x, P.y, '#9af0d0', 16, 70);
    return;
  }
  G.flashT = .18; Sound.seed(); Sound.brickHit();
  const st = stampNew(); let n = 0;
  for (const e of enemies.live) if (!e.dead && !e.owner && !e.def.prop && inView(e)) {
    if (n++ < 10) addFx('bolt', e.x, e.y, { life: .28, max: .28, pts: boltPts(e.x, e.y) });
    hitEnemy(e, e.def.boss ? 150 : 120, 0, 0, 'heavy', st);
  }
  say('（天雷珠！）', '', 1.6);
}
function dropGem(x, y, v) {
  if (drops.live.length >= 220) {
    // 珠子太多时并入离掉落点最近的一颗，免得经验落在够不着的地方
    let o = null, bd = 1e9;
    for (const d of drops.live) if (d.kind === 'gem' && !d.dead) { const dd = (d.x - x) ** 2 + (d.y - y) ** 2; if (dd < bd) { bd = dd; o = d; } }
    if (o) { o.v += v; return; }
  }
  const d = drops.get(); Object.assign(d, { kind: 'gem', x, y, px: x, py: y, v, pull: false, sp: 0, age: 0 });
}
function dropItem(kind, x, y) {
  const ti = G.phase === 'roam' ? tIdx(x, y) : -1;
  if (ti >= 0 && TKIND[ti] === 1) { const o = { x, y, lv: 0 }; settle(o); x = o.x; y = o.y; }
  const d = drops.get(); Object.assign(d, { kind, x, y, px: x, py: y, v: 0, pull: false, sp: 0 }); return d; }

// ---------- 武器 ----------
function densest(range) {
  let best = null, bestN = -1; const E = enemies.live;
  if (!E.length) return null;
  for (let k = 0; k < 14; k++) {
    const e = E[(Math.random() * E.length) | 0];
    if (e.dead || e.owner || e.def.prop || Math.abs(e.x - P.x) > range || Math.abs(e.y - P.y) > range * 1.6) continue;
    const n = nearby(e.x, e.y, 30);
    if (n > bestN) { bestN = n; best = e; }
  }
  return best || nearestN(1, range * 1.5)[0];
}
const best = [], bestD = [];
function nearestN(n, maxD) {
  for (let k = 0; k < n; k++) { best[k] = null; bestD[k] = maxD * maxD; }
  for (const e of enemies.live) {
    if (e.dead || e.inv || e.def.prop) continue;
    const d = (e.x - P.x) ** 2 + (e.y - P.y) ** 2;
    for (let k = 0; k < n; k++) if (d < bestD[k]) {
      for (let m = n - 1; m > k; m--) { best[m] = best[m - 1]; bestD[m] = bestD[m - 1]; }
      best[k] = e; bestD[k] = d; break;
    }
  }
  best.length = n; return best;
}
function inView(e) { return Math.abs(e.x - P.x) < VW / 2 && Math.abs(e.y - P.y) < VH / 2; }
function randomInView() {
  const E = enemies.live; if (!E.length) return null;
  for (let k = 0; k < 12; k++) { const e = E[(Math.random() * E.length) | 0]; if (!e.dead && !e.inv && !e.def.prop && inView(e)) return e; }
  return nearestN(1, 400)[0];
}
function newShot(kind, x, y, vx, vy, o) {
  const s = shots.get();
  Object.assign(s, { kind, x, y, px: x, py: y, vx, vy, life: 2, dmg: 0, pierce: 0, target: null, tid: 0, r: 3, state: '', t: 0, dur: 0, cls: 'ranged', ox: x, oy: y, tx: 0, ty: 0, from: null }, o);
  s.hits.length = 0;
  return s;
}
// 剧情、开场、结局、通关：不打架的时候
function calmPhase() { return G.phase === 'cutscene' || G.phase === 'intro' || G.phase === 'ending' || G.phase === 'won'; }
function updateWeapons(dt) {
  for (const w of G.wlist) {
    const lv = G.lv[w.id], i = lv - 1, s = WSTAT[w.id], evo = !!G.evo[w.id], cd = G.cdMul;
    switch (w.id) {
      case 'blink': {
        if ((w.t -= dt) > 0) break;
        // 劈向最近的妖物（跑着也一样，追在身后的也砍得到）；附近没有才朝面朝方向
        const r = evo ? 44 : s.r[i], dmg = evo ? 34 : s.dmg[i];
        let ax = P.fx, ay = P.fy;
        const n = nearestN(1, r + 36)[0];
        if (n) { const dx = n.x - P.x, dy = n.y - P.y, d = Math.hypot(dx, dy) || 1; ax = dx / d; ay = dy / d; if (!P.moving) P.face = dx < 0 ? -1 : 1; }
        const base = Math.atan2(ay, ax);
        const dirs = evo ? 4 : 1, stamp = stampNew();
        for (let k = 0; k < dirs; k++) {
          const a = base + k * Math.PI / 2;
          const n = nearby(P.x, P.y, r + 4);
          for (let q = 0; q < n; q++) {
            const e = enemies.live[NEAR[q]]; let da = Math.atan2(e.y - P.y, e.x - P.x) - a; da = Math.atan2(Math.sin(da), Math.cos(da));
            if (Math.abs(da) < 1.35 || Math.hypot(e.x - P.x, e.y - P.y) < e.r + 6) hitEnemy(e, dmg, Math.cos(a) * 90, Math.sin(a) * 90, 'melee', stamp);
          }
          addFx('slash', P.x, P.y, { a, r, life: .14, max: .14, evo });
          if (evo) newShot('qi', P.x, P.y, Math.cos(a) * 150, Math.sin(a) * 150, { life: .9, dmg: 20, pierce: 99, r: 6, ang: a });
        }
        Sound.slash();
        w.t = s.cd[i] * cd;
        break;
      }
      case 'blades': {
        if (evo) {
          // 子母刃·八刃：八柄子刃一直在妖群里追着穿来穿去，打中一只就换下一只，不回手（飞出太远才绕回身边）
          const n = 8 + G.extra * 2;
          w.hunters = (w.hunters || []).filter(h => h.kind === 'hunter' && !h.dead && shots.live.includes(h));
          while (w.hunters.length < n) { const a = rand(0, TAU); w.hunters.push(newShot('hunter', P.x, P.y, Math.cos(a) * 140, Math.sin(a) * 140, { life: 1e9, r: 5, pierce: 999, retarget: 0, seed: rand(0, TAU), last: 0 })); }
          for (const h of w.hunters) h.dmg = s.dmg[i] + 6;
          break;
        }
        if (w.queue > 0) {
          if ((w.qt -= dt) <= 0) {
            const tg = w.targets[(w.fired++) % Math.max(1, w.targets.length)];
            if (tg) { newShot('knife', P.x, P.y, 0, 0, { target: tg, tid: tg.id, state: 'out', life: 2.6, dmg: s.dmg[i], r: 3, pierce: 99 }); Sound.knife(); }
            w.queue--; w.qt = .07;
          }
        } else if ((w.t -= dt) <= 0) {
          const n = s.n[i] + G.extra;
          const ts = nearestN(Math.min(8, n), 130).filter(Boolean);
          if (!ts.length) { w.t = .2; break; }
          w.targets = ts.slice(); w.queue = n; w.qt = 0; w.fired = 0;
          w.t = s.cd[i] * cd;
        }
        break;
      }
      case 'brick': {
        if ((w.t -= dt) > 0) break;
        const c = densest(120); if (!c) { w.t = .3; break; }
        const r = evo ? 80 : s.r[i], dmg = evo ? s.dmg[i] * 2 : s.dmg[i];
        addFx('brick', c.x, c.y, { r, dmg, life: .45, max: .45, evo, done: false });
        Sound.brickPre();
        w.t = (evo ? 6.5 : s.cd[i]) * cd;
        break;
      }
      case 'seed': {
        if ((w.t -= dt) > 0) break;
        const n = s.n[i] + G.extra + (evo ? 1 : 0);
        let any = false;
        for (let k = 0; k < n; k++) {
          const tg = k === 0 ? densest(110) : randomInView(); if (!tg) break; any = true;
          newShot('seed', P.x, P.y, 0, 0, { tx: tg.x, ty: tg.y, dur: .55, t: -k * (evo ? .15 : .05), life: 2, dmg: s.dmg[i], rad: s.r[i], cls: 'heavy' });
        }
        if (!any) { w.t = .3; break; }
        if (evo) for (let k = 0; k < 6; k++) {
          const tg = randomInView(); if (!tg) break;
          const a = Math.atan2(tg.y - P.y, tg.x - P.x) + rand(-.3, .3);
          newShot('bead', P.x, P.y, Math.cos(a) * 120, Math.sin(a) * 120, { target: tg, tid: tg.id, life: 1.4, dmg: 10, pierce: 0, r: 3 });
        }
        w.t = (evo ? 2.2 : s.cd[i]) * cd;
        break;
      }
      case 'thread': {
        if (evo) {
          // 无影丝（改）：不停地一根接一根横斩，每根都穿过视野里一只妖物
          if ((w.t -= dt) > 0) break;
          w.t = .13 * cd;
          const tg = randomInView(); if (!tg) { w.t = .2; break; }
          const a = Math.random() * Math.PI;
          lineHit(tg.x, tg.y, a, Math.hypot(VW, VH), s.dmg[i], stampNew(), false);
          addFx('thread', tg.x, tg.y, { a, life: .32, max: .32, evo: true });
          if ((w.snd = (w.snd || 0) + 1) % 3 === 0) Sound.thread();
          break;
        }
        if ((w.t -= dt) > 0) break;
        const n = s.n[i] + G.extra; let any = false;
        for (let k = 0; k < n; k++) {
          const tg = randomInView(); if (!tg) break; any = true;
          const a = Math.random() * Math.PI, stamp = stampNew();
          lineHit(tg.x, tg.y, a, Math.hypot(VW, VH), s.dmg[i], stamp, false);
          addFx('thread', tg.x, tg.y, { a, life: .18, max: .18 });
        }
        if (any) Sound.thread();
        w.t = any ? s.cd[i] * cd : .3;
        break;
      }
      case 'shield': {
        const { n, R, sc, dmg } = shieldGeo(i, evo), kb = evo ? 160 : 110;
        for (let k = 0; k < n; k++) {
          const a = G.t * s.w[i] + k / n * TAU, x = P.x + Math.cos(a) * R, y = P.y + Math.sin(a) * R;
          const m = nearby(x, y, 5 * sc);
          for (let q = 0; q < m; q++) {
            const e = enemies.live[NEAR[q]], tgt = e.owner || e; if (tgt.shieldCd > 0) continue; tgt.shieldCd = .35;
            const dx = e.x - P.x, dy = e.y - P.y, d = Math.hypot(dx, dy) || 1;
            if (hitEnemy(e, dmg, dx / d * kb, dy / d * kb, 'melee')) Sound.shield();
          }
        }
        break;
      }
      case 'fire': {
        if ((w.t -= dt) > 0) break;
        const n = (evo ? 8 : s.n[i]) + G.extra;
        const ts = nearestN(Math.min(n, 4), 160).filter(Boolean);
        if (!ts.length) { w.t = .2; break; }
        const base = Math.atan2(ts[0].y - P.y, ts[0].x - P.x);
        for (let k = 0; k < n; k++) {
          const a = evo ? base + (k - (n - 1) / 2) * .13 : Math.atan2(ts[k % ts.length].y - P.y, ts[k % ts.length].x - P.x) + (k >= ts.length ? rand(-.2, .2) : 0);
          newShot('fire', P.x, P.y, Math.cos(a) * 110, Math.sin(a) * 110, { life: 1.5, dmg: evo ? 30 : s.dmg[i], r: 3, pierce: 0 });
        }
        Sound.fire();
        w.t = (evo ? 1.2 : s.cd[i]) * cd;
        break;
      }
      case 'sword': {
        if (evo && (w.g = (w.g || 0) - dt) <= 0) {
          const c = densest(130);
          if (c) {
            const a = Math.atan2(c.y - P.y, c.x - P.x);
            newShot('giant', P.x - Math.cos(a) * 30, P.y - Math.sin(a) * 30, Math.cos(a) * 260, Math.sin(a) * 260, { life: 1.3, dmg: 60, pierce: 999, r: 8, ang: a });
            Sound.giant(); w.g = 2.5 * cd;
          } else w.g = .3;
        }
        if ((w.t -= dt) > 0) break;
        const n = s.n[i] + G.extra;
        const ts = nearestN(Math.min(n, 4), 170).filter(Boolean);
        if (!ts.length) { w.t = .2; break; }
        for (let k = 0; k < n; k++) {
          const tg = ts[k % ts.length], a = Math.atan2(tg.y - P.y, tg.x - P.x) + (k >= ts.length ? rand(-.5, .5) : 0), sp = s.sp[i];
          newShot('sword', P.x, P.y, Math.cos(a) * sp, Math.sin(a) * sp, { target: tg, tid: tg.id, life: 1.6, dmg: s.dmg[i], pierce: 1, r: 3, sp });
        }
        Sound.sword();
        w.t = s.cd[i] * cd;
        break;
      }
      case 'flag': {
        if (evo) {
          if ((w.t -= dt) <= 0) { w.t = 2.6; w.lash = .5; w.stamp = stampNew(); Sound.flag(); if (NS.fx_qingjiao_lash) animFx('fx_qingjiao_lash', P.x, P.y, .45, Math.max(1, Math.round(74 * 2 * S / NS.fx_qingjiao_lash.w))); }
          if (w.lash > 0) w.lash -= dt;
          const R_ = flagR(w);
          for (let k = 0; k < 10; k += 2) {
            const a = G.t * 2.4 - k * .2, x = P.x + Math.cos(a) * R_, y = P.y + Math.sin(a) * R_;
            const m = nearby(x, y, k === 0 ? 9 : 7);
            for (let q = 0; q < m; q++) {
              const e = enemies.live[NEAR[q]], tgt = e.owner || e;
              if (w.lash > 0) hitEnemy(e, 36, Math.cos(a) * 150, Math.sin(a) * 150, 'melee', w.stamp);
              else if (!(tgt.flagCd > 0)) { tgt.flagCd = .4; hitEnemy(e, 20, Math.cos(a) * 60, Math.sin(a) * 60, 'melee'); }
            }
          }
          break;
        }
        if (w.sweep > 0) {
          w.sweep -= dt;
          const f = 1 - w.sweep / .45, a = w.a0 + f * TAU, len = s.len[i];
          w.cur = a;
          const n = nearby(P.x + Math.cos(a) * len / 2, P.y + Math.sin(a) * len / 2, len / 2 + 2);
          for (let q = 0; q < n; q++) {
            const e = enemies.live[NEAR[q]];
            if (segDist(e.x, e.y, P.x, P.y, P.x + Math.cos(a) * len, P.y + Math.sin(a) * len) < e.r + 3) hitEnemy(e, s.dmg[i], Math.cos(a + 1.57) * 70, Math.sin(a + 1.57) * 70, 'melee', w.stamp);
          }
          break;
        }
        if ((w.t -= dt) > 0) break;
        w.sweep = .45; w.a0 = Math.atan2(P.fy, P.fx); w.stamp = stampNew(); Sound.flag();
        w.t = s.cd[i] * cd;
        break;
      }
    }
  }
}
function shieldGeo(i, evo) { const s = WSTAT.shield; return evo ? { n: 4, R: 34, sc: 2.2, dmg: 48 } : { n: s.n[i], R: s.R[i], sc: s.s[i], dmg: s.dmg[i] }; }
function segDist(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - x0) * dx + (py - y0) * dy) / l2, 0, 1);
  return Math.hypot(px - (x0 + dx * t), py - (y0 + dy * t));
}
// 丝线：沿一条直线命中；both=true 时以 (x,y) 为中点向两边各延伸 len
function lineHit(x, y, a, len, dmg, stamp, both) {
  const cx = Math.cos(a), cy = Math.sin(a);
  const x0 = x - cx * len, y0 = y - cy * len, x1 = x + cx * len, y1 = y + cy * len;
  for (const e of enemies.live) {
    if (e.dead || (!both && !inView(e))) continue;
    if (both && Math.hypot(e.x - x, e.y - y) > len + 10) continue;
    if (segDist(e.x, e.y, x0, y0, x1, y1) < e.r + 3) hitEnemy(e, dmg, 0, 0, 'ranged', stamp);
  }
}
function updateShots(dt) {
  for (const p of shots.live) {
    if (p.dead) continue;
    if ((p.life -= dt) <= 0) { p.dead = true; continue; }
    switch (p.kind) {
      case 'knife': {
        let tg = p.target;
        if (p.state === 'out') {
          if (!tg || tg.dead || tg.id !== p.tid) {
            const n = nearestN(1, 90)[0];
            if (n && Math.hypot(n.x - p.x, n.y - p.y) < 100) { p.target = tg = n; p.tid = n.id; } else { p.state = 'back'; p.hits.length = 0; break; }
          }
          const dx = tg.x - p.x, dy = tg.y - p.y, d = Math.hypot(dx, dy) || 1;
          p.vx = dx / d * 165; p.vy = dy / d * 165;
          p.x += p.vx * dt; p.y += p.vy * dt;
          if (d < tg.r + 3) { hitEnemy(tg, p.dmg, p.vx / d * 0 + dx / d * 40, dy / d * 40, 'ranged'); p.state = 'back'; p.hits.length = 0; p.hits.push((tg.owner || tg).id); }
        } else {
          const dx = P.x - p.x, dy = P.y - p.y, d = Math.hypot(dx, dy) || 1;
          p.vx = dx / d * 190; p.vy = dy / d * 190; p.x += p.vx * dt; p.y += p.vy * dt;
          if (d < 6) { p.dead = true; break; }
          shotHits(p, 'ranged', 30);
        }
        break;
      }
      case 'hunter': {
        const calm = calmPhase();
        if (calm) p.target = null;
        let tg = p.target;
        if (tg && (tg.dead || tg.id !== p.tid)) tg = p.target = null;
        if (!tg && !calm && (p.retarget -= dt) <= 0) {
          p.retarget = .1;
          for (let k = 0; k < 6; k++) { const e = randomInView(); if (e && e.id !== p.last && Math.hypot(e.x - P.x, e.y - P.y) < 170) { tg = p.target = e; p.tid = e.id; break; } }
        }
        let wx, wy;
        if (tg) { wx = tg.x - p.x; wy = tg.y - p.y; }
        else { const a = G.t * 2 + p.seed; wx = P.x + Math.cos(a) * 40 - p.x; wy = P.y + Math.sin(a) * 40 - p.y; }
        const cur = Math.atan2(p.vy, p.vx); let da = Math.atan2(wy, wx) - cur; da = Math.atan2(Math.sin(da), Math.cos(da));
        const na = cur + clamp(da, -10 * dt, 10 * dt), sp = tg ? 220 : 160;
        p.vx = Math.cos(na) * sp; p.vy = Math.sin(na) * sp; p.x += p.vx * dt; p.y += p.vy * dt;
        if (Math.hypot(p.x - P.x, p.y - P.y) > 190) p.target = null;
        const m = calm ? 0 : nearby(p.x, p.y, p.r);
        for (let q = 0; q < m; q++) {
          const e = enemies.live[NEAR[q]], t = e.owner || e; if (t.bladeCd > 0) continue; t.bladeCd = .2;
          if (hitEnemy(e, p.dmg, p.vx / sp * 40, p.vy / sp * 40, 'ranged')) { if (Math.random() < .25) Sound.knife(); if (t === tg) { p.last = t.id; p.target = null; p.retarget = .06; } }
        }
        break;
      }
      case 'sword': case 'bead': {
        const tg = p.target;
        if (tg && !tg.dead && tg.id === p.tid) {
          const a = Math.atan2(p.vy, p.vx), want = Math.atan2(tg.y - p.y, tg.x - p.x);
          let da = want - a; da = Math.atan2(Math.sin(da), Math.cos(da));
          const na = a + clamp(da, -6 * dt, 6 * dt), sp = Math.hypot(p.vx, p.vy);
          p.vx = Math.cos(na) * sp; p.vy = Math.sin(na) * sp;
        }
        p.x += p.vx * dt; p.y += p.vy * dt;
        shotHits(p, 'ranged', 60);
        break;
      }
      case 'fire':
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (Math.random() < .6) part(p.x + rand(-1, 1), p.y + rand(-1, 1), -p.vx * .1, -p.vy * .1, Math.random() < .5 ? '#ffb040' : '#ff6020', .22, 1);
        if (nearby(p.x, p.y, p.r) > 0) {
          const e = enemies.live[NEAR[0]];
          if (e.type === 'feng' && e.umb) { hitEnemy(e, 0, 0, 0, 'ranged'); p.dead = true; break; }
          aoe(p.x, p.y, 10, p.dmg, 60, 'ranged'); burst(p.x, p.y, '#f0a040', 8, 60); if (NS.fx_fire_big) animFx('fx_fire_big', p.x, p.y - 4, .32, .55); else animFx('fx_fire', p.x, p.y, .3, .85); addFx('flash', p.x, p.y, { r: 11, col: '255,150,50', life: .14, max: .14 }); ringFx(p.x, p.y, 10, '#f0a040', .2); p.dead = true;
        }
        break;
      case 'qi': case 'giant':
        p.x += p.vx * dt; p.y += p.vy * dt;
        shotHits(p, 'ranged', p.kind === 'giant' ? 120 : 50);
        break;
      case 'seed': {
        p.t += dt; if (p.t < 0) { p.x = P.x; p.y = P.y; p.ox = P.x; p.oy = P.y; break; }
        const f = Math.min(1, p.t / p.dur);
        p.x = lerp(p.ox, p.tx, f); p.y = lerp(p.oy, p.ty, f) - Math.sin(f * Math.PI) * 18;
        if (f >= 1) {
          const n = aoe(p.tx, p.ty, p.rad, p.dmg, 90, 'heavy');
          // 不震屏、不顿帧（一次扔好几颗，连着震太晃）；靠闪光和雷光撑表现
          ringFx(p.tx, p.ty, p.rad, '#9ac0ff', .3); addFx('bolt', p.tx, p.ty, { life: .28, max: .28, pts: boltPts(p.tx, p.ty) });
          addFx('flash', p.tx, p.ty, { r: p.rad, col: '150,190,255', life: .2, max: .2 });
          burst(p.tx, p.ty, '#c0d8ff', 10, 80);
          Sound.seed(); p.dead = true;
        }
        break;
      }
      case 'ring': {
        const boss = G.boss;
        if (p.state === 'out') {
          if (!boss) { p.state = 'back'; break; }
          const dx = boss.x - p.x, dy = boss.y - p.y, d = Math.hypot(dx, dy) || 1;
          p.x += dx / d * 170 * dt; p.y += dy / d * 170 * dt;
          if (d < 10) { hitEnemy(boss, p.dmg, 0, 0, 'ranged'); p.state = 'back'; burst(p.x, p.y, '#ff8040', 6, 50); }
        } else {
          const n = p.from, dx = n.x - p.x, dy = n.y - p.y, d = Math.hypot(dx, dy) || 1;
          p.x += dx / d * 170 * dt; p.y += dy / d * 170 * dt;
          if (d < 6) p.dead = true;
        }
        break;
      }
    }
  }
}
function shotHits(p, cls, kb) {
  const n = nearby(p.x, p.y, p.r);
  for (let k = 0; k < n; k++) {
    const e = enemies.live[NEAR[k]], id = (e.owner || e).id;
    if (p.hits.includes(id)) continue;
    p.hits.push(id);
    const l = Math.hypot(p.vx, p.vy) || 1;
    const blocked = (e.owner || e).type === 'feng' && (e.owner || e).umb && cls === 'ranged';
    hitEnemy(e, p.dmg, p.vx / l * kb, p.vy / l * kb, cls);
    if (blocked) { p.dead = true; break; }
    if (--p.pierce < 0) { p.dead = true; break; }
  }
}
function updateEBullets(dt) {
  for (const b of ebullets.live) {
    if ((b.life -= dt) <= 0) { b.dead = true; continue; }
    if (b.kind === 'venom' || b.kind === 'fog') {
      b.t += dt; const f = Math.min(1, b.t / b.dur);
      b.x = lerp(b.sx, b.tx, f); b.y = lerp(b.sy, b.ty, f) - Math.sin(f * Math.PI) * b.arc;
      if (f >= 1 && b.boom) { if (Math.hypot(P.x - b.tx, P.y - b.ty) < 12 + P.hr) hurtPlayer(b.boom, b.tx, b.ty); burst(b.tx, b.ty, '#b070e0', 6, 50); }
      if (f >= 1) { puddles.push(b.kind === 'fog' ? { x: b.tx, y: b.ty, r: 15, life: 3.5, tick: .3, dmg: 4, fog: true } : { x: b.tx, y: b.ty, r: 11, life: 4.5, tick: 0, dmg: 9 }); b.dead = true; }
      continue;
    }
    if (b.kind === 'fu') {
      const a = Math.atan2(b.vy, b.vx), want = Math.atan2(P.y - b.y, P.x - b.x);
      let da = want - a; da = Math.atan2(Math.sin(da), Math.cos(da));
      const na = a + clamp(da, -2 * dt, 2 * dt); b.vx = Math.cos(na) * 45; b.vy = Math.sin(na) * 45;
    }
    b.x += b.vx * dt; b.y += b.vy * dt;
    const tc = TRAIL[b.kind]; if (tc && Math.random() < .5) part(b.x + rand(-1, 1), b.y + rand(-1, 1), 0, 0, tc, .25, 1);
    if ((b.x - P.x) ** 2 + (b.y - P.y) ** 2 < (P.hr + b.r) ** 2) { if (b.slow && P.inv <= 0 && !P.hidden) P.slowT = b.slow; hurtPlayer(b.dmg, b.x - b.vx, b.y - b.vy); b.dead = true; }
  }
}
function updatePuddles(dt) {
  for (let i = puddles.length - 1; i >= 0; i--) {
    const p = puddles[i];
    if ((p.life -= dt) <= 0) { puddles.splice(i, 1); continue; }
    if ((p.tick -= dt) <= 0 && Math.hypot(P.x - p.x, P.y - p.y) < p.r + P.hr) { p.tick = .5; hurtPlayer(p.dmg, p.x, p.y); }
  }
}
function updateDrops(dt) {
  for (const d of drops.live) {
    if (d.dead) continue;
    const dx = P.x - d.x, dy = P.y - d.y, dist = Math.hypot(dx, dy) || 1;
    if (d.kind === 'gem') {
      d.age += dt;
      // 被甩在身后太远的灵气按一半收走
      if (G.phase === 'roam' && dist > 520) { d.dead = true; gainXp(d.v * .5); continue; }
      // 灵气放久了会自己飘向韩立：别让经验卡在没捡的珠子上
      if (!d.pull && (dist < G.magnet || d.age > 4)) d.pull = true;
      if (d.pull) { d.sp = Math.min(d.sp + 700 * dt, 400); d.x += dx / dist * d.sp * dt; d.y += dy / dist * d.sp * dt; }
    }
    if (dist < P.hr + 6 && G.mode === 'play' && G.phase !== 'cutscene') { d.dead = true; collect(d); }
  }
}
const HERBS = [{ name: '玉髓芝', col: '#e8f4ff', glow: '220,240,255' }, { name: '紫猴花', col: '#c070ff', glow: '190,100,255' }, { name: '天灵果', col: '#ffd060', glow: '255,210,90' }];
function collect(d) {
  switch (d.kind) {
    case 'gem':
      G.pickStep = G.t - G.pickT < .6 ? G.pickStep + 1 : 0; G.pickT = G.t;
      Sound.pickup(G.pickStep); gainXp(d.v); break;
    case 'lingzhu': case 'leizhu': useOrb(d.kind); break;
    case 'pill': P.hp = Math.min(P.maxHp, P.hp + 25); Sound.levelUp(); burst(P.x, P.y, '#ff8080', 8, 40); floatText(P.x, P.y - 12, '+25'); break;
    case 'herb': { const h = HERBS[d.herb || 0]; P.hp = Math.min(P.maxHp, P.hp + 12); gainXp(120); Sound.pickup(G.pickStep++); burst(d.x, d.y, h.col, 8, 40); floatText(d.x - 6, d.y - 10, h.name); G.herbs[d.herb || 0]++; break; }
    case 'bag': G.chests.push({ title: '储物袋' }); break;
    case 'bigbag': G.chests.push({ title: '封岳的储物袋', n: 3 }); break;
    case 'rare': {
      // 珍稀药草：服下回血，修为精进多悟一门功法；武器满级且配对齐了就直接进化
      burst(d.x, d.y, '#f0d040', 12, 50); P.hp = Math.min(P.maxHp, P.hp + 20);
      const ev = tryEvolve();
      if (ev) { banner(`进化 · ${WEAPONS[ev].evo}`, true, '服下珍稀药草，功法大成'); Sound.evolve(); G.flashT = .15; }
      else { G.pending++; G.herbPick = true; }
      break;
    }
    case 'boots': G.boots = true; recompute(); say('（封岳的踏云靴……身子轻快多了。）', '移动速度永久提升', 3); Sound.evolve(); break;
  }
}
// 浅处灵气有限：雾林最多修到 15 级（五层·3/3），浅滩 27 级（九层·3/3），按走到过的最深处算
function levelCap() { return G.maxDepth < 1600 ? 15 : G.maxDepth < 3200 ? 27 : 99; }
function gainXp(v) {
  G.xp += v * G.xpMul; G.xpTotal = (G.xpTotal || 0) + v * G.xpMul;
  if (G.phase === 'roam' && G.level >= levelCap() && G.xp >= G.xpNext) {
    G.xp = G.xpNext - .01;
    if (!(G.capSayT > G.t)) { G.capSayT = G.t + 25; say('此地灵气，只够修到这一步了。', '得往禁地深处去，找更高阶的灵药'); }
  }
  while (G.xp >= G.xpNext) { G.xp -= G.xpNext; G.level++; G.xpNext = xpNeed(G.level); G.pending++; P.hp = Math.min(P.maxHp, P.hp + P.maxHp * .08); }
}

// ---------- 南宫婉 / 剧情 NPC ----------
function updateNpcs(dt) {
  for (let i = npcs.length - 1; i >= 0; i--) if (npcs[i].gone) npcs.splice(i, 1);
  for (const n of npcs) {
    if (n.cast > 0) n.cast -= dt;
    if (n.tx !== undefined && !n.down) {
      const dx = n.tx - n.x, dy = n.ty - n.y, d = Math.hypot(dx, dy), sp = n.sp || 55;
      if (d > 1) { n.x += dx / d * Math.min(d, sp * dt); n.y += dy / d * Math.min(d, sp * dt); n.face = dx < 0 ? -1 : 1; n.moving = true; } else n.moving = false;
      if (n.leave && (d <= 1 || n.y > camT + VH + 40)) n.gone = true;
    }
    if (n.ally && G.phase === 'boss' && G.boss) {
      n.face = G.boss.x < n.x ? -1 : 1;
      if ((n.ringT -= dt) <= 0) { n.ringT = .7; n.cast = .35; newShot('ring', n.x, n.y, 0, 0, { state: 'out', life: 3, dmg: 55, from: n, cls: 'ranged' }); Sound.ring(); }
      // 绕场慢走，离墨蛟远一点
      const a = Math.atan2(n.y - ARENA.y, n.x - ARENA.x) + dt * .25;
      n.tx = ARENA.x + Math.cos(a) * (ARENA.r - 24); n.ty = ARENA.y + Math.sin(a) * (ARENA.r - 24);
    }
  }
}

// ---------- 特效 ----------
function animFx(ns, x, y, life, sc) { if (NS[ns]) addFx('anim', x, y, { ns, sc, life, max: life }); }
function addFx(kind, x, y, o) { const f = fx.get(); Object.assign(f, { kind, x, y, life: .2, max: .2 }, o); return f; }
function part(x, y, vx, vy, col, life, size = 1) {
  if (parts.live.length >= TIER.parts[tier]) return;
  const p = parts.get(); p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.col = col; p.life = life; p.max = life; p.size = size; p.heart = false;
}
function burst(x, y, col, n, sp) { for (let k = 0; k < n; k++) { const a = Math.random() * TAU, v = rand(.3, 1) * sp; part(x, y, Math.cos(a) * v, Math.sin(a) * v, col, rand(.25, .55), Math.random() < .3 ? 2 : 1); } }
function ringFx(x, y, r, col, life) { addFx('ring', x, y, { r, col, life, max: life }); }
function boltPts(x, y) { const p = []; let bx = x + rand(-10, 10), by = y - 70; for (let k = 0; k <= 8; k++) { const f = k / 8; p.push(bx + (x - bx) * f + (k && k < 8 ? rand(-5, 5) : 0), by + (y - by) * f); } return p; }
function floatText(x, y, text) { const n = nums.get(); n.x = x; n.y = y; n.life = .6; n.text = text; n.v = 0; n.crit = false; n.oid = -1; }
// 纯视觉：粒子和伤害数字。剧情、死亡动画期间也可以跑
function updateCosmetic(dt) {
  for (const p of parts.live) { if ((p.life -= dt) <= 0) { p.dead = true; continue; } p.x += p.vx * dt; p.y += p.vy * dt; if (!p.heart) { p.vx *= .9; p.vy *= .9; } }
  for (const n of nums.live) { if ((n.life -= dt) <= 0) n.dead = true; else n.y -= 22 * dt; }
}
function updateFx(dt) {
  updateCosmetic(dt);
  for (const f of fx.live) {
    f.life -= dt;
    if (f.kind === 'brick' && f.life <= 0 && !f.done) {
      f.done = true;
      const n = f.evo ? smite(f.x, f.y, f.r, f.dmg) : aoe(f.x, f.y, f.r, f.dmg, 140, 'heavy');
      G.hitstop = Math.max(G.hitstop, n ? .083 : .03); G.shake = Math.max(G.shake, f.evo ? 6 : 4);
      ringFx(f.x, f.y, f.r, '#ffe080', .35); burst(f.x, f.y, '#e8b840', f.evo ? 40 : 18, f.evo ? 180 : 120); burst(f.x, f.y, '#8a7a6a', 12, 80);
      addFx('flash', f.x, f.y, { r: f.r, col: '255,220,120', life: .25, max: .25 });
      if (f.evo) { ringFx(f.x, f.y, f.r * 1.4, '#fff0b0', .5); G.flashT = Math.max(G.flashT, .06); }
      Sound.brickHit(); animFx('fx_dust', f.x, f.y, .4, f.r / 18);
      f.life = .25; f.max = .25; f.kind = 'brickDown';
      continue;
    }
    if (f.kind === 'csbolt' && f.life <= 0) { burst(f.tx, f.ty, `rgb(${f.col})`, 4, 40); if (G.boss) G.boss.flash = .06; if (Math.random() < .3) Sound.hit(false); }
    if (f.kind === 'net' && (f.tick -= dt) <= 0) {
      f.tick = .3; const st = stampNew(), n = nearby(f.x, f.y, f.r);
      for (let k = 0; k < n; k++) { const e = enemies.live[NEAR[k]]; (e.owner || e).netT = .35; hitEnemy(e, 6, 0, 0, 'ranged', st); }
    }
    if (f.life <= 0) f.dead = true;
  }
}

// ---------- 升级 ----------
function applyUpgrade(id, silent) {
  if (id === 'heal') { P.hp = Math.min(P.maxHp, P.hp + 30); }
  else {
    const lv = (G.lv[id] || 0) + 1; G.lv[id] = lv;
    if (WEAPONS[id] && lv === 1) G.wlist.push({ id, t: .4 });
    recompute();
    if (id === 'pill') P.hp = Math.min(P.maxHp, P.hp + 20);
  }
  if (!silent) Sound.levelUp();
}
// 青蛟绕身的半径：平时 40，甩开那 0.5 秒里鼓到 74 再收回
function flagR(w) { return 40 + (w.lash > 0 ? Math.sin(Math.PI * (1 - w.lash / .5)) * 34 : 0); }
function isMax(id) { return (G.lv[id] || 0) >= (WEAPONS[id] ? 5 : PASSIVES[id].max); }
function choices() {
  const pool = [], wcount = G.wlist.length;
  for (const id in WEAPONS) {
    const lv = G.lv[id] || 0; if (lv >= 5) continue;
    if (!lv && (wcount >= 5 || (WEAPONS[id].minLevel && G.level < WEAPONS[id].minLevel))) continue;
    pool.push(id);
  }
  // 被动最多 5 门（和武器格数一样）；学满后只升已有的
  const pcount = Object.keys(PASSIVES).filter(id => G.lv[id]).length;
  for (const id in PASSIVES) if (!isMax(id) && (G.lv[id] || pcount < 5)) pool.push(id);
  for (let i = pool.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const out = pool.slice(0, 3);
  const ownedW = G.wlist.map(w => w.id).filter(id => !isMax(id));
  if (ownedW.length && !out.some(id => ownedW.includes(id))) {
    const pick = ownedW[(Math.random() * ownedW.length) | 0];
    if (out.length >= 3) out[2] = pick; else out.push(pick);
  }
  if (!out.length) out.push('heal');
  return out;
}
// 功法图标：图集里有对应物件的用图，没有的退回文字印章
const ICON = { blink: 'sword_starter', blades: 'blade_mother', brick: 'brick', seed: 'seed', thread: 'thread', shield: 'shield', fire: 'fireball', sword: 'sword', flag: 'pennant',
  bottle: 'bottle', pill: 'cultivation_pill', beads: 'bead', steps: 'boots', heal: 'pill', boots: 'boots' };
function iconEl(id, size = 44) {
  // 图集里有专门的 icon_<id> 就优先用（等 GPT 补的被动图标）
  const s = NS['icon_' + id] || NS[ICON[id]];
  if (!s) {
    const d = WEAPONS[id] || PASSIVES[id], el = document.createElement('span');
    el.className = 'seal' + (PASSIVES[id] ? ' passive' : '') + (G.evo[id] ? ' gold' : ''); el.textContent = d ? d.seal : id === 'boots' ? '靴' : '药'; return el;
  }
  // 画在 2 倍大的画布上按整数倍放大，CSS 再缩回 size：长条的剑也不会太小
  const N = size * 2, c = document.createElement('canvas'); c.width = c.height = N; c.className = 'icon';
  const m = Math.max(s.w, s.h), k = Math.max(1, Math.floor(N * .92 / m));
  const w = s.w * k, h = s.h * k, cg = c.getContext('2d');
  cg.imageSmoothingEnabled = false; cg.drawImage(s.c, 0, 0, s.w, s.h, (N - w) >> 1, (N - h) >> 1, w, h);
  return c;
}
// 等级格：from 级以内实心，from+1～lv 这几格是这次新升的（金色）
function pipsEl(lv, max, from = lv - 1) {
  const el = document.createElement('span'); el.className = 'pips';
  for (let k = 1; k <= max; k++) { const i = document.createElement('i'); if (k <= from) i.className = 'on'; else if (k <= lv) i.className = 'new'; el.append(i); }
  return el;
}
// 武器练满、或者刚学到配对的被动时，韩立提一句怎么进化
function evoTalk(id) {
  let w = null;
  if (WEAPONS[id] && G.lv[id] >= 5 && !G.evo[id]) w = id;
  else if (PASSIVES[id] && G.lv[id] === 1) { const ww = G.wlist.find(x => WEAPONS[x.id].pair === id && G.lv[x.id] >= 5 && !G.evo[x.id]); if (ww) w = ww.id; }
  if (!w) return;
  const W_ = WEAPONS[w], pn = PASSIVES[W_.pair].name;
  if (G.lv[W_.pair]) say(`${W_.name}已然圆满，又有${pn}相佐……`, `再开一个储物袋或服一株珍稀药草，就能练成「${W_.evo}」`);
  else say(`${W_.name}练到头了。`, `若能再悟得${pn}，两相配合，或可更进一步`);
}
function evoHint(id) {
  if (WEAPONS[id]) return G.evo[id] ? '已进化' : `满级 + ${PASSIVES[WEAPONS[id].pair].name} → ${WEAPONS[id].evo}`;
  if (PASSIVES[id]) { const ws = Object.keys(WEAPONS).filter(w => WEAPONS[w].pair === id).map(w => WEAPONS[w].name); return ws.length ? `可助 ${ws.join('、')} 进化` : ''; }
  return '';
}
let offered = [], openedAt = 0;
function openLevelUp() {
  G.pending--;
  offered = choices();
  G.mode = 'levelup'; openedAt = performance.now(); joy.id = null;
  $('#levelup h2').textContent = G.herbPick ? '药力化开 · 多悟一法' : '悟得新法'; G.herbPick = false;
  const box = $('#cards'); box.textContent = '';
  offered.forEach((id, k) => {
    const b = document.createElement('button'); b.className = 'card'; b.type = 'button';
    const isHeal = id === 'heal', W_ = WEAPONS[id], Pa = PASSIVES[id], lv = isHeal ? 0 : (G.lv[id] || 0) + 1;
    const nm = document.createElement('strong'); nm.textContent = isHeal ? '回气丹' : (W_ || Pa).name;
    const ds = document.createElement('span'); ds.className = 'desc';
    ds.textContent = isHeal ? '回复 30 气血' : W_ ? W_.d[lv - 1] : Pa.d;
    b.append(iconEl(id), nm);
    if (!isHeal) {
      if (lv === 1) { const t = document.createElement('em'); t.className = 'new-tag'; t.textContent = '新'; b.append(t); }
      else b.append(pipsEl(lv, W_ ? 5 : Pa.max));
    }
    b.append(ds);
    b.addEventListener('click', () => choose(k));
    box.append(b);
  });
  show('levelup');
  evoOffer(offered);
}
// 这次给的功法里有能凑成超武的：韩立在选的时候就点一句
function evoOffer(list) {
  for (const id of list) {
    if (PASSIVES[id] && !G.lv[id]) {
      const w = G.wlist.find(x => WEAPONS[x.id].pair === id && !G.evo[x.id]);
      if (w) { const W_ = WEAPONS[w.id]; say(`${PASSIVES[id].name}……正好能配我的${W_.name}。`, `${W_.name}练满后再开储物袋或服珍稀药草，可成「${W_.evo}」`); return; }
    }
    if (WEAPONS[id] && !G.evo[id] && G.lv[WEAPONS[id].pair]) {
      const W_ = WEAPONS[id], lv = G.lv[id] || 0;
      if (!lv) { say(`${W_.name}，和我的${PASSIVES[W_.pair].name}正好相配。`, `练满后可成「${W_.evo}」`); return; }
      if (lv === 4) { say(`${W_.name}再进一步就圆满了。`, `圆满后开储物袋或服珍稀药草，即成「${W_.evo}」`); return; }
    }
  }
}
function choose(k) {
  if (G.mode !== 'levelup' || performance.now() - openedAt < 300 || !offered[k]) return;
  applyUpgrade(offered[k]); evoTalk(offered[k]);
  hide('levelup');
  G.mode = 'play'; last = performance.now(); acc = 0;
}

// ---------- 储物袋 / 珍稀药草 ----------
function tryEvolve() {
  for (const w of G.wlist) {
    const def = WEAPONS[w.id];
    if (!G.evo[w.id] && G.lv[w.id] >= 5 && (G.lv[def.pair] || 0) > 0) { G.evo[w.id] = true; recompute(); say(`（${def.evo}……成了。）`, def.evoD, 5); return w.id; }
  }
  return null;
}
function rollChest(c) {
  const res = [];
  const ev = tryEvolve(); if (ev) res.push({ evo: ev });
  const r = Math.random();
  let n = c.n || (r < .8 ? 1 : r < .95 ? 3 : 5);
  if (res.length) n = Math.max(0, n - 1);
  for (let k = 0; k < n; k++) {
    const pool = Object.keys(G.lv).filter(id => !isMax(id));
    if (!pool.length) break;
    const id = pool[(Math.random() * pool.length) | 0];
    G.lv[id]++; res.push({ id, lv: G.lv[id] });
  }
  if (!res.length) { P.hp = Math.min(P.maxHp, P.hp + 30); gainXp(10); res.push({ heal: true }); }
  recompute();
  return res;
}
let chestAt = 0;
function openChest(c) {
  G.mode = 'chest'; joy.id = null; chestAt = performance.now();
  // 同一样升了几次合成一行
  const res = [];
  const rolled = rollChest(c);
  for (const r of rolled) if (r.id) evoTalk(r.id);
  for (const r of rolled) { const same = r.id && res.find(q => q.id === r.id); if (same) same.lv = r.lv; else res.push(r.id ? { ...r, from: r.lv - 1 } : r); }
  $('#chestTitle').textContent = c.title;
  const list = $('#chestList'); list.textContent = '';
  res.forEach((r, k) => {
    const li = document.createElement('li'); li.style.animationDelay = k * 90 + 'ms';
    if (r.evo) { li.className = 'evo'; li.append(iconEl(r.evo, 32), `${WEAPONS[r.evo].evo}`); const s = document.createElement('small'); s.textContent = '进化'; li.append(s); }
    else if (r.heal) { li.append(iconEl('heal', 32), '回复 30 气血'); }
    else { const d = WEAPONS[r.id] || PASSIVES[r.id]; li.append(iconEl(r.id, 32), d.name, pipsEl(r.lv, WEAPONS[r.id] ? 5 : d.max, r.from)); }
    list.append(li);
  });
  if (res[0] && res[0].evo) { Sound.evolve(); banner(`进化 · ${WEAPONS[res[0].evo].evo}`, true); } else Sound.levelUp();
  show('chest');
}
function closeChest() {
  if (G.mode !== 'chest') return;
  if (performance.now() - chestAt < 350) return;
  hide('chest'); G.mode = 'play'; last = performance.now(); acc = 0;
}

// ---------- 剧情 ----------
let storyLines = null, storyIdx = 0, storyCb = null, lineAt = 0;
function story(lines, cb) {
  storyLines = lines; storyIdx = 0; storyCb = cb;
  G.mode = 'story'; joy.id = null; keys.clear();
  show('story'); showLine();
}
function showLine() {
  const L = storyLines[storyIdx], c = CHARS[L.who];
  $('#who').textContent = c ? c.name : '';
  $('#line').textContent = L.text;
  const pc = $('#portrait'), pg = pc.getContext('2d');
  pg.imageSmoothingEnabled = false; pg.fillStyle = '#3a2630'; pg.fillRect(0, 0, pc.width, pc.height);
  const pn = c && NS['portrait_' + L.who];
  if (pn) pg.drawImage(pn.c, 0, 2, pn.w, pc.height, Math.round((pc.width - pn.w) / 2), 0, pn.w, pc.height);
  else if (c) pg.drawImage(ART.S['p_' + L.who].c, 0, 0);
  pc.style.display = c ? '' : 'none'; $('#story .dlg').classList.toggle('narr', !c);
  lineAt = performance.now(); Sound.blip();
}
function advanceStory() {
  if (G.mode !== 'story' || performance.now() - lineAt < 220) return;
  if (++storyIdx >= storyLines.length) endStory(); else showLine();
}
function endStory() {
  if (G.mode !== 'story') return;
  hide('story'); const cb = storyCb; storyCb = null;
  G.mode = 'play'; last = performance.now(); acc = 0;
  if (cb) cb();
}
function fade(on, text) { $('#fade').classList.toggle('on', on); $('#fadeText').textContent = text || ''; }

// 开场：各派结丹长老合力施法，几道光柱从四面汇到禁制中央，把禁制轰开
const INTRO_BEAMS = [
  [-1.9, -.55, '#ffb050'], [-1.1, -1.25, '#7ae8ff'], [-.35, -1.4, '#ffd860'], [.4, -1.4, '#d080ff'],
  [1.15, -1.2, '#ff7060'], [1.95, -.6, '#90f0b0'],
];
const INTRO_FOCUS = { x: 0, y: 2 };
// 禁地外等着的各派弟子：[精灵, x, y, 朝向]；韩立在 (-8, -18)
const CROWD = [
  ['tianque', -124, -44, 1], ['tianque', -100, -30, 1], ['jujian', -72, -46, 1], ['jujian', -48, -32, 1], ['lsjian', -140, -22, 1],
  ['yanyue_f', 34, -44, -1], ['nangong', 54, -30, -1], ['yanyue_m', 76, -46, -1], ['yanyue_f', 98, -32, -1], ['yanyue_m', 120, -48, -1], ['lsdu', 140, -24, -1],
];
function spawnCrowd() {
  npcs.length = 0;
  for (const [look, x, y, face] of CROWD) npcs.push({ spr: look, look, crowd: true, x, y, px: x, py: y, face, down: false });
}
// 禁制一破，众人往禁地深处四散冲进去；冲出视野就消失
function crowdRush() {
  for (const n of npcs) if (n.crowd && n.tx === undefined) { n.tx = n.x * 1.7 + rand(-40, 40); n.ty = rand(440, 560); n.sp = rand(80, 100); n.leave = true; }
}
function introUpdate(dt) {
  G.introT += dt;
  const t = G.introT;
  if (t > .3 && t < 2.2 && Math.random() < .6) { const b = INTRO_BEAMS[(Math.random() * INTRO_BEAMS.length) | 0]; part(INTRO_FOCUS.x + rand(-6, 6), INTRO_FOCUS.y + rand(-6, 6), rand(-40, 40), rand(-40, 40), b[2], .4, 1); }
  if (t > 2.6 && !P.auto) { crowdRush(); P.auto = [0, 64]; }
  if (t > 2.2 && !G.introBoom) {
    G.introBoom = true; G.flashT = .18; G.shake = 7; G.hitstop = .1;
    for (let i = 0; i < 70; i++) { const x = rand(-HALF, HALF); part(x, INTRO_FOCUS.y + rand(-3, 3), rand(-20, 20), rand(-60, 30), i % 2 ? '#9ad0ff' : '#e8f4ff', rand(.5, 1.1), Math.random() < .4 ? 2 : 1); }
    Sound.brickHit(); Sound.seed();
  }
  if (t > 4.4) endIntro();
}
function endIntro() {
  if (G.phase !== 'intro') return;
  crowdRush(); G.introBoom = true;
  P.auto = null; if (P.y < 50) { P.x = P.px = 0; P.y = P.py = 64; }
  P.fx = 0; P.fy = 1;
  G.phase = 'roam'; hide('skipCs'); G.deepT = G.t;
  story(STORY.opening, () => say('（法术自会出手，我只管往深处走。）', isTouch ? '拖动屏幕任意处移动' : 'WASD / 方向键移动', 4.5));
}
function drawIntro() {
  const t = G.introT, f = INTRO_FOCUS;
  if (t >= 2.2) return;
  // 禁制：横贯入口的淡蓝光膜
  for (let x = -HALF - 40; x < HALF + 40; x += 2) { const h = 2 + Math.round(Math.sin(x * .12 + t * 5) * 1.5); g.fillStyle = (x / 2) % 3 ? 'rgba(140,200,255,.45)' : 'rgba(220,240,255,.7)'; g.fillRect(x, f.y - h, 2, h * 2); }
  const grow = Math.min(1, Math.max(0, (t - .2) / 1.2));
  for (const [dx, dy, col] of INTRO_BEAMS) {
    const sx = f.x + dx * 140, sy = f.y + dy * 140;
    const ex = lerp(sx, f.x, grow), ey = lerp(sy, f.y, grow);
    const a = Math.atan2(ey - sy, ex - sx), len = Math.hypot(ex - sx, ey - sy);
    rotRect(sx, sy, a, len, 9, col + '40'); rotRect(sx, sy, a, len, 4, col + 'a0');
    linePx(sx, sy, ex, ey, '#ffffff');
  }
  if (grow >= 1) { const r = 4 + (t - 1.4) * 10 + Math.sin(t * 30); discPx(f.x, f.y, r + 3, 'rgba(210,130,255,.35)'); discPx(f.x, f.y, r, 'rgba(255,240,255,.85)'); }
}
// 进洞
function enterLair() {
  G.lairTriggered = true;
  story(STORY.lair, () => {
    fade(true); G.mode = 'pause'; // 转场期间暂停
    setTimeout(() => { setupArena(false); fade(false); G.mode = 'play'; last = performance.now(); acc = 0; story(STORY.sealed, () => { G.phase = 'gather'; G.gatherT = 5; say('（玉髓芝、紫猴花、天灵果……都是筑基丹的主药！）', '此地不宜久留，得赶紧采', 3.4); }); }, 550);
  });
}
function clearField() {
  for (const d of drops.live) if (d.kind === 'gem') { d.dead = true; gainXp(d.v); }
  enemies.clear(); shots.clear(); ebullets.clear(); puddles.length = 0; npcs.length = 0;
  drops.sweep();
  for (const d of drops.live) if (d.kind !== 'boots' && d.kind !== 'bag' && d.kind !== 'bigbag') d.dead = true;
  drops.sweep();
}
function snapshot() {
  return { lv: { ...G.lv }, evo: { ...G.evo }, w: G.wlist.map(w => w.id), boots: G.boots, level: G.level, xp: G.xp, kills: G.kills, t: G.t, pending: G.pending };
}
function setupArena(retry) {
  clearField();
  if (!retry) G.snapshot = snapshot();
  G.phase = 'arena';
  P.x = P.px = ARENA.x; P.y = P.py = ARENA.y - ARENA.r + 22; P.auto = null; P.hidden = false;
  // 石窟里 4 块可打碎的灵石，打墨蛟时打碎必掉回气丹
  G.propN = 0; for (const [dx, dy] of [[-108, -30], [112, -24], [-80, 104], [86, 100]]) addProp('crystal', ARENA.x + dx, ARENA.y + dy, true);
  // 筑基丹的三种主药，原著只产在血色禁地：玉髓芝、紫猴花、天灵果，各 4 株
  for (let k = 0; k < 12; k++) { const a = rand(0, TAU), r = rand(30, ARENA.r - 20), h = dropItem('herb', ARENA.x + Math.cos(a) * r, ARENA.y + Math.sin(a) * r); h.herb = k % 3; }
  G.shake = 4; Sound.rumble();
}
function endGather() {
  G.phase = 'cutscene';
  for (const d of drops.live) if (d.kind === 'herb') d.dead = true;
  story(STORY.hide, () => {
    G.cs = { stage: 0, t: 0 };
    P.auto = [ARENA.x - 105, ARENA.y + 120]; // 躲在左下角的岩后，离弟子和墨蛟都远
    show('skipCs');
  });
}
const DISCIPLE_POS = [[-44, -34], [44, -34], [-62, 12], [62, 12], [-82, -16], [82, -16], [-30, 48], [30, 48]];
function csUpdate(dt) {
  const cs = G.cs; cs.t += dt;
  switch (cs.stage) {
    case 0:
      if (Math.hypot(P.x - P.auto[0], P.y - P.auto[1]) < 2 || cs.t > 2.5) { P.hidden = true; P.auto = null; cs.stage = 1; cs.t = 0; spawnDisciples(); }
      break;
    case 1: csScript(cs, dt); break;
  }
}
// ---- 墨蛟前的剧情战斗（时间轴，秒；全程可跳过）----
const csFoes = () => npcs.filter(n => !n.ally && !n.down);
function knock(n, fx_, fy) {
  if (n.down) return;
  const a = Math.atan2(n.y - fy, n.x - fx_); n.x += Math.cos(a) * 10; n.y += Math.sin(a) * 10; n.tx = n.x; n.ty = n.y;
  n.down = true; burst(n.x, n.y, '#c8a8ff', 10, 60); Sound.hit(true);
}
function csBolt(n, b) {
  n.cast = .3; n.face = b.x < n.x ? -1 : 1;
  addFx('csbolt', n.x, n.y - 4, { sx: n.x, sy: n.y - 4, tx: b.x + rand(-6, 6), ty: b.y + rand(-6, 6), life: .35, max: .35, col: n.ally ? '255,170,60' : '190,150,255' });
}
function faceTo(b, x, y, rate, dt) { let da = Math.atan2(y - b.y, x - b.x) - b.ang; da = Math.atan2(Math.sin(da), Math.cos(da)); b.ang += clamp(da, -rate * dt, rate * dt); }
function csScript(cs, dt) {
  const t = cs.t, b = G.boss, ng = npcs.find(n => n.ally);
  const at = (k, fn) => { if (t >= k && !cs['@' + k]) { cs['@' + k] = 1; fn(); } };
  at(.9, () => say('此处灵药不少，都小心些。', '', 1.7, 'nangong'));
  at(2.6, () => { spawnJiao(); Sound.roar(); Sound.startMusic('boss'); G.shake = 6; say('潭里有东西！', '', 1.1, 'disciple'); });
  at(3.4, () => say('不过是条黑鳞蟒。结阵，拿下它！', '', 1.6, 'nangong'));
  at(3.7, () => { G.boss.state = 'script'; G.boss.inv = true; });
  if (!b || b.state !== 'script') return;
  // 齐攻：弟子放紫色法术，南宫婉放橙色；墨蛟左右扭头
  if (t > 4 && t < 7.4) {
    for (const n of npcs) if (!n.down && Math.random() < dt * (n.ally ? 1.4 : 2.2)) csBolt(n, b);
    if (!cs.look || cs.look.down || Math.random() < dt * .8) { const f = csFoes(); cs.look = f[(Math.random() * f.length) | 0]; }
    if (cs.look) faceTo(b, cs.look.x, cs.look.y, 3, dt);
  }
  at(5.1, () => say('一起出手！', '', 1.2, 'disciple'));
  at(6.3, () => { say('得手了！', '', 1.1, 'disciple'); Sound.roar(); G.shake = 3; });
  at(8.5, () => say('这……这不是寻常的蟒！', '', 1.6, 'disciple'));
  // 第一招：震地（红圈预警 0.9 秒）
  at(7.4, () => { cs.tele = { kind: 'slam', t0: t, d: .9 }; Sound.telegraph(); });
  at(8.3, () => {
    cs.tele = null; ringFx(b.x, b.y, 64, '#e8d8c0', .35); animFx('fx_dust', b.x, b.y, .45, 2.2); G.shake = 5; G.hitstop = .05; Sound.slam();
    for (const n of csFoes()) if (Math.hypot(n.x - b.x, n.y - b.y) < 72) knock(n, b.x, b.y);
  });
  // 第二招：甩尾冲撞（红线预警 0.7 秒，瞄着最远那个站着的弟子）
  at(9.2, () => { const f = csFoes().sort((p, q) => Math.hypot(q.x - b.x, q.y - b.y) - Math.hypot(p.x - b.x, p.y - b.y)); cs.aim = f[0] || ng; cs.tele = { kind: 'aim' }; Sound.telegraph(); });
  if (t >= 9.2 && t < 9.9 && cs.aim) faceTo(b, cs.aim.x, cs.aim.y, 8, dt);
  // 冲到目标身后一点就停，不一路冲到场边
  at(9.9, () => { cs.tele = null; Sound.roar(); b.ax = Math.cos(b.ang) * 230; b.ay = Math.sin(b.ang) * 230; cs.dashEnd = t + Math.min(.6, Math.hypot(cs.aim.x - b.x, cs.aim.y - b.y) / 230 + .12); });
  if (cs.dashEnd && t < cs.dashEnd) for (const n of csFoes()) if (Math.hypot(n.x - b.x, n.y - b.y) < 22) knock(n, b.x, b.y);
  if (cs.dashEnd && t >= cs.dashEnd) { cs.dashEnd = 0; b.ax = b.ay = 0; G.shake = 3; }
  // 第三招：喷毒（紫色扇形预警 0.65 秒，毒液落到谁身上谁倒）
  at(11, () => {
    const f = csFoes(); if (!f.length) return;
    const cx = f.reduce((s, n) => s + n.x, 0) / f.length, cy = f.reduce((s, n) => s + n.y, 0) / f.length;
    cs.spitA = Math.atan2(cy - b.y, cx - b.x); cs.tele = { kind: 'spit' }; Sound.telegraph();
  });
  if (t >= 11 && t < 11.65 && cs.spitA !== undefined) faceTo(b, b.x + Math.cos(cs.spitA), b.y + Math.sin(cs.spitA), 6, dt);
  at(11.65, () => {
    cs.tele = null; Sound.spit();
    for (const n of csFoes()) { const bl = enemyShot('venom', b.x, b.y, 0, 0, 0, 3); Object.assign(bl, { sx: b.x, sy: b.y, tx: n.x, ty: n.y, t: 0, dur: .6, life: 2 }); n.spitAt = t + .6; }
  });
  for (const n of csFoes()) if (n.spitAt && t >= n.spitAt) knock(n, b.x, b.y);
  at(12.5, () => { for (const n of csFoes()) knock(n, b.x, b.y); say('师叔……快走……', '', 1.8, 'disciple'); });
  // 只剩南宫婉：墨蛟冲过去把她撞飞
  at(13.3, () => { cs.aim = ng; cs.tele = { kind: 'aim' }; Sound.telegraph(); });
  if (t >= 13.3 && t < 13.9) faceTo(b, ng.x, ng.y, 8, dt);
  at(13.9, () => { cs.tele = null; Sound.roar(); const a = Math.atan2(ng.y - b.y, ng.x - b.x); b.ang = a; b.ax = Math.cos(a) * 200; b.ay = Math.sin(a) * 200; });
  at(14.25, () => { b.ax = b.ay = 0; ng.tx = ARENA.x + 70; ng.ty = ARENA.y + 70; ng.sp = 140; burst(ng.x, ng.y, '#ffb040', 14, 70); G.shake = 5; G.hitstop = .06; Sound.hurt(); });
  at(15.1, () => say('（再躲下去，她也撑不住。）', '', 1.8, 'han'));
  at(16.7, () => { hide('skipCs'); G.cs = null; story(STORY.call, startBossFight); });
}
function spawnDisciples() {
  npcs.length = 0;
  const ex = ARENA.x, ey = ARENA.y - ARENA.r + 10;
  DISCIPLE_POS.forEach(([dx, dy], i) => npcs.push({ spr: 'yanyue', look: 'yanyue_' + 'ffmffmfm'[i], x: ex + dx * .3, y: ey, px: ex, py: ey, tx: ARENA.x + dx, ty: ARENA.y + dy, face: 1, down: false }));
  npcs.push({ spr: 'nangong', ally: true, x: ex, y: ey, px: ex, py: ey, tx: ARENA.x, ty: ARENA.y - 50, face: 1, down: false, ringT: 1 });
}
function skipCutscene() {
  if (G.phase === 'intro') { endIntro(); return; }
  if (G.phase === 'ending') { if (G.end && G.end.stage < 8) { if (G.mode === 'story') { hide('story'); storyCb = null; G.mode = 'play'; } G.end.stage = 8; endFinish(); } return; }
  if (G.phase !== 'cutscene') return;
  if (G.mode === 'story') { hide('story'); storyCb = null; G.mode = 'play'; }
  hide('skipCs'); G.cs = null; P.auto = null; G.say = null;
  if (!npcs.length) spawnDisciples();
  for (const n of npcs) { n.x = n.tx; n.y = n.ty; if (!n.ally) n.down = true; }
  const ng = npcs.find(n => n.ally); ng.x = ng.tx = ARENA.x + 70; ng.y = ng.ty = ARENA.y + 70;
  if (!G.boss) { spawnJiao(); }
  G.boss.scale = 1;
  startBossFight();
}
function startBossFight() {
  Sound.startMusic('boss');
  P.hidden = false; P.auto = null; puddles.length = 0; ebullets.clear(); G.say = null;
  G.phase = 'boss';
  const b = G.boss; b.state = 'chase'; b.st = 1.6; b.inv = false; b.scale = 1; b.ax = b.ay = 0;
  P.x = ARENA.x - ARENA.r + 30; P.y = ARENA.y + 20; P.px = P.x; P.py = P.y;
  banner('黑鳞蟒', true);
  hudCache.boss = null;
}
function retryBoss() {
  const s = G.snapshot; if (!s) return;
  enemies.clear(); shots.clear(); ebullets.clear(); drops.clear(); parts.clear(); fx.clear(); nums.clear(); puddles.length = 0;
  Object.assign(G, { lv: { ...s.lv }, evo: { ...s.evo }, boots: s.boots, level: s.level, xp: s.xp, xpNext: xpNeed(s.level), kills: s.kills, t: s.t, pending: 0, chests: [],
    hitstop: 0, shake: 0, hurtT: 0, streak: 0, cs: null, boss: null, died: false, propN: 0 });
  G.wlist = s.w.map(id => ({ id, t: .4 }));
  P.maxHp = 100; recompute(); P.hp = P.maxHp; P.inv = 1; P.guardCd = 0; P.slowT = 0;
  setupArena(true);
  for (const d of drops.live) if (d.kind === 'herb') d.dead = true;
  G.phase = 'cutscene'; spawnDisciples(); spawnJiao();
  hide('over'); show('hud'); fade(false);
  G.mode = 'play'; last = performance.now(); acc = 0;
  Sound.startMusic();
  skipCutscene();
}
// 结局分镜：南宫婉走近 → 韩立去尸身上取「妖丹」→ 软乎乎的 → 炸开粉雾 → 认出是淫囊 → 三个时辰后 → 元神归她、其余归你 → 突破筑基
function startEnding() {
  G.phase = 'ending'; shots.clear(); ebullets.clear(); puddles.length = 0; Sound.startMusic('roam');
  const c = JIAO.corpse, mid = c ? c.segs[4] : { x: ARENA.x, y: ARENA.y };
  const ng = npcs.find(n => n.ally); if (ng) { ng.tx = mid.x + 30; ng.ty = mid.y - 24; ng.sp = 60; }
  G.end = { stage: 0, t: 0, mist: false, sac: null };
  show('skipCs');
  story(STORY.ending1, () => { G.end.stage = 1; G.end.t = 0; P.auto = [mid.x - 12, mid.y + 2]; });
}
function endUpdate(dt) {
  const E = G.end; E.t += dt;
  const ng = npcs.find(n => n.ally);
  if (E.stage === 1 && (!P.auto || Math.hypot(P.x - P.auto[0], P.y - P.auto[1]) < 2 || E.t > 3)) {
    P.auto = null; P.face = 1; E.stage = 2; E.t = 0;
    addFx('slash', P.x, P.y, { a: 0, r: 20, life: .18, max: .18 }); Sound.slash(); burst(P.x + 10, P.y, '#2a2430', 10, 50);
    E.sac = { x: P.x + 7, y: P.y - 12 };
    say('（这妖丹……怎么软乎乎的？）', '', 2.2);
  }
  if (E.stage === 2 && E.t > 2.3) {
    E.stage = 3; E.t = 0; E.mist = true;
    burst(E.sac.x, E.sac.y, '#ff9ac8', 40, 70); addFx('flash', E.sac.x, E.sac.y, { r: 40, col: '255,140,190', life: .5, max: .5 }); E.sac = null;
    Sound.heart(); G.shake = 2;
    if (ng) { ng.tx = P.x + 14; ng.ty = P.y; ng.sp = 50; }
  }
  if (E.stage === 3 && E.t > 1.2) { E.stage = 4; story(STORY.ending2, () => { E.stage = 5; E.t = 0; P.face = 1; if (ng) ng.face = -1; }); }
  if (E.stage === 5 && E.t > 2.2) {
    E.stage = 6; fade(true, '三个时辰后……'); G.mode = 'pause';
    setTimeout(() => {
      if (G.phase !== 'ending') return;
      E.mist = false; if (ng) { ng.x = ng.px = ng.tx = P.x + 36; ng.y = ng.py = ng.ty = P.y - 6; ng.face = 1; }
      P.face = 1; fade(false); G.mode = 'play'; last = performance.now(); acc = 0;
      story(STORY.ending3, () => { E.stage = 7; E.t = 0; if (ng) { ng.tx = ARENA.x; ng.ty = ARENA.y - ARENA.r + 10; ng.sp = 70; } });
    }, 2400);
  }
  if (E.stage === 7 && E.t > 1.8) { E.stage = 8; endFinish(); }
}
function endFinish() { hide('skipCs'); fade(true, '突破 · 筑基'); G.mode = 'pause'; setTimeout(() => finish(true), 2200); }

// ---------- 结局 ----------
function die() {
  if (G.mode === 'dying' || G.died) return;
  G.died = true; G.mode = 'dying';
  burst(P.x, P.y, '#c8323c', 30, 80);
  G.dieTimer = setTimeout(() => finish(false), 1000);
}
function finish(won) {
  if (G.mode === 'over' || G.mode === 'title') return;
  G.mode = 'over'; saveRec(won);
  Sound.stopMusic();
  $('#overTitle').textContent = won ? '突破 · 筑基' : '道消身殒';
  $('#overNote').textContent = won ? '墨蛟的鳍与尾，日后被炼成了神风舟。' : (G.phase === 'boss' ? '洞中这一战可以从头再来，功法保留。' : '');
  const st = $('#stats'); st.textContent = '';
  const m = Math.floor(G.t / 60), s = Math.floor(G.t % 60);
  for (const [k, v] of [['用时', `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`], ['境界', won ? '筑基初期' : realmText(G.level)], ['斩妖', G.kills], ['深入', `${Math.round(Math.max(G.maxDepth, 0) / 10)} 丈`], ...(G.herbs.some(n => n) ? [['主药', HERBS.map((h, i) => `${h.name} ${G.herbs[i]}`).join(' · ')]] : [])]) {
    const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; st.append(dt, dd);
  }
  $('#retryBossBtn').hidden = won || !(G.phase === 'boss' && G.snapshot);
  hide('hud'); hide('skipCs'); show('over'); fade(false);
}

// ---------- 渲染 ----------
function worldT() { g.setTransform(S, 0, 0, S, ox, oy); }
// GPT 出图还原后的精灵（dist/sprites.js）。每个是一条横排帧图，带翻转和闪白版本
const NS = {};
let SPR_LEFT = 1;
function loadSprites() {
  const SP = window.SPRITES || {};
  SPR_LEFT = Object.keys(SP).length;
  for (const k in SP) {
    const d = SP[k], img = new Image();
    img.onload = () => {
      const mk = () => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; return c; };
      const c = mk(); c.getContext('2d').drawImage(img, 0, 0);
      const f = mk(), fg = f.getContext('2d');
      for (let i = 0; i < d.n; i++) { fg.save(); fg.translate((i + 1) * d.w, 0); fg.scale(-1, 1); fg.drawImage(c, i * d.w, 0, d.w, d.h, 0, 0, d.w, d.h); fg.restore(); }
      const white = (src, col = '#fff6e8') => { const w = mk(), wg = w.getContext('2d'); wg.drawImage(src, 0, 0); wg.globalCompositeOperation = 'source-in'; wg.fillStyle = col; wg.fillRect(0, 0, w.width, w.height); return w; };
      NS[k] = { ...d, c, f, wc: white(c), wf: white(f), gc: white(c, '#8a8a90'), gf: white(f, '#8a8a90') };
      if (--SPR_LEFT === 0) decoMemo.clear();
    };
    img.src = d.src;
  }
}
// 以脚底 (x, y) 为锚点，按画布像素 1:1 画一帧
function drawNS(name, frame, x, y, flip, white) {
  const s = NS[name]; if (!s) return false;
  const src = white === 'grey' ? (flip ? s.gf : s.gc) : white ? (flip ? s.wf : s.wc) : (flip ? s.f : s.c);
  const fr = ((frame % s.n) + s.n) % s.n, X = Math.round(ox + x * S - s.w / 2), Y = Math.round(oy + y * S - s.h);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(src, fr * s.w, 0, s.w, s.h, X, Y, s.w, s.h);
  worldT();
  return true;
}
// 以中心 (x, y) 为锚点画一帧，可旋转、缩放（道具、弹幕、特效、墨蛟零件）
function drawNSc(name, frame, x, y, a = 0, flip = false, white = false, sc = 1) {
  const s = NS[name]; if (!s) return false;
  const src = white === 'grey' ? (flip ? s.gf : s.gc) : white ? (flip ? s.wf : s.wc) : (flip ? s.f : s.c);
  const fr = ((frame % s.n) + s.n) % s.n, X = Math.round(ox + x * S), Y = Math.round(oy + y * S);
  if (a || sc !== 1) { const c = Math.cos(a) * sc, n = Math.sin(a) * sc; g.setTransform(c, n, -n, c, X, Y); g.drawImage(src, fr * s.w, 0, s.w, s.h, -Math.round(s.w / 2), -Math.round(s.h / 2), s.w, s.h); }
  else { g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(src, fr * s.w, 0, s.w, s.h, X - Math.round(s.w / 2), Y - Math.round(s.h / 2), s.w, s.h); }
  worldT();
  return true;
}
// 这些名字在图集里有就画图集（原尺寸、中心锚点），否则画 art.js 程序版
const NS_ITEM = new Set(['gem1', 'gem2', 'gem3', 'bag', 'bigbag', 'rare', 'herb', 'boots', 'pill', 'knife', 'sword', 'fireball', 'seed', 'bead', 'brick', 'shield', 'ring', 'venom', 'fogball', 'needle', 'ice', 'wfire', 'talisman', 'fknife', 'pennant', 'qi', 'rubble', 'bones']);
function spr(name, x, y, flip, white) {
  if (NS_ITEM.has(name) && drawNSc(name, 0, x, y, 0, flip, white)) return;
  const s = ART.S[name];
  g.drawImage(white ? (flip ? s.wf : s.w) : (flip ? s.f : s.c), Math.round(x - s.W / 2), Math.round(y - s.H / 2));
}
function sprRot(name, x, y, a, sc = 1) {
  if (NS_ITEM.has(name) && drawNSc(name, 0, x, y, a, false, false, sc)) return;
  const s = ART.S[name], c = Math.cos(a) * sc, n = Math.sin(a) * sc;
  g.setTransform(c * S, n * S, -n * S, c * S, Math.round(ox + x * S), Math.round(oy + y * S));
  g.drawImage(s.c, -Math.round(s.W / 2), -Math.round(s.H / 2));
  worldT();
}
function sprScaled(name, x, y, sc) { if (NS_ITEM.has(name) && NS[name] && drawNSc(name, 0, x, y, 0, false, false, sc * ART.S[name].W * S / NS[name].w)) return; const s = ART.S[name], w = Math.max(1, Math.round(s.W * sc)), h = Math.max(1, Math.round(s.H * sc)); g.drawImage(s.c, Math.round(x - w / 2), Math.round(y - h / 2), w, h); }
function drawBrick(f, x, y, mul) {
  if (f.evo && NS.brick_evo) { drawNSc('brick_evo', 0, x, y, 0, false, false, 2 * mul); return; } // 整数 2 倍，像素不糊
  sprScaled('brick', x, y, f.r / 26 * mul);
}
// 叠加发光：投射物、命中点用，让弹幕一眼看得清
function glow(x, y, r, rgb) {
  g.globalCompositeOperation = 'lighter';
  discPx(x, y, r, `rgba(${rgb},.18)`); discPx(x, y, r * .55, `rgba(${rgb},.35)`);
  g.globalCompositeOperation = 'source-over';
}
function shadowAt(x, y, w) { const k = w <= 5 ? 5 : w <= 7 ? 7 : w <= 10 ? 10 : w <= 14 ? 14 : w <= 20 ? 20 : 28; const s = ART.S['sh' + k]; g.drawImage(s.c, Math.round(x - s.W / 2), Math.round(y - s.H / 2)); }
function ringPx(cx, cy, r, col) {
  g.fillStyle = col; cx = Math.round(cx); cy = Math.round(cy); r = Math.round(r);
  let x = r, y = 0, e = 1 - r;
  while (x >= y) {
    g.fillRect(cx + x, cy + y, 1, 1); g.fillRect(cx + y, cy + x, 1, 1); g.fillRect(cx - y, cy + x, 1, 1); g.fillRect(cx - x, cy + y, 1, 1);
    g.fillRect(cx - x, cy - y, 1, 1); g.fillRect(cx - y, cy - x, 1, 1); g.fillRect(cx + y, cy - x, 1, 1); g.fillRect(cx + x, cy - y, 1, 1);
    y++; if (e < 0) e += 2 * y + 1; else { x--; e += 2 * (y - x) + 1; }
  }
}
function discPx(cx, cy, r, col) { g.fillStyle = col; cx = Math.round(cx); cy = Math.round(cy); r = Math.round(r); for (let y = -r; y <= r; y++) { const w = Math.round(Math.sqrt(r * r - y * y)); g.fillRect(cx - w, cy + y, w * 2 + 1, 1); } }
function linePx(x0, y0, x1, y1, col) {
  g.fillStyle = col; const dx = x1 - x0, dy = y1 - y0, n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)));
  for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; g.fillRect(Math.round(x0 + dx * t), Math.round(y0 + dy * t), 1, 1); }
}
function rotRect(x, y, a, len, w, col) {
  const c = Math.cos(a), s = Math.sin(a);
  g.setTransform(c * S, s * S, -s * S, c * S, Math.round(ox + x * S), Math.round(oy + y * S));
  g.fillStyle = col; g.fillRect(0, -w / 2, len, w);
  worldT();
}
function hash(ix, iy, s) { let h = (ix * 374761393 + iy * 668265263 + s * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const DECO = ['tree', 'tree', 'rock', 'bones', 'rock', 'tree'];
// 图集景物：雾林 / 浅滩 / 碎岩谷；高的东西挡路时多跳过一些
const DECO_NS = [
  ['pine_old', 'pine_blue', 'tree_leafy', 'shrub_flower', 'ferns', 'pine_blue', 'rock_spire', 'reeds', 'rock_slab'],
  ['reeds', 'ferns', 'rock_fern', 'pine_blue', 'shrub_flower', 'rock_spire', 'bones', 'rock_pair', 'rock_slab'],
  ['rock_spire', 'rock_slab', 'rock_pair', 'stele', 'column_broken', 'bones', 'rubble', 'rock_fern'],
];
const DECO_TALL = new Set(['pine_old', 'pine_blue', 'tree_leafy', 'rock_spire', 'stele', 'column_broken']);
// 实心景物：碰撞只算树干 / 石底一小圈（半径，世界单位）；图集有 rock_big_<区域> 就混进大石头
const DECO_SOLID = { pine_old: 6, pine_blue: 4, tree_leafy: 5, tree_big_forest: 8, tree_big_marsh: 7, tree_big_rock: 7, rock_spire: 10, rock_slab: 9, stele: 6, column_broken: 7, rock_big_forest: 13, rock_big_marsh: 13, rock_big_rock: 13 };
const ROCK_BIG = ['rock_big_forest', 'rock_big_marsh', 'rock_big_rock'], ROCKISH = new Set(['rock_spire', 'rock_slab', 'rock_pair', 'rock_fern']);
// 第 (ix, iy) 格的景物（画和碰撞共用同一套）；图集没加载完返回 null
const decoMemo = new Map();
function decoAt(ix, iy) {
  const key = ix * 100000 + iy; if (decoMemo.has(key)) return decoMemo.get(key);
  if (!NS.pine_old) return null;
  let d = null;
  const C = 80, x = ix * C + 10 + hash(ix, iy, 3) * (C - 20), y = iy * C + 10 + hash(ix, iy, 4) * (C - 20);
  if (!(iy < 1 || hash(ix, iy, 1) > .5 || Math.abs(x) > HALF + 60 || y > BOTTOM_Y - 10 || terrBusy(x, y, 10) || (Math.abs(x - LAIR.x) < 50 && y > LAIR.y - 60) || GATES.some(gt => Math.abs(y - gt.y) < 24) || HERB_SPOTS.some(([hx, hy]) => Math.hypot(hx - x, hy - y) < 26))) {
    const z = y < 1600 ? 0 : y < 3200 ? 1 : 2, list = DECO_NS[z]; let k = list[(hash(ix, iy, 2) * list.length) | 0];
    if (DECO_TALL.has(k) && NS[BIG_NS[z]] && hash(ix, iy, 7) < .4) k = BIG_NS[z];
    if (ROCKISH.has(k) && NS[ROCK_BIG[z]] && hash(ix, iy, 8) < .4) k = ROCK_BIG[z];
    const blocky = DECO_TALL.has(k) || DECO_SOLID[k];
    if (!(blocky && Math.abs(x) < HALF - 10 && hash(ix, iy, 6) < .6)) d = { k, x, y, flip: hash(ix, iy, 5) < .5, r: DECO_SOLID[k] || 0 };
  }
  if (SPR_LEFT === 0) decoMemo.set(key, d);
  return d;
}
function solidPush(o, r) {
  const C = 80, ix0 = Math.floor((o.x - 30) / C), ix1 = Math.floor((o.x + 30) / C), iy0 = Math.floor((o.y - 30) / C), iy1 = Math.floor((o.y + 30) / C);
  for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
    const d = decoAt(ix, iy); if (!d || !d.r) continue;
    const dx = o.x - d.x, dy = o.y - (d.y - 2), rr = d.r + r, d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) continue;
    const dd = Math.sqrt(d2) || .01, k = (rr - dd) / dd; o.x += (dx || .01) * k; o.y += dy * k;
  }
}
function solidNear(x, y, pad) { const C = 80; for (let iy = Math.floor(y / C) - 1; iy <= Math.floor(y / C) + 1; iy++) for (let ix = Math.floor(x / C) - 1; ix <= Math.floor(x / C) + 1; ix++) { const d = decoAt(ix, iy); if (d && d.r && Math.hypot(d.x - x, d.y - y) < d.r + pad) return true; } return false; }
const drawList = [];

function drawWorld() {
  const x0 = camL, y0 = camT, x1 = camL + VW, y1 = camT + VH;
  // 地面
  const ty0 = Math.floor(y0 / 64), ty1 = Math.floor(y1 / 64), tx0 = Math.floor(x0 / 64), tx1 = Math.floor(x1 / 64);
  if (NS.tile_forest) {
    // 图集地砖（62×62 画布像素），按画布像素 1:1 平铺（和角色同一像素颗粒）；第几行用哪种按该行的世界 y 定
    g.setTransform(1, 0, 0, 1, 0, 0);
    const T = NS.tile_forest.w, r0 = Math.floor(camT * S / T), r1 = Math.floor((camT + VH) * S / T), c0 = Math.floor(camL * S / T), c1 = Math.floor((camL + VW) * S / T);
    for (let r = r0; r <= r1; r++) {
      const wy = r * T / S, t = (NS[wy < 0 || wy >= 3200 ? 'tile_rock' : wy < 1600 ? 'tile_forest' : 'tile_marsh'] || NS.tile_forest).c;
      for (let c = c0; c <= c1; c++) g.drawImage(t, ox + c * T, oy + r * T);
    }
    worldT();
  } else for (let ty = ty0; ty <= ty1; ty++) {
    const wy = ty * 64, t = wy < 1600 ? 'tile0' : wy < 3200 ? 'tile1' : 'tile2';
    for (let tx = tx0; tx <= tx1; tx++) g.drawImage(ART.S[t].c, tx * 64, wy);
  }
  // 顶部：入口崖壁 + 李化元与金龙
  if (y0 < TOP_Y + 40) {
    g.fillStyle = '#24161a'; g.fillRect(x0, y0, VW, Math.max(0, OUTSIDE_TOP - y0));
    for (let x = Math.floor(x0 / 6) * 6; x < x1; x += 6) { g.fillStyle = (x / 6) % 2 ? '#3a2a2c' : '#4a3638'; g.fillRect(x, OUTSIDE_TOP - 2, 6, 4); }
    // 禁制破开后留下的残痕：入口一道淡光
    if (G.phase !== 'intro' || G.introBoom) for (let x = Math.floor(x0 / 4) * 4; x < x1; x += 4) { g.fillStyle = (x / 4) % 3 ? 'rgba(140,200,255,.14)' : 'rgba(200,230,255,.26)'; g.fillRect(x, INTRO_FOCUS.y - 1, 4, 2); }
    const bob = Math.round(Math.sin(G.t * 1.5 + performance.now() / 900) * 1.5);
    if (NS.li_dragon) { drawNS('rock_spire', 0, -112, OUTSIDE_TOP + 6); drawNS('rock_spire', 0, 112, OUTSIDE_TOP + 6, true); drawNS('li_dragon', Math.floor(performance.now() / 450), 0, DRAGON_Y + bob); }
    else { spr('dragon', 0, DRAGON_Y - 28 + bob); spr('li', 4, DRAGON_Y - 44 + bob, false); }
  }
  drawGroundDetail(x0, y0, x1, y1);
  drawTerrain(y0, y1);
  drawSides(y0, y1);
  // 装饰
  const C = 80;
  for (let iy = Math.floor(y0 / C) - 1; iy <= Math.floor(y1 / C) + 1; iy++) for (let ix = Math.floor(x0 / C) - 1; ix <= Math.floor(x1 / C) + 1; ix++) {
    if (NS.pine_old) { const d = decoAt(ix, iy); if (d) drawNS(d.k, 0, d.x, d.y, d.flip); continue; }
    if (iy < 1 || hash(ix, iy, 1) > .5) continue;
    const x = ix * C + 10 + hash(ix, iy, 3) * (C - 20), y = iy * C + 10 + hash(ix, iy, 4) * (C - 20);
    if (Math.abs(x) > HALF + 60 || y > BOTTOM_Y - 10 || terrBusy(x, y, 10) || (Math.abs(x - LAIR.x) < 50 && y > LAIR.y - 60) || GATES.some(gt => Math.abs(y - gt.y) < 24)) continue;
    const k = DECO[(hash(ix, iy, 2) * DECO.length) | 0];
    if (k === 'tree' && Math.abs(x) < HALF - 10 && hash(ix, iy, 6) < .5) continue;
    spr(k, x, y, hash(ix, iy, 5) < .5);
  }
  // 洞口：放大一倍，后面透出暗红光，飘药香
  if (Math.abs(LAIR.y - P.y) < VH) {
    const F = LAIR.y + 14, p = (Math.sin(performance.now() / 400) + 1) / 2;
    g.globalCompositeOperation = 'lighter';
    discPx(LAIR.x, LAIR.y - 4, 34 + p * 4, `rgba(190,50,80,${.08 + p * .05})`); discPx(LAIR.x, LAIR.y - 2, 18, `rgba(255,120,120,${.08 + p * .06})`);
    g.fillStyle = `rgba(255,220,150,${.04 + p * .03})`; g.fillRect(LAIR.x - 7, LAIR.y - 110, 14, 104);
    g.globalCompositeOperation = 'source-over';
    if (NS.lair_big) drawNS('lair_big', 0, LAIR.x, F);
    else if (NS.lair) drawNSc('lair', 0, LAIR.x, F - NS.lair.h / S, 0, false, false, 2);
    else spr('lair', LAIR.x, LAIR.y);
    if (Math.random() < .3) part(LAIR.x + rand(-10, 10), LAIR.y, rand(-5, 5), -rand(8, 18), '#a0303c', .8, 1);
    if (Math.random() < .5) part(LAIR.x + rand(-16, 16), LAIR.y + rand(-8, 4), rand(-4, 4), -rand(10, 24), Math.random() < .5 ? '#f0d878' : '#a0e878', 1.2, 1);
  }
  // 底部：地面到头是断崖，崖下是黑渊
  if (y1 > BOTTOM_Y) drawCliff(x0, x1, y1);
  // 禁制光幕
  for (const gt of GATES) {
    if (gt.y < y0 - 10 || gt.y > y1 + 10) continue;
    if (NS.gate_arch) { drawNS('gate_arch', 0, -HALF, gt.y + 8); drawNS('gate_arch', 0, HALF, gt.y + 8, true); }
    if (gateOpen(gt)) { for (let x = -HALF; x < HALF; x += 8) { g.fillStyle = 'rgba(150,200,255,.25)'; g.fillRect(x, gt.y, 3, 1); } continue; }
    const tt = performance.now() / 300;
    for (let x = -HALF - 20; x < HALF + 20; x += 2) {
      const h = 3 + Math.round(Math.sin(x * .15 + tt) * 2);
      g.fillStyle = (x / 2) % 3 ? 'rgba(140,200,255,.55)' : 'rgba(220,240,255,.8)';
      g.fillRect(x, gt.y - h, 2, h * 2);
    }
    if (NS.gate_wall) drawNSc('gate_wall', 0, 0, gt.y);
    for (let x = -HALF + 20; x < HALF; x += 46) if (!NS.gate_wall || Math.abs(x) > 30) spr('talisman', x, gt.y);
  }
}
// ---- 地面细节：草丛、小花、碎石、水洼、裂纹、青苔（图集有 decal_<种类> 就用图，没有就程序画）----
const DECAL = [['grass', 'grass', 'flower', 'moss', 'grass'], ['grass', 'puddle', 'moss', 'grass', 'flower'], ['moss', 'crack', 'grass', 'pebble', 'moss']];
const DECAL_ALL = ['grass', 'flower', 'pebble', 'moss', 'puddle', 'crack'];
function drawGroundDetail(x0, y0, x1, y1) {
  const C = 18, fast = DECAL_ALL.every(k => NS['decal_' + k]);
  // 图集里 6 种都有：切一次画布坐标，一口气按 1:1 画完（逐个 drawNS 要来回切变换，一帧一百多次）
  if (fast) g.setTransform(1, 0, 0, 1, 0, 0);
  for (let iy = Math.floor(y0 / C); iy <= Math.floor(y1 / C); iy++) {
    const wy = iy * C; if (wy < OUTSIDE_TOP || wy > BOTTOM_Y + 20) continue;
    const z = wy < 0 || wy >= 3200 ? 2 : wy < 1600 ? 0 : 1;
    for (let ix = Math.floor(x0 / C); ix <= Math.floor(x1 / C); ix++) {
      const h = hash(ix, iy, 31); if (h > .16) continue;
      const k = DECAL[z][(hash(ix, iy, 32) * 5) | 0], x = Math.round(ix * C + hash(ix, iy, 33) * C), y = Math.round(wy + hash(ix, iy, 34) * C);
      if (fast) { const d = NS['decal_' + k]; g.drawImage(h < .2 ? d.f : d.c, 0, 0, d.w, d.h, Math.round(ox + x * S - d.w / 2), Math.round(oy + y * S) - d.h, d.w, d.h); continue; }
      if (NS['decal_' + k]) { drawNS('decal_' + k, 0, x, y, h < .2); continue; }
      groundDetail(k, x, y, z, h);
    }
  }
  if (fast) worldT();
}
function groundDetail(k, x, y, z, h) {
  switch (k) {
    case 'grass': g.fillStyle = ['#3e5c24', '#4e6430', '#4e5e38'][z]; g.fillRect(x, y - 2, 1, 3); g.fillRect(x + 2, y - 4, 1, 5); g.fillRect(x + 4, y - 2, 1, 3); g.fillRect(x + 1, y - 1, 1, 2); g.fillStyle = ['#5a7a34', '#6a7a40', '#6a7a4a'][z]; g.fillRect(x + 2, y - 4, 1, 2); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x - 1, y + 1, 7, 1); break;
    case 'flower': if (h > .25) { groundDetail('grass', x, y, z, h); break; } g.fillStyle = '#3e5a26'; g.fillRect(x, y - 1, 1, 3); g.fillRect(x - 2, y, 2, 1); g.fillStyle = h < .1 ? '#c8a848' : h < .18 ? '#a870b0' : '#c8c0b0'; g.fillRect(x - 1, y - 3, 3, 2); g.fillStyle = 'rgba(255,240,200,.5)'; g.fillRect(x, y - 3, 1, 1); break;
    case 'pebble': g.fillStyle = ['#6a6050', '#6a6458', '#7a7470'][z]; g.fillRect(x, y, 2, 1); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x, y + 1, 2, 1); if (h < .2) { g.fillStyle = ['#7a7060', '#7a7468', '#8a8480'][z]; g.fillRect(x + 3, y - 1, 1, 1); } break;
    case 'moss': g.fillStyle = ['rgba(70,110,40,.45)', 'rgba(60,100,60,.45)', 'rgba(80,100,60,.4)'][z]; g.fillRect(x, y, 4, 2); g.fillRect(x + 1, y - 1, 2, 1); break;
    case 'puddle': g.fillStyle = 'rgba(30,50,60,.55)'; g.fillRect(x, y, 6, 2); g.fillRect(x + 1, y - 1, 4, 1); g.fillRect(x + 1, y + 2, 4, 1); g.fillStyle = 'rgba(160,200,220,.35)'; g.fillRect(x + 1, y, 2, 1); break;
    case 'crack': g.fillStyle = 'rgba(20,16,18,.45)'; g.fillRect(x, y, 3, 1); g.fillRect(x + 3, y + 1, 2, 1); g.fillRect(x + 5, y, 1, 1); g.fillRect(x + 1, y - 1, 1, 1); break;
  }
}
// ---- 两侧沿毒瘴边种一排树 / 立石，把路框出来（图集有 tree_big_<区域> 就混进大树）----
const SIDE_NS = [['pine_old', 'pine_blue', 'tree_leafy', 'pine_blue'], ['tree_leafy', 'reeds', 'shrub_flower', 'pine_blue'], ['rock_spire', 'column_broken', 'rock_slab', 'stele']];
const BIG_NS = ['tree_big_forest', 'tree_big_marsh', 'tree_big_rock'];
function drawSides(y0, y1) {
  const C = 26;
  for (let iy = Math.floor((y0 - 40) / C); iy <= Math.floor((y1 + 70) / C); iy++) {
    const y = iy * C; if (y < TOP_Y + 10 || y > BOTTOM_Y - 20 || GATES.some(gt => Math.abs(y - gt.y) < 30)) continue;
    const z = y < 1600 ? 0 : y < 3200 ? 1 : 2;
    for (const side of [-1, 1]) {
      if (hash(iy, side + 2, 41) > .8) continue;
      const x = side * (edgeX(y, side) - 18 + hash(iy, side + 2, 42) * 34);
      if (terrBusy(x, y, 6)) continue;
      const big = NS[BIG_NS[z]] && hash(iy, side + 2, 43) < .35, k = big ? BIG_NS[z] : SIDE_NS[z][(hash(iy, side + 2, 44) * 4) | 0];
      if (NS[k]) drawNS(k, 0, x, y, side > 0);
    }
  }
}
// ---- 地势：高地顶面提亮、洼地压暗；崖壁用 cliff_edge 贴图按区域染色，顶上一圈垂下来的草沿，崖脚投影；高低交界描明暗线 ----
// 每块地势按当前缩放画一次存成图，每帧只贴图；离镜头远的图丢掉省内存
const LIP_COL = ['#4a6a2c', '#56693a', '#6a6252'], LIP_HI = ['#8aaa52', '#96a866', '#aaa08c'], FACE_TINT = ['#d4bc9c', '#bcc8ac', '#dcd4dc'];
const lipStrip = [], faceTex = {};
function lipFor(z) {
  if (lipStrip[z]) return lipStrip[z];
  const c = document.createElement('canvas'); c.width = 64; c.height = 6; const q = c.getContext('2d');
  for (let x = 0; x < 64; x++) {
    const h = 1 + ((hash(x, z, 91) * 3) | 0) + (hash(x >> 2, z, 92) < .3 ? 2 : 0);
    q.fillStyle = LIP_COL[z]; q.fillRect(x, 0, 1, h);
    q.fillStyle = 'rgba(0,0,0,.3)'; q.fillRect(x, h, 1, 1);
  }
  return (lipStrip[z] = c);
}
// 崖壁贴图按区域染好色（洼地的再压暗一档），透明的地方保持透明
function faceFor(z, pit) {
  const key = z + (pit ? 'p' : ''), ce = NS.cliff_edge; if (faceTex[key]) return faceTex[key];
  const c = document.createElement('canvas'); c.width = ce.w; c.height = ce.h; const q = c.getContext('2d');
  q.drawImage(ce.c, 0, 0); q.globalCompositeOperation = 'multiply'; q.fillStyle = FACE_TINT[z]; q.fillRect(0, 0, ce.w, ce.h);
  if (pit) { q.globalCompositeOperation = 'source-over'; q.fillStyle = 'rgba(0,0,0,.2)'; q.fillRect(0, 0, ce.w, ce.h); }
  q.globalCompositeOperation = 'destination-in'; q.drawImage(ce.c, 0, 0);
  return (faceTex[key] = c);
}
// 按世界 x 对齐取一段横向循环的贴图（崖壁、草沿），1:1 画到画布像素上，相邻列接得上
function stripAt(c, img, wx, px, py, pw, ph, sh) {
  const iw = img.width; let sx = ((Math.round(wx * S) % iw) + iw) % iw, x = px, left = pw;
  while (left > 0) { const w = Math.min(left, iw - sx); c.drawImage(img, sx, 0, w, sh, x, py, w, ph); x += w; left -= w; sx = 0; }
}
function paintRegion(c, Q, Xp, Yp) {
  const z = Q.y0 < 1600 ? 0 : Q.y0 < 3200 ? 1 : 2, faces = [], ce = NS.cliff_edge, tex = ce && faceFor(z, Q.pit);
  // 顶面（洼地是底面）
  c.fillStyle = Q.pit ? 'rgba(20,4,18,.36)' : 'rgba(255,236,196,.15)';
  for (const k of Q.cols) {
    const a = Q.pit ? k.ra + TFC : k.ra, b = Q.pit ? k.rb + 1 : k.rb - TFC + 1, wx = TGX + k.c * TC;
    c.fillRect(Xp(wx), Yp(a * TC), Xp(wx + TC) - Xp(wx), Yp(b * TC) - Yp(a * TC));
  }
  // 交界的明暗线
  for (const e of Q.edges) {
    if (e.vert) { const px = Xp(e.x), a = Yp(e.y), h = Yp(e.y + TC) - a; c.fillStyle = 'rgba(0,0,0,.36)'; c.fillRect(e.hi > 0 ? px - 3 : px, a, 3, h); c.fillStyle = 'rgba(255,240,205,.45)'; c.fillRect(e.hi > 0 ? px : px - 1, a, 1, h); }
    else { const py = Yp(e.y), a = Xp(e.x), w = Xp(e.x + TC) - a; c.fillStyle = 'rgba(0,0,0,.36)'; c.fillRect(a, e.hi > 0 ? py - 3 : py, w, 3); c.fillStyle = 'rgba(255,240,205,.45)'; c.fillRect(a, e.hi > 0 ? py : py - 1, w, 1); }
  }
  // 崖壁
  for (const k of Q.cols) {
    if (k.st) continue;
    const f0 = Q.pit ? k.ra : k.rb - TFC + 1, wx = TGX + k.c * TC, px = Xp(wx), pw = Xp(wx + TC) - px, py = Yp(f0 * TC), ph = Yp((f0 + TFC) * TC) - py;
    if (tex) stripAt(c, tex, wx, px, py, pw, ph, Math.min(tex.height, ph));
    else { c.fillStyle = Q.pit ? '#3a302e' : '#4a3e3c'; c.fillRect(px, py, pw, ph); c.fillStyle = 'rgba(0,0,0,.25)'; for (let y = py + 5; y < py + ph; y += 7) c.fillRect(px, y, pw, 1); }
    faces.push(px, py, pw, ph, wx);
    // 左右两侧不再是崖壁的地方：压一道暗边，看得出是转角
    const mid = f0 + 1;
    for (const dc of [-1, 1]) { const c2 = k.c + dc, j = mid * TCOLS + c2; if (c2 < 0 || c2 >= TCOLS || TKIND[j] === 0 || TREG[j] !== Q.id) { c.fillStyle = 'rgba(0,0,0,.4)'; c.fillRect(dc < 0 ? px : px + pw - 1, py, 1, ph); } }
  }
  const lip = lipFor(z);
  for (let i = 0; i < faces.length; i += 5) {
    const px = faces[i], py = faces[i + 1], pw = faces[i + 2], ph = faces[i + 3];
    stripAt(c, lip, faces[i + 4], px, py, pw, 6, 6);
    c.fillStyle = LIP_HI[z]; c.fillRect(px, py - 1, pw, 1);
    // 崖脚的投影
    c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(px, py + ph, pw, 3); c.fillStyle = 'rgba(0,0,0,.13)'; c.fillRect(px, py + ph + 3, pw, 4);
  }
  drawStairsPx(c, Q.st, Xp, Yp);
}
function regionCanvas(Q) {
  if (Q.cv && Q.cvS === S && Q.cvCe === !!NS.cliff_edge) return Q.cv;
  let cmin = 1e9, cmax = -1e9; for (const k of Q.cols) { cmin = Math.min(cmin, k.c); cmax = Math.max(cmax, k.c); }
  const bx0 = TGX + cmin * TC - 4, bx1 = TGX + (cmax + 1) * TC + 4, by0 = Q.y0 - 6, by1 = Q.y1 + 12;
  const ox0 = Math.round(bx0 * S), oy0 = Math.round(by0 * S), cv = document.createElement('canvas');
  cv.width = Math.round(bx1 * S) - ox0 + 2; cv.height = Math.round(by1 * S) - oy0 + 2;
  const c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
  paintRegion(c, Q, x => Math.round(x * S) - ox0, y => Math.round(y * S) - oy0);
  Object.assign(Q, { cv, cvS: S, cvCe: !!NS.cliff_edge, ox0, oy0 });
  return cv;
}
function drawTerrain(y0, y1) {
  if (!REG.length) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (const Q of REG) {
    if (Q.y1 + 30 < y0 || Q.y0 - 40 > y1) { if (Q.cv && (Q.y1 < y0 - 1400 || Q.y0 > y1 + 1400)) Q.cv = null; continue; }
    g.drawImage(regionCanvas(Q), ox + Q.ox0, oy + Q.oy0);
  }
  worldT();
}
function drawStairsPx(c, s, Xp, Yp) {
  const x0 = Xp(s.x0), x1 = Xp(s.x1), y0 = Yp(s.top), y1 = Yp(s.bot), w = x1 - x0, h = y1 - y0, ns = NS.plateau_stairs;
  if (ns) { c.drawImage(ns.c, 0, 0, ns.w, ns.h, x0, y0 - 2, w, h + 4); return; }
  // 程序画：五级石阶，越往下越暗，两侧短石栏
  c.fillStyle = '#2a2224'; c.fillRect(x0, y0, w, h);
  const n = 5, sh = h / n, tread = ['#b0a89a', '#a39b8e', '#968e84', '#8a8279', '#7e7770'];
  for (let i = 0; i < n; i++) {
    const yy = Math.round(y0 + i * sh), th = Math.max(2, Math.round(sh * .62)), rh = Math.max(1, Math.round(sh) - th);
    c.fillStyle = tread[i]; c.fillRect(x0 + 2, yy, w - 4, th);
    c.fillStyle = 'rgba(255,250,235,.35)'; c.fillRect(x0 + 2, yy, w - 4, 1);
    c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(x0 + 2, yy + th, w - 4, rh);
  }
  c.fillStyle = '#5a504c'; c.fillRect(x0, y0 - 2, 2, h + 3); c.fillRect(x1 - 2, y0 - 2, 2, h + 3);
  c.fillStyle = '#9a9088'; c.fillRect(x0, y0 - 2, 2, 1); c.fillRect(x1 - 2, y0 - 2, 2, 1);
  c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(x0, y1, w, 3);
}
function cliffY(x) { return BOTTOM_Y + 24 + Math.round(Math.sin(x * .05) * 5 + Math.sin(x * .13 + 1) * 3 + hash(Math.floor(x / 6), 9, 7) * 3); }
function drawCliff(x0, x1, y1) {
  if (NS.cliff_edge) {
    const T = NS.cliff_edge.w / S, top = BOTTOM_Y + 18;
    for (let x = Math.floor(x0 / T) * T; x < x1 + T; x += T) drawNS('cliff_edge', 0, x + T / 2, top + NS.cliff_edge.h / S);
    g.fillStyle = '#120a0e'; g.fillRect(x0, top + NS.cliff_edge.h / S - 1, x1 - x0, Math.max(0, y1 - top));
    return;
  }
  for (let x = Math.floor(x0 / 3) * 3; x < x1; x += 3) {
    const cy = cliffY(x);
    g.fillStyle = '#7a6a64'; g.fillRect(x, cy - 1, 3, 1);
    g.fillStyle = '#4a3c3e'; g.fillRect(x, cy, 3, 5);
    g.fillStyle = '#33282c'; g.fillRect(x, cy + 5, 3, 7 + (hash(x / 3 | 0, 3, 3) * 4 | 0));
    g.fillStyle = '#1e1418'; g.fillRect(x, cy + 12, 3, 10);
    g.fillStyle = '#120a0e'; g.fillRect(x, cy + 22, 3, Math.max(0, y1 - cy - 20));
  }
  // 崖边碎石和尖岩，洞口前留空
  for (let i = Math.floor(x0 / 30) - 1; i <= Math.floor(x1 / 30) + 1; i++) {
    const x = i * 30 + hash(i, 5, 11) * 18;
    if (Math.abs(x - LAIR.x) < 46 || hash(i, 6, 11) < .35) continue;
    const k = ['rock_spire', 'rock_pair', 'rock_slab', 'rubble'][(hash(i, 7, 11) * 4) | 0];
    drawNS(k, 0, x, cliffY(x) + 3, hash(i, 8, 11) < .5);
  }
  // 崖下升起的雾
  const t = performance.now() / 900;
  for (let x = Math.floor(x0 / 8) * 8; x < x1; x += 8) { const h = 6 + Math.sin(x * .09 + t) * 4; g.fillStyle = 'rgba(90,60,80,.22)'; g.fillRect(x, cliffY(x) + 22 - h, 8, h); }
}
function drawMiasma() {
  const x0 = camL, x1 = camL + VW, y0 = camT, y1 = camT + VH, f = ART.S.fog.c;
  const off = Math.round(performance.now() / 120) % 32;
  for (const side of [-1, 1]) {
    // 按 6 像素一条横带画，每条的边界 x 跟着 edgeX 弯
    for (let y = Math.floor(y0 / 6) * 6; y < y1; y += 6) {
      const ex = Math.round(edgeX(y, side) * side), a = side < 0 ? x0 : ex, b = side < 0 ? ex : x1;
      if (b <= a) continue;
      const sy = Math.min(26, (((y - off) % 32) + 32) % 32);
      for (let x = Math.floor(a / 32) * 32; x < b; x += 32) {
        const cx = Math.max(x, a), w = Math.min(x + 32, b) - cx;
        if (w > 0) g.drawImage(f, cx - x, sy, w, 6, cx, y, w, 6);
      }
      g.fillStyle = 'rgba(60,110,50,.35)'; g.fillRect(side < 0 ? ex : ex - 4, y, 4, 6);
      g.fillStyle = 'rgba(170,230,120,.55)'; g.fillRect(ex - (side < 0 ? 1 : 0), y + ((y / 6) % 2 ? 2 : 0), 1, 4);
    }
  }
}
// 石窟：潭水涟漪、潭边水草、一圈石笋、散落骸骨碎石、边上发光晶簇、洞顶漏下的光
function drawCave() {
  const X = ARENA.x, Y = ARENA.y, R = ARENA.r, T = performance.now() / 1000;
  discPx(X, Y, 17, '#10303a');
  for (let k = 0; k < 3; k++) { const ph = (T * .45 + k / 3) % 1; ringPx(X, Y, 3 + ph * 14, `rgba(140,210,225,${(1 - ph) * .55})`); }
  g.fillStyle = 'rgba(210,245,255,.8)'; g.fillRect(Math.round(X + Math.sin(T * 1.3) * 9), Math.round(Y + Math.cos(T * 1.7) * 6), 1, 1); g.fillRect(Math.round(X - Math.sin(T * .9) * 7), Math.round(Y - 4 + Math.cos(T * 1.1) * 4), 1, 1);
  // 潭边：睡莲贴着水面，水草长在岸上
  [.3, 1.25, 2.2, 3.5, 4.4, 5.6].forEach((t, i) => { const k = NS.cave_lotus && i % 2 ? 'cave_lotus' : i % 4 === 0 ? 'reeds' : 'ferns', r = k === 'cave_lotus' ? 19 : 27; if (NS[k]) drawNS(k, 0, X + Math.cos(t) * r, Y + Math.sin(t) * r * .9 + 4, i % 3 === 0); });
  for (let i = 0; i < 12; i++) {
    const t = hash(i, 1, 21) * TAU, r = 48 + hash(i, 2, 21) * (R - 78), k = ['bones', 'rubble', 'rock_fern', 'bones', 'ferns'][(hash(i, 3, 21) * 5) | 0];
    if (NS[k]) drawNS(k, 0, X + Math.cos(t) * r, Y + Math.sin(t) * r, hash(i, 4, 21) < .5);
  }
  // 洞壁上的发光晶簇（装饰，嵌在壁里；地上能打碎的那 4 块在场内）
  for (let i = 0; i < 8; i++) {
    const t = (i + .5) / 8 * TAU + .2; if (Math.abs(Math.sin(t)) > .93) continue;
    const p = .7 + Math.sin(T * 2 + i) * .3, x = Math.round(X + Math.cos(t) * (R + 2)), y = Math.round(Y + Math.sin(t) * (R + 2));
    if (NS.brk_crystal) { glow(x, y - 6, 10 * p, '120,220,255'); drawNS('brk_crystal', 0, x, y + 4, i % 2 === 0); } else drawCrystal(x, y, false, p);
  }
  for (let i = 0; i < 26; i++) {
    const t = i / 26 * TAU; if (Math.abs(t - Math.PI * 1.5) < .3 || Math.abs(t - Math.PI * .5) < .4) continue; // 上面石阶、下面白玉亭留口
    const r = R + 8 + hash(i, 5, 21) * 8, k = NS.cave_stalagmite && i % 3 !== 2 ? 'cave_stalagmite' : ['rock_spire', 'rock_pair', 'rock_slab'][i % 3];
    if (NS[k]) drawNS(k, 0, X + Math.cos(t) * r, Y + Math.sin(t) * r + 6, Math.cos(t) > 0);
    if (k === 'cave_stalagmite') drawNS(k, 0, X + Math.cos(t + .07) * (r + 9), Y + Math.sin(t + .07) * (r + 9) + 2, Math.cos(t) < 0); // 成对立，壁更密
  }
  g.globalCompositeOperation = 'lighter';
  for (const [dx, a] of [[-70, 1.2], [40, 1.35]]) rotRect(X + dx, Y - R - 30, a, R * 2, 24, `rgba(255,230,190,${.03 + .012 * Math.sin(T + dx)})`);
  g.globalCompositeOperation = 'source-over';
  if (Math.random() < .08) part(X + rand(-R * .7, R * .7), Y - R * .6 + rand(0, R), 0, 40, 'rgba(170,220,240,.8)', .5, 1);
}
function drawArena() {
  g.fillStyle = '#1e1418'; g.fillRect(camL, camT, VW, VH);
  if (NS.arena_map) {
    // 整张图按世界尺寸铺：图宽对应 2×(R+60) 世界单位，可走的圆在图正中、半径占图宽的 R/(2R+120)
    const m = NS.arena_map, size = 2 * (ARENA.r + 60);
    g.drawImage(m.c, 0, 0, m.w, m.h, ARENA.x - size / 2, ARENA.y - size / 2, size, size * m.h / m.w);
    const T = performance.now() / 1000;
    for (let k = 0; k < 3; k++) { const ph = (T * .45 + k / 3) % 1; ringPx(ARENA.x, ARENA.y, 3 + ph * 14, `rgba(140,210,225,${(1 - ph) * .4})`); }
    return;
  }
  if (NS.pavilion) {
    // 洞内：上方石阶（被碎石封住），下方潭边台地和白玉亭，两侧雾
    const X = ARENA.x, Y = ARENA.y, R = ARENA.r;
    const q = R / 128;
    for (const [dx, dy, k, fl] of [[-118, -96, 'ledge', 0], [118, -96, 'ledge', 1], [-150, 20, 'mist_bank', 0], [150, 40, 'mist_bank', 1], [-108, 110, 'rock_fern', 0], [112, 104, 'rock_pair', 1], [-60, -150, 'rock_spire', 0], [70, -146, 'rock_spire', 1], [-170, -40, 'rock_slab', 0], [168, -60, 'rock_slab', 1]]) drawNS(k, 0, X + dx * q, Y + dy * q, !!fl);
    drawNS('plateau', 0, X, Y + R + 34); drawNS('pavilion', 0, X, Y + R + 26);
  }
  const a = ART.S.arena.c; g.drawImage(a, ARENA.x - a.width / 2, ARENA.y - a.height / 2);
  drawCave();
  if (NS.stairs) drawNS('stairs', 0, ARENA.x, ARENA.y - ARENA.r + 4);
  spr('rubble', ARENA.x, ARENA.y - ARENA.r - 2);
}
// ---------- 主页背景：血色天空、远山、血雾、李化元骑龙、崖上的韩立、飘火星 ----------
const HOME_EMBERS = [], HOME_PETALS = [];
let homeLogoSet = false, homeTree = null;
function homeParticles(t) {
  // 火星往上飘
  if (HOME_EMBERS.length < 60 && Math.random() < .5) HOME_EMBERS.push({ x: Math.random() * LW, y: LH + 4, v: 14 + Math.random() * 26, w: Math.random() * 6, life: 0 });
  for (let i = HOME_EMBERS.length - 1; i >= 0; i--) {
    const e = HOME_EMBERS[i]; e.life += 1 / 60; e.y -= e.v / 60; e.x += Math.sin(t * 2 + e.w) * .3;
    if (e.y < LH * .2) { HOME_EMBERS.splice(i, 1); continue; }
    g.fillStyle = e.w > 3 ? '#ff9a50' : '#ff5a3a'; g.fillRect(Math.round(e.x), Math.round(e.y), e.w > 5 ? 2 : 1, e.w > 5 ? 2 : 1);
  }
  // 红色落花斜着飘下
  if (HOME_PETALS.length < 26 && Math.random() < .12) HOME_PETALS.push({ x: Math.random() * LW * 1.2, y: -6, vx: -(8 + Math.random() * 14), vy: 18 + Math.random() * 16, s: Math.random() * 6 });
  for (let i = HOME_PETALS.length - 1; i >= 0; i--) {
    const p = HOME_PETALS[i]; p.x += (p.vx + Math.sin(t * 1.5 + p.s) * 10) / 60; p.y += p.vy / 60;
    if (p.y > LH + 6) { HOME_PETALS.splice(i, 1); continue; }
    g.fillStyle = p.s > 3 ? '#d83a48' : '#f06a70'; const fl = Math.sin(t * 4 + p.s) > 0;
    g.fillRect(Math.round(p.x), Math.round(p.y), fl ? 2 : 1, fl ? 1 : 2);
  }
}
function homeLogo() {
  if (homeLogoSet || !NS.home_logo) return;
  homeLogoSet = true;
  const h = $('#homeTitle'), s = NS.home_logo, c = document.createElement('canvas'); c.width = s.w; c.height = s.h; c.getContext('2d').drawImage(s.c, 0, 0, s.w, s.h, 0, 0, s.w, s.h);
  c.setAttribute('aria-hidden', 'true'); h.classList.add('has-logo'); h.append(c);
}
function ridge(x, s) { return Math.abs(Math.sin(x * .011 + s)) * 38 + Math.sin(x * .029 + s * 2) * 14 + Math.sin(x * .071 + s * 3) * 5; }
function drawHome() {
  const t = performance.now() / 1000;
  g.setTransform(1, 0, 0, 1, 0, 0);
  homeLogo();
  const bg = NS.home_bg;
  if (bg && LH >= LW) {
    // 竖屏：主视觉铺满（cover），留着落花、火星和一层缓慢流动的血雾
    const k = Math.max(LW / bg.w, LH / bg.h), w = Math.round(bg.w * k), h = Math.round(bg.h * k);
    g.drawImage(bg.c, 0, 0, bg.w, bg.h, Math.round((LW - w) / 2), Math.round((LH - h) / 2), w, h);
    for (let i = 0; i < 3; i++) { const y = LH * (.46 + i * .05), x = ((t * (5 + i * 3) + i * 120) % (LW + 220)) - 220; g.fillStyle = `rgba(150,40,45,${.07 + i * .02})`; g.fillRect(Math.round(x), Math.round(y), 220, 5); }
    homeParticles(t);
    return;
  }
  const sky = ['#10060a', '#170810', '#1f0b13', '#2a0e17', '#36111a', '#43141c', '#52181e', '#62201f'], skyH = LH * .66;
  for (let i = 0; i < sky.length; i++) { g.fillStyle = sky[i]; g.fillRect(0, Math.floor(skyH * i / sky.length), LW, Math.ceil(skyH / sky.length) + 1); }
  // 星点
  for (let i = 0; i < 40; i++) { const x = (hash(i, 1, 61) * LW) | 0, y = (hash(i, 2, 61) * LH * .4) | 0, tw = Math.sin(t * 2 + i) > .6; g.fillStyle = tw ? 'rgba(255,220,200,.7)' : 'rgba(255,200,190,.3)'; g.fillRect(x, y, 1, 1); }
  // 血月
  const mx = Math.round(LW * .76), my = Math.round(LH * .2);
  g.globalCompositeOperation = 'lighter'; discPx(mx, my, 46, 'rgba(160,40,30,.12)'); discPx(mx, my, 36, 'rgba(180,50,40,.15)'); g.globalCompositeOperation = 'source-over';
  discPx(mx, my, 26, '#b8402e'); discPx(mx - 3, my - 3, 22, '#d0573c'); discPx(mx + 7, my + 5, 4, '#b8402e'); discPx(mx - 9, my + 8, 3, '#b8402e'); discPx(mx + 2, my - 11, 2, '#b8402e');
  // 飘过血月的暗云
  for (let i = 0; i < 3; i++) { const cx = ((t * (4 + i * 2) + i * 160) % (LW + 240)) - 120, cy = LH * (.17 + i * .05); g.fillStyle = `rgba(30,8,14,${.55 - i * .1})`; for (let k = 0; k < 5; k++) discPx(cx + k * 16, cy + Math.sin(k * 1.7) * 3, 9 + (k % 3) * 3, g.fillStyle); }
  // 远山两层，中间夹一层流动的血雾
  const layer = (base, s, col, drift) => { g.fillStyle = col; for (let x = 0; x < LW; x += 2) { const h = ridge(x + drift, s); g.fillRect(x, Math.round(base - h), 2, LH); } };
  layer(LH * .5, 1.3, '#2e0f16', t * 2);
  for (let i = 0; i < 4; i++) { const y = LH * (.42 + i * .04), x = ((t * (6 + i * 3) + i * 97) % (LW + 200)) - 200; g.fillStyle = `rgba(150,40,45,${.10 + i * .03})`; g.fillRect(Math.round(x), Math.round(y), 200, 6); g.fillRect(Math.round(x + 260 - LW), Math.round(y + 3), 160, 4); }
  // 地平线上那道禁制光幕
  const gy = Math.round(LH * .53);
  g.globalCompositeOperation = 'lighter';
  for (let x = 0; x < LW; x += 2) { const h = 3 + Math.round(Math.sin(x * .08 + t * 2) * 2 + Math.sin(x * .023 - t) * 2); g.fillStyle = (x / 2) % 4 ? 'rgba(120,170,255,.16)' : 'rgba(200,225,255,.3)'; g.fillRect(x, gy - h, 2, h * 2); }
  g.fillStyle = 'rgba(120,160,255,.05)'; g.fillRect(0, gy - 26, LW, 26);
  g.globalCompositeOperation = 'source-over';
  layer(LH * .58, 4.2, '#1d090e', t * 4);
  // 近处崖顶 + 韩立（2 倍）
  const cy = Math.round(LH * .62);
  g.fillStyle = '#0d0507'; for (let x = 0; x < LW; x += 2) { const h = x < LW * .42 ? 10 + Math.sin(x * .09) * 3 : -6 + Math.sin(x * .05) * 4 + (x - LW * .42) * .05; g.fillRect(x, Math.round(cy - h), 2, LH); }
  g.fillStyle = '#2a1418'; for (let x = 0; x < LW * .42; x += 2) g.fillRect(x, Math.round(cy - 10 - Math.sin(x * .09) * 3), 2, 1);
  const hi = NS.han_idle;
  if (hi) { const fr = Math.floor(t / .6) % hi.n; g.drawImage(hi.c, fr * hi.w, 0, hi.w, hi.h, Math.round(LW * .2 - hi.w), Math.round(cy - 10 - hi.h * 2), hi.w * 2, hi.h * 2); }
  // 右前景一棵大树的剪影
  const tb = NS.tree_big_forest;
  if (tb) {
    if (!homeTree) { homeTree = document.createElement('canvas'); homeTree.width = tb.w; homeTree.height = tb.h; const c = homeTree.getContext('2d'); c.drawImage(tb.f, 0, 0, tb.w, tb.h, 0, 0, tb.w, tb.h); c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(22,5,9,.78)'; c.fillRect(0, 0, tb.w, tb.h); }
    g.drawImage(homeTree, Math.round(LW - tb.w * 1.6 + 26), Math.round(cy + 4 - tb.h * 2), tb.w * 2, tb.h * 2);
  }
  // 崖下禁地透上来的红光
  for (let i = 0; i < 10; i++) { g.fillStyle = `rgba(170,30,40,${.05 + i * .012})`; g.fillRect(0, Math.round(cy + 30 + i * (LH - cy) / 10), LW, Math.ceil((LH - cy) / 10)); }
  homeParticles(t);
}
function render(alpha) {
  if (G.mode === 'title') { drawHome(); sctx.drawImage(low, 0, 0, LW * K, LH * K); return; }
  const ax = lerp(P.px, P.x, alpha), ay = lerp(P.py, P.y, alpha);
  let cx = ax, cy = ay;
  if (G.shake > .4) { cx += rand(-G.shake, G.shake); cy += rand(-G.shake, G.shake); }
  if (G.phase === 'roam' || G.phase === 'intro') cy = Math.max(cy, CAM_TOP + VH / 2);
  if (G.phase === 'cutscene') { cx = ARENA.x; cy = ARENA.y + 8; }
  camX = cx; camY = cy; camL = cx - VW / 2; camT = cy - VH / 2;
  ox = Math.round(LW / 2 - camX * S); oy = Math.round(LH / 2 - camY * S);
  worldT();
  const inArena = G.phase !== 'roam' && G.phase !== 'intro';
  if (inArena) drawArena(); else drawWorld();
  if (G.phase === 'intro') drawIntro();
  if (inArena && JIAO.corpse && !G.boss) drawCorpse();
  // 地面层效果
  for (const p of puddles) { const a = Math.min(.55, p.life * .4); if (p.fog) { discPx(p.x, p.y, p.r, `rgba(80,170,50,${a})`); ringPx(p.x, p.y, p.r, 'rgba(160,230,100,.6)'); } else { discPx(p.x, p.y, p.r, `rgba(70,30,80,${a})`); ringPx(p.x, p.y, p.r, 'rgba(170,90,200,.6)'); } }
  for (const f of fx.live) {
    if (f.kind === 'brick') { const k = 1 - f.life / f.max; ringPx(f.x, f.y, f.r, `rgba(255,220,120,${.35 + k * .5})`); discPx(f.x, f.y, Math.round(f.r * .35 * (.3 + k)), 'rgba(0,0,0,.3)'); }
    else if (f.kind === 'net') {
      ringPx(f.x, f.y, f.r, '#e8c040');
      for (let d = -f.r; d <= f.r; d += 8) { const h = Math.sqrt(f.r * f.r - d * d); linePx(f.x + d, f.y - h, f.x + d + h * .2, f.y + h, 'rgba(232,192,64,.6)'); linePx(f.x - h, f.y + d, f.x + h, f.y + d + h * .2, 'rgba(232,192,64,.6)'); }
    }
  }
  // 预警
  const b = G.boss;
  if (b && !b.dead) {
    if (b.state === 'slam') { const k = 1 - b.st / .9; discPx(b.x, b.y, 64, `rgba(200,40,40,${.12 + k * .2})`); ringPx(b.x, b.y, 64, '#ff5040'); ringPx(b.x, b.y, Math.max(1, 64 * k), '#ffb0a0'); }
    if (b.state === 'aim') rotRect(b.x, b.y, Math.atan2(b.ay, b.ax), 200, 12, b.chainOn ? 'rgba(255,60,40,.45)' : 'rgba(220,40,40,.35)');
    if (b.state === 'combo') {
      const c = COMBO[b.combo], k = 1 - Math.max(0, b.st) / c.w, f = c.slow ? Math.min(1, k / .55) : k;
      discPx(b.tx, b.ty, c.r, `rgba(200,40,40,${.12 + f * .22})`); ringPx(b.tx, b.ty, c.r, '#ff5040'); ringPx(b.tx, b.ty, Math.max(1, c.r * f), '#ffb0a0');
      if (c.slow && f >= 1 && Math.floor(performance.now() / 90) % 2) ringPx(b.tx, b.ty, c.r + 2, '#fff0e0');
    }
    if (b.state === 'spit') for (const c of b.phase2 ? [-.35, .35] : [0]) { for (const s of [-.35, .35]) linePx(b.x, b.y, b.x + Math.cos(b.ax + c + s) * 110, b.y + Math.sin(b.ax + c + s) * 110, '#b070e0'); }
  }
  const ct = G.cs && G.cs.tele;
  if (ct && b && !b.dead) {
    if (ct.kind === 'slam') { const k = Math.min(1, (G.cs.t - ct.t0) / ct.d); discPx(b.x, b.y, 64, `rgba(200,40,40,${.12 + k * .2})`); ringPx(b.x, b.y, 64, '#ff5040'); ringPx(b.x, b.y, Math.max(1, 64 * k), '#ffb0a0'); }
    else if (ct.kind === 'aim') rotRect(b.x, b.y, b.ang, 200, 12, 'rgba(220,40,40,.35)');
    else if (ct.kind === 'spit') for (const s of [-.35, .35]) linePx(b.x, b.y, b.x + Math.cos(G.cs.spitA + s) * 110, b.y + Math.sin(G.cs.spitA + s) * 110, '#b070e0');
  }
  for (const e of enemies.live) {
    if (e.type === 'jujian' && e.state === 'aim') rotRect(e.x, e.y, Math.atan2(e.ay, e.ax), 70, 6, 'rgba(220,40,40,.4)');
    else if (e.type === 'lsjian' && e.state === 'wind') { discPx(e.x, e.y, SWEEP_R, 'rgba(200,40,40,.18)'); ringPx(e.x, e.y, SWEEP_R, '#ff5040'); }
  }
  // 掉落
  for (const d of drops.live) {
    const x = lerp(d.px, d.x, alpha), y = lerp(d.py, d.y, alpha);
    if (x < camL - 10 || x > camL + VW + 10 || y < camT - 10 || y > camT + VH + 10) continue;
    if (d.kind === 'gem') spr(d.v >= 20 ? 'gem3' : d.v >= 5 ? 'gem2' : 'gem1', x, y);
    else {
      if (d.kind !== 'herb') { const p = (Math.sin(performance.now() / 200) + 1) / 2; ringPx(x, y, 8 + p * 2, d.kind === 'rare' ? 'rgba(255,230,120,.7)' : 'rgba(255,255,255,.4)'); }
      const bob = d.kind === 'herb' ? 0 : Math.round(Math.sin(performance.now() / 300) * 1.5);
      if (d.kind === 'herb') glow(x, y, 7 + Math.sin(performance.now() / 300 + x) * 1.5, HERBS[d.herb || 0].glow);
      if (d.kind === 'lingzhu' || d.kind === 'leizhu') {
        const lz = d.kind === 'lingzhu', ns = 'item_' + d.kind;
        glow(x, y + bob, 7, lz ? '120,240,190' : '170,140,255');
        if (NS[ns]) drawNSc(ns, 0, x, y + bob);
        else { discPx(x, y + bob, 3, lz ? '#4ad0a0' : '#7a5ae0'); discPx(x - 1, y + bob - 1, 1, '#ffffff'); if (!lz && Math.random() < .3) part(x + rand(-3, 3), y + bob + rand(-3, 3), 0, 0, '#d0c0ff', .15, 1); }
      } else spr(d.kind, x, y + bob);
    }
  }
  // 人物与妖物（按 y 排序）
  drawList.length = 0;
  for (const e of enemies.live) {
    if (e.owner || e.dead) continue;
    const x = lerp(e.px, e.x, alpha), y = lerp(e.py, e.y, alpha);
    if (x < camL - 40 || x > camL + VW + 40 || y < camT - 40 || y > camT + VH + 40) continue;
    e.rx = x; e.ry = y; drawList.push(e);
  }
  for (const n of npcs) { n.rx = lerp(n.px ?? n.x, n.x, alpha); n.ry = lerp(n.py ?? n.y, n.y, alpha); n.isNpc = true; drawList.push(n); }
  drawList.push(P);
  drawList.sort((a, b_) => (a === P ? ay : a.ry) - (b_ === P ? ay : b_.ry));
  for (const o of drawList) {
    if (o === P) { if (G.evo.flag && NS.qingjiao_flag && !calmPhase() && !P.hidden) drawNS('qingjiao_flag', Math.floor(performance.now() / 150), ax - P.face * 5, ay - 1, P.face < 0); drawPlayer(ax, ay); continue; }
    if (o.isNpc) { drawNpc(o); continue; }
    drawEnemy(o);
  }
  // 投射物
  for (const p of shots.live) {
    const x = lerp(p.px, p.x, alpha), y = lerp(p.py, p.y, alpha);
    switch (p.kind) {
      case 'hunter': { const a = Math.atan2(p.vy, p.vx), l = Math.hypot(p.vx, p.vy) || 1; for (let j = 2; j >= 1; j--) { g.globalAlpha = .3 / j; sprRot('knife', x - p.vx / l * 7 * j, y - p.vy / l * 7 * j, a, 1.7); } g.globalAlpha = 1; glow(x, y, 6, '80,230,140'); sprRot('knife', x, y, a, 1.7); break; }
      case 'knife': { const a = Math.atan2(p.vy, p.vx), l = Math.hypot(p.vx, p.vy) || 1; g.globalAlpha = .35; sprRot('knife', x - p.vx / l * 7, y - p.vy / l * 7, a, 1.4); g.globalAlpha = 1; glow(x, y, 4, '80,230,140'); sprRot('knife', x, y, a, 1.4); break; }
      case 'sword': { const a = Math.atan2(p.vy, p.vx), l = Math.hypot(p.vx, p.vy) || 1; for (let j = 2; j >= 1; j--) { g.globalAlpha = .3 / j; sprRot('sword', x - p.vx / l * 6 * j, y - p.vy / l * 6 * j, a); } g.globalAlpha = 1; glow(x, y, 5, '170,200,255'); sprRot('sword', x, y, a); break; }
      case 'fire': glow(x, y, 7, '255,140,40'); sprRot('fireball', x, y, Math.atan2(p.vy, p.vx)); break;
      case 'bead': glow(x, y, 5, '255,230,140'); spr('bead', x, y); break;
      case 'seed': if (p.t >= 0) { shadowAt(lerp(p.ox, p.tx, Math.min(1, p.t / p.dur)), lerp(p.oy, p.ty, Math.min(1, p.t / p.dur)) + 2, 5); glow(x, y, 5, '140,180,255'); spr('seed', x, y); } break;
      case 'qi': sprRot('qi', x, y, p.ang); break;
      case 'giant': sprRot('giant', x, y, p.ang); break;
      case 'ring': sprRot('ring', x, y, G.t * 14); break;
    }
  }
  for (const bl of ebullets.live) {
    const x = lerp(bl.px, bl.x, alpha), y = lerp(bl.py, bl.y, alpha);
    if (EB_GLOW[bl.kind]) glow(x, y, bl.kind === 'orb' || bl.kind === 'fu' ? 7 : 5, EB_GLOW[bl.kind]);
    if (bl.kind === 'orb' || bl.kind === 'fu') {
      const ns = bl.kind === 'orb' ? 'tianque_bolt' : 'feng_orb';
      if (NS[ns]) drawNSc(ns, Math.floor(performance.now() / 120), x, y, Math.atan2(bl.vy, bl.vx));
      else { const p = 1 + Math.sin(performance.now() / 70) * .5; discPx(x, y, 2.5 + p, bl.kind === 'orb' ? 'rgba(150,110,255,.8)' : 'rgba(255,190,60,.8)'); discPx(x, y, 1.5, '#ffffff'); }
    }
    else if (bl.kind === 'venom') { if (bl.boom) { const f = Math.min(1, bl.t / bl.dur); discPx(bl.tx, bl.ty, Math.max(1, 12 * f), 'rgba(150,60,200,.25)'); ringPx(bl.tx, bl.ty, 12, `rgba(200,110,255,${.35 + f * .6})`); } spr('venom', x, y); }
    else if (bl.kind === 'fog') spr('fogball', x, y);
    else if (bl.kind === 'wfire') sprRot('wfire', x, y, Math.atan2(bl.vy, bl.vx));
    else if (bl.kind === 'ice' || bl.kind === 'needle') sprRot(bl.kind, x, y, Math.atan2(bl.vy, bl.vx));
    else if (bl.kind === 'fknife') sprRot('fknife', x, y, Math.atan2(bl.vy, bl.vx));
  }
  // 结局：韩立手里那颗「妖丹」
  if (G.phase === 'ending' && G.end && G.end.sac) { const s = G.end.sac, b = Math.sin(performance.now() / 160); glow(s.x, s.y + b, 7, '255,130,190'); discPx(s.x, s.y + b, 3, '#e86aa0'); discPx(s.x - 1, s.y + b - 1, 1, '#ffd0e4'); }
  // 武器动态部分
  const sl = G.lv.shield;
  if (sl && !calmPhase() && !P.hidden) {
    const s = WSTAT.shield, i = sl - 1, { n, R, sc } = shieldGeo(i, G.evo.shield);
    for (let k = 0; k < n; k++) { const a = G.t * s.w[i] + k / n * TAU, x = ax + Math.cos(a) * R, y = ay + Math.sin(a) * R; glow(x, y, 5 * sc, '170,190,230'); sprScaled('shield', x, y, sc); }
  }
  const fw = G.wlist.find(w => w.id === 'flag');
  if (fw && !calmPhase() && !P.hidden) {
    if (G.evo.flag) {
      // 青蛟虚影：十节身子从尾到头，外侧一排背鳍，头上两根角一只眼；甩开时外圈亮一下
      const R_ = flagR(fw);
      ringPx(ax, ay, R_, fw.lash > 0 ? `rgba(150,255,215,${.25 + fw.lash * 1.4})` : 'rgba(90,224,176,.12)');
      if (NS.qingjiao_head && NS.qingjiao_body) {
        const fr = Math.floor(performance.now() / 160);
        g.globalAlpha = .9;
        for (let k = 9; k >= 1; k--) {
          const a = G.t * 2.4 - k * .2, x = ax + Math.cos(a) * R_, y = ay + Math.sin(a) * R_;
          glow(x, y, 7 - k * .3, '90,224,176');
          drawNSc(k === 9 && NS.qingjiao_tail ? 'qingjiao_tail' : 'qingjiao_body', fr + k, x, y, a + Math.PI / 2);
        }
        const a0 = G.t * 2.4; glow(ax + Math.cos(a0) * R_, ay + Math.sin(a0) * R_, 9, '120,255,200');
        drawNSc('qingjiao_head', fw.lash > 0 ? 1 : 0, ax + Math.cos(a0) * R_, ay + Math.sin(a0) * R_, a0 + Math.PI / 2);
        g.globalAlpha = 1;
      } else for (let k = 9; k >= 0; k--) {
        const a = G.t * 2.4 - k * .2, x = ax + Math.cos(a) * R_, y = ay + Math.sin(a) * R_, r = k === 0 ? 5 : 4.4 - k * .32;
        discPx(x, y, r + 1.5, `rgba(90,224,176,${.2 - k * .015})`);
        discPx(x, y, r, k === 0 ? '#5ae0b0' : k % 2 ? '#2a8a6a' : '#3aa585');
        if (k && k < 9 && k % 2 === 0) { g.fillStyle = '#9af5d8'; g.fillRect(Math.round(x + Math.cos(a) * (r + 1)), Math.round(y + Math.sin(a) * (r + 1)), 1, 2); }
      }
      if (!(NS.qingjiao_head && NS.qingjiao_body)) {
        const a0 = G.t * 2.4, hx = ax + Math.cos(a0) * R_, hy = ay + Math.sin(a0) * R_, fx = -Math.sin(a0), fy = Math.cos(a0);
        linePx(hx - fx * 2, hy - fy * 2, hx - fx * 7 + Math.cos(a0) * 3, hy - fy * 7 + Math.sin(a0) * 3, '#d8fff2');
        linePx(hx - fx * 2, hy - fy * 2, hx - fx * 7 - Math.cos(a0) * 2, hy - fy * 7 - Math.sin(a0) * 2, '#d8fff2');
        g.fillStyle = '#fff0a0'; g.fillRect(Math.round(hx + fx * 2), Math.round(hy + fy * 2 - 1), 1, 1);
      }
    }
    else if (fw.sweep > 0) { const len = WSTAT.flag.len[G.lv.flag - 1], a = fw.cur || 0; linePx(ax, ay, ax + Math.cos(a) * len, ay + Math.sin(a) * len, '#c8b89a'); sprRot('pennant', ax + Math.cos(a) * (len - 3), ay + Math.sin(a) * (len - 3), a); }
  }
  // 上层特效
  for (const f of fx.live) {
    const k = Math.max(0, f.life / f.max);
    switch (f.kind) {
      case 'slash': {
        if (NS.fx_slash) { const fr = Math.min(3, ((1 - k) * 4) | 0), d = f.r * .6; drawNSc('fx_slash', fr, P.x + Math.cos(f.a) * d, P.y + Math.sin(f.a) * d, f.a, false, false, f.r * S * 1.6 / NS.fx_slash.h); break; }
        const col = f.evo ? '#9ad8ff' : '#fff6e0';
        for (let t = -1.2; t <= 1.2; t += 1.2 / f.r) for (let rr = f.r - 3; rr <= f.r; rr++) { if (Math.random() > k * 1.4) continue; g.fillStyle = rr === f.r ? col : 'rgba(255,255,255,.6)'; g.fillRect(Math.round(P.x + Math.cos(f.a + t) * rr), Math.round(P.y + Math.sin(f.a + t) * rr), 1, 1); }
        break;
      }
      case 'thread': {
        const L = Math.hypot(VW, VH), c = Math.cos(f.a), s = Math.sin(f.a);
        if (f.evo) { g.globalCompositeOperation = 'lighter'; rotRect(f.x - c * L, f.y - s * L, f.a, L * 2, 3, `rgba(120,180,255,${k * .35})`); g.globalCompositeOperation = 'source-over'; }
        linePx(f.x - c * L, f.y - s * L, f.x + c * L, f.y + s * L, `rgba(235,245,255,${f.evo ? Math.min(1, k * 1.6) : k})`);
        if (f.evo && k > .7) { discPx(f.x, f.y, 3, 'rgba(255,255,255,.9)'); }
        break;
      }
      case 'ring': ringPx(f.x, f.y, f.r * (1.15 - k * .5), f.col); break;
      case 'csbolt': { const q = 1 - k, x = lerp(f.sx, f.tx, q), y = lerp(f.sy, f.ty, q) - Math.sin(q * Math.PI) * 8; glow(x, y, 5, f.col); discPx(x, y, 1.5, '#ffffff'); break; }
      case 'anim': drawNSc(f.ns, Math.min(NS[f.ns].n - 1, ((1 - k) * NS[f.ns].n) | 0), f.x, f.y, 0, false, false, f.sc || 1); break;
      case 'bolt': if (NS.fx_thunder) { drawNS('fx_thunder', Math.min(3, ((1 - k) * 4) | 0), f.x, f.y + 8); break; } if (NS.fx_lightning) { drawNS('fx_lightning', Math.min(3, ((1 - k) * 4) | 0), f.x, f.y + 4); break; } for (let i = 0; i < f.pts.length - 2; i += 2) linePx(f.pts[i], f.pts[i + 1], f.pts[i + 2], f.pts[i + 3], '#ffffff'); break;
      case 'brick': { const fall = f.life / f.max; if (f.evo) discPx(f.x, f.y, f.r * (1 - fall * .6), `rgba(0,0,0,${.15 + (1 - fall) * .2})`); drawBrick(f, f.x, f.y - fall * (f.evo ? 140 : 90), 1); break; }
      case 'brickDown': drawBrick(f, f.x, f.y, 1 + (1 - k) * .1); break;
      case 'flash': g.globalCompositeOperation = 'lighter'; discPx(f.x, f.y, f.r * (1.1 - k * .3), `rgba(${f.col},${k * .45})`); discPx(f.x, f.y, f.r * .45, `rgba(255,255,255,${k * .5})`); g.globalCompositeOperation = 'source-over'; break;
    }
  }
  for (const p of parts.live) {
    if (p.heart) { spr('heart', p.x, p.y); continue; }
    g.fillStyle = p.col; g.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
  }
  for (const n of nums.live) {
    if (n.text) { g.fillStyle = '#fff'; g.font = '8px sans-serif'; g.fillText(n.text, Math.round(n.x - 3), Math.round(n.y)); continue; }
    const s = String(n.v), w = s.length * 4;
    for (let i = 0; i < s.length; i++) g.drawImage(ART.S[(n.crit ? 'c' : 'd') + s[i]].c, Math.round(n.x - w / 2 + i * 4), Math.round(n.y));
  }
  if (!inArena) drawMiasma();
  // 屏幕层
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (G.phase === 'ending' && G.end && G.end.mist) { g.fillStyle = `rgba(255,120,170,${Math.min(.22, G.end.t * .08 + .06)})`; g.fillRect(0, 0, LW, LH); if (Math.random() < .3) { const n = npcs.find(n => n.ally); for (const t of [P, n]) if (t) { const p = parts.get(); Object.assign(p, { x: t.x + rand(-8, 8), y: t.y - 8, vx: rand(-6, 6), vy: -rand(12, 22), col: '', life: 1.2, max: 1.2, size: 1, heart: true }); } } }
  if (G.flashT > 0) { g.fillStyle = `rgba(255,250,235,${G.flashT * 5})`; g.fillRect(0, 0, LW, LH); }
  if (P.hp < P.maxHp * .25 && G.mode === 'play' && P.hp > 0) {
    g.globalCompositeOperation = 'saturation'; g.fillStyle = 'rgba(128,128,128,.7)'; g.fillRect(0, 0, LW, LH); g.globalCompositeOperation = 'source-over';
    const p = .35 + Math.sin(performance.now() / 140) * .12;
    for (let i = 0; i < 10; i++) { g.fillStyle = `rgba(140,10,20,${p * (1 - i / 10)})`; g.fillRect(i * 2, 0, 2, LH); g.fillRect(LW - (i + 1) * 2, 0, 2, LH); g.fillRect(0, i * 2, LW, 2); g.fillRect(0, LH - (i + 1) * 2, LW, 2); }
  }
  if (G.hurtT > 0) {
    const f = G.hurtT / .45, ex = LW / 2 + Math.cos(G.hurtA) * LW * .6, ey = LH / 2 + Math.sin(G.hurtA) * LH * .6;
    const gr = g.createRadialGradient(ex, ey, 0, ex, ey, Math.max(LW, LH) * .55);
    gr.addColorStop(0, `rgba(170,20,30,${.6 * f})`); gr.addColorStop(1, 'rgba(170,20,30,0)');
    g.fillStyle = gr; g.fillRect(0, 0, LW, LH);
  }
  if (G.phase === 'roam' && inMiasma(P.x, P.y)) { g.fillStyle = `rgba(70,140,40,${Math.min(.4, G.miasmaT * .25)})`; g.fillRect(0, 0, LW, LH); }
  sctx.drawImage(low, 0, 0, LW * K, LH * K);
  if (joy.id !== null && G.mode === 'play') {
    const jx = joy.x - joy.ox, jy = joy.y - joy.oy, l = Math.hypot(jx, jy), k = l > 40 ? 40 / l : 1;
    sctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    sctx.strokeStyle = 'rgba(255,240,220,.35)'; sctx.lineWidth = 2; sctx.beginPath(); sctx.arc(joy.ox, joy.oy, 40, 0, TAU); sctx.stroke();
    sctx.fillStyle = 'rgba(255,240,220,.3)'; sctx.beginPath(); sctx.arc(joy.ox + jx * k, joy.oy + jy * k, 16, 0, TAU); sctx.fill();
    sctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  drawSay();
  updateHud();
}
function drawPlayer(x, y) {
  if (G.mode === 'over' || (G.mode === 'dying')) return;
  const blink = P.inv > 0 && P.inv < 1.5 && (performance.now() / 50 | 0) % 2 === 0;
  if (blink) return;
  shadowAt(x, y + 7, 14);
  if (P.hidden) g.globalAlpha = .45;
  const hurt = G.hurtT > .3 && NS.han_hurt;
  const ok = hurt ? drawNS('han_hurt', 0, x, y + 8, P.face < 0) : P.moving || !NS.han_idle ? drawNS('han_walk', P.moving ? Math.floor(P.walk * .8) : 0, x, y + 8, P.face < 0) : drawNS('han_idle', Math.floor(performance.now() / 600), x, y + 8, P.face < 0);
  if (!ok) spr(P.moving && (P.walk | 0) % 2 ? 'han2' : 'han', x, y, P.face < 0);
  g.globalAlpha = 1;
  if (G.phase === 'boss' || G.phase === 'roam' || G.phase === 'arena' || G.phase === 'gather') {
    g.fillStyle = '#1a1014'; g.fillRect(Math.round(x - 7), Math.round(y + 10), 14, 2);
    g.fillStyle = P.hp < P.maxHp * .25 ? '#ff4050' : '#c8323c'; g.fillRect(Math.round(x - 7), Math.round(y + 10), Math.round(14 * Math.max(0, P.hp / P.maxHp)), 2);
  }
}
function drawNpc(n) {
  const ns = n.look || n.spr;
  if (NS[ns]) {
    if (n.down && NS[ns + '_down']) { shadowAt(n.rx, n.ry + 4, 20); drawNS(ns + '_down', 0, n.rx, n.ry + 6, n.face < 0); return; }
    shadowAt(n.rx, n.ry + 7, 10);
    if (n.cast > 0 && NS[ns + '_atk']) drawNS(ns + '_atk', n.cast > .18 ? 0 : 1, n.rx, n.ry + 8, n.face < 0);
    else drawNS(ns, n.moving ? Math.floor(performance.now() / 130) : 0, n.rx, n.ry + 8, n.face < 0);
    return;
  }
  shadowAt(n.rx, n.ry + 8, 10);
  const name = n.moving && (performance.now() / 110 | 0) % 2 ? n.spr + '2' : n.spr;
  if (n.down) sprRot(n.spr, n.rx, n.ry + 4, Math.PI / 2 * (n.face < 0 ? -1 : 1));
  else spr(name, n.rx, n.ry, n.face < 0);
}
// 敌人 → GPT 精灵（dist/sprites.js 里有就用，没有就退回 art.js 程序画的）；名字加 _atk 是出招帧
const MOB_NS = { rat: 'mob_rat', wolf: 'mob_wolf', toad: 'mob_toad', beast: 'mob_boar', centi: 'mob_centipede', tianque: 'tianque', jujian: 'jujian', lsdu: 'lsdu', lsjian: 'lsjian', feng: 'feng' };
// [脚底相对中心下移, 影子宽]
const MOB_FOOT = { rat: [4, 14], wolf: [6, 20], toad: [5, 20], beast: [10, 28], centi: [4, 14] };
function drawEnemy(e) {
  if (e.def.prop) { drawProp(e); return; }
  const x = e.rx, y = e.ry, wf = e.flash > 0;
  if (e.type === 'jiao') { drawJiao(e, wf); return; }
  const fr = ((G.t * 6 + e.seed) | 0) % 2, flip = e.face < 0;
  const moving = Math.hypot(e.x - e.px, e.y - e.py) > .05;
  const ns = MOB_NS[e.type];
  let top = y - 11;
  if (ns && NS[ns]) {
    const [foot, sw] = MOB_FOOT[e.type] || [8, 10];
    shadowAt(x, y + foot - 1, sw);
    // 出招：蓄力（wind）播第 0 帧，出手后（cast）播最后一帧；封岳撑伞换伞帧
    const umb = e.type === 'feng' && e.umb && NS.feng_parasol, atk = !umb && (e.state === 'wind' || e.cast > 0) && NS[ns + '_atk'];
    const name = umb ? 'feng_parasol' : atk ? ns + '_atk' : ns;
    const f = umb ? 0 : atk ? (e.state === 'wind' ? 0 : e.cast > .15 && e.type !== 'lsjian' ? 0 : 1) : moving ? Math.floor(G.t * 8 + e.seed) : 0;
    drawNS(name, f, x, y + foot, flip, wf);
    if (e.stoneT > 0 && !wf) { g.globalAlpha = .6; drawNS(name, f, x, y + foot, flip, 'grey'); g.globalAlpha = 1; }
    top = y + foot - NS[name].h / S;
  } else switch (e.type) {
    case 'rat': shadowAt(x, y + 4, 5); spr('rat' + fr, x, y, flip, wf); break;
    case 'wolf': shadowAt(x, y + 5, 10); spr('wolf' + fr, x, y, flip, wf); break;
    case 'toad': shadowAt(x, y + 4, 7); spr('toad' + ((G.t + e.seed) % .9 < .45 ? 1 : 0), x, y - ((G.t + e.seed) % .9 < .45 ? 2 : 0), flip, wf); break;
    case 'beast':
      shadowAt(x, y + 8, 20); spr('beast' + fr, x, y, flip, wf);
      if (e.stoneT > 0 && !wf) { g.globalAlpha = .6; spr('beastS' + fr, x, y, flip); g.globalAlpha = 1; }
      break;
    case 'centi': shadowAt(x, y + 4, 14); spr('centi' + fr, x, y, flip, wf); break;
    default:
      shadowAt(x, y + 8, 10);
      spr(e.type + (moving && fr ? '2' : ''), x, y, flip, wf);
      if (e.type === 'jujian') sprRot('sword', x + (flip ? -5 : 5), y + 1, flip ? Math.PI * .75 : Math.PI * .25);
      if (e.type === 'lsjian') sprRot('sword', x + (flip ? -4 : 4), y + 2, flip ? Math.PI * .6 : Math.PI * .4);
  }
  if (e.state === 'wind' && (e.type === 'tianque' || e.type === 'feng' || e.type === 'lsdu')) discPx(x, top + 1, 2, e.type === 'lsdu' ? '#8ae050' : '#ffd060');
  if (e.type === 'feng' && e.umb) { discPx(x, y, 13, 'rgba(255,214,90,.28)'); ringPx(x, y, 13, '#ffd860'); if (NS.feng_parasol) return; g.fillStyle = '#c8a040'; g.fillRect(Math.round(x - 1), Math.round(top - 5), 2, 6); g.fillStyle = '#e8c050'; g.fillRect(Math.round(x - 7), Math.round(top - 6), 15, 2); }
  if (e.def.elite) { g.fillStyle = '#ffd060'; g.fillRect(Math.round(x - 1), Math.round(top - 2), 2, 2); }
}
// 零件都是嘴/头朝右（角度 0）；身体段按前一节的方向转
// 身体横向摆动（只影响画面，判定还按链条）：越往尾巴摆得越大，冲刺时收紧
const JW = [];
function jiaoWave(e) {
  const s = JIAO.segs, t = performance.now() / 1000, amp = e.state === 'dash' || e.state === 'aim' ? .35 : e.state === 'slam' || e.state === 'rear' || e.state === 'combo' ? 1.6 : 1;
  for (let i = 0; i < s.length; i++) {
    const o = JW[i] || (JW[i] = { x: 0, y: 0 });
    if (!i) { o.x = s[0].x; o.y = s[0].y; continue; }
    const a = Math.atan2(s[i - 1].y - s[i].y, s[i - 1].x - s[i].x), w = Math.sin(t * 5.5 - i * .75) * Math.min(4.5, i * .55) * amp;
    o.x = s[i].x - Math.sin(a) * w; o.y = s[i].y + Math.cos(a) * w;
  }
  JW.length = s.length;
  return JW;
}
function drawJiaoNS(e, wf) {
  const sc = e.scale, P2 = e.phase2, pre = P2 ? 'jiao2_' : 'jiao_', s = jiaoWave(e);
  const dir = (a, b) => Math.atan2(a.y - b.y, a.x - b.x);
  if (JIAO.shed) {
    g.globalAlpha = Math.min(1, JIAO.shed.t / 1.2) * .8; const h = JIAO.shed.segs;
    for (let i = h.length - 1; i > 0; i--) drawNSc(i === h.length - 1 ? 'jiao_tail' : i >= h.length - 3 ? 'jiao_small' : 'jiao_body', 0, h[i].x, h[i].y, dir(h[i - 1], h[i]), false, 'grey');
    drawNSc('jiao_head', 0, h[0].x, h[0].y, JIAO.shed.ang, false, 'grey');
    g.globalAlpha = 1;
  }
  if (sc < 1) { g.globalAlpha = sc; drawNSc(pre + 'head', 0, e.x, e.y, e.ang, false, false, sc * 1.3); g.globalAlpha = 1; return; }
  for (let i = s.length - 1; i > 0; i--) {
    const part = i === s.length - 1 ? 'tail' : i >= s.length - 3 ? 'small' : P2 && i === 3 ? 'claws' : 'body';
    shadowAt(s[i].x, s[i].y + 6, i > 8 ? 7 : 10);
    drawNSc(pre + part, 0, s[i].x, s[i].y, dir(s[i - 1], s[i]), false, wf);
  }
  shadowAt(e.x, e.y + 8, 14);
  // 头：平时左右轻摆，震地前抬头变大
  const sway = e.state === 'dash' || e.state === 'aim' ? 0 : Math.sin(performance.now() / 330) * .14;
  const lift = e.state === 'slam' ? 1 + (1 - Math.max(0, e.st) / .9) * .25 : e.state === 'rear' ? 1 + (1 - Math.max(0, e.st) / .75) * .3 : e.state === 'combo' && COMBO[e.combo].slow ? 1 + Math.min(1, (1 - Math.max(0, e.st) / 1.3) / .55) * .3 : 1;
  drawNSc(pre + 'head', 0, e.x, e.y, e.ang + sway, false, wf, lift);
}
function drawCorpse() {
  const c = JIAO.corpse; if (!c || !NS.jiao_head) return;
  const pre = c.p2 ? 'jiao2_' : 'jiao_', s = c.segs, dir = (a, b) => Math.atan2(a.y - b.y, a.x - b.x);
  g.globalAlpha = .9;
  for (let i = s.length - 1; i > 0; i--) { const part = i === s.length - 1 ? 'tail' : i >= s.length - 3 ? 'small' : c.p2 && i === 3 ? 'claws' : 'body'; drawNSc(pre + part, 0, s[i].x, s[i].y, dir(s[i - 1], s[i])); }
  drawNSc(pre + 'head', 0, s[0].x, s[0].y, c.ang);
  g.globalAlpha = 1;
}
function drawJiao(e, wf) {
  if (NS.jiao_head && NS.jiao2_head) drawJiaoNS(e, wf);
  else drawJiaoArt(e, wf);
  if (e.state === 'spit') discPx(e.x + Math.cos(e.ang) * 12, e.y + Math.sin(e.ang) * 12, 3, '#b070e0');
  if (e.state === 'rest') { g.fillStyle = '#ffffff'; g.fillRect(Math.round(e.x - 1), Math.round(e.y - 14), 1, 3); g.fillRect(Math.round(e.x + 2), Math.round(e.y - 15), 1, 3); }
}
function drawJiaoArt(e, wf) {
  const ph = e.phase2 ? 1 : 0, sc = e.scale;
  if (JIAO.shed) { g.globalAlpha = Math.min(1, JIAO.shed.t / 1.2) * .8; const s = JIAO.shed.segs; for (let i = s.length - 1; i > 0; i--) spr('jshed', s[i].x, s[i].y); g.globalAlpha = 1; }
  const s = JIAO.segs;
  if (sc < 1) { g.globalAlpha = sc; sprScaled('jh0_12', e.x, e.y, sc * 1.3); g.globalAlpha = 1; return; }
  for (let i = s.length - 1; i > 0; i--) { shadowAt(s[i].x, s[i].y + 6, i > 8 ? 7 : 10); spr(i >= s.length - 3 ? 'jt' + ph : 'js' + ph, s[i].x, s[i].y, false, wf); }
  const k = ((Math.round(e.ang / TAU * 16) % 16) + 16) % 16;
  shadowAt(e.x, e.y + 8, 14);
  spr(`jh${ph}_${k}`, e.x, e.y, false, wf);
}

// ---------- HUD ----------
function show(id) { $('#' + id).hidden = false; }
function hide(id) { $('#' + id).hidden = true; }
let hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $('#' + id).textContent = v; } }
function updateHud() {
  if ($('#hud').hidden) return;
  const pct = Math.min(100, G.xp / G.xpNext * 100).toFixed(1);
  if (hudCache.xp !== pct) { hudCache.xp = pct; $('#xpfill').style.width = pct + '%'; }
  setText('realm', realmText(G.level) + (G.phase === 'roam' && G.level >= levelCap() && G.xp >= G.xpNext - .5 ? ' · 瓶颈' : ''));
  const m = Math.floor(G.t / 60), s = Math.floor(G.t % 60);
  setText('clock', `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
  setText('kills', `斩 ${G.kills}`);
  setText('streak', G.streak >= 20 ? `连斩 ×${G.streak}` : '');
  const warn = G.phase === 'roam' ? '' : G.phase === 'gather' ? `采药 ${Math.ceil(G.gatherT)}` : '';
  if (hudCache.warn !== warn) { hudCache.warn = warn; $('#warn').textContent = warn; $('#warn').hidden = !warn; }
  const boss = G.phase === 'boss' && G.boss ? G.boss : G.feng && !G.feng.dead ? G.feng : null;
  const bkey = boss ? boss.type + (boss.phase2 ? 2 : 1) : '';
  if (hudCache.boss !== bkey) { hudCache.boss = bkey; $('#bossbar').hidden = !boss; if (boss) $('#bossname').textContent = boss.type === 'jiao' && !boss.phase2 ? '黑鳞蟒' : boss.def.name; }
  if (boss) { const p = Math.max(0, boss.hp / boss.maxHp * 100).toFixed(1); if (hudCache.bp !== p) { hudCache.bp = p; $('#bossfill').style.width = p + '%'; } }
  if (!hudCache.slots) {
    hudCache.slots = 1;
    const bw = $('#slotsW'), bp = $('#slotsP'); bw.textContent = ''; bp.textContent = '';
    for (const w of G.wlist) bw.append(slotEl(w.id, G.lv[w.id], G.evo[w.id] ? 'evo' : ''));
    for (const id in PASSIVES) if (G.lv[id]) bp.append(slotEl(id, G.lv[id], 'passive'));
    if (G.boots) bp.append(slotEl('boots', '', 'passive'));
  }
}
function slotEl(id, lv, cls) {
  const d = document.createElement('span'); d.className = 'slot ' + cls;
  const ic = iconEl(id, 22);
  if (ic.tagName === 'CANVAS') d.append(ic); else d.textContent = ic.textContent;
  if (lv) { const b = document.createElement('b'); b.textContent = lv; d.append(b); }
  return d;
}
let bannerTimer = 0;
// 韩立头顶说话
function say(text, sub, dur = 3.6, who = 'han') { G.say = { text, sub, t: dur, who }; hudCache.say = null; }
// 底部对话条（和剧情对话同样式，带头像），不暂停、不挡操作
function drawSay() {
  const el = $('#say');
  if (!G.say || (G.mode !== 'play' && G.mode !== 'levelup')) { if (!el.hidden) el.hidden = true; return; }
  if (hudCache.say !== G.say) {
    hudCache.say = G.say; el.querySelector('p').textContent = G.say.text; el.querySelector('small').textContent = G.say.sub || ''; el.hidden = false;
    const who = G.say.who, pc = $('#sayPortrait'), pg = pc.getContext('2d'), pn = NS['portrait_' + who];
    el.querySelector('b').textContent = who === 'disciple' ? '掩月宗弟子' : CHARS[who].name;
    pg.imageSmoothingEnabled = false; pg.fillStyle = '#3a2630'; pg.fillRect(0, 0, pc.width, pc.height);
    if (pn) pg.drawImage(pn.c, 0, 2, pn.w, pc.height, Math.round((pc.width - pn.w) / 2), 0, pn.w, pc.height);
    else if (who === 'disciple' && NS.yanyue_f) { const s = NS.yanyue_f; pg.drawImage(s.c, 0, 0, s.w, 20, Math.round((pc.width - s.w * 2) / 2), 0, s.w * 2, 40); }
    else if (ART.S['p_' + who]) pg.drawImage(ART.S['p_' + who].c, 0, 0);
  }
  el.style.opacity = Math.min(1, G.say.t * 3);
}
function banner(text, big, sub) {
  const b = $('#banner'); b.textContent = '';
  const s = document.createElement('strong'); s.textContent = text; b.append(s);
  if (sub) { const p = document.createElement('small'); p.textContent = sub; b.append(p); }
  b.className = 'show' + (big ? ' big' : '');
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => { b.className = ''; }, big ? 2200 : 1600);
}
function syncSoundBtn() { for (const b of document.querySelectorAll('.sound-btn')) { b.textContent = Sound.enabled ? '声音：开' : '声音：关'; b.setAttribute('aria-pressed', String(Sound.enabled)); } }

// ---------- 流程 ----------
// 本机战绩（localStorage，拿不到就不记）
function loadRec() { try { return JSON.parse(localStorage.getItem('xsjd.rec')) || {}; } catch (e) { return {}; } }
function saveRec(won) {
  const r = loadRec(); r.runs = (r.runs || 0) + 1;
  if (won) { r.wins = (r.wins || 0) + 1; if (!r.best || G.t < r.best) r.best = G.t; }
  r.deep = Math.max(r.deep || 0, won ? 99999 : G.maxDepth);
  try { localStorage.setItem('xsjd.rec', JSON.stringify(r)); } catch (e) { /* 隐私模式 */ }
}
function showRecord() {
  const r = loadRec(), el = $('#record');
  if (!r.runs) { el.textContent = '尚未进过血色禁地'; return; }
  const mm = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const deep = r.deep >= 99999 ? '墨蛟洞' : r.deep >= 4800 ? '碎岩谷深处' : r.deep >= 3200 ? '碎岩谷' : r.deep >= 1600 ? '浅滩' : '雾林';
  el.textContent = r.wins ? `进过 ${r.runs} 次 · 筑基 ${r.wins} 次 · 最快 ${mm(r.best)}` : `进过 ${r.runs} 次 · 最远到过${deep}`;
}
function buildCodex() {
  const w = $('#codexW'), p = $('#codexP'); w.textContent = ''; p.textContent = '';
  const row = (id, name, lines) => { const li = document.createElement('li'), d = document.createElement('div'), b = document.createElement('b'); b.textContent = name; d.append(b); for (const [cls, t] of lines) { const s = document.createElement('span'); if (cls) s.className = cls; s.textContent = t; d.append(s); } li.append(iconEl(id, 36), d); return li; };
  for (const id in WEAPONS) { const d = WEAPONS[id]; w.append(row(id, d.name, [['', d.d[0] + (d.minLevel ? `（${realmText(d.minLevel).split(' ')[0]}后出现）` : '')], ['evo', `配 ${PASSIVES[d.pair].name} → ${d.evo}：${d.evoD}`]])); }
  for (const id in PASSIVES) { const d = PASSIVES[id], ws = Object.keys(WEAPONS).filter(k => WEAPONS[k].pair === id).map(k => WEAPONS[k].name); p.append(row(id, d.name, [['', `${d.d}，最多 ${d.max} 级`], ...(ws.length ? [['evo', `助 ${ws.join('、')} 进化`]] : [])])); }
}
function goHome() {
  Sound.stopMusic(); clearTimeout(G.dieTimer);
  resetGame();
  for (const id of ['hud', 'over', 'pause', 'story', 'levelup', 'chest', 'skipCs', 'codex', 'how']) hide(id);
  $('#say').hidden = true; fade(false); clearTimeout(bannerTimer); $('#banner').className = '';
  G.mode = 'title'; showRecord(); show('title');
}
function startGame() {
  Sound.unlock();
  resetGame();
  hide('title'); hide('over'); hide('pause'); show('hud'); fade(false);
  G.mode = 'play'; last = performance.now(); acc = 0;
  if (Sound.playing) Sound.stopMusic();
  Sound.setIntensity(0); Sound.startMusic();
  G.phase = 'intro'; G.introT = 0; G.introBoom = false; Sound.rumble();
  spawnCrowd();
  show('skipCs');
}
function pause() {
  if (G.mode !== 'play') return;
  G.mode = 'pause'; joy.id = null; keys.clear();
  // 本局概况
  const st = $('#pauseStats'); st.textContent = '';
  const mm = `${String(Math.floor(G.t / 60)).padStart(2, '0')}:${String(Math.floor(G.t % 60)).padStart(2, '0')}`;
  for (const [k, v] of [['用时', mm], ['境界', realmText(G.level).split(' ')[0]], ['斩妖', G.kills]]) { const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = v; d.append(dt, dd); st.append(d); }
  // 武器：图标、名字、等级格、进化配对状态
  const tw = $('#techW'); tw.textContent = '';
  for (const w of G.wlist) {
    const id = w.id, d = WEAPONS[id], li = document.createElement('li'), body = document.createElement('div'), nm = document.createElement('b');
    if (G.evo[id]) li.className = 'evo';
    nm.textContent = G.evo[id] ? d.evo : d.name; body.append(nm, pipsEl(G.lv[id], 5, G.lv[id]));
    li.append(iconEl(id, 32), body); tw.append(li);
  }
  for (let k = G.wlist.length; k < 5; k++) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = '空'; tw.append(li); }
  $('#techWH').textContent = `武器 ${G.wlist.length}/5`;
  // 功法：图标格子
  const tp = $('#techP'); tp.textContent = '';
  const ps = Object.keys(PASSIVES).filter(id => G.lv[id]);
  for (const id of ps) { const d = PASSIVES[id], li = document.createElement('li'), nm = document.createElement('b'); nm.textContent = d.name; li.append(iconEl(id, 28), nm, pipsEl(G.lv[id], d.max, G.lv[id])); li.title = d.d; tp.append(li); }
  for (let k = ps.length; k < 5; k++) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = '空'; tp.append(li); }
  if (G.boots) { const li = document.createElement('li'), nm = document.createElement('b'); nm.textContent = '踏云靴'; li.append(iconEl('boots', 28), nm); tp.append(li); }
  $('#techPH').textContent = `功法 ${ps.length}/5`;
  show('pause');
}
function resume() { if (G.mode !== 'pause' || $('#pause').hidden) return; hide('pause'); G.mode = 'play'; last = performance.now(); acc = 0; }

// ---------- 主循环 ----------
let last = 0, acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(Math.max(0, (now - last) / 1000), .1); last = now;
  sampleFrame(dt);
  let alpha = 1;
  if (G.mode === 'play') {
    if (G.hitstop > 0) G.hitstop -= dt;
    else {
      acc += dt; let n = 0;
      while (acc >= STEP && n < 5) { step(); acc -= STEP; n++; if (G.mode !== 'play') break; }
      if (n === 5) acc = 0;
      alpha = acc / STEP;
    }
  } else if (G.mode === 'dying' || G.mode === 'story') { updateCosmetic(dt); parts.sweep(); nums.sweep(); }
  render(G.mode === 'play' ? alpha : 1);
}

function boot() {
  for (const el of document.querySelectorAll('.ver')) el.textContent = `版本 ${window.BUILD || 'dev'}`;
  ART.build(); loadSprites(); resize();
  Sound.ensure();
  syncSoundBtn();
  $('#keysHint').textContent = isTouch ? '拖动屏幕任意处移动，法术自动施放' : 'WASD / 方向键移动 · Esc 暂停 · 1/2/3 选功法';
  $('#codexBtn').addEventListener('click', () => { buildCodex(); show('codex'); });
  $('#howBtn').addEventListener('click', () => show('how'));
  for (const b of document.querySelectorAll('.back')) b.addEventListener('click', () => { hide('codex'); hide('how'); });
  for (const b of document.querySelectorAll('.home-btn')) b.addEventListener('click', goHome);
  showRecord();
  addEventListener('resize', resize);
  $('#startBtn').addEventListener('click', startGame);
  $('#againBtn').addEventListener('click', startGame);
  $('#restartBtn').addEventListener('click', () => { hide('pause'); startGame(); });
  $('#retryBossBtn').addEventListener('click', retryBoss);
  $('#resumeBtn').addEventListener('click', resume);
  $('#pauseBtn').addEventListener('click', pause);
  $('#story').addEventListener('click', e => { if (e.target.id !== 'skipBtn') advanceStory(); });
  $('#skipBtn').addEventListener('click', e => { e.stopPropagation(); if (G.phase === 'cutscene') skipCutscene(); else endStory(); });
  $('#skipCs').addEventListener('click', skipCutscene);
  $('#chest').addEventListener('click', closeChest);
  for (const b of document.querySelectorAll('.sound-btn')) b.addEventListener('click', () => { Sound.unlock(); Sound.setEnabled(!Sound.enabled); syncSoundBtn(); });
  addEventListener('keydown', e => {
    Sound.unlock();
    if (G.mode === 'levelup' && /^Digit[1-3]$/.test(e.code)) { choose(+e.code.slice(5) - 1); return; }
    if (G.mode === 'story' && (e.code === 'Space' || e.code === 'Enter')) { advanceStory(); e.preventDefault(); return; }
    if (G.mode === 'chest' && (e.code === 'Space' || e.code === 'Enter')) { closeChest(); e.preventDefault(); return; }
    if (e.code === 'Escape' || e.code === 'KeyP') { if (G.mode === 'play') pause(); else if (G.mode === 'pause' && !$('#pause').hidden) resume(); return; }
    if (G.mode === 'title' && e.code === 'Escape' && (!$('#codex').hidden || !$('#how').hidden)) { hide('codex'); hide('how'); return; }
    if (e.code === 'Enter' && G.mode === 'title' && $('#codex').hidden && $('#how').hidden) { startGame(); return; }
    keys.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); Sound.suspend(); } else Sound.unlock(); });
  screen.addEventListener('pointerdown', e => {
    Sound.unlock();
    if (G.mode !== 'play' || joy.id !== null) return;
    joy.id = e.pointerId; joy.ox = joy.x = e.clientX; joy.oy = joy.y = e.clientY;
    screen.setPointerCapture?.(e.pointerId);
  });
  screen.addEventListener('pointermove', e => { if (e.pointerId === joy.id) { joy.x = e.clientX; joy.y = e.clientY; } });
  const up = e => { if (e.pointerId === joy.id) joy.id = null; };
  screen.addEventListener('pointerup', up); screen.addEventListener('pointercancel', up);
  resetGame();
  G.mode = 'title';
  requestAnimationFrame(t => { last = t; frame(t); });
  window.ready = true;
}
boot();
