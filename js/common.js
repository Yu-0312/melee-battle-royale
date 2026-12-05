// ===== 近戰大逃殺 — 共用模組（Agent C：主架構 / 工具 / 大廳 / VS / 主迴圈）=====
const cv=document.getElementById('cv'),ctx=cv.getContext('2d');
const W=960,H=540,GY=H-52;          // GY = 地面(路徑)上緣 y
let state='lobby',frame=0;          // state: 'lobby'|'grab'|'vs'|'battle'|'end'
let vsInfo=null;                    // grab 結束時由 grab.js 設定
const keys={};                      // keydown/keyup 統一監聽
const FONT='"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
const WEAPONS=[                     // 全案共用，不可改內容
  {name:'小刀',dmg:8, cd:16,range:52},
  {name:'球棒',dmg:12,cd:25,range:64},
  {name:'斧頭',dmg:16,cd:32,range:58},
  {name:'平底鍋',dmg:12,cd:26,range:56},
  {name:'長刀',dmg:15,cd:28,range:72},
  {name:'鐵鎚',dmg:18,cd:38,range:56},
  {name:'長矛',dmg:14,cd:30,range:88},
  {name:'撬棍',dmg:13,cd:27,range:60},
];

// ---- 種子亂數 ----
function mulberry32(a){
  return function(){
    a|=0;a=a+0x6D2B79F5|0;
    let t=Math.imul(a^a>>>15,1|a);
    t=t+Math.imul(t^t>>>7,61|t)^t;
    return((t^t>>>14)>>>0)/4294967296;
  };
}

// ---- 圓角矩形：只建立 path，不 fill/stroke ----
function rr(x,y,w,h,r){
  r=Math.min(r,w/2,h/2);
  ctx.beginPath();
  ctx.moveTo(x+r,y);
  ctx.arcTo(x+w,y,x+w,y+h,r);
  ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r);
  ctx.arcTo(x,y,x+w,y,r);
  ctx.closePath();
}

// ---- AABB 相交 ----
function rectHit(a,b){
  return a.x<b.x+b.w && a.x+a.w>b.x && a.y<b.y+b.h && a.y+a.h>b.y;
}

// ---- 畫文字 ----
function txt(s,x,y,size,color,align,weight){
  ctx.fillStyle=color||'#fff';
  ctx.font=(weight?weight+' ':'')+size+'px '+FONT;
  ctx.textAlign=align||'center';
  ctx.textBaseline='middle';
  ctx.fillText(s,x,y);
}

// ---- 武器簡筆圖：中心在 x,y，長度約 s，0 弧度指向右 ----
function drawWeaponIcon(w,x,y,s,ang){
  s=s||60;ang=ang||0;
  ctx.save();ctx.translate(x,y);ctx.rotate(ang);
  const L=s,t=Math.max(2.5,s*0.09);
  const metal='#d3dae6',steel='#9aa6b6',wood='#a06a35',dark='#454e5c';
  ctx.lineCap='round';ctx.lineJoin='round';
  const seg=(x1,y1,x2,y2,lw,c)=>{ctx.strokeStyle=c;ctx.lineWidth=lw;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();};
  switch(w.name){
    case '小刀': // 短柄 + 三角刃
      seg(-L*.5,0,-L*.15,0,t*1.8,wood);
      ctx.fillStyle=metal;ctx.beginPath();
      ctx.moveTo(-L*.15,-t);ctx.lineTo(L*.5,0);ctx.lineTo(-L*.15,t);
      ctx.closePath();ctx.fill();
      break;
    case '長刀': // 長微彎刃 + 護手 + 柄
      ctx.fillStyle=metal;ctx.beginPath();
      ctx.moveTo(-L*.08,-t*.8);
      ctx.quadraticCurveTo(L*.25,-t*1.15,L*.5,-t*.15);
      ctx.lineTo(L*.5,t*.15);
      ctx.quadraticCurveTo(L*.2,t*.75,-L*.08,t*.55);
      ctx.closePath();ctx.fill();
      seg(-L*.22,0,-L*.08,0,t*2.4,dark);
      seg(-L*.5,0,-L*.24,0,t*1.5,wood);
      break;
    case '球棒': // 細柄漸粗棒身
      ctx.fillStyle=wood;ctx.beginPath();
      ctx.moveTo(-L*.5,-t*.65);ctx.lineTo(-L*.15,-t*.8);
      ctx.quadraticCurveTo(L*.35,-t*1.35,L*.5,-t*1.1);
      ctx.lineTo(L*.5,t*1.1);
      ctx.quadraticCurveTo(L*.35,t*1.35,-L*.15,t*.8);
      ctx.lineTo(-L*.5,t*.65);ctx.closePath();ctx.fill();
      seg(-L*.48,0,-L*.4,0,t*2.1,dark); // 握把止滑帶
      break;
    case '斧頭': // 木柄 + 弧形斧刃
      seg(-L*.5,0,L*.42,0,t*1.4,wood);
      ctx.fillStyle=steel;ctx.beginPath();
      ctx.moveTo(L*.18,-t*2.1);ctx.lineTo(L*.4,-t*2.5);
      ctx.quadraticCurveTo(L*.56,0,L*.4,t*2.5);
      ctx.lineTo(L*.18,t*2.1);ctx.closePath();ctx.fill();
      break;
    case '平底鍋': // 長柄 + 圓鍋身
      seg(-L*.5,0,L*.04,0,t*1.5,dark);
      ctx.fillStyle=dark;ctx.beginPath();ctx.arc(L*.28,0,L*.22,0,7);ctx.fill();
      ctx.fillStyle='#5b6472';ctx.beginPath();ctx.arc(L*.28,0,L*.14,0,7);ctx.fill();
      break;
    case '鐵鎚': // 柄 + 矩形鎚頭
      seg(-L*.5,0,L*.3,0,t*1.4,wood);
      ctx.fillStyle=steel;rr(L*.28,-t*2.6,L*.22,t*5.2,t*.7);ctx.fill();
      break;
    case '長矛': // 細長桿 + 三角矛尖
      seg(-L*.5,0,L*.34,0,t*1.1,wood);
      ctx.fillStyle=metal;ctx.beginPath();
      ctx.moveTo(L*.3,-t*1.5);ctx.lineTo(L*.5,0);ctx.lineTo(L*.3,t*1.5);
      ctx.closePath();ctx.fill();
      break;
    case '撬棍': // 主桿 + 彎鉤 + 扁口
      ctx.strokeStyle=steel;ctx.lineWidth=t*1.7;
      ctx.beginPath();ctx.moveTo(-L*.38,-t*1.3);ctx.quadraticCurveTo(-L*.54,0,-L*.38,t*1.3);ctx.stroke();
      ctx.beginPath();ctx.moveTo(-L*.42,0);ctx.lineTo(L*.4,0);ctx.stroke();
      ctx.beginPath();ctx.moveTo(L*.4,0);ctx.lineTo(L*.5,-t*1.2);ctx.stroke();
      ctx.beginPath();ctx.moveTo(L*.4,0);ctx.lineTo(L*.5,t*1.2);ctx.stroke();
      break;
    default: // 保底：一根棍子
      seg(-L*.5,0,L*.5,0,t*1.5,wood);
  }
  ctx.restore();
}

// ---- 飄字 / 粒子 ----
let floats=[],parts=[];
function floatsPush(x,y,t,color){
  floats.push({x,y,t:(t==null?'':'')+t,color:color||'#fff',life:50,max:50});
}
function partsBurst(x,y,color,n){
  n=n||12;
  for(let i=0;i<n;i++){
    const a=Math.random()*Math.PI*2,v=1+Math.random()*3;
    parts.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-1,life:25+Math.random()*15,color:color||'#ffd75e'});
  }
}
// 每帧更新 + 繪製（core 每帧呼叫一次）
function updFx(){
  for(let i=floats.length-1;i>=0;i--){
    const f=floats[i];f.life--;f.y-=0.8;
    if(f.life<=0)floats.splice(i,1);
  }
  for(let i=parts.length-1;i>=0;i--){
    const p=parts[i];p.life--;p.x+=p.vx;p.y+=p.vy;p.vy+=0.15;
    if(p.life<=0)parts.splice(i,1);
  }
  for(const f of floats){
    ctx.globalAlpha=Math.max(0,Math.min(1,f.life/15));
    // 全域性深色描邊：飄字壓淺底（白卡／灰地）也清晰
    ctx.font='900 18px '+FONT;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.lineJoin='round';ctx.lineWidth=3;
    ctx.strokeStyle='rgba(15,23,42,0.85)';ctx.strokeText(f.t,f.x,f.y);
    txt(f.t,f.x,f.y,18,f.color,'center','900');
  }
  for(const p of parts){
    ctx.globalAlpha=Math.max(0,Math.min(1,p.life/12));
    ctx.fillStyle=p.color;ctx.fillRect(p.x-2,p.y-2,4,4);
  }
  ctx.globalAlpha=1;
}

// ---- 安全呼叫（並行開發期間，模組尚未就緒也不報錯）----
function callIf(name){
  if(typeof window[name]==='function')window[name]();
}

// ================= 大廳畫面 =================
function drawLobby(){
  const g=ctx.createLinearGradient(0,0,0,H);
  g.addColorStop(0,'#0b1430');g.addColorStop(1,'#111c44');
  ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  // 背景光暈
  const rg=ctx.createRadialGradient(W/2,120,20,W/2,120,420);
  rg.addColorStop(0,'rgba(255,215,94,.14)');rg.addColorStop(1,'rgba(255,215,94,0)');
  ctx.fillStyle=rg;ctx.fillRect(0,0,W,H);

  txt('近戰大逃殺',W/2,84,58,'#ffd75e','center','900');
  txt('拾武器 ・ 配對手 ・ 決勝負',W/2,132,17,'rgba(207,224,255,.75)');

  // 四步流程卡
  const steps=[
    ['① 搶武器','俯視廣場，25 秒內撿一把武器'],
    ['② 配 對','與一名 AI 對手一對一開戰'],
    ['③ 搜尋頁戰場','戰場就在 Seekr 搜尋結果頁'],
    ['④ 換　頁','走出左右邊緣翻頁，最多 10 頁'],
  ];
  const cw=206,ch=104,gap=14,x0=(W-(cw*4+gap*3))/2,y0=188;
  for(let i=0;i<4;i++){
    const x=x0+i*(cw+gap);
    rr(x,y0,cw,ch,12);
    ctx.fillStyle='rgba(255,255,255,.06)';ctx.fill();
    ctx.strokeStyle='rgba(140,170,255,.28)';ctx.lineWidth=1.5;ctx.stroke();
    txt(steps[i][0],x+cw/2,y0+30,20,'#8fd0ff','center','900');
    txt(steps[i][1],x+cw/2,y0+64,14,'rgba(220,232,255,.85)');
  }
  // 8 種武器展示列
  for(let i=0;i<WEAPONS.length;i++){
    drawWeaponIcon(WEAPONS[i],W/2+(i-3.5)*66,318,44,Math.sin(frame*0.02+i)*0.15);
  }

  // 操作說明
  txt('移動 WASD／方向鍵　　攻擊 J／Z／X　　互動 E（撿書／躲帳篷）　　再來一場 R',W/2,392,16,'#cfe0ff');

  // 開始按鈕
  const pw=330,ph=58,px=W/2-pw/2,py=436;
  const pulse=0.5+0.5*Math.sin(frame*0.07);
  rr(px,py,pw,ph,28);
  ctx.fillStyle='rgba(59,130,246,'+(0.35+0.25*pulse)+')';ctx.fill();
  ctx.strokeStyle='rgba(143,208,255,.8)';ctx.lineWidth=2;ctx.stroke();
  txt('按 Enter 開始（或點擊）',W/2,py+ph/2+1,23,'#ffffff','center','900');
}

// ================= VS 畫面 =================
let vsTimer=-1; // <0 表示剛進入 vs
function cdLabel(cd){return cd<=20?'快':cd<=28?'中':'慢';}
function updateVs(){
  if(vsTimer<=0)vsTimer=180; // 每次進入 vs 都重置 3 秒倒數（含再戰）
  vsTimer--;
  if(vsTimer<=0)callIf('startBattle');
}
function drawVs(){
  ctx.fillStyle='#0c0f1c';ctx.fillRect(0,0,W,H);
  // 中央光帶
  const g=ctx.createLinearGradient(0,0,W,H);
  g.addColorStop(0,'rgba(59,130,246,.10)');g.addColorStop(.5,'rgba(255,255,255,.03)');g.addColorStop(1,'rgba(239,68,68,.10)');
  ctx.fillStyle=g;ctx.fillRect(0,0,W,H);

  if(!vsInfo){txt('配對中…',W/2,H/2,30,'#9fb0d0','center','900');return;}

  // 左：玩家
  txt(vsInfo.youName,W/2-260,150,40,'#3b82f6','center','900');
  drawWeaponIcon(vsInfo.youW,W/2-260,290,150,-0.5+Math.sin(frame*0.04)*0.05);
  txt(vsInfo.youW.name,W/2-260,408,26,'#e2e8f0','center','900');
  txt('攻擊力 '+vsInfo.youW.dmg+'　速度 '+cdLabel(vsInfo.youW.cd),W/2-260,444,17,'rgba(207,224,255,.85)');

  // 右：對手
  txt(vsInfo.foeName,W/2+260,150,40,'#ef4444','center','900');
  drawWeaponIcon(vsInfo.foeW,W/2+260,290,150,Math.PI+0.5-Math.sin(frame*0.04)*0.05);
  txt(vsInfo.foeW.name,W/2+260,408,26,'#e2e8f0','center','900');
  txt('攻擊力 '+vsInfo.foeW.dmg+'　速度 '+cdLabel(vsInfo.foeW.cd),W/2+260,444,17,'rgba(255,220,220,.85)');

  // 中間大字 VS
  const s=1+0.06*Math.sin(frame*0.12);
  ctx.save();ctx.translate(W/2,H/2);ctx.scale(s,s);
  txt('VS',0,0,120,'#ffd75e','center','900');
  ctx.restore();
  txt('第 '+(Math.ceil(vsTimer/60))+' 秒後開戰　…　按 Enter 立即開始',W/2,H-58,18,'rgba(207,224,255,.8)');
}

// ================= 輸入：統一 keydown + 邊緣觸發分派 =================
addEventListener('keydown',e=>{
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
  keys[e.code]=true;
  if(e.repeat)return; // 邊緣觸發：忽略長按重複
  if(state==='lobby'){
    if(e.code==='Enter'||e.code==='Space')callIf('startGrab');
  }else if(state==='vs'){
    if(e.code==='Enter')callIf('startBattle');
  }else if(state==='battle'){
    if(typeof pYou!=='undefined'&&pYou){
      if(e.code==='KeyE'&&typeof interact==='function')interact(pYou);
      else if((e.code==='KeyJ'||e.code==='KeyZ'||e.code==='KeyX')&&typeof meleeAttack==='function')
        (pYou.item&&typeof throwItem==='function'?throwItem:meleeAttack)(pYou);
    }
  }else if(state==='end'){
    if(e.code==='KeyR'||e.code==='Enter')state='lobby';
  }
});
addEventListener('keyup',e=>{keys[e.code]=false;});
addEventListener('blur',()=>{for(const k in keys)keys[k]=false;});

// canvas 點擊：lobby 開始 / vs 提前開戰 / end 回大廳
cv.addEventListener('pointerdown',()=>{
  if(state==='lobby')callIf('startGrab');
  else if(state==='vs')callIf('startBattle');
  else if(state==='end')state='lobby';
});

// ================= 主迴圈 =================
function loop(){
  frame++;
  if(state==='grab'){
    if(typeof updateGrab==='function')updateGrab();
    if(typeof drawGrab==='function')drawGrab();
  }else if(state==='battle'){
    if(typeof updateBattle==='function')updateBattle();
    if(typeof drawBattle==='function')drawBattle();
  }else if(state==='end'){
    // drawEnd 內部已先畫戰場再蓋結算層，此處只呼叫 drawEnd（避免重複繪製與 c.shake 雙倍遞減）
    if(typeof drawEnd==='function')drawEnd();
  }else if(state==='vs'){
    updateVs();drawVs();
  }else{
    drawLobby();
  }
  updFx();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
