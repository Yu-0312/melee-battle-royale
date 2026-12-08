// battle.js — Agent B：第二階段「Seekr 搜尋結果頁 1v1 戰場」
// 假設 common.js 已提供：cv/ctx/W/H/GY/state/frame/keys/WEAPONS/mulberry32/rr/rectHit/txt/drawWeaponIcon/floatsPush/partsBurst/updFx
// vsInfo 由 grab.js 設定，此處只讀。

// ---------- 常數 ----------
const B_GRV = 0.55, B_JUMP = -11.2, B_SPD = 3.4;   // 重力／跳躍／移動速
const B_PW = 18, B_PH = 44;                        // 角色碰撞盒
const B_TRANS = 22;                                // 換頁轉場幀數
const B_BW = 16, B_BH = 16;                        // 書道具尺寸

let pYou = null, pFoe = null, pageIndex = 1;
let bProjs = [];            // 書投射物
let bTrans = null;          // 換頁轉場 {dir,from,to,t}
let bTimer = 0;             // 「開戰！」橫幅計時
let endInfo = null;         // {win, reason}
let bLayouts = {};          // 每頁版面快取（seed 固定，來回翻頁一致）

const B_KW = ['露營 帳篷 推薦', '木質書架 收納', '購物推車 折疊', '立燈 北歐風', '室內盆栽 龜背芋',
  '抗力球 健身', '保溫杯 不鏽鋼', '藍牙耳機 續航', '逗貓棒 互動', '絨毛小熊 玩偶'];
const B_PROD = ['絨毛小熊玩偶', '快速搭帳篷', '實木書架', '摺疊購物推車', '北歐風立燈',
  '龜背芋盆栽', '防爆抗力球', '不鏽鋼保溫杯', '無線藍牙耳機', '逗貓棒組合'];
const B_VAR = ['經典款', '豪華款', '限量款', '特仕款'];
const B_SHOP = ['木木生活', '露營趣好物', '小屋選物', '快貨商城', '貓奴嚴選', '山野雜貨', '居家職人', '優選生活館'];
const B_COLS = [214, 462, 710], B_ROWS = [300, 110];   // 商品卡版位（底排先）
const B_CW = 224, B_CH = 176;
// 篩選面板：分段實體，形成可攀爬的階梯（段頂間距 92，相鄰段錯位 32px＝落地帶）
const B_PANEL = [
  { x: 16, y: 120, w: 76, h: 92 }, { x: 16, y: 212, w: 108, h: 92 },
  { x: 16, y: 304, w: 140, h: 92 }, { x: 16, y: 396, w: 172, h: 92 }];

// ---------- 頁面版面（mulberry32 生成並快取） ----------
function bLayout(i) {
  if (bLayouts[i]) return bLayouts[i];
  const rng = mulberry32(4242 + i * 131);
  const types = [];
  for (let k = 0; k < 6; k++) types.push(rng() * 10 | 0);
  // 第 1 頁保證有帳篷卡與書卡；兩者都固定放底排（地面可互動）
  const hasTent = i === 1 || rng() < 0.55, hasBook = i === 1 || rng() < 0.55;
  const tentSlot = rng() * 3 | 0;
  const bookSlot = (tentSlot + 1 + (rng() * 2 | 0)) % 3;
  if (hasTent) types[tentSlot] = 1;
  if (hasBook) types[bookSlot] = 2;
  const pos = [[B_COLS[0], 300], [B_COLS[1], 300], [B_COLS[2], 300], [B_COLS[0], 110], [B_COLS[1], 110], [B_COLS[2], 110]];
  const cards = [], books = [];
  for (let k = 0; k < 6; k++) {
    const t = types[k], c = {
      x: pos[k][0], y: pos[k][1], w: B_CW, h: B_CH, prod: t,
      name: B_PROD[t] + '・' + B_VAR[rng() * B_VAR.length | 0],
      shop: B_SHOP[rng() * B_SHOP.length | 0],
      price: 199 + (rng() * 8800 | 0), stars: 3 + (rng() * 2.4 | 0),
      hit: 0, shake: 0, collapsed: false, tent: t === 1, book: t === 2
    };
    cards.push(c);
    if (c.book) books.push({ x: c.x + c.w - 34, y: GY - B_BH, vy: 0, taken: false }); // 書靠在書卡邊（地面可撿）
  }
  return bLayouts[i] = { kw: B_KW[i - 1], cards, books, panel: B_PANEL };
}

// ---------- 實體（AABB） ----------
function pageSolids(i) {
  const lay = bLayout(i), s = [{ x: 300, y: 10, w: 380, h: 34 }];  // 搜尋框
  for (const p of lay.panel) s.push(p);
  for (const c of lay.cards) if (!c.collapsed) s.push(c);
  if (i === 1) s.push({ x: 0, y: -80, w: 16, h: H + 80 });         // 第 1 頁左紅牆（與視覺同寬，上緣超出畫面不可站）
  if (i === 10) s.push({ x: W - 16, y: -80, w: 16, h: H + 80 });   // 第 10 頁右紅牆
  return s;
}

// ---------- 初始化 ----------
function mkF(name, color, ai, w, x) {
  return { name, color, ai, weapon: w, x, y: GY - B_PH, w: B_PW, h: B_PH, vx: 0, vy: 0, face: x < W / 2 ? 1 : -1,
    hp: 100, cd: 0, swing: 0, item: false, hidden: false, onGround: true, blocked: false,
    lx: x, stuck: 0, wanderX: x, hideT: 0, coyote: 0, jbuf: 0, jumpHeld: false };
}
function startBattle() {
  floats = []; parts = [];                 // 清掉搶武器階段殘留的飄字／粒子
  bLayouts = {}; bProjs = []; bTrans = null; endInfo = null; pageIndex = 1;
  const youW = vsInfo ? vsInfo.youW : WEAPONS[3], foeW = vsInfo ? vsInfo.foeW : WEAPONS[0];
  pYou = mkF(vsInfo ? vsInfo.youName : '你', '#3b82f6', false, youW, 192);   // 面板與卡片間的地面走道
  pFoe = mkF(vsInfo ? vsInfo.foeName : '阿凱', '#ef4444', true, foeW, 688);   // 兩卡之間的缺口
  if (window.AIController && AIController.reset) AIController.reset();
  bTimer = 80;
  state = 'battle';
}

// ---------- 物理 ----------
// 候選位置的「重疊強度」：所有實體＋地面帶＋畫面外（上下左右會被 clamp 的區域）都算障礙，越小越優先
function bOverlapArea(x, y, sol) {
  let a = 0;
  if (y < -40) a += 1e6;                             // 頂端邊界（clamp 會壓回來，視為不可選）
  if (y + B_PH > GY) a += (y + B_PH - GY) * B_PW;     // 地面也是實心
  if (x < 0 || x + B_PW > W) a += 1e6;               // 不往畫面外推
  for (const s of sol) {
    const ox = Math.min(x + B_PW, s.x + s.w) - Math.max(x, s.x);
    const oy = Math.min(y + B_PH, s.y + s.h) - Math.max(y, s.y);
    if (ox > 0 && oy > 0) a += ox * oy;
  }
  return a;
}
// 單一實體的重疊解析：四向候選中選「重疊最小 → 位移最小 → 與速度反向」者推出；
// vx/vy==0 的嵌入（換頁 spawn、極端初始位置）也能自行脫離
function bResolve(f, sol) {
  for (const s of sol) {
    if (f.x >= s.x + s.w || f.x + B_PW <= s.x || f.y >= s.y + s.h || f.y + B_PH <= s.y) continue;
    const cand = [
      { x: f.x, y: s.y - B_PH, d: f.y + B_PH - s.y, opp: f.vy > 0, k: 'up' },    // 推到頂（落地）
      { x: f.x, y: s.y + s.h, d: s.y + s.h - f.y, opp: f.vy < 0, k: 'down' },    // 推到底（撞頭）
      { x: s.x - B_PW, y: f.y, d: f.x + B_PW - s.x, opp: f.vx > 0, k: 'left' },  // 往左推
      { x: s.x + s.w, y: f.y, d: s.x + s.w - f.x, opp: f.vx < 0, k: 'right' },   // 往右推
    ];
    let best = null, bk = null;
    for (const c of cand) {
      const k = [bOverlapArea(c.x, c.y, sol), c.d, c.opp ? 0 : 1];
      if (!bk || k[0] < bk[0] || (k[0] === bk[0] && (k[1] < bk[1] || (k[1] === bk[1] && k[2] < bk[2])))) { best = c; bk = k; }
    }
    f.x = best.x; f.y = best.y;
    if (best.k === 'up') { if (f.vy >= 0) f.onGround = true; f.vy = 0; }
    else if (best.k === 'down') { if (f.vy < 0) f.vy = 0; }
    else {
      if ((best.k === 'left' && f.vx > 0) || (best.k === 'right' && f.vx < 0)) f.vx = 0;
      f.blocked = true;
    }
    return true;
  }
  return false;
}
// 終極保底：幾何上無解的嵌入（如紅牆與面板間零縫隙的傳送點）→ 掃描地面層最近的空位直接放置
function bUnstick(f, sol) {
  const y = GY - B_PH;
  for (let d = 0; d <= W; d++) {
    for (const x of [f.x - d, f.x + d]) {
      if (x < 0 || x + B_PW > W) continue;
      if (bOverlapArea(x, y, sol) === 0) { f.x = x; f.y = y; f.vx = 0; f.vy = 0; f.onGround = true; return; }
    }
  }
}
function physAll() {
  for (const f of [pYou, pFoe]) {
    if (f.hp <= 0) continue;
    if (f.hidden && Math.abs(f.vx) > 1.2) f.vx = f.vx > 0 ? 1.2 : -1.2;   // 躲藏中限慢速移動（維持隱藏）
    f.blocked = false;
    f.vy = Math.min(f.vy + B_GRV, 15);
    f.x += f.vx; f.y += f.vy; f.onGround = false;
    bSettle(f, pageSolids(pageIndex));
  }
  bUpdBooks();
}
// 解析重疊＋邊界：任何嵌入狀態（vx/vy==0、換頁 spawn、極端初始位置）都推到自由位置
function bSettle(f, sol) {
  if (f.y < -40) { f.y = -40; if (f.vy < 0) f.vy = 0; }   // 頂端先 clamp，避免解析後又被壓回實體
  let stuck = true;
  for (let it = 0; it < 6; it++) if (!bResolve(f, sol)) { stuck = false; break; }
  if (stuck) bUnstick(f, sol);                    // 仍嵌住（零縫隙死角）→ 保底掃描空位
  if (f.y + B_PH > GY) { f.y = GY - B_PH; f.vy = 0; f.onGround = true; }   // 地面
}

// 書：失去支撐（卡片倒塌）就落下，落到地面停住
function bUpdBooks() {
  const lay = bLayout(pageIndex);
  for (const b of lay.books) {
    if (b.taken) continue;
    let sup = b.y + B_BH >= GY - 0.5;
    if (!sup) for (const c of lay.cards)
      if (!c.collapsed && b.x + B_BW > c.x && b.x < c.x + c.w && Math.abs(b.y + B_BH - c.y) < 3) { sup = true; break; }
    if (!sup) {
      b.vy = Math.min(b.vy + 0.5, 14); b.y += b.vy;
      if (b.y + B_BH >= GY) { b.y = GY - B_BH; b.vy = 0; partsBurst(b.x + 8, b.y + 14, '#fbbf24', 4); }
    } else b.vy = 0;
  }
}

// ---------- 換頁 ----------
function startTrans(dir) {
  if (bTrans) return;
  const to = pageIndex + dir;
  if (to < 1 || to > 10) return;
  bProjs.length = 0;
  bTrans = { dir, from: pageIndex, to, t: 0 };
  pageIndex = to;
}
function finishTrans() {
  const dir = bTrans.dir;
  // 安全 spawn：固定落在地面走道（面板右緣 188..214、卡片缺口 438..462／686..710），不嵌實體
  pYou.x = dir > 0 ? 192 : 934; pYou.y = GY - B_PH; pYou.vy = 0;
  pFoe.x = dir > 0 ? 934 : 192; pFoe.y = GY - B_PH; pFoe.vy = 0;
  if (pageIndex === 10) { pYou.x = 688; pFoe.x = 444; }   // 右牆頁：兩人分開放進缺口
  const lay = bLayout(bTrans.from), layTo = bLayout(pageIndex);
  const moving = lay.books.filter(b => !b.taken);         // 掉落中的書跟著過頁
  lay.books = lay.books.filter(b => b.taken);
  for (const b of moving) {
    b.x = 444 + Math.random() * 12;                      // 落在地面走道（438..462 缺口）
    b.y = GY - B_BH; b.vy = 0; layTo.books.push(b);
  }
  bTrans = null;
  const sol = pageSolids(pageIndex);              // spawn 點可能嵌在面板／紅牆內，立即解析
  bSettle(pYou, sol); bSettle(pFoe, sol);
}
function easeIO(t) { t = Math.max(0, Math.min(1, t)); return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

// ---------- 傷害與結束 ----------
function bHit(target, dmg) {
  if (target.hp <= 0) return;
  if (target.hidden) { dmg = Math.ceil(dmg / 2); target.hidden = false; }  // 躲藏受傷減半並解除
  target.hp = Math.max(0, target.hp - dmg);
  floatsPush(target.x + B_PW / 2, target.y - 8, '-' + dmg, '#fca5a5');
  partsBurst(target.x + B_PW / 2, target.y + B_PH / 2, '#f87171', 8);
  if (target.hp <= 0) {
    const winner = target === pYou ? pFoe : pYou;
    partsBurst(target.x + B_PW / 2, target.y + B_PH / 2, target.color, 22);
    endInfo = { win: target !== pYou, reason: (winner.name) + ' 以' + winner.weapon.name + '擊倒了 ' + target.name + '！' };
    state = 'end';
  }
}

// ---------- 攻擊 ----------
function meleeAttack(f) {
  if (state !== 'battle' || bTrans || f.cd > 0 || f.hp <= 0) return;
  if (f.hidden) f.hidden = false;                       // 出手即現形
  f.cd = f.weapon.cd; f.swing = 8;
  const r = f.weapon.range;
  const hb = { x: f.face > 0 ? f.x + f.w : f.x - r, y: f.y - 8, w: r, h: B_PH + 12 };  // 揮擊框
  const o = f === pYou ? pFoe : pYou;
  if (o.hp > 0 && rectHit(hb, { x: o.x, y: o.y, w: B_PW, h: B_PH })) bHit(o, f.weapon.dmg + (Math.random() * 3 | 0));
  const lay = bLayout(pageIndex);                        // 打卡片：累計 2 次倒塌
  for (const c of lay.cards) {
    if (c.collapsed || !rectHit(hb, c)) continue;
    c.hit++; c.shake = 8;
    partsBurst(hb.x + hb.w / 2, hb.y + hb.h / 2, '#94a3b8', 6);
    if (c.hit >= 2) bCollapse(c, lay);
  }
}
function bCollapse(c, lay) {
  c.collapsed = true;
  partsBurst(c.x + c.w / 2, c.y + c.h / 2, '#a8b2bd', 18);
  floatsPush(c.x + c.w / 2, c.y + 30, '商品倒塌！', '#fbbf24');
  for (const t of [pYou, pFoe]) {                        // 卡片正下方實體受 15 傷
    // 腳底判定：腳在卡底以下且身體與卡片垂直重疊才被壓中（站在卡頂者腳底=卡頂→不受傷）
    if (t.hp > 0 && t.x + B_PW > c.x && t.x < c.x + c.w &&
        t.y + B_PH >= c.y + c.h - 6 && t.y + B_PH > c.y && t.y < c.y + c.h) bHit(t, 15);
  }
}

function throwItem(f) {
  if (state !== 'battle' || bTrans || !f.item || f.cd > 0 || f.hp <= 0) return;
  f.cd = 14; f.item = false;
  // 彈道解算：以發射點到對手「當下」中心的位移，取飛行時間 T 反解 vx/vy（位移 = vy*T + 0.5*g*T²，vy 負為向上）
  const o = f === pYou ? pFoe : pYou;
  const sx = f.x + B_PW / 2, sy = f.y + 6;
  const dx = (o.x + B_PW / 2) - sx, dy = (o.y + B_PH / 2) - sy;
  const g = 0.4;                                            // 與 bUpdProjs 相同重力
  const T = Math.max(18, Math.min(50, Math.abs(dx) / 8.5)); // 飛行幀數 18～50
  const vx = dx / T, vy = (dy - 0.5 * g * T * T) / T;
  f.face = dx > 0 ? 1 : -1;                                 // 面向目標方向
  bProjs.push({ x: sx - 8, y: sy, vx, vy, page: pageIndex, from: f });
  floatsPush(f.x + B_PW / 2, f.y - 12, '丟出重擊百科！', '#fbbf24');
}
function bUpdProjs() {
  for (let i = bProjs.length - 1; i >= 0; i--) {
    const p = bProjs[i];
    if (p.page !== pageIndex) { bProjs.splice(i, 1); continue; }
    p.vy += 0.4; p.x += p.vx; p.y += p.vy;
    const box = { x: p.x, y: p.y, w: B_BW, h: B_BH };
    const o = p.from === pYou ? pFoe : pYou;
    if (o.hp > 0 && rectHit(box, { x: o.x, y: o.y, w: B_PW, h: B_PH })) {   // 命中對手 16 傷
      bHit(o, 16); partsBurst(p.x + 8, p.y + 8, '#fbbf24', 10); bProjs.splice(i, 1); continue;
    }
    let gone = p.y + B_BH >= GY;                        // 撞地面
    if (!gone) for (const s of pageSolids(p.page)) if (rectHit(box, s)) { gone = true; break; }
    if (gone) { partsBurst(p.x + 8, p.y + 8, '#fbbf24', 8); bProjs.splice(i, 1); }
  }
}

// ---------- 互動（E）：撿書 / 躲帳篷 ----------
function nearCardBase(f, c) {
  return Math.abs(f.x + B_PW / 2 - (c.x + c.w / 2)) < c.w / 2 + 34 &&
         Math.abs((f.y + B_PH) - (c.y + c.h)) < 70;
}
function interact(f) {
  if (state !== 'battle' || bTrans || f.hp <= 0) return;
  const lay = bLayout(pageIndex);
  if (f.hidden) { f.hidden = false; floatsPush(f.x + 9, f.y - 12, '離開帳篷', '#cbd5e1'); return; }
  for (const c of lay.cards) {                          // 帳篷：進出隱藏
    if (c.tent && !c.collapsed && nearCardBase(f, c)) {
      f.hidden = true; f.hideT = 300; f.vx = 0;
      floatsPush(f.x + 9, f.y - 12, '藏進帳篷', '#86efac'); return;
    }
  }
  if (!f.item) for (const b of lay.books) {              // 撿書
    if (!b.taken && Math.abs(b.x + 8 - (f.x + B_PW / 2)) < 34 && Math.abs((b.y + B_BH) - (f.y + B_PH)) < 50) {
      b.taken = true; f.item = true;
      floatsPush(f.x + 9, f.y - 14, '撿到《重擊百科》', '#fbbf24'); return;
    }
  }
}

// ---------- AI 控制器（scripted-v1）＋ 外部 AI 接管插槽 ----------
// pFoe 所有行為都走 AIController；之後要讓 LLM agent 操控，設 window.CUSTOM_AI_THINK(f, o, api) 即可接管。
// api 也透過 window.getBattleState() 暴露 JSON 快照。
function mkAPI(f) {
  return {
    move(d) {                                        // d: -1/0/1；躲藏中自動限慢速
      const v = f.hidden ? 1.2 : 3.0;
      f.vx = d > 0 ? v : d < 0 ? -v : 0;
      if (d) f.face = d > 0 ? 1 : -1;
    },
    jump() { if (f.onGround) f.vy = B_JUMP; },
    attack() { meleeAttack(f); },
    throwBook() { throwItem(f); },
    pickBook() {                                     // 撿腳邊的書，回傳是否成功
      if (f.item || f.hidden) return false;
      const lay = bLayout(pageIndex);
      for (const b of lay.books) {
        if (!b.taken && Math.abs(b.x + 8 - (f.x + B_PW / 2)) < 34 && Math.abs((b.y + B_BH) - (f.y + B_PH)) < 50) {
          b.taken = true; f.item = true;
          floatsPush(f.x + 9, f.y - 14, '撿到《重擊百科》', '#fbbf24'); return true;
        }
      }
      return false;
    },
    toggleTent() {                                   // 進出帳篷，回傳是否成功
      const lay = bLayout(pageIndex);
      if (f.hidden) { f.hidden = false; return true; }
      for (const c of lay.cards) {
        if (c.tent && !c.collapsed && nearCardBase(f, c)) { f.hidden = true; f.hideT = 300; f.vx = 0; return true; }
      }
      return false;
    },
    info() {                                         // 戰場快照（給腳本／外部 AI 決策用）
      const lay = bLayout(pageIndex);
      const snap = q => ({ x: q.x, y: q.y, vx: q.vx, vy: q.vy, hp: q.hp, hidden: q.hidden, item: q.item,
        onGround: q.onGround, facing: q.face, swing: q.swing, weapon: q.weapon.name, range: q.weapon.range, dmg: q.weapon.dmg });
      return {
        page: pageIndex,
        platforms: [{ x: 300, y: 10, w: 380, h: 34 }].concat(lay.panel, lay.cards.filter(c => !c.collapsed)),
        books: lay.books.filter(b => !b.taken).map(b => ({ x: b.x, y: b.y })),
        me: snap(f), foe: snap(f === pFoe ? pYou : pFoe),
      };
    },
  };
}
window.getBattleState = function () { return pYou ? mkAPI(pFoe).info() : null; };

window.AIController = {
  name: 'scripted-v1',
  reset() { this.decT = 0; this.mode = 'ENGAGE'; this.dodged = 0; },
  think(f, o, api) {
    if (f.hp <= 0) return;
    f.vx = 0;
    const I = api.info();
    const cx = f.x + f.w / 2, ox = o.x + o.w / 2;
    const dx = ox - cx, dy = o.y - f.y, dist = Math.abs(dx);
    // 被打側跳閃避：對手揮擊起手且在射程內
    if (o.swing > 4 && dist < o.weapon.range + 24 && f.onGround && this.dodged <= 0 && Math.random() < 0.3) { api.jump(); this.dodged = 40; }
    if (this.dodged > 0) this.dodged--;
    if (f.hidden) {                                  // 躲藏中：時間到或對手貼近就現身
      f.hideT--;
      if (f.hideT <= 0 || dist < 56) f.hidden = false;
      return;
    }
    if (!f.item && Math.abs(dy) < 60) api.pickBook();       // 腳邊有書先撿
    this.decT--;
    if (this.decT <= 0) {                            // 每 10 幀重新評估局勢
      this.decT = 10;
      const tent = bLayout(pageIndex).cards.find(c => c.tent && !c.collapsed);
      if (f.hp <= 30 && tent) this.mode = 'RETREAT';
      else if (f.item && dist > 120 && dist < 520) this.mode = 'RANGED';
      else if (dy < -90) this.mode = 'CLIMB';
      else this.mode = 'ENGAGE';
    }
    const dir = dx > 0 ? 1 : -1;
    if (this.mode === 'RETREAT') {                   // 血少 → 退到帳篷躲
      const tent = bLayout(pageIndex).cards.find(c => c.tent && !c.collapsed);
      if (!tent) { this.mode = 'ENGAGE'; }
      else {
        const tx = tent.x + tent.w / 2;
        f.face = tx > cx ? 1 : -1;
        if (nearCardBase(f, tent)) { api.toggleTent(); this.decT = 20; return; }
        if (Math.abs(tx - cx) > 10) api.move(tx > cx ? 1 : -1);
        if (f.blocked && f.onGround) api.jump();
      }
    } else if (this.mode === 'RANGED') {             // 有書 → 保持中距離丟書
      f.face = dir;
      if (dist < 120) api.move(-dir);
      else if (dist > 480) api.move(dir);
      else if (f.cd <= 0) api.throwBook();
    } else if (this.mode === 'CLIMB') {              // 對手在高處：打得倒腳下卡就打，否則爬面板階梯
      if (dist < f.weapon.range + 44 && dy < -90) {
        f.face = dir;
        if (dist > f.weapon.range * 0.6) api.move(dir);
        if (f.cd <= 0) api.attack();
      } else {
        const d2 = 196 - cx;                         // 階梯右緣
        if (Math.abs(d2) > 14) api.move(d2 > 0 ? 1 : -1);
        else if (f.onGround) api.jump();
      }
    } else {                                         // ENGAGE／CHASE
      f.face = dir;
      if (dist < f.weapon.range * 0.9 && Math.abs(dy) < 56) {
        if (f.cd <= 0) api.attack();
        if (dist < f.weapon.range * 0.45) api.move(-dir);   // 太貼後退半步
      } else {
        api.move(dir);
        if (f.onGround && (f.blocked || (dy < -50 && dist < 160 && Math.random() < 0.2))) api.jump();
      }
    }
    // 邊緣防護：不自行走出頁面（換頁是玩家的專利）
    if ((f.x < 26 && f.vx < 0) || (f.x + f.w > W - 26 && f.vx > 0)) { f.vx = 0; if (f.onGround && Math.random() < 0.1) api.jump(); }
    // 卡住偵測：位移過小就跳，持續卡住就重估局勢
    if (frame % 24 === 0) {
      if (Math.abs(f.x - f.lx) < 2) {
        if (f.onGround) api.jump();
        if (++f.stuck > 2) { f.stuck = 0; this.decT = 0; }
      } else f.stuck = 0;
      f.lx = f.x;
    }
  },
};
function aiThink(f, o) {
  const api = mkAPI(f);
  f.vx = 0;                                            // 接管者未設速度就視為靜止
  if (typeof window.CUSTOM_AI_THINK === 'function') window.CUSTOM_AI_THINK(f, o, api);   // 外部 AI 接管插槽
  else AIController.think(f, o, api);
}

// ---------- 每幀更新 ----------
function updateBattle() {
  if (bTimer > 0) bTimer--;
  if (bTrans) { bTrans.t++; if (bTrans.t >= B_TRANS) finishTrans(); return; }
  const f = pYou;                                        // 玩家輸入
  const L = keys.KeyA || keys.ArrowLeft, R = keys.KeyD || keys.ArrowRight;
  const JK = keys.KeyW || keys.Space || keys.ArrowUp;
  f.vx = 0;
  if (L || R) {                                          // 躲藏中也可慢移（維持隱藏）
    f.vx = (R ? 1 : -1) * (f.hidden ? 1.2 : B_SPD);
    f.face = R ? 1 : -1;
  }
  // 手感三件套：jump buffer＋coyote time＋放開跳躍鍵截斷上升（短跳/長跳分明）
  if (JK && !f.jumpHeld) f.jbuf = 6;
  f.jumpHeld = !!JK;
  if (f.onGround) f.coyote = 6; else if (f.coyote > 0) f.coyote--;
  if (f.jbuf > 0) f.jbuf--;
  if (f.jbuf > 0 && f.coyote > 0) { f.vy = B_JUMP; f.jbuf = 0; f.coyote = 0; }
  if (!JK && f.vy < -3) f.vy = -3;
  aiThink(pFoe, pYou);
  physAll();
  bUpdProjs();
  for (const q of [pYou, pFoe]) { if (q.cd > 0) q.cd--; if (q.swing > 0) q.swing--; }
  if (pYou.x > W + 8 || pFoe.x > W + 8) startTrans(1);       // 出右緣下一頁
  else if (pYou.x < -8 || pFoe.x < -8) startTrans(-1);       // 出左緣上一頁
}

// ---------- 繪製：商品向量圖 ----------
function bProdIcon(t, cx, cy, s) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (t === 0) {                       // 小熊
    ctx.fillStyle = '#a16207';
    ctx.beginPath(); ctx.arc(-14, -20, 9, 0, 7); ctx.arc(14, -20, 9, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, 21, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 26, 18, 15, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath(); ctx.ellipse(0, 6, 9, 7, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath(); ctx.arc(-7, -4, 2.6, 0, 7); ctx.arc(7, -4, 2.6, 0, 7); ctx.fill();
  } else if (t === 1) {                // 帳篷
    ctx.fillStyle = '#16a34a';
    ctx.beginPath(); ctx.moveTo(-32, 26); ctx.lineTo(0, -28); ctx.lineTo(32, 26); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#065f46';
    ctx.beginPath(); ctx.moveTo(-9, 26); ctx.lineTo(0, 2); ctx.lineTo(9, 26); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#052e16'; ctx.beginPath(); ctx.moveTo(0, -28); ctx.lineTo(0, -40); ctx.stroke();
  } else if (t === 2) {                // 書架
    ctx.fillStyle = '#92400e'; ctx.fillRect(-26, -30, 52, 58);
    ctx.fillStyle = '#fde68a'; ctx.fillRect(-21, -25, 42, 20); ctx.fillRect(-21, 3, 42, 20);
    const bc = ['#dc2626', '#2563eb', '#16a34a', '#d97706'];
    for (let k = 0; k < 4; k++) { ctx.fillStyle = bc[k]; ctx.fillRect(-18 + k * 10, -22, 7, 17); ctx.fillRect(-14 + k * 9, 6, 7, 17); }
  } else if (t === 3) {                // 推車
    ctx.strokeStyle = '#475569';
    ctx.beginPath(); ctx.moveTo(-30, -22); ctx.lineTo(-20, -22); ctx.lineTo(-10, 12); ctx.lineTo(24, 12); ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.beginPath(); ctx.moveTo(-8, -14); ctx.lineTo(30, -14); ctx.lineTo(24, 10); ctx.lineTo(-4, 10); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(-4, 22, 6, 0, 7); ctx.arc(20, 22, 6, 0, 7); ctx.fill();
  } else if (t === 4) {                // 立燈
    ctx.strokeStyle = '#334155';
    ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(0, -12); ctx.stroke();
    ctx.fillStyle = '#334155'; ctx.fillRect(-14, 30, 28, 6);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath(); ctx.moveTo(-16, -12); ctx.lineTo(16, -12); ctx.lineTo(10, -30); ctx.lineTo(-10, -30); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(251,191,36,0.25)'; ctx.beginPath(); ctx.arc(0, 4, 18, 0, 7); ctx.fill();
  } else if (t === 5) {                // 盆栽
    ctx.fillStyle = '#c2410c';
    ctx.beginPath(); ctx.moveTo(-16, 8); ctx.lineTo(16, 8); ctx.lineTo(11, 30); ctx.lineTo(-11, 30); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#16a34a';
    ctx.beginPath(); ctx.ellipse(-10, -10, 10, 16, -0.5, 0, 7); ctx.ellipse(10, -10, 10, 16, 0.5, 0, 7); ctx.ellipse(0, -18, 9, 18, 0, 0, 7); ctx.fill();
  } else if (t === 6) {                // 抗力球
    ctx.fillStyle = '#ec4899'; ctx.beginPath(); ctx.arc(0, 0, 25, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 17, -2.4, -0.8); ctx.stroke();
    ctx.fillStyle = '#f472b6'; ctx.beginPath(); ctx.arc(-8, -9, 5, 0, 7); ctx.fill();
  } else if (t === 7) {                // 保溫杯
    ctx.fillStyle = '#0ea5e9'; rr(-12, -18, 24, 46, 6); ctx.fill();
    ctx.fillStyle = '#0c4a6e'; ctx.fillRect(-13, -28, 26, 12);
    ctx.strokeStyle = '#0c4a6e'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(14, 2, 9, -1.4, 1.4); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(-8, -12, 5, 32);
  } else if (t === 8) {                // 耳機
    ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(0, 4, 22, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#1e293b'; rr(-30, 2, 14, 24, 6); ctx.fill(); rr(16, 2, 14, 24, 6); ctx.fill();
    ctx.fillStyle = '#38bdf8'; rr(-26, 8, 6, 12, 3); ctx.fill(); rr(20, 8, 6, 12, 3); ctx.fill();
  } else {                             // 逗貓棒
    ctx.strokeStyle = '#b45309'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-24, 30); ctx.lineTo(14, -18); ctx.stroke();
    ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(14, -18); ctx.quadraticCurveTo(30, -6, 22, 10); ctx.stroke();
    ctx.fillStyle = '#ec4899'; ctx.beginPath(); ctx.arc(22, 14, 8, 0, 7); ctx.fill();
  }
  ctx.restore();
}

// ---------- 繪製：場景 ----------
function bBadge(x, y, label, color) {
  ctx.fillStyle = color; rr(x, y, 58, 18, 9); ctx.fill();
  txt(label, x + 29, y + 13, 11, '#ffffff', 'center', '900');
}
function bDrawCard(c) {
  const sx = c.shake > 0 ? Math.sin(c.shake * 1.7) * 3 : 0;
  if (c.shake > 0) c.shake--;
  const x = c.x + sx;
  ctx.fillStyle = '#ffffff'; rr(x, c.y, c.w, c.h, 10); ctx.fill();
  ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2; ctx.stroke();
  bProdIcon(c.prod, x + c.w / 2, c.y + 54, 1);
  txt(c.name, x + 12, c.y + 110, 13, '#0f172a', 'left', '700');
  txt('$' + c.price, x + 12, c.y + 132, 15, '#dc2626', 'left', '900');
  txt('★★★★★', x + c.w - 12, c.y + 132, 13, '#d1d5db', 'right', '700');
  txt('★★★★★'.slice(0, c.stars), x + c.w - 12 + (5 - c.stars) * 12.2, c.y + 132, 13, '#f59e0b', 'right', '700');
  txt(c.shop, x + 12, c.y + 158, 11, '#64748b', 'left', '600');
  if (c.tent) bBadge(x + c.w - 70, c.y + 8, '可躲藏', '#16a34a');
  if (c.book) bBadge(x + c.w - 70, c.y + 8, '可撿取', '#d97706');
  if (c.hit === 1) {                                       // 快倒塌提示＋裂縫
    txt('支架鬆動…', x + c.w / 2, c.y + c.h - 8, 10, '#f59e0b', 'center', '700');
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + 30, c.y + 20); ctx.lineTo(x + 60, c.y + 60); ctx.lineTo(x + 44, c.y + 96); ctx.stroke();
  }
}
function bDrawBook(x, y, glow) {
  if (glow) {
    ctx.beginPath(); ctx.arc(x + 8, y + 8, 14 + Math.sin(frame / 8) * 3, 0, 7);
    ctx.fillStyle = 'rgba(251,191,36,0.25)'; ctx.fill();
  }
  ctx.fillStyle = '#b91c1c'; rr(x, y, B_BW, B_BH, 2); ctx.fill();
  ctx.fillStyle = '#fde68a'; ctx.fillRect(x + 3, y + 2, B_BW - 6, B_BH - 4);
  ctx.fillStyle = '#b91c1c'; ctx.fillRect(x + 3, y + 7, B_BW - 6, 2);
}
function drawScene(i, off) {
  ctx.save(); ctx.translate(off, 0);
  const lay = bLayout(i);
  ctx.fillStyle = '#f1f5f9'; ctx.fillRect(-4, -4, W + 8, H + 8);       // 頁面底色
  // 地面（灰色路徑）
  ctx.fillStyle = '#8d959e'; ctx.fillRect(-4, GY, W + 8, H - GY);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  for (let x = -4 + ((frame / 2 | 0) % 36); x < W; x += 36) ctx.fillRect(x, GY + 24, 18, 4);
  ctx.fillStyle = '#6b7280'; ctx.fillRect(-4, GY, W + 8, 3);
  // 頂部 header
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-4, -4, W + 8, 92);
  ctx.fillStyle = '#e2e8f0'; ctx.fillRect(-4, 88, W + 8, 2);
  const LG = [['S', '#3b82f6'], ['e', '#ef4444'], ['e', '#f59e0b'], ['k', '#10b981'], ['r', '#8b5cf6']];
  LG.forEach((L, k) => txt(L[0], 26 + k * 21, 36, 27, L[1], 'left', '900'));   // Seekr 彩色 logo
  // 搜尋框（實體）
  ctx.fillStyle = '#ffffff'; rr(300, 10, 380, 34, 8); ctx.fill();
  ctx.strokeStyle = '#93c5fd'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(322, 26, 7, 0, 7); ctx.moveTo(327, 31); ctx.lineTo(333, 37); ctx.stroke();
  txt(lay.kw, 344, 31, 15, '#334155', 'left', '600');
  if (frame % 60 < 30) {                                  // 文字游標閃爍
    ctx.font = '600 15px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(346 + ctx.measureText(lay.kw).width, 17, 2, 20);
  }
  ctx.fillStyle = '#3b82f6'; rr(692, 10, 64, 34, 8); ctx.fill();          // 搜尋鈕
  txt('搜尋', 724, 32, 15, '#ffffff', 'center', '700');
  ctx.beginPath(); ctx.arc(880, 27, 11, 0, 7); ctx.fillStyle = '#cbd5e1'; ctx.fill();  // 假頭像
  txt('登入', 836, 32, 13, '#2563eb', 'center', '700');
  // 分頁列
  const tabs = ['全部', '商品', '圖片', '影片', '新聞'];
  tabs.forEach((t, k) => {
    const tx = 306 + k * 68;
    txt(t, tx, 76, 14, k === 1 ? '#dc2626' : '#64748b', 'center', k === 1 ? '900' : '600');
    if (k === 1) { ctx.fillStyle = '#dc2626'; ctx.fillRect(tx - 16, 84, 32, 3); }
  });
  // 篩選面板（分段實體，構成階梯）
  const secs = [['篩選', ''], ['類別', '商品'], ['價格', '$100+'], ['評分', '★★★★☆']];
  lay.panel.forEach((p, k) => {
    ctx.fillStyle = '#ffffff'; rr(p.x, p.y, p.w, p.h, 8); ctx.fill();
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2; ctx.stroke();
    txt(secs[k][0], p.x + 14, p.y + 24, 14, '#0f172a', 'left', '900');
    if (secs[k][1]) txt(secs[k][1], p.x + 14, p.y + 48, 12, '#475569', 'left', '600');
    if (k === 3) {                                          // 核取方塊裝飾
      ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2;
      ctx.strokeRect(p.x + 14, p.y + 62, 11, 11);
      ctx.beginPath(); ctx.moveTo(p.x + 16, p.y + 67); ctx.lineTo(p.x + 19, p.y + 71); ctx.lineTo(p.x + 25, p.y + 62); ctx.stroke();
      txt('就近商店', p.x + 30, p.y + 71, 9, '#475569', 'left', '600');
    }
  });
  // 商品卡（倒塌的畫殘骸、不再是平台）
  for (const c of lay.cards) {
    if (c.collapsed) {
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath(); ctx.moveTo(c.x - 6, GY); ctx.lineTo(c.x + 40, GY - 26); ctx.lineTo(c.x + 110, GY - 14); ctx.lineTo(c.x + 180, GY - 30); ctx.lineTo(c.x + c.w + 6, GY); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(c.x + 30, GY - 12, 22, 8); ctx.fillRect(c.x + 120, GY - 18, 26, 9);
      continue;
    }
    bDrawCard(c);
  }
  for (const b of lay.books) if (!b.taken) bDrawBook(b.x, b.y, true);
  // 邊界紅牆
  if (i === 1) { ctx.fillStyle = '#dc2626'; ctx.fillRect(0, 0, 16, H); bHatch(0); }
  if (i === 10) { ctx.fillStyle = '#dc2626'; ctx.fillRect(W - 16, 0, 16, H); bHatch(W - 16); }
  ctx.restore();
}
function bHatch(x0) {
  ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, 16, H); ctx.clip();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 4;
  for (let y = -20; y < H + 20; y += 18) { ctx.beginPath(); ctx.moveTo(x0 - 4, y); ctx.lineTo(x0 + 20, y + 24); ctx.stroke(); }
  ctx.restore();
}

// ---------- 繪製：角色（像素人物） ----------
function drawFighter(f, off) {
  ctx.save(); ctx.translate(off, 0);
  const pal = f.ai ? 'red' : 'blue';
  const ax = f.x + f.w / 2, ay = f.y + f.h;             // side 錨點＝腳底中心
  if (f.hp <= 0) {                                       // 倒地
    drawPixelFighter(ax, GY - 2, { mode: 'side', palette: pal, pose: 'down', frame: 0, facing: f.face, scale: 2, alpha: 0.85 });
    bOutlineText('倒地', ax, GY - 46, 11, '#334155', '700');
    ctx.restore(); return;
  }
  if (f.hidden) ctx.globalAlpha = 0.35;
  ctx.beginPath(); ctx.ellipse(ax, GY - 3, 13, 4, 0, 0, 7);   // 陰影
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fill();
  let pose = 'idle', fr = frame / 30 | 0;               // idle 呼吸循環
  if (f.flash > 0) { pose = 'hurt'; fr = 0; }
  else if (f.swing > 0) { pose = 'attack'; fr = f.swing > 4 ? 0 : 1; }
  else if (!f.onGround) { pose = f.vy < 0 ? 'jump' : 'fall'; fr = 0; }
  else if (Math.abs(f.vx) > 0.4) { pose = 'walk'; fr = frame / 5 | 0; }
  drawPixelFighter(ax, ay, { mode: 'side', palette: pal, pose, frame: fr, facing: f.face, scale: 2 });
  if (f.swing > 0) {                                     // 揮擊弧光
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ax, f.y + 22, f.weapon.range * 0.85, f.face > 0 ? -1 : Math.PI - 1, f.face > 0 ? 1 : Math.PI + 1);
    ctx.stroke();
  }
  const HD = drawPixelFighter.HAND.side;                 // 手掌位置（格 → px，facing 翻 x）
  const hx = ax + HD.x * 2 * f.face, hy = ay + HD.y * 2;
  const ang = f.swing > 0 ? f.face * (-1.3 + (8 - f.swing) / 8 * 2.6) : f.face * 0.4;
  drawWeaponIcon(f.weapon, hx, hy, 20, ang);
  if (f.item) bDrawBook(ax - f.face * 13, f.y + 24, false);   // 另一手上的書
  ctx.globalAlpha = 1;
  bOutlineText(f.name, ax, f.y - 20, 12, f.ai ? '#dc2626' : '#1d4ed8', '700');
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(f.x - 4, f.y - 12, f.w + 8, 4);
  ctx.fillStyle = f.hp > 50 ? '#22c55e' : f.hp > 25 ? '#f59e0b' : '#ef4444';
  ctx.fillRect(f.x - 4, f.y - 12, (f.w + 8) * f.hp / 100, 4);
  if (f.hidden) bOutlineText('藏匿中', ax, f.y - 36, 11, '#15803d', '900');
  ctx.restore();
}

// ---------- 繪製：主 ----------
function drawBattle() {
  if (!pYou) return;
  if (bTrans) {                                            // 22 幀緩動滑動轉場
    const e = easeIO(bTrans.t / B_TRANS);
    drawScene(bTrans.from, -bTrans.dir * W * e);
    drawScene(pageIndex, bTrans.dir * W * (1 - e));
    drawFighter(pYou, -bTrans.dir * W * e);
    drawFighter(pFoe, -bTrans.dir * W * e);
  } else {
    drawScene(pageIndex, 0);
    drawFighter(pYou, 0); drawFighter(pFoe, 0);
    for (const p of bProjs) {                              // 飛行中的書
      ctx.save(); ctx.translate(p.x + 8, p.y + 8); ctx.rotate(frame / 5 * (p.vx > 0 ? 1 : -1));
      bDrawBook(-8, -8, false); ctx.restore();
    }
  }
  bDrawHUD();
}
function bHpBar(x, y, w, ratio, fromRight) {
  ctx.fillStyle = 'rgba(2,6,23,0.6)'; rr(x, y, w, 14, 7); ctx.fill();
  const fw = Math.max(0, w * ratio);
  ctx.fillStyle = ratio > .5 ? '#22c55e' : ratio > .25 ? '#f59e0b' : '#ef4444';
  rr(fromRight ? x + w - fw : x, y, fw, 14, 7); ctx.fill();
}
// 深色字＋白描邊：壓在白色卡片／灰色地面上都清晰可讀
function bOutlineText(s, x, y, size, color, weight) {
  ctx.font = (weight ? weight + ' ' : '') + size + 'px ' + FONT;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.strokeText(s, x, y);
  ctx.fillStyle = color; ctx.fillText(s, x, y);
}
// HUD 文字＋半透明深色底板：壓在白色 header 上也清楚可讀
function bHudText(s, x, y, size, color, align, weight) {
  ctx.font = (weight ? weight + ' ' : '') + size + 'px ' + FONT;   // 與 txt() 同字串，用來量寬
  const w = ctx.measureText(s).width + 16, h = size + 12;
  const px = align === 'right' ? x - w + 8 : align === 'left' ? x - 8 : x - w / 2;
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  rr(px, y - h / 2, w, h, 7); ctx.fill();
  txt(s, x, y, size, color, align, weight);
}
function bDrawHUD() {
  // 左上／右上血條：名字＋武器名＋攻擊力
  bHudText(pYou.name + '　' + pYou.weapon.name + '　攻擊力 ' + pYou.weapon.dmg, 20, 24, 13, '#bfdbfe', 'left', '900');
  bHpBar(20, 30, 230, pYou.hp / 100, false);
  bHudText(pFoe.name + '　' + pFoe.weapon.name + '　攻擊力 ' + pFoe.weapon.dmg, W - 20, 24, 13, '#fecaca', 'right', '900');
  bHpBar(W - 250, 30, 230, pFoe.hp / 100, true);
  bHudText('畫面 ' + pageIndex + ' / 10', W / 2, 30, 19, '#f1f5f9', 'center', '900');
  bHudText('Seekr 搜尋結果戰場', W / 2, 50, 11, '#94a3b8', 'center', '600');
  // 開場「開戰！」大字淡出
  if (bTimer > 0) {
    const a = Math.min(1, bTimer / 30);
    ctx.save(); ctx.globalAlpha = a;
    const s = 1 + (1 - a) * 0.6;
    ctx.translate(W / 2, H / 2 - 30); ctx.scale(s, s);
    txt('開戰！', 0, 0, 66, '#fbbf24', 'center', '900');
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 2;
    ctx.font = '900 66px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
    ctx.strokeText('開戰！', -ctx.measureText('開戰！').width / 2, 0);
    ctx.restore();
  }
  // 底部操作提示
  ctx.fillStyle = 'rgba(2,6,23,0.55)'; ctx.fillRect(0, H - 26, W, 26);
  txt('A/D 移動　W/Space 跳　J 攻擊／丟書　E 撿書／躲帳篷　走出畫面邊緣換頁', W / 2, H - 9, 13, '#e2e8f0', 'center', '600');
}

// ---------- 結算 ----------
function drawEnd() {
  drawBattle();                                            // 先畫戰場再蓋結算層
  ctx.fillStyle = 'rgba(2,6,23,0.66)'; ctx.fillRect(0, 0, W, H);
  txt(endInfo.win ? '勝利！' : '敗北…', W / 2, H / 2 - 46, 58, endInfo.win ? '#fbbf24' : '#94a3b8', 'center', '900');
  txt(endInfo.reason, W / 2, H / 2 + 14, 18, '#e2e8f0', 'center', '600');
  txt('按 R 再來一場', W / 2, H / 2 + 58, 21, '#93c5fd', 'center', '900');
}
