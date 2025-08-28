// =================== 可调参数 ===================
let spawnPerSecond = 2.2;   // 掉落密度（每秒生成多少个碎片，含真假）
let fakeRate = 0.35;        // 假碎片概率
let pieceMinSpeed = 140;    // 掉落速度（像素/秒）
let pieceMaxSpeed = 260;
let basketWidthRatio = 0.24;// 篮子宽度占屏幕宽度比例
let basketHeight = 16;      // 篮子高度
let basketYBottom = 58;     // 篮子距离底部像素
let catchFlashTime = 180;   // 每次接到真碎片，篮子发光时长（毫秒）

// =================== 运行时变量 ===================
let pieces = [];
let basketX;          // 篮子中心 x
let scoreTrue = 0;    // 真碎片数量
let starTips = 0;     // 0..5
let glowUntil = 0;    // 篮子发光时间戳（ms）
let gameWon = false;  // 是否完成五角星
let winT = 0;         // 胜利动画进度 0..1
let gameOver = false; // 是否游戏结束（因假碎片扣到 0）
let dpr = 1;

// 便捷：DOM
let scoreEl, tipsEl;

// 声音（用合成器，无需音频文件）
let synthGood, synthBad;

function setup() {
  dpr = window.devicePixelRatio || 1;
  createCanvas(windowWidth, windowHeight);
  pixelDensity(dpr);

  basketX = width * 0.5;
  scoreEl = document.getElementById('score');
  tipsEl  = document.getElementById('tips');

  // 初始化两个合成器：一个“叮”，一个“哔”
  synthGood = new p5.MonoSynth();
  synthBad  = new p5.MonoSynth();
  // 柔和点
  synthGood.setADSR(0.005, 0.05, 0.0, 0.02);
  synthGood.setFilter(1400, 0.7);
  synthBad.setADSR(0.003, 0.08, 0.0, 0.06);
  synthBad.setFilter(500, 0.8);
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}

function draw() {
  // 背景
  drawBg();

  // 星角进度（0..5）绘制在背景层
  drawStarProgress(starTips);

  // 只有未胜利且未 Game Over 才生成 & 更新掉落物
  if (!gameWon && !gameOver) {
    spawnPieces();
    updatePieces();
  } else {
    // 胜利或结束仍然绘制现有碎片的静态（让画面有余韵）
    for (let i = 0; i < pieces.length; i++) drawPiece(pieces[i]);
  }

  // 结局：星星变太阳 & 篮子渐隐
  if (gameWon) {
    winT = min(1, winT + deltaTime/4000); // 4 秒完成
    drawSunMorph(winT);
  }

  // 篮子（前景）
  drawBasket();

  // HUD
  scoreEl.textContent = `碎片：${scoreTrue}`;
  tipsEl.textContent = `星角：${starTips}/5`;

  // 游戏结束覆盖文字
  if (gameOver && !gameWon) {
    drawGameOverHint();
  }
}

function drawBg() {
  noStroke();
  for (let y = 0; y < height; y += 2) {
    const t = y / height;
    const c = lerpColor(color(10,16,32), color(6,9,20), t);
    fill(c);
    rect(0, y, width, 2);
  }
  // 背景微光粒子
  randomSeed(12345);
  for (let i = 0; i < 60; i++) {
    const x = noise(i*0.31, frameCount*0.002)*width;
    const y = noise(i*0.77, frameCount*0.0017)*height*0.55;
    const a = 90 + 80*sin(frameCount*0.03 + i);
    fill(255, 230, 120, a*0.3);
    circle(x, y, 1.5 + (i%3));
  }
}

function spawnPieces() {
  const expected = spawnPerSecond * (deltaTime/1000);
  let k = floor(expected);
  if (random() < (expected - k)) k++;
  for (let i = 0; i < k; i++) {
    const x = random(20, width-20);
    const speed = random(pieceMinSpeed, pieceMaxSpeed);
    const isFake = random() < fakeRate;
    pieces.push({
      x,
      y: -20,
      vy: speed,
      fake: isFake,
      turned: false, // 假碎片是否已变红
      r: 10 + random(-2, 3)
    });
  }
}

function updatePieces() {
  for (let i = pieces.length-1; i >= 0; i--) {
    const p = pieces[i];
    p.y += p.vy * (deltaTime/1000);

    // 假碎片过中线变红
    if (p.fake && !p.turned && p.y >= height*0.5) {
      p.turned = true;
    }

    // 绘制
    drawPiece(p);

    // 碰撞与出界处理
    if (!gameWon && !gameOver) checkCatch(i);
    if (p.y > height + 30) pieces.splice(i, 1);
  }
}

function drawPiece(p) {
  push();
  translate(p.x, p.y);
  noStroke();

  let colGold = color(255, 215, 110);
  let colRed = color(240, 70, 70);
  const c = (p.fake && p.turned) ? colRed : colGold;

  // 发光层
  for (let k = 3; k >= 1; k--) {
    fill(red(c), green(c), blue(c), 30*k);
    circle(0, 0, p.r * (1.6 + k*0.35));
  }

  // 主体：五角碎
  fill(c);
  beginShape();
  const R = p.r;
  for (let n = 0; n < 5; n++) {
    const a1 = -HALF_PI + n*TWO_PI/5;
    const a2 = a1 + TWO_PI/10;
    vertex(R*cos(a1), R*sin(a1));
    vertex((R*0.45)*cos(a2), (R*0.45)*sin(a2));
  }
  endShape(CLOSE);
  pop();
}

function checkCatch(idx) {
  const p = pieces[idx];
  const bw = width * basketWidthRatio;
  const bx = basketX;
  const by = height - basketYBottom; // 篮子中心 y
  const half = bw/2;

  const withinX = (p.x > bx - half) && (p.x < bx + half);
  const closeY  = (p.y > by - 24) && (p.y < by + 8);

  if (withinX && closeY) {
    if (!p.fake || (p.fake && !p.turned)) {
      // 视为“真碎片”（假未变红也算真）
      scoreTrue++;
      glowUntil = millis() + catchFlashTime;
      playGood(); // 叮
      // 每 5 个真碎片涨一个星角
      const newTips = floor(scoreTrue / 5);
      if (newTips > starTips) {
        starTips = min(5, newTips);
        if (starTips >= 5) triggerWin();
      }
    } else {
      // 接到红色假碎片：扣 1，并判断是否因此扣到 0 触发 Game Over
      const prev = scoreTrue;
      scoreTrue = max(0, scoreTrue - 1);
      playBad(); // 哔
      // 若本次扣分把“真碎片”从 >0 扣到 0，则游戏结束
      if (prev > 0 && scoreTrue === 0) {
        triggerGameOver();
      }
      // 星角回退到当前真碎片对应的档位
      const shouldTips = floor(scoreTrue / 5);
      starTips = min(starTips, shouldTips);
    }

    // 删除该碎片
    pieces.splice(idx, 1);
  }
}

function drawBasket() {
  const bw = width * basketWidthRatio;
  const x  = basketX;
  const y  = height - basketYBottom;

  // 发光强度
  let glow = 0;
  if (millis() < glowUntil) {
    glow = (glowUntil - millis()) / catchFlashTime; // 0..1
  }

  push();
  translate(x, y);

  // 光晕
  noStroke();
  fill(255, 230, 120, 100 * glow);
  rectMode(CENTER);
  rect(0, 2, bw*1.25, basketHeight*2.2, 8);

  // 篮子主体（胜利时渐隐；Game Over 时不渐隐）
  const alpha = gameWon ? map(winT, 0, 1, 255, 0) : 255;
  fill(230, 180, 90, alpha);
  rect(0, 0, bw, basketHeight, 8);

  stroke(255, 210, 120, alpha);
  strokeWeight(2);
  noFill();
  rect(0, 0, bw, basketHeight, 8);

  pop();
}

function drawStarProgress(n) {
  if (n <= 0 && !gameWon) return;

  const cx = width * 0.5;
  const cy = height * 0.33;
  const R  = min(width, height) * 0.16;

  // 背景微弱的星轮廓
  stroke(255, 230, 140, 60);
  noFill();
  push();
  translate(cx, cy);
  rotate(-PI/2);
  beginShape();
  for (let i = 0; i < 5; i++) {
    const a1 = i * TWO_PI/5;
    const a2 = a1 + TWO_PI/10;
    vertex(R*cos(a1), R*sin(a1));
    vertex((R*0.4)*cos(a2), (R*0.4)*sin(a2));
  }
  endShape(CLOSE);
  pop();

  // 已获得的“星角”逐个填充
  const gold = color(255, 215, 120);
  for (let i = 0; i < n; i++) {
    drawSingleTip(cx, cy, R, i, gold, 190);
  }

  if (gameWon) {
    const t = winT;
    const col = lerpColor(color(255, 215, 120), color(255, 240, 140), t);
    for (let i = 0; i < 5; i++) drawSingleTip(cx, cy, R*(1+0.05*t), i, col, 220);
  }
}

function drawSingleTip(cx, cy, R, tipIndex, fillCol, alpha=200) {
  push();
  translate(cx, cy);
  rotate(-PI/2 + tipIndex * TWO_PI/5);
  noStroke();
  fill(red(fillCol), green(fillCol), blue(fillCol), alpha);
  beginShape();
  vertex(0, -R);
  vertex(R*0.22, -R*0.32);
  vertex(-R*0.22, -R*0.32);
  endShape(CLOSE);
  pop();
}

function triggerWin() {
  gameWon = true;
}

function drawSunMorph(t) {
  const cx = width*0.5, cy = height*0.33;
  const baseR = min(width, height)*0.18;
  const r = lerp(baseR*0.9, baseR*1.2, t);

  noStroke();
  fill(255, lerp(215, 230, t), lerp(120, 90, t), 220);
  circle(cx, cy, r*2);

  for (let i = 0; i < 3; i++) {
    const a = map(i, 0, 2, 120, 30) * (1-t);
    fill(255, 230, 140, a);
    circle(cx, cy, r*2*(1.2 + i*0.22));
  }

  stroke(255, 240, 150, 180*t);
  strokeWeight(2);
  const rays = 18;
  const rayLen = r * (0.6 + 0.6*t);
  for (let i = 0; i < rays; i++) {
    const a = i * TWO_PI / rays + frameCount*0.003;
    const x1 = cx + cos(a) * (r*0.9);
    const y1 = cy + sin(a) * (r*0.9);
    const x2 = cx + cos(a) * (r*0.9 + rayLen);
    const y2 = cy + sin(a) * (r*0.9 + rayLen);
    line(x1, y1, x2, y2);
  }
}

function triggerGameOver() {
  gameOver = true;
}

// ======= 声音：叮 / 哔（简易合成，不占流量） =======
function playGood() {
  if (!synthGood) return;
  // 一个清亮短促的“叮”
  synthGood.play('C6', 0.5, 0, 0.08);
}
function playBad() {
  if (!synthBad) return;
  // 一个偏低的“哔”
  synthBad.play('F3', 0.6, 0, 0.12);
}

// =================== 输入：触控 & 鼠标 ===================
// 在移动端首次交互时，唤醒音频（避免自动播放策略拦截）
function ensureAudio() { if (getAudioContext().state !== 'running') userStartAudio(); }

function touchStarted() {
  ensureAudio();
  if (gameOver && !gameWon) { restartGame(); return false; }
  moveBasketTo(touches[0] ? touches[0].x : mouseX);
  return false;
}
function touchMoved()   { moveBasketTo(touches[0] ? touches[0].x : mouseX); return false; }

function mousePressed() {
  ensureAudio();
  if (gameOver && !gameWon) { restartGame(); return; }
  moveBasketTo(mouseX);
}
function mouseDragged() { moveBasketTo(mouseX); }

function moveBasketTo(x) {
  const margin = 10;
  basketX = constrain(x, margin, width - margin);
}

// 重开
function restartGame() {
  pieces = [];
  scoreTrue = 0;
  starTips = 0;
  gameWon = false;
  gameOver = false;
  winT = 0;
  glowUntil = 0;
}

// 屏幕提示：Game Over
function drawGameOverHint() {
  push();
  textAlign(CENTER, CENTER);
  noStroke();
  fill(0, 0, 0, 140);
  rect(0, 0, width, height);
  fill(255, 230, 140);
  textSize(min(36, width*0.08));
  text('游戏结束', width/2, height*0.44);
  textSize(min(20, width*0.05));
  fill(240, 200, 120, 220);
  text('轻触屏幕任意处重新开始', width/2, height*0.56);
  pop();
}