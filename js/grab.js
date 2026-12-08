// grab.js — Agent A：第一階段「俯視廣場搶近戰武器」
// 假設 common.js 已提供：cv/ctx/W/H/GY/state/frame/keys/WEAPONS/mulberry32/rr/rectHit/txt/drawWeaponIcon/floatsPush/partsBurst

const GR_WALL = 14;            // 廣場牆厚
const GR_PR = 13;              // 角色半徑
const GR_PICK = 22;            // 撿取半徑
const GR_TIME = 25 * 60;       // 25 秒（幀）

let gWeapons = [];             // {w,x,y,taken}
let gPlayers = [];             // {name,color,ai,x,y,weapon,face,...}
let gCrates = [];              // 木箱障礙 {x,y,w,h}
let gTimer = 0;

// ---------- 初始化 ----------
function startGrab() {
  state = 'grab';
  vsInfo = null;
  const rng = mulberry32(20251205);

  // 木箱：隨機擺放，彼此不重叠、不貼牆
  gCrates = [];
  let guard = 0;
  while (gCrates.length < 6 && guard++ < 400) {
    const w = 44 + rng() * 26 | 0, h = 44 + rng() * 26 | 0;
    const x = GR_WALL + 40 + rng() * (W - 2 * GR_WALL - 80 - w);
    const y = GR_WALL + 60 + rng() * (H - 2 * GR_WALL - 120 - h);
    let ok = true;
    for (const c of gCrates)
      if (x < c.x + c.w + 46 && c.x < x + w + 46 && y < c.y + c.h + 46 && c.y < y + h + 46) { ok = false; break; }
    if (ok) gCrates.push({ x, y, w, h });
  }

  // 8 種武器散落：間距 > 120、避開木箱
  gWeapons = [];
  for (const wp of WEAPONS) {
    let x = W / 2, y = H / 2, ok = false;
    for (let t = 0; t < 300 && !ok; t++) {
      x = GR_WALL + 46 + rng() * (W - 2 * GR_WALL - 92);
      y = GR_WALL + 70 + rng() * (H - 2 * GR_WALL - 140);
      ok = true;
      for (const o of gWeapons) if (Math.hypot(x - o.x, y - o.y) < 130) { ok = false; break; }
      if (ok) for (const c of gCrates)
        if (x > c.x - 34 && x < c.x + c.w + 34 && y > c.y - 34 && y < c.y + c.h + 34) { ok = false; break; }
    }
    gWeapons.push({ w: wp, x, y, taken: false });
  }

  // 角色：你 + 5 AI
  const names = ['阿凱', '小美', '大熊', '阿傑', '小玲'];
  const colors = ['#ef4444', '#f59e0b', '#10b981', '#a855f7', '#ec4899'];
  gPlayers = [{ name: '你', color: '#3b82f6', ai: false }];
  for (let i = 0; i < 5; i++) gPlayers.push({ name: names[i], color: colors[i], ai: true });
  for (const p of gPlayers) {
    let x, y, ok = false;
    for (let t = 0; t < 300 && !ok; t++) {
      x = GR_WALL + 60 + Math.random() * (W - 2 * GR_WALL - 120);
      y = GR_WALL + 80 + Math.random() * (H - 2 * GR_WALL - 160);
      ok = true;
      for (const q of gPlayers) if (q !== p && Math.hypot(x - q.x, y - q.y) < 110) { ok = false; break; }
      if (ok) for (const c of gCrates)
        if (x > c.x - 40 && x < c.x + c.w + 40 && y > c.y - 40 && y < c.y + c.h + 40) { ok = false; break; }
    }
    Object.assign(p, { x, y, weapon: null, face: 0, tx: x, ty: y, wander: false, block: 0, lx: x, ly: y, detour: 0, dAng: 0, dOff: 0, vx: 0, vy: 0 });
  }
  gTimer = GR_TIME;
}

// ---------- 碰撞 ----------
function gBlocked(x, y, r) {
  if (x < GR_WALL + r || x > W - GR_WALL - r || y < GR_WALL + r || y > H - GR_WALL - r) return true;
  for (const c of gCrates) {
    const cx = Math.max(c.x, Math.min(x, c.x + c.w)), cy = Math.max(c.y, Math.min(y, c.y + c.h));
    if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) return true;
  }
  return false;
}
function gMove(p, dx, dy) {
  if (dx && !gBlocked(p.x + dx, p.y, GR_PR)) p.x += dx;
  if (dy && !gBlocked(p.x, p.y + dy, GR_PR)) p.y += dy;
}

// ---------- AI 決策 ----------
function gAI(p) {
  const spd = 2.3;
  // 找最近未撿武器
  let best = null, bd = 1e9;
  if (!p.weapon) {
    for (const g of gWeapons) if (!g.taken) {
      const d = Math.hypot(g.x - p.x, g.y - p.y);
      if (d < bd) { bd = d; best = g; }
    }
  }
  if (best) {
    p.tx = best.x + p.name.length * 3 - 4;  // 微小個人偏移，避免 AI 全擠同一點
    p.ty = best.y + (p.name === '大熊' ? 10 : -8);
    p.wander = false;
  } else if (!p.wander || Math.hypot(p.tx - p.x, p.ty - p.y) < 24) {
    // 沒武器可撿（或已有武器）→ 漫遊：換隨機漫遊點
    p.tx = GR_WALL + 50 + Math.random() * (W - 2 * GR_WALL - 100);
    p.ty = GR_WALL + 60 + Math.random() * (H - 2 * GR_WALL - 120);
    p.wander = true;
  }
  // 卡住偵測：一段時間位移過小 → 繞道（朝目標左右 ±60~120° 隨機，避免純隨機角度來回抖）
  if (p.detour > 0) {
    p.detour--;
    const base = Math.atan2(p.ty - p.y, p.tx - p.x);
    // 繞道期間持續偏向目標：偏移角每幀小幅回轉，但至少保持 60° 以避開同一障礙
    p.dOff -= Math.sign(p.dOff) * 0.012;
    if (Math.abs(p.dOff) < Math.PI / 3) p.dOff = Math.sign(p.dOff) * Math.PI / 3;
    p.dAng = base + p.dOff;
    gMove(p, Math.cos(p.dAng) * spd, Math.sin(p.dAng) * spd);
    p.face = p.dAng;
    return;
  }
  if (frame % 20 === 0) {
    if (Math.hypot(p.x - p.lx, p.y - p.ly) < 4) {
      p.detour = 26;
      const base = Math.atan2(p.ty - p.y, p.tx - p.x);
      const side = Math.random() < 0.5 ? -1 : 1;
      p.dOff = side * (60 + Math.random() * 60) * Math.PI / 180;
      p.dAng = base + p.dOff;
    }
    p.lx = p.x; p.ly = p.y;
  }
  const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy) || 1;
  if (d > 6) {
    gMove(p, dx / d * spd, dy / d * spd);
    p.face = Math.atan2(dy, dx);
  }
}

// ---------- 每幀更新 ----------
function updateGrab() {
  // 玩家輸入（WASD／方向鍵）
  const you = gPlayers[0];
  let dx = 0, dy = 0;
  if (keys.KeyW || keys.ArrowUp) dy -= 1;
  if (keys.KeyS || keys.ArrowDown) dy += 1;
  if (keys.KeyA || keys.ArrowLeft) dx -= 1;
  if (keys.KeyD || keys.ArrowRight) dx += 1;
  // 移動加速度緩動：實際速度每幀朝目標速度收斂 0.85，起停乾脆不黏滯
  const l = Math.hypot(dx, dy);
  const tvx = l ? dx / l * 3.3 : 0, tvy = l ? dy / l * 3.3 : 0;
  you.vx += (tvx - you.vx) * 0.85;
  you.vy += (tvy - you.vy) * 0.85;
  if (Math.abs(you.vx) > 0.05 || Math.abs(you.vy) > 0.05) {
    gMove(you, you.vx, you.vy);
    if (l) you.face = Math.atan2(dy, dx);
  }

  for (let i = 1; i < gPlayers.length; i++) gAI(gPlayers[i]);

  // 撿取：半徑 22
  for (const p of gPlayers) {
    if (p.weapon) continue;
    for (const g of gWeapons) {
      if (g.taken) continue;
      if (Math.hypot(g.x - p.x, g.y - p.y) < GR_PICK) {
        g.taken = true;
        p.weapon = g.w;
        floatsPush(g.x, g.y - 20, p.name + '撿到' + g.w.name, p.color);
        partsBurst(g.x, g.y, p.color, 10);
        break;
      }
    }
  }

  // 倒數與結束條件
  gTimer--;
  const allPicked = gPlayers.every(p => p.weapon);
  if (gTimer <= 0 || allPicked) gFinish();
}

// ---------- 配對結束 ----------
function gFinish() {
  const pan = WEAPONS.find(w => w.name === '平底鍋');
  if (!gPlayers[0].weapon) gPlayers[0].weapon = pan;       // 玩家沒撿到補平底鍋
  const armed = gPlayers.slice(1).filter(p => p.weapon);
  const pool = armed.length ? armed : gPlayers.slice(1);   // 極端情況：從所有 AI 挑
  const foe = pool[Math.random() * pool.length | 0];
  if (!foe.weapon) foe.weapon = pan;
  vsInfo = { youName: '你', youW: gPlayers[0].weapon, foeName: foe.name, foeW: foe.weapon };
  state = 'vs';
}

// ---------- 繪製 ----------
function drawGrab() {
  // 廣場地面：深色 + 淡格線
  ctx.fillStyle = '#1d2433';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  for (let x = 40; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 40; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

  // 牆（外框）
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, W, GR_WALL);
  ctx.fillRect(0, H - GR_WALL, W, GR_WALL);
  ctx.fillRect(0, 0, GR_WALL, H);
  ctx.fillRect(W - GR_WALL, 0, GR_WALL, H);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.strokeRect(GR_WALL, GR_WALL, W - 2 * GR_WALL, H - 2 * GR_WALL);

  // 木箱
  for (const c of gCrates) {
    ctx.fillStyle = '#8a5a2b';
    ctx.fillRect(c.x, c.y, c.w, c.h);
    ctx.strokeStyle = '#5d3c17';
    ctx.lineWidth = 3;
    ctx.strokeRect(c.x + 1.5, c.y + 1.5, c.w - 3, c.h - 3);
    ctx.beginPath();                                   // 木板紋 + 交叉補強
    ctx.moveTo(c.x + 4, c.y + c.h / 2); ctx.lineTo(c.x + c.w - 4, c.y + c.h / 2);
    ctx.moveTo(c.x + 4, c.y + 4); ctx.lineTo(c.x + c.w - 4, c.y + c.h - 4);
    ctx.moveTo(c.x + c.w - 4, c.y + 4); ctx.lineTo(c.x + 4, c.y + c.h - 4);
    ctx.lineWidth = 2; ctx.stroke();
  }

  // 武器：發光脈動
  gWeapons.forEach((g, i) => {
    if (g.taken) return;
    const pulse = 15 + Math.sin(frame / 9 + i * 1.7) * 4;
    ctx.beginPath();
    ctx.arc(g.x, g.y, pulse + 9, 0, 7);
    ctx.fillStyle = 'rgba(250,204,21,' + (0.10 + 0.07 * Math.sin(frame / 9 + i)) + ')';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(g.x, g.y, 3.5, 0, 7);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    drawWeaponIcon(g.w, g.x, g.y, 38, Math.sin(frame / 40 + i) * 0.25); // s=像素長度
  });

  // 角色
  for (const p of gPlayers) {
    // 陰影（像素人物錨點＝身體中心， sprite 約 32×32，腳底約 y+16）
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 13, 12, 5, 0, 0, 7);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fill();
    // 玩家腳下白色標記環（取代原本白色外框）
    if (!p.ai) {
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 13, 15, 6.5, 0, 0, 7);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.stroke();
    }
    // 像素人物（俯視）：移動 walk 四幀、靜止 idle 兩幀；facing 由 face 換算
    const moving = p.ai
      ? (p.detour > 0 || Math.hypot(p.tx - p.x, p.ty - p.y) > 6)
      : (Math.abs(p.vx) + Math.abs(p.vy) > 0.3);
    drawPixelFighter(p.x, p.y, {
      mode: 'top',
      palette: p.ai ? 'red' : 'blue',
      pose: moving ? 'walk' : 'idle',
      frame: moving ? (frame / 6 | 0) % 4 : (frame / 30 | 0) % 2,
      facing: Math.cos(p.face) >= 0 ? 1 : -1,
    });
    // 頭上：已撿武器（小圖示 + 名），再上名字
    if (p.weapon) {
      drawWeaponIcon(p.weapon, p.x, p.y - 48, 17, -0.5); // s=像素長度，上移避開文字
      txt(p.weapon.name, p.x, p.y - 36, 12, '#fbbf24', 'center', '700');
    }
    txt(p.name, p.x, p.y - 22, 13, p.ai ? '#e2e8f0' : '#93c5fd', 'center', '700');
  }

  // HUD：階段標題
  txt('第一階段：搶近戰武器', 22, 34, 22, '#f1f5f9', 'left', '900');
  txt('已撿 ' + gPlayers.filter(p => p.weapon).length + ' / 6', 22, 56, 14, '#94a3b8', 'left', '600');
  // 倒數
  const sec = Math.ceil(gTimer / 60);
  txt('剩餘 ' + sec + ' 秒', W / 2, 38, 26, sec <= 5 ? '#f87171' : '#fbbf24', 'center', '900');
  // 底部操作提示
  txt('WASD／方向鍵移動 → 衝去撿武器！25 秒後配對開戰', W / 2, H - 24, 15, '#cbd5e1', 'center', '600');
}
