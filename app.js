(() => {
  "use strict";

  // =========================================================
  // レベル設定（Lv選択＆クリアごとに難化）
  // =========================================================
  const LEVEL_MIN = 1;
  const LEVEL_MAX = 12;

  // Lv1: 21x21 から、Lvが上がるごとに +4（奇数維持）
  const BASE_SIZE = 21;
  const SIZE_STEP = 4;
  const MAX_SIZE  = 69;

  function levelToSize(level){
    let s = BASE_SIZE + (level - 1) * SIZE_STEP;
    s = Math.min(s, MAX_SIZE);
    if (s % 2 === 0) s += 1;
    return Math.min(s, MAX_SIZE);
  }

  // 滑らか移動の速度（ms）
  function levelToMoveMs(level){
    // Lvが上がるほど少しだけ速く（爽快感）
    return Math.max(70, 130 - level * 4);
  }

  // =========================================================
  // DOM
  // =========================================================
  const stage = document.getElementById("stage");
  const canvas = document.getElementById("c");
  const fxCanvas = document.getElementById("fx");
  const ctx = canvas.getContext("2d");
  const fx = fxCanvas.getContext("2d");

  const levelView = document.getElementById("levelView");
  const timerEl = document.getElementById("timer");
  const levelSelect = document.getElementById("levelSelect");
  const loadBtn = document.getElementById("loadBtn");
  const startBtn = document.getElementById("startBtn");
  const resetBtn = document.getElementById("resetBtn");
  const bgmBtn = document.getElementById("bgmBtn");

  const overlay = document.getElementById("overlay");
  const clearTimeEl = document.getElementById("clearTime");
  const nextBtn = document.getElementById("nextBtn");
  const replayBtn = document.getElementById("replayBtn");

  // =========================================================
  // Canvas resize
  // =========================================================
  let DPR = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1));

  function resizeCanvases(){
    const rect = stage.getBoundingClientRect();
    const w = Math.floor(rect.width);
    const h = Math.floor(Math.min(rect.width * 0.80, window.innerHeight * 0.70));

    canvas.style.height = h + "px";
    fxCanvas.style.height = h + "px";

    canvas.width = Math.floor(w * DPR);
    canvas.height = Math.floor(h * DPR);
    fxCanvas.width = Math.floor(w * DPR);
    fxCanvas.height = Math.floor(h * DPR);

    ctx.setTransform(DPR,0,0,DPR,0,0);
    fx.setTransform(DPR,0,0,DPR,0,0);
  }

  // =========================================================
  // Timer
  // =========================================================
  let started = false;
  let finished = false;
  let startAt = 0;

  function fmt(ms){
    const m = Math.floor(ms / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const x = Math.floor(ms % 1000);
    return `${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}.${String(x).padStart(3,"0")}`;
  }

  function resetTimer(){
    started = false;
    startAt = 0;
    timerEl.textContent = "00:00.000";
    startBtn.textContent = "START";
    startBtn.disabled = false;
  }

  function startTimer(){
    if (finished) return;
    if (!started){
      started = true;
      startAt = performance.now();
      startBtn.textContent = "RUNNING";
      startBtn.disabled = true;
    }
  }

  // =========================================================
  // Fun BGM（WebAudio：常時ループ。※初回操作後に開始）
  // =========================================================
  let audioCtx = null;
  let bgmOn = true;
  let bgmPlaying = false;

  // 簡易シーケンサ
  let bgmNextTime = 0;
  let bgmTimer = 0;

  function ensureAudio(){
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
  }

  function tone(t, freq, dur, type="triangle", gain=0.05){
    if (!audioCtx || !bgmOn) return;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();

    o.type = type;
    o.frequency.value = freq;

    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    o.connect(g).connect(audioCtx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function kick(t){
    if (!audioCtx || !bgmOn) return;
    // 擬似キック
    tone(t, 90, 0.09, "sine", 0.10);
    tone(t + 0.02, 70, 0.06, "sine", 0.08);
  }

  function hat(t){
    if (!audioCtx || !bgmOn) return;
    // 擬似ハイハット（ノイズっぽく）
    tone(t, 8000, 0.02, "square", 0.02);
  }

  function scheduleBgm(){
    if (!audioCtx || !bgmOn) return;

    const now = audioCtx.currentTime;
    const lookAhead = 0.15; // 先読み
    const bpm = 132;
    const beat = 60 / bpm;
    const step = beat / 2; // 8分

    // かわいいメロディ（メジャー）
    const melody = [
      659.25, 783.99, 880.00, 783.99, 659.25, 587.33, 523.25, 587.33,
      659.25, 783.99, 880.00, 987.77, 880.00, 783.99, 659.25, 587.33
    ];
    // ベース
    const bass = [
      164.81, 164.81, 196.00, 196.00, 220.00, 220.00, 196.00, 196.00,
      174.61, 174.61, 196.00, 196.00, 220.00, 220.00, 196.00, 196.00
    ];

    while (bgmNextTime < now + lookAhead){
      const idx = Math.floor((bgmNextTime / step)) % 16;

      // ドラム
      if (idx % 4 === 0) kick(bgmNextTime);
      if (idx % 2 === 1) hat(bgmNextTime);

      // ベース（やわらかめ）
      tone(bgmNextTime, bass[idx], step * 0.95, "sine", 0.04);

      // メロディ
      tone(bgmNextTime, melody[idx], step * 0.92, "triangle", 0.035);

      bgmNextTime += step;
    }
  }

  function startBgm(){
    ensureAudio();
    if (bgmPlaying) return;
    bgmPlaying = true;

    // すぐに鳴り始めるように
    bgmNextTime = audioCtx.currentTime + 0.03;

    // setIntervalでスケジューリング
    bgmTimer = setInterval(scheduleBgm, 50);
  }

  function stopBgm(){
    bgmPlaying = false;
    clearInterval(bgmTimer);
    bgmTimer = 0;
  }

  function setBgmOn(on){
    bgmOn = on;
    bgmBtn.textContent = `BGM: ${bgmOn ? "ON" : "OFF"}`;
    bgmBtn.setAttribute("aria-pressed", String(bgmOn));
    if (bgmOn){
      // 既にAudioContextがあり、再生中なら継続。未開始なら開始。
      if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
      if (!bgmPlaying) startBgm();
    }else{
      // スケジューラ停止（音を止める）
      stopBgm();
    }
  }

  // クリア時の効果音（BGMとは別に軽く）
  function playWinSound(){
    ensureAudio();
    if (!bgmOn) return; // OFF時は鳴らさない

    const t0 = audioCtx.currentTime + 0.02;
    const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1174.66];
    notes.forEach((f, i) => tone(t0 + i*0.09, f, 0.11, "triangle", 0.07));
    tone(t0 + 0.55, 1567.98, 0.16, "sine", 0.05);
  }

  // =========================================================
  // Maze (Perfect maze)
  // =========================================================
  function makeMaze(cols, rows){
    const cells = Array.from({length: rows}, () =>
      Array.from({length: cols}, () => ({ v:false, w:[true,true,true,true] }))
    );
    const stack = [];
    const dirs = [
      {dx:0, dy:-1, a:0, b:2},
      {dx:1, dy:0,  a:1, b:3},
      {dx:0, dy:1,  a:2, b:0},
      {dx:-1,dy:0,  a:3, b:1},
    ];

    let cx = 0, cy = 0;
    cells[cy][cx].v = true;
    stack.push({x:cx,y:cy});

    while (stack.length){
      const cur = stack[stack.length-1];
      const cand = [];
      for (const d of dirs){
        const nx = cur.x + d.dx, ny = cur.y + d.dy;
        if (nx>=0 && nx<cols && ny>=0 && ny<rows && !cells[ny][nx].v){
          cand.push({nx,ny,d});
        }
      }
      if (!cand.length){ stack.pop(); continue; }
      const pick = cand[Math.floor(Math.random()*cand.length)];
      cells[cur.y][cur.x].w[pick.d.a] = false;
      cells[pick.ny][pick.nx].w[pick.d.b] = false;
      cells[pick.ny][pick.nx].v = true;
      stack.push({x:pick.nx,y:pick.ny});
    }

    for (let y=0;y<rows;y++) for (let x=0;x<cols;x++) cells[y][x].v = false;
    return cells;
  }

  // =========================================================
  // Game State
  // =========================================================
  let level = 1;
  let cols = levelToSize(level);
  let rows = cols;
  let maze = null;

  let cellSize = 12;
  let pad = 14;

  const visited = new Set();
  const trail = [];

  const startCell = { x:0, y:0 };
  let goalCell = { x:0, y:0 };

  function keyOf(x,y){ return `${x},${y}`; }

  // 滑らか移動用（セル→セルの補間）
  const player = {
    cellX: 0,
    cellY: 0,
    // 描画位置（補間後の座標：セル座標の小数）
    fx: 0,
    fy: 0,
  };

  let moving = false;
  let moveAnim = null; // {fromX,fromY,toX,toY,t0,dur}
  let activeDir = null;     // 押しっぱなし用
  let queuedDir = null;     // 移動中に入った次の入力

  // =========================================================
  // Layout
  // =========================================================
  function computeLayout(){
    const w = canvas.clientWidth;
    const h = parseFloat(getComputedStyle(canvas).height);

    const usableW = w - pad*2;
    const usableH = h - pad*2;
    cellSize = Math.floor(Math.min(usableW/cols, usableH/rows));
    if (cellSize < 9) { cellSize = 9; pad = 10; } // 小画面用
  }

  function applyLevelView(){
    cols = levelToSize(level);
    rows = cols;
    levelView.textContent = `Lv.${level} (${cols}×${rows})`;
  }

  // =========================================================
  // Cute drawing helpers
  // =========================================================
  function roundRectPath(g, x, y, w, h, r){
    g.beginPath();
    g.moveTo(x+r, y);
    g.arcTo(x+w, y, x+w, y+h, r);
    g.arcTo(x+w, y+h, x, y+h, r);
    g.arcTo(x, y+h, x, y, r);
    g.arcTo(x, y, x+w, y, r);
    g.closePath();
  }

  function drawHeart(g, cx, cy, s){
    g.beginPath();
    const x = cx, y = cy;
    g.moveTo(x, y + s*0.30);
    g.bezierCurveTo(x - s*0.55, y - s*0.20, x - s*0.55, y + s*0.55, x, y + s*0.85);
    g.bezierCurveTo(x + s*0.55, y + s*0.55, x + s*0.55, y - s*0.20, x, y + s*0.30);
    g.closePath();
  }

  function drawStar(g, cx, cy, r){
    const spikes = 5;
    const step = Math.PI / spikes;
    let rot = -Math.PI / 2;
    g.beginPath();
    for (let i=0;i<spikes*2;i++){
      const rr = (i%2===0) ? r : r*0.45;
      g.lineTo(cx + Math.cos(rot)*rr, cy + Math.sin(rot)*rr);
      rot += step;
    }
    g.closePath();
  }

  // =========================================================
  // Draw
  // =========================================================
  function draw(){
    const w = canvas.clientWidth;
    const h = parseFloat(getComputedStyle(canvas).height);

    ctx.clearRect(0,0,w,h);

    // ふわふわ背景（ドット）
    ctx.save();
    ctx.globalAlpha = 0.40;
    for (let i=0;i<240;i++){
      const x = (i*97) % w;
      const y = (i*53) % h;
      const r = 1 + ((i*7) % 3);
      ctx.fillStyle = (i%3===0) ? "rgba(255,111,177,.20)" :
                      (i%3===1) ? "rgba(85,182,255,.18)" :
                                 "rgba(53,211,198,.16)";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI*2);
      ctx.fill();
    }
    ctx.restore();

    // 迷路領域
    const mw = cols * cellSize;
    const mh = rows * cellSize;
    const ox = Math.floor((w - mw)/2);
    const oy = Math.floor((h - mh)/2);

    // セルのパステルタイル
    for (let y=0;y<rows;y++){
      for (let x=0;x<cols;x++){
        const px = ox + x*cellSize;
        const py = oy + y*cellSize;
        const checker = (x + y) % 2;
        ctx.fillStyle = checker ? "rgba(255,255,255,.50)" : "rgba(255,255,255,.40)";
        ctx.fillRect(px, py, cellSize, cellSize);
      }
    }

    // visitedセル（通過済み）
    for (let y=0;y<rows;y++){
      for (let x=0;x<cols;x++){
        if (visited.has(keyOf(x,y))){
          const px = ox + x*cellSize;
          const py = oy + y*cellSize;
          ctx.fillStyle = "rgba(85,182,255,0.18)";
          ctx.fillRect(px+1, py+1, cellSize-2, cellSize-2);
        }
      }
    }

    // trail（通過経路）
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(2, Math.floor(cellSize * 0.26));
    ctx.strokeStyle = "rgba(255,111,177,0.22)";
    ctx.beginPath();
    for (const s of trail){
      ctx.moveTo(ox + (s.x1+0.5)*cellSize, oy + (s.y1+0.5)*cellSize);
      ctx.lineTo(ox + (s.x2+0.5)*cellSize, oy + (s.y2+0.5)*cellSize);
    }
    ctx.stroke();
    ctx.restore();

    // 壁（かわいく：丸み・淡色）
    ctx.save();
    ctx.lineWidth = Math.max(2, Math.floor(cellSize * 0.22));
    ctx.strokeStyle = "rgba(37,49,74,0.65)";
    ctx.shadowBlur = 8;
    ctx.shadowColor = "rgba(19,33,66,0.10)";
    ctx.beginPath();
    for (let y=0;y<rows;y++){
      for (let x=0;x<cols;x++){
        const cell = maze[y][x];
        const x0 = ox + x*cellSize;
        const y0 = oy + y*cellSize;
        const x1 = x0 + cellSize;
        const y1 = y0 + cellSize;
        if (cell.w[0]) { ctx.moveTo(x0,y0); ctx.lineTo(x1,y0); }
        if (cell.w[1]) { ctx.moveTo(x1,y0); ctx.lineTo(x1,y1); }
        if (cell.w[2]) { ctx.moveTo(x0,y1); ctx.lineTo(x1,y1); }
        if (cell.w[3]) { ctx.moveTo(x0,y0); ctx.lineTo(x0,y1); }
      }
    }
    ctx.stroke();
    ctx.restore();

    // スタート（ハート）
    {
      const cx = ox + (startCell.x + 0.5)*cellSize;
      const cy = oy + (startCell.y + 0.5)*cellSize;
      ctx.save();
      ctx.fillStyle = "rgba(53,211,198,0.95)";
      ctx.strokeStyle = "rgba(37,49,74,0.35)";
      ctx.lineWidth = 2;
      drawHeart(ctx, cx, cy, Math.max(10, cellSize * 0.55));
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // ゴール（スター）
    {
      const cx = ox + (goalCell.x + 0.5)*cellSize;
      const cy = oy + (goalCell.y + 0.5)*cellSize;
      ctx.save();
      ctx.fillStyle = "rgba(255,211,106,0.96)";
      ctx.strokeStyle = "rgba(37,49,74,0.35)";
      ctx.lineWidth = 2;
      drawStar(ctx, cx, cy, Math.max(10, cellSize * 0.55));
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // プレイヤー（滑らか＆ぷるぷる）
    {
      const t = performance.now() * 0.006;
      const bob = Math.sin(t) * Math.max(0.7, cellSize * 0.04);

      const px = ox + (player.fx + 0.5)*cellSize;
      const py = oy + (player.fy + 0.5)*cellSize + bob;
      const r = Math.max(4, Math.floor(cellSize * 0.30));

      ctx.save();
      ctx.shadowBlur = 18;
      ctx.shadowColor = "rgba(255,111,177,0.35)";
      ctx.fillStyle = "rgba(255,111,177,0.96)";
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI*2);
      ctx.fill();

      // きらっとハイライト
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.beginPath();
      ctx.arc(px - r*0.35, py - r*0.35, Math.max(2, r*0.25), 0, Math.PI*2);
      ctx.fill();
      ctx.restore();
    }

    // ヒント
    ctx.fillStyle = "rgba(92,106,134,0.95)";
    ctx.font = "12px system-ui, -apple-system, Segoe UI, Roboto, Noto Sans JP";
    ctx.fillText("🧭 START(♥) → GOAL(★)", 14, 18);
  }

  // =========================================================
  // Move logic (smooth)
  // =========================================================
  const DIR = {
    U:{dx:0, dy:-1, wall:0},
    R:{dx:1, dy:0,  wall:1},
    D:{dx:0, dy:1,  wall:2},
    L:{dx:-1,dy:0,  wall:3},
  };

  function canMove(dir){
    const d = DIR[dir];
    const cell = maze[player.cellY][player.cellX];
    if (cell.w[d.wall]) return false;
    const nx = player.cellX + d.dx;
    const ny = player.cellY + d.dy;
    return nx>=0 && nx<cols && ny>=0 && ny<rows;
  }

  function tryMove(dir){
    if (finished) return;
    // 最初の操作でタイマー＆BGM開始（ブラウザ制約に配慮）
    startTimer();
    startBgm();

    if (moving){
      queuedDir = dir; // 移動中の次入力を予約
      return;
    }
    if (!canMove(dir)) return;

    const d = DIR[dir];
    const fromX = player.cellX;
    const fromY = player.cellY;
    const toX = fromX + d.dx;
    const toY = fromY + d.dy;

    moving = true;
    const dur = levelToMoveMs(level);
    moveAnim = { fromX, fromY, toX, toY, t0: performance.now(), dur };

    // 表示上の補間開始
    player.fx = fromX;
    player.fy = fromY;
  }

  function commitMove(){
    // 移動確定（セル更新）
    player.cellX = moveAnim.toX;
    player.cellY = moveAnim.toY;

    visited.add(keyOf(player.cellX, player.cellY));
    trail.push({ x1: moveAnim.fromX, y1: moveAnim.fromY, x2: moveAnim.toX, y2: moveAnim.toY });

    // ゴール判定
    if (player.cellX === goalCell.x && player.cellY === goalCell.y){
      win();
      return;
    }

    moving = false;
    moveAnim = null;

    // 押しっぱなし（activeDir）またはキュー（queuedDir）を消化
    const next = queuedDir || activeDir;
    queuedDir = null;
    if (next) tryMove(next);
  }

  // =========================================================
  // Win FX（紙吹雪）
  // =========================================================
  let fxRaf = 0;
  let fxStart = 0;
  let confetti = [];

  function spawnConfetti(w,h){
    const n = 280;
    confetti = Array.from({length:n}, () => ({
      x: Math.random()*w,
      y: -20 - Math.random()*h*0.2,
      vx: (Math.random()*2-1) * (1.2 + Math.random()*1.8),
      vy: (1.2 + Math.random()*3.0),
      r: 2 + Math.random()*4,
      rot: Math.random()*Math.PI*2,
      vr: (Math.random()*2-1)*0.18,
      life: 120 + Math.random()*140
    }));
  }

  function drawFx(){
    const w = fxCanvas.clientWidth;
    const h = parseFloat(getComputedStyle(fxCanvas).height);
    fx.clearRect(0,0,w,h);

    const t = (performance.now() - fxStart);
    const flash = Math.max(0, 1 - t/420);
    if (flash > 0){
      fx.fillStyle = `rgba(255,255,255,${0.25*flash})`;
      fx.fillRect(0,0,w,h);
    }

    for (const p of confetti){
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      p.vy += 0.016;
      p.life -= 1;

      if (p.y > h + 30 || p.life <= 0){
        p.x = Math.random()*w;
        p.y = -30 - Math.random()*80;
        p.vx = (Math.random()*2-1) * (1.2 + Math.random()*1.8);
        p.vy = (1.2 + Math.random()*3.0);
        p.r = 2 + Math.random()*4;
        p.rot = Math.random()*Math.PI*2;
        p.vr = (Math.random()*2-1)*0.18;
        p.life = 120 + Math.random()*140;
      }

      const k = (p.x + p.y) % 4;
      const color =
        k < 1 ? "rgba(255,111,177,0.95)" :
        k < 2 ? "rgba(85,182,255,0.92)" :
        k < 3 ? "rgba(53,211,198,0.90)" :
                "rgba(255,211,106,0.92)";

      fx.save();
      fx.translate(p.x, p.y);
      fx.rotate(p.rot);
      fx.fillStyle = color;
      fx.fillRect(-p.r, -p.r/2, p.r*2, p.r);
      fx.restore();
    }

    fxRaf = requestAnimationFrame(drawFx);
  }

  function cancelWinFx(){
    if (fxRaf) cancelAnimationFrame(fxRaf);
    fxRaf = 0;
    fx.clearRect(0,0,fxCanvas.clientWidth, parseFloat(getComputedStyle(fxCanvas).height));
  }

  // =========================================================
  // Game flow
  // =========================================================
  function applyLevel(levelValue){
    level = Math.max(LEVEL_MIN, Math.min(LEVEL_MAX, levelValue));
    applyLevelView();
    computeLayout();
  }

  function resetGame({ newMaze=true } = {}){
    cancelWinFx();
    overlay.classList.remove("show");
    finished = false;
    moving = false;
    moveAnim = null;
    queuedDir = null;

    resetTimer();

    visited.clear();
    trail.length = 0;

    applyLevelView();
    computeLayout();

    if (newMaze || !maze){
      maze = makeMaze(cols, rows);
      goalCell = { x: cols - 1, y: rows - 1 };
    }

    player.cellX = 0;
    player.cellY = 0;
    player.fx = 0;
    player.fy = 0;

    visited.add(keyOf(0,0));
    draw();
  }

  function win(){
    if (finished) return;
    finished = true;
    moving = false;

    const elapsed = started ? (performance.now() - startAt) : 0;
    clearTimeEl.textContent = "Time: " + fmt(elapsed);

    // クリア演出
    playWinSound();
    overlay.classList.add("show");
    fxStart = performance.now();
    spawnConfetti(fxCanvas.clientWidth, parseFloat(getComputedStyle(fxCanvas).height));
    drawFx();
  }

  // =========================================================
  // Main loop (smooth animation + timer update)
  // =========================================================
  function loop(){
    // timer update
    if (started && !finished){
      timerEl.textContent = fmt(performance.now() - startAt);
    }

    // movement animation
    if (moving && moveAnim){
      const now = performance.now();
      const t = Math.min(1, (now - moveAnim.t0) / moveAnim.dur);

      // easeInOut (滑らか)
      const ease = t < 0.5 ? 2*t*t : 1 - Math.pow(-2*t + 2, 2)/2;

      player.fx = moveAnim.fromX + (moveAnim.toX - moveAnim.fromX) * ease;
      player.fy = moveAnim.fromY + (moveAnim.toY - moveAnim.fromY) * ease;

      if (t >= 1){
        // 最終座標を確定
        player.fx = moveAnim.toX;
        player.fy = moveAnim.toY;
        commitMove();
      }
    } else {
      // 非移動時はセル位置に合わせる
      player.fx = player.cellX;
      player.fy = player.cellY;
    }

    draw();
    requestAnimationFrame(loop);
  }

  // =========================================================
  // Input
  // =========================================================
  function bindDpad(){
    document.querySelectorAll(".dpad button[data-dir]").forEach(btn => {
      const dir = btn.dataset.dir;

      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        ensureAudio();
        startBgm();
        activeDir = dir;
        tryMove(dir);
        btn.setPointerCapture(e.pointerId);
      });

      const end = (e) => {
        if (e) e.preventDefault();
        activeDir = null;
      };

      btn.addEventListener("pointerup", end);
      btn.addEventListener("pointercancel", end);
      btn.addEventListener("lostpointercapture", end);
    });
  }

  function bindKeyboard(){
    window.addEventListener("keydown", (e) => {
      if (overlay.classList.contains("show")) return;

      const key = e.key;
      const map = {
        ArrowUp:"U", ArrowRight:"R", ArrowDown:"D", ArrowLeft:"L",
        w:"U", a:"L", s:"D", d:"R",
        W:"U", A:"L", S:"D", D:"R",
      };
      const dir = map[key];
      if (!dir) return;

      e.preventDefault();
      ensureAudio();
      startBgm();
      activeDir = dir;
      tryMove(dir);
    }, { passive:false });

    window.addEventListener("keyup", (e) => {
      const key = e.key;
      if (["ArrowUp","ArrowRight","ArrowDown","ArrowLeft","w","a","s","d","W","A","S","D"].includes(key)){
        activeDir = null;
      }
    });
  }

  // =========================================================
  // UI
  // =========================================================
  function fillLevelSelect(){
    levelSelect.innerHTML = "";
    for (let lv=LEVEL_MIN; lv<=LEVEL_MAX; lv++){
      const s = levelToSize(lv);
      const opt = document.createElement("option");
      opt.value = String(lv);
      opt.textContent = `Lv.${lv} (${s}×${s})`;
      levelSelect.appendChild(opt);
    }
    levelSelect.value = String(level);
  }

  loadBtn.addEventListener("click", () => {
    ensureAudio();
    startBgm();
    const lv = Number(levelSelect.value || "1");
    applyLevel(lv);
    resetGame({ newMaze:true });
  });

  startBtn.addEventListener("click", () => {
    ensureAudio();
    startBgm();
    startTimer();
  });

  resetBtn.addEventListener("click", () => {
    ensureAudio();
    startBgm();
    resetGame({ newMaze:true });
  });

  bgmBtn.addEventListener("click", () => {
    ensureAudio();
    setBgmOn(!bgmOn);
    if (bgmOn) startBgm();
  });

  nextBtn.addEventListener("click", () => {
    ensureAudio();
    startBgm();
    const next = Math.min(LEVEL_MAX, level + 1);
    applyLevel(next);
    levelSelect.value = String(level);
    resetGame({ newMaze:true });
  });

  replayBtn.addEventListener("click", () => {
    ensureAudio();
    startBgm();
    resetGame({ newMaze:true });
  });

  // =========================================================
  // Resize observer
  // =========================================================
  const ro = new ResizeObserver(() => {
    resizeCanvases();
    computeLayout();
  });
  ro.observe(stage);

  // =========================================================
  // Init
  // =========================================================
  function init(){
    resizeCanvases();

    fillLevelSelect();
    applyLevel(1);
    levelSelect.value = "1";

    resetGame({ newMaze:true });

    bindDpad();
    bindKeyboard();

    // ループ開始
    requestAnimationFrame(loop);

    // 初回ユーザー操作が来るまでBGMは開始できない場合があるため、
    // ここでは開始を試みず、ボタン操作/キー操作で開始させる。
    setBgmOn(true);
  }

  init();
})();
