// ゲーム定数
const COLS = 10;
const ROWS = 20;
const LEVEL_UP_LINES = 10;
const COLORS = {
  I: '#22d3ee', // cyan
  O: '#f59e0b', // amber
  T: '#a78bfa', // violet
  S: '#22c55e', // green
  Z: '#ef4444', // red
  J: '#60a5fa', // blue
  L: '#f97316', // orange
};
const LINE_SCORES = [0, 100, 300, 500, 800];

// DOM 参照
const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('nextCanvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const levelEl = document.getElementById('level');
const linesEl = document.getElementById('lines');
const pauseBtn = document.getElementById('pauseBtn');
const restartBtn = document.getElementById('restartBtn');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlayTitle');
const gameSelect = document.getElementById('gameSelect');
if (gameSelect) {
  gameSelect.value = 'tetris';
  gameSelect.addEventListener('change', () => {
    if (gameSelect.value === 'tictactoe') {
      window.location.href = 'index.html';
    }
  });
}

// 高DPI対応
function fitCanvas(pxW, pxH, cv, cvCtx) {
  const dpr = Math.max(1, Math.floor(window.devicePixelRatio || 1));
  cv.width = pxW * dpr;
  cv.height = pxH * dpr;
  cv.style.width = pxW + 'px';
  cv.style.height = pxH + 'px';
  cvCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// レイアウトに合わせてキャンバスサイズを調整
function resize() {
  const cssW = canvas.clientWidth | 0;
  const cssH = canvas.clientHeight | 0;
  fitCanvas(cssW, cssH, canvas, ctx);
  fitCanvas(nextCanvas.clientWidth | 0, nextCanvas.clientHeight | 0, nextCanvas, nextCtx);
  drawAll();
}
window.addEventListener('resize', () => requestAnimationFrame(resize));

// 盤面
let arena = createMatrix(COLS, ROWS); // 0: 空, 文字: ピース種別

function createMatrix(w, h) {
  const m = [];
  for (let y = 0; y < h; y++) {
    const row = new Array(w).fill(0);
    m.push(row);
  }
  return m;
}

// ピース定義
const SHAPES = {
  I: [
    [0,0,0,0],
    [1,1,1,1],
    [0,0,0,0],
    [0,0,0,0],
  ],
  O: [
    [1,1],
    [1,1],
  ],
  T: [
    [0,1,0],
    [1,1,1],
    [0,0,0],
  ],
  S: [
    [0,1,1],
    [1,1,0],
    [0,0,0],
  ],
  Z: [
    [1,1,0],
    [0,1,1],
    [0,0,0],
  ],
  J: [
    [1,0,0],
    [1,1,1],
    [0,0,0],
  ],
  L: [
    [0,0,1],
    [1,1,1],
    [0,0,0],
  ],
};

function cloneMatrix(mat) {
  return mat.map(row => row.slice());
}

function rotateMatrix(mat, dir) {
  const N = mat.length;
  const res = createMatrix(N, N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (dir > 0) {
        res[x][N - 1 - y] = mat[y][x]; // 右回転
      } else {
        res[N - 1 - x][y] = mat[y][x]; // 左回転
      }
    }
  }
  return res;
}

// 7バッグ
const TYPES = Object.keys(SHAPES);
let bag = [];
function refillBag() {
  bag = TYPES.slice();
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
}
function nextType() {
  if (bag.length === 0) refillBag();
  return bag.pop();
}

// プレイヤー（現在のピース）
const player = {
  pos: { x: 0, y: 0 },
  matrix: null,
  type: null,
};
let nextPieceType = null;

// ゲーム状態
let score = 0;
let lines = 0;
let level = 1;
let dropCounter = 0;
let dropInterval = 1000;
let lastTime = 0;
let paused = false;
let gameOver = false;

function levelToInterval(lv) {
  const base = 1000 * Math.pow(0.9, lv - 1);
  return Math.max(80, Math.floor(base));
}

function reset() {
  arena = createMatrix(COLS, ROWS);
  score = 0; lines = 0; level = 1;
  dropCounter = 0; dropInterval = levelToInterval(level);
  lastTime = 0; paused = false; gameOver = false;
  nextPieceType = nextType();
  playerReset();
  updatePanel();
  hideOverlay();
  drawAll();
}

function playerReset() {
  player.type = nextPieceType || nextType();
  player.matrix = cloneMatrix(SHAPES[player.type]);
  player.pos.y = 0;
  player.pos.x = ((COLS / 2) | 0) - ((player.matrix.length / 2) | 0);
  nextPieceType = nextType();
  if (collide(arena, player)) {
    gameOver = true;
    showOverlay('ゲームオーバー');
  }
  drawNext();
}

function collide(ar, pl) {
  const m = pl.matrix; const o = pl.pos;
  for (let y = 0; y < m.length; y++) {
    for (let x = 0; x < m[y].length; x++) {
      if (!m[y][x]) continue;
      const nx = x + o.x; const ny = y + o.y;
      if (ny < 0) continue;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ar[ny][nx]) return true;
    }
  }
  return false;
}

function merge(ar, pl) {
  const m = pl.matrix; const o = pl.pos;
  for (let y = 0; y < m.length; y++) {
    for (let x = 0; x < m[y].length; x++) {
      if (m[y][x]) ar[y + o.y][x + o.x] = pl.type;
    }
  }
}

function arenaSweep() {
  let rowCount = 0;
  for (let y = ROWS - 1; y >= 0; y--) {
    if (arena[y].every(v => v)) {
      const row = arena.splice(y, 1)[0].fill(0);
      arena.unshift(row);
      y++; // 同じyを再チェック
      rowCount++;
    }
  }
  if (rowCount > 0) {
    score += (LINE_SCORES[rowCount] || 0) * Math.max(1, level);
    lines += rowCount;
    const nextLevel = 1 + Math.floor(lines / LEVEL_UP_LINES);
    if (nextLevel !== level) {
      level = nextLevel;
      dropInterval = levelToInterval(level);
    }
    updatePanel();
  }
}

function playerDrop(soft = false) {
  player.pos.y++;
  if (collide(arena, player)) {
    player.pos.y--;
    merge(arena, player);
    arenaSweep();
    playerReset();
    if (!gameOver) drawAll();
    return true;
  } else {
    if (soft) { score += 1; updatePanel(); }
    return false;
  }
}

function hardDrop() {
  if (paused || gameOver) return;
  let dropped = 0;
  while (!playerDrop(false)) { dropped++; player.pos.y++; }
  // 上のループで1つ余分に進むので戻す
  player.pos.y--;
  // ロック
  merge(arena, player);
  score += dropped * 2;
  arenaSweep();
  playerReset();
  updatePanel();
  drawAll();
}

function playerMove(dir) {
  player.pos.x += dir;
  if (collide(arena, player)) player.pos.x -= dir;
  drawAll();
}

function playerRotate(dir) {
  const old = player.matrix;
  const rotated = rotateMatrix(old, dir);
  const posX = player.pos.x;
  let offset = 0;
  player.matrix = rotated;
  // 簡易ウォールキック
  while (collide(arena, player)) {
    offset = (offset <= 0 ? -(offset - 1) : -offset);
    player.pos.x += offset;
    if (Math.abs(offset) > 3) { // 無理なら元に戻す
      player.matrix = old;
      player.pos.x = posX;
      return;
    }
  }
  drawAll();
}

// 描画
function drawCell(x, y, color) {
  const w = canvas.clientWidth | 0;
  const h = canvas.clientHeight | 0;
  const cw = w / COLS;
  const ch = h / ROWS;
  ctx.fillStyle = color;
  ctx.fillRect(x * cw, y * ch, cw - 1, ch - 1);
}

function drawMatrix(matrix, offset, type) {
  const color = COLORS[type];
  for (let y = 0; y < matrix.length; y++) {
    for (let x = 0; x < matrix[y].length; x++) {
      if (matrix[y][x]) drawCell(x + offset.x, y + offset.y, color);
    }
  }
}

function drawArena() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // 背景グリッド風
  ctx.fillStyle = '#0a0f1c';
  ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const v = arena[y][x];
      if (v) drawCell(x, y, COLORS[v]);
    }
  }
}

function drawNext() {
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const m = SHAPES[nextPieceType];
  const size = nextCanvas.clientWidth | 0;
  const N = Math.max(m.length, 4);
  const cell = Math.floor(size / N);
  nextCtx.fillStyle = '#0a0f1c';
  nextCtx.fillRect(0, 0, nextCanvas.clientWidth, nextCanvas.clientHeight);
  nextCtx.fillStyle = COLORS[nextPieceType];
  // 中央寄せ
  const offsetX = Math.floor((size - (m[0].length * cell)) / 2);
  const offsetY = Math.floor((size - (m.length * cell)) / 2);
  for (let y = 0; y < m.length; y++) {
    for (let x = 0; x < m[y].length; x++) {
      if (!m[y][x]) continue;
      nextCtx.fillRect(offsetX + x * cell, offsetY + y * cell, cell - 1, cell - 1);
    }
  }
}

function drawAll() {
  drawArena();
  if (!gameOver) drawMatrix(player.matrix, player.pos, player.type);
}

function updatePanel() {
  scoreEl.textContent = String(score);
  levelEl.textContent = String(level);
  linesEl.textContent = String(lines);
}

// ループ
function update(time = 0) {
  if (paused || gameOver) { requestAnimationFrame(update); return; }
  const dt = time - lastTime; lastTime = time;
  dropCounter += dt;
  if (dropCounter >= dropInterval) {
    dropCounter = 0;
    if (!playerDrop(true)) {
      // 何もなし
    }
  }
  drawAll();
  requestAnimationFrame(update);
}

// 入力
document.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  switch (e.key) {
    case 'ArrowLeft':
      if (!paused && !gameOver) playerMove(-1);
      break;
    case 'ArrowRight':
      if (!paused && !gameOver) playerMove(1);
      break;
    case 'ArrowDown':
      if (!paused && !gameOver) { playerDrop(true); drawAll(); }
      break;
    case 'ArrowUp':
    case 'x': case 'X':
      if (!paused && !gameOver) playerRotate(1);
      break;
    case 'z': case 'Z':
      if (!paused && !gameOver) playerRotate(-1);
      break;
    case ' ': // Space
      e.preventDefault();
      if (!paused && !gameOver) hardDrop();
      break;
    case 'p': case 'P': togglePause(); break;
    case 'r': case 'R': reset(); break;
  }
});

pauseBtn.addEventListener('click', togglePause);
restartBtn.addEventListener('click', reset);

function showOverlay(title) {
  overlayTitle.textContent = title;
  overlay.classList.add('show');
}
function hideOverlay() { overlay.classList.remove('show'); }

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (paused) { showOverlay('一時停止'); } else { hideOverlay(); lastTime = 0; }
}

// 初期化
reset();
resize();
requestAnimationFrame(update);


