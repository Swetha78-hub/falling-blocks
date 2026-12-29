(() => {
  "use strict";

  const COLS = 10;
  const ROWS = 20;
  const BLOCK_SIZE = 32;
  const HIGH_SCORE_KEY = "falling_blocks_high_score_v1";

  const COLORS = {
    I: "#38bdf8",
    O: "#fbbf24",
    T: "#c084fc",
    S: "#4ade80",
    Z: "#fb7185",
    J: "#60a5fa",
    L: "#fb923c"
  };

  const SHAPES = {
    I: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    ],
    O: [
      [1, 1],
      [1, 1]
    ],
    T: [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0]
    ],
    S: [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0]
    ],
    Z: [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0]
    ],
    J: [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0]
    ],
    L: [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0]
    ]
  };

  const PIECE_TYPES = Object.keys(SHAPES);

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const nextCanvas = document.getElementById("next-canvas");
  const nextCtx = nextCanvas.getContext("2d");

  const scoreEl = document.getElementById("score-value");
  const highScoreEl = document.getElementById("highscore-value");
  const levelEl = document.getElementById("level-value");
  const levelSpeedEl = document.getElementById("level-speed");
  const linesEl = document.getElementById("lines-value");
  const objectiveEl = document.getElementById("objective-value");
  const stackSpaceEl = document.getElementById("stack-space-value");
  const timeEl = document.getElementById("time-value");

  const overlay = document.getElementById("overlay");
  const instructionsOverlay = document.getElementById("instructions-overlay");
  const levelsOverlay = document.getElementById("levels-overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlaySubtitle = document.getElementById("overlay-subtitle");
  const btnStart = document.getElementById("btn-start");
  const btnMute = document.getElementById("btn-mute");
  const btnPause = document.getElementById("btn-pause");
  const btnRestart = document.getElementById("btn-restart");

  const navPlay = document.getElementById("nav-play");
  const navInstructions = document.getElementById("nav-instructions");
  const navLevels = document.getElementById("nav-levels");
  const btnCloseInstructions = document.getElementById("btn-close-instructions");
  const btnCloseLevels = document.getElementById("btn-close-levels");
  const levelButtons = document.querySelectorAll(".lvl-btn");

  let board = createBoard();
  let bag = [];
  let currentPiece = null;
  let nextPiece = null;

  let score = 0;
  let highScore = Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0;
  let startingLevel = 1;
  let level = 1;
  let lines = 0;
  let comboCount = 0;
  let level1Completed = false;
  let level2Completed = false;
  let finalCompleted = false;
  let pendingNextLevel = 2;
  let remainingTime = null; // null = untimed (Level 1 Training), number = seconds
  let lastDisplayedSecond = -1;

  let gameState = "idle"; // "idle" | "playing" | "paused" | "levelcomplete" | "gameover"
  let dropTimer = 0;
  let lastTime = 0;
  let clearingRows = [];
  let clearAnimTimer = 0;
  const CLEAR_ANIM_DURATION = 220;

  let particles = [];
  let floatingTexts = [];
  let movingBlockers = [];
  let shakeTimer = 0;

  let audioCtx = null;
  let isMuted = false;

  function playTone(freq, duration, type = "sine", volume = 0.08, delay = 0) {
    if (isMuted) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume();

    const startAt = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startAt);
    gain.gain.setValueAtTime(volume, startAt);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(startAt);
    osc.stop(startAt + duration);
  }

  function playSound(eventName) {
    if (isMuted) return;
    switch (eventName) {
      case "move":
        playTone(240, 0.03, "triangle", 0.04);
        break;
      case "rotate":
        playTone(360, 0.045, "sine", 0.05);
        break;
      case "lock":
        playTone(130, 0.07, "square", 0.05);
        break;
      case "hardDrop":
        playTone(170, 0.09, "sawtooth", 0.06);
        break;
      case "clear":
        playTone(523.25, 0.08, "triangle", 0.08, 0);
        playTone(659.25, 0.08, "triangle", 0.08, 0.06);
        playTone(783.99, 0.12, "triangle", 0.09, 0.12);
        break;
      case "levelComplete":
        playTone(523.25, 0.1, "triangle", 0.09, 0);
        playTone(659.25, 0.1, "triangle", 0.09, 0.09);
        playTone(783.99, 0.1, "triangle", 0.09, 0.18);
        playTone(1046.5, 0.22, "triangle", 0.1, 0.27);
        break;
      case "gameOver":
        playTone(392, 0.14, "sawtooth", 0.07, 0);
        playTone(329.63, 0.14, "sawtooth", 0.07, 0.14);
        playTone(261.63, 0.28, "sawtooth", 0.08, 0.28);
        break;
    }
  }

  // Responsive keyboard repeat (DAS / ARR)
  const keys = {
    left: { down: false, timer: 0, repeating: false },
    right: { down: false, timer: 0, repeating: false },
    down: { down: false, timer: 0, repeating: false }
  };
  const DAS = 140;
  const ARR = 42;
  const SOFT_DROP_ARR = 35;

  function createBoard() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  }

  function refillBag() {
    const items = [...PIECE_TYPES];
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    bag.push(...items);
  }

  function getValidSpawnX(matrix, y) {
    const validXs = [];
    for (let x = -2; x < COLS + 2; x++) {
      // Ensure every occupied cell is within [0, COLS - 1]
      let inBounds = true;
      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix[r].length; c++) {
          if (matrix[r][c] && (x + c < 0 || x + c >= COLS)) {
            inBounds = false;
            break;
          }
        }
        if (!inBounds) break;
      }
      if (inBounds && !collides(matrix, x, y)) {
        validXs.push(x);
      }
    }
    if (validXs.length === 0) return null;
    return validXs[Math.floor(Math.random() * validXs.length)];
  }

  function takeFromBag() {
    if (bag.length === 0) refillBag();
    const type = bag.pop();
    const matrix = SHAPES[type].map((row) => [...row]);
    const y = type === "I" ? -1 : 0;
    const x = getValidSpawnX(matrix, y) ?? Math.floor((COLS - matrix[0].length) / 2);
    const roll = Math.random();
    const special = roll < 0.12 ? "bonus" : roll < 0.22 ? "bomb" : null;
    return {
      type,
      color: COLORS[type],
      special,
      matrix,
      x,
      y,
      visualX: x,
      visualY: y
    };
  }

  function getDropInterval() {
    if (level === 1) return 1050; // Relaxed training pace with no time pressure
    return Math.max(75, 620 - (level - 2) * 85); // Tighter timing from Level 2+
  }

  function collides(matrix, offsetX, offsetY) {
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (!matrix[r][c]) continue;
        const nx = offsetX + c;
        const ny = offsetY + r;
        if (nx < 0 || nx >= COLS || ny >= ROWS) {
          return true;
        }
        if (ny >= 0 && board[ny][nx] !== null) {
          return true;
        }
        for (const b of movingBlockers) {
          if (ny === b.row && nx >= b.col && nx < b.col + b.width) {
            return true;
          }
        }
      }
    }
    return false;
  }

  function rotateMatrix(matrix, dir) {
    const size = matrix.length;
    const rotated = Array.from({ length: size }, () => Array(size).fill(0));
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (dir > 0) {
          rotated[c][size - 1 - r] = matrix[r][c];
        } else {
          rotated[size - 1 - c][r] = matrix[r][c];
        }
      }
    }
    return rotated;
  }

  function tryRotate(dir) {
    if (!currentPiece || gameState !== "playing" || clearingRows.length > 0) return;
    if (currentPiece.type === "O") return;

    const rotated = rotateMatrix(currentPiece.matrix, dir);
    const kicks = [0, -1, 1, -2, 2];

    for (const kick of kicks) {
      if (!collides(rotated, currentPiece.x + kick, currentPiece.y)) {
        currentPiece.matrix = rotated;
        currentPiece.x += kick;
        playSound("rotate");
        return;
      }
    }
  }

  function movePiece(dx, dy) {
    if (!currentPiece || gameState !== "playing" || clearingRows.length > 0) return false;
    if (dx !== 0 && !collides(currentPiece.matrix, currentPiece.x + dx, currentPiece.y + dy)) {
      playSound("move");
    }
    if (!collides(currentPiece.matrix, currentPiece.x + dx, currentPiece.y + dy)) {
      currentPiece.x += dx;
      currentPiece.y += dy;
      return true;
    }
    return false;
  }

  function hardDrop() {
    if (!currentPiece || gameState !== "playing" || clearingRows.length > 0) return;
    let dropped = 0;
    while (!collides(currentPiece.matrix, currentPiece.x, currentPiece.y + 1)) {
      currentPiece.y += 1;
      dropped += 1;
    }
    currentPiece.visualY = currentPiece.y;
    score += dropped * 2;
    shakeTimer = 80;
    playSound("hardDrop");
    lockPiece();
  }

  function spawnParticles(row) {
    for (let c = 0; c < COLS; c++) {
      const color = board[row][c] || "#38bdf8";
      for (let i = 0; i < 3; i++) {
        particles.push({
          x: (c + 0.5) * BLOCK_SIZE,
          y: (row + 0.5) * BLOCK_SIZE,
          vx: (Math.random() - 0.5) * 220,
          vy: (Math.random() - 0.8) * 200,
          size: 3 + Math.random() * 4,
          color,
          life: 1
        });
      }
    }
  }

  function lockPiece() {
    const { matrix, x, y, color, special } = currentPiece;
    let centerBx = x;
    let centerBy = y;
    let cellCount = 0;

    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (!matrix[r][c]) continue;
        const by = y + r;
        const bx = x + c;
        if (by < 0) {
          triggerGameOver();
          return;
        }
        board[by][bx] = color;
        centerBx += bx;
        centerBy += by;
        cellCount++;
      }
    }

    if (special === "bonus") {
      const bonusPts = 250 * level;
      score += bonusPts;
      floatingTexts.push({
        text: `BONUS +${bonusPts}`,
        x: (x + 1) * BLOCK_SIZE,
        y: Math.max(1, y) * BLOCK_SIZE,
        life: 1
      });
    } else if (special === "bomb" && cellCount > 0) {
      const cx = Math.round(centerBx / cellCount);
      const cy = Math.round(centerBy / cellCount);
      let clearedNearby = 0;
      for (let rr = cy - 1; rr <= cy + 1; rr++) {
        for (let cc = cx - 1; cc <= cx + 1; cc++) {
          if (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && board[rr][cc] !== null) {
            board[rr][cc] = null;
            clearedNearby++;
          }
        }
      }
      if (clearedNearby > 0) {
        const blastPts = clearedNearby * 25 * level;
        score += blastPts;
        shakeTimer = 110;
        floatingTexts.push({
          text: `BLAST! +${blastPts}`,
          x: (cx + 0.5) * BLOCK_SIZE,
          y: Math.max(1, cy) * BLOCK_SIZE,
          life: 1
        });
      }
    }

    const fullRows = [];
    for (let r = 0; r < ROWS; r++) {
      if (board[r].every((cell) => cell !== null)) {
        fullRows.push(r);
      }
    }

    if (fullRows.length > 0) {
      clearingRows = fullRows;
      clearAnimTimer = CLEAR_ANIM_DURATION;
      fullRows.forEach(spawnParticles);
      playSound("clear");
    } else {
      comboCount = 0;
      playSound("lock");
      spawnNextPiece();
    }
    updateHUD();
  }

  function finishLineClear() {
    const clearedCount = clearingRows.length;
    clearingRows.sort((a, b) => a - b);
    for (let i = clearingRows.length - 1; i >= 0; i--) {
      board.splice(clearingRows[i], 1);
    }
    while (board.length < ROWS) {
      board.unshift(Array(COLS).fill(null));
    }

    comboCount += 1;
    const lineScores = [0, 100, 300, 500, 800];
    const basePoints = (lineScores[clearedCount] || 800) * level;
    const comboBonus = comboCount > 1 ? (comboCount - 1) * 150 * level : 0;
    const points = basePoints + comboBonus;
    score += points;
    lines += clearedCount;
    level = Math.floor(lines / 10) + 1;

    const avgRow = clearingRows.reduce((sum, r) => sum + r, 0) / clearedCount;
    const baseLabel = clearedCount === 4 ? `TETRIS! +${points}` : `+${points}`;
    const label = comboCount > 1 ? `COMBO x${comboCount}! +${points}` : baseLabel;
    floatingTexts.push({
      text: label,
      x: canvas.width / 2,
      y: (avgRow + 0.5) * BLOCK_SIZE,
      life: 1
    });

    clearingRows = [];
    clearAnimTimer = 0;

    if (level === 1 && !level1Completed && lines >= 5) {
      level1Completed = true;
      pendingNextLevel = 2;
      const bonus = 500;
      score += bonus;
      gameState = "levelcomplete";
      playSound("levelComplete");
      updateHUD();
      showOverlay(
        "LEVEL 1 COMPLETE!",
        `Great job! You cleared ${lines} lines and earned a +${bonus} bonus. Ready for Level 2?`,
        "UNLOCK LEVEL 2"
      );
      return;
    }

    if (level === 2 && !level2Completed && lines >= 15) {
      level2Completed = true;
      pendingNextLevel = 3;
      const bonus = 1000;
      score += bonus;
      gameState = "levelcomplete";
      playSound("levelComplete");
      updateHUD();
      showOverlay(
        "LEVEL 2 COMPLETE!",
        `Awesome! You cleared ${lines} lines and earned a +${bonus} bonus. Ready for Level 3?`,
        "UNLOCK LEVEL 3"
      );
      return;
    }

    if (level >= 3 && !finalCompleted && lines >= 30) {
      finalCompleted = true;
      const bonus = 2500;
      score += bonus;
      gameState = "gameover";
      updateHUD();
      showOverlay(
        "VICTORY!",
        `You cleared ${lines} lines and conquered all levels! Final Score: ${score} (+${bonus} bonus)`,
        "PLAY AGAIN"
      );
      return;
    }

    spawnNextPiece();
    updateHUD();
  }

  function spawnNextPiece() {
    currentPiece = nextPiece || takeFromBag();
    nextPiece = takeFromBag();
    dropTimer = 0;

    const spawnX = getValidSpawnX(currentPiece.matrix, currentPiece.y);
    if (spawnX === null) {
      triggerGameOver();
      return;
    }
    currentPiece.x = spawnX;
    currentPiece.visualX = spawnX;
    drawNextPiece();
  }

  function triggerGameOver(reason = "GAME OVER") {
    gameState = "gameover";
    playSound("gameOver");
    if (score > highScore) {
      highScore = score;
      localStorage.setItem(HIGH_SCORE_KEY, String(highScore));
    }
    updateHUD();
    showOverlay(reason, `Final Score: ${score}`, "PLAY AGAIN");
  }

  function showOverlay(title, subtitle, buttonText) {
    overlayTitle.textContent = title;
    overlaySubtitle.textContent = subtitle;
    btnStart.textContent = buttonText;
    overlay.classList.add("visible");
  }

  function hideOverlay() {
    overlay.classList.remove("visible");
  }

  function updateHUD() {
    if (score > highScore) {
      highScore = score;
      localStorage.setItem(HIGH_SCORE_KEY, String(highScore));
    }
    scoreEl.textContent = String(score);
    highScoreEl.textContent = String(highScore);
    levelEl.textContent = String(level);
    linesEl.textContent = String(lines);
    if (levelSpeedEl) {
      const speedLabel = level === 1 ? "Training" : level === 2 ? "Normal" : level <= 5 ? "Fast" : "Hyper";
      levelSpeedEl.textContent = `Speed: ${speedLabel}`;
    }
    if (objectiveEl) {
      if (level === 1) objectiveEl.textContent = `Goal: ${Math.min(lines, 5)} / 5 lines`;
      else if (level === 2) objectiveEl.textContent = `Goal: ${Math.min(lines, 15)} / 15 lines`;
      else objectiveEl.textContent = `Goal: ${Math.min(lines, 30)} / 30 lines`;
    }
    if (stackSpaceEl) {
      let highestRow = ROWS;
      for (let r = 0; r < ROWS; r++) {
        if (board[r].some((cell) => cell !== null)) {
          highestRow = r;
          break;
        }
      }
      stackSpaceEl.textContent = String(highestRow);
    }
    if (timeEl) {
      if (remainingTime === null) {
        timeEl.textContent = "∞";
      } else {
        const secs = Math.max(0, Math.ceil(remainingTime));
        const mins = Math.floor(secs / 60);
        const rem = secs % 60;
        timeEl.textContent = `${mins}:${String(rem).padStart(2, "0")}`;
      }
    }
  }

  function seedLevel2Obstacles() {
    // Seed 3 bottom rows with gaps to increase block density & stacking challenge
    const obstacleColors = ["#475569", "#334155", "#64748b"];
    for (let r = ROWS - 3; r < ROWS; r++) {
      let filled = 0;
      for (let c = 0; c < COLS; c++) {
        if (Math.random() < 0.55 && filled < COLS - 2) {
          board[r][c] = obstacleColors[Math.floor(Math.random() * obstacleColors.length)];
          filled++;
        } else {
          board[r][c] = null;
        }
      }
    }
  }

  function seedLevel3Obstacles() {
    // Complex alternating obstacle pattern at the bottom 4 rows
    const obstacleColors = ["#6366f1", "#4f46e5", "#4338ca"];
    for (let r = ROWS - 4; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const isGap = (r + c) % 3 === 0 || (r === ROWS - 1 && c === 4);
        board[r][c] = isGap
          ? null
          : obstacleColors[(r + c) % obstacleColors.length];
      }
    }
  }

  function seedMovingBlockers() {
    movingBlockers = [
      { row: 12, col: 0, width: 2, dir: 1, timer: 0, interval: 420, color: "#ef4444" }
    ];
    if (level >= 3) {
      movingBlockers.push(
        { row: 8, col: COLS - 2, width: 2, dir: -1, timer: 0, interval: 340, color: "#f97316" },
        { row: 5, col: 3, width: 2, dir: 1, timer: 0, interval: 280, color: "#ec4899" }
      );
    }
  }

  function startGame() {
    board = createBoard();
    bag = [];
    score = 0;
    level = startingLevel;
    lines = 0;
    comboCount = 0;
    level1Completed = startingLevel > 1;
    level2Completed = startingLevel > 2;
    finalCompleted = false;
    remainingTime = level === 1 ? null : level === 2 ? 120 : 150;
    clearingRows = [];
    particles = [];
    floatingTexts = [];
    movingBlockers = [];
    if (level === 2) {
      seedLevel2Obstacles();
      seedMovingBlockers();
    } else if (level >= 3) {
      seedLevel3Obstacles();
      seedMovingBlockers();
    }
    shakeTimer = 0;
    nextPiece = takeFromBag();
    spawnNextPiece();
    gameState = "playing";
    btnPause.textContent = "Pause";
    hideOverlay();
    updateHUD();
  }

  function togglePause() {
    if (gameState === "playing") {
      gameState = "paused";
      btnPause.textContent = "Resume";
      showOverlay("PAUSED", "Take a breather. Ready when you are.", "RESUME");
    } else if (gameState === "paused") {
      gameState = "playing";
      btnPause.textContent = "Pause";
      hideOverlay();
    }
  }

  function getGhostY() {
    let gy = currentPiece.y;
    while (!collides(currentPiece.matrix, currentPiece.x, gy + 1)) {
      gy += 1;
    }
    return gy;
  }

  function drawBlock(context, x, y, size, color, alpha = 1, special = null) {
    const px = x * size;
    const py = y * size;
    context.save();
    context.globalAlpha = alpha;
    context.fillStyle = color;
    context.fillRect(px + 1, py + 1, size - 2, size - 2);

    // Subtle top highlight for arcade depth
    context.fillStyle = "rgba(255, 255, 255, 0.22)";
    context.fillRect(px + 2, py + 2, size - 4, 4);

    // Subtle bottom shadow
    context.fillStyle = "rgba(0, 0, 0, 0.25)";
    context.fillRect(px + 2, py + size - 6, size - 4, 4);

    if (special === "bonus") {
      context.strokeStyle = "#fbbf24";
      context.lineWidth = 2;
      context.strokeRect(px + 2, py + 2, size - 4, size - 4);
    } else if (special === "bomb") {
      context.strokeStyle = "#f43f5e";
      context.lineWidth = 2;
      context.strokeRect(px + 2, py + 2, size - 4, size - 4);
    }
    context.restore();
  }

  function drawNextPiece() {
    nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
    if (!nextPiece) return;

    const previewSize = 24;
    const matrix = nextPiece.matrix;
    const cols = matrix[0].length;
    const rows = matrix.length;
    const offsetX = (nextCanvas.width / previewSize - cols) / 2;
    const offsetY = (nextCanvas.height / previewSize - rows) / 2;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (matrix[r][c]) {
          drawBlock(nextCtx, offsetX + c, offsetY + r, previewSize, nextPiece.color);
        }
      }
    }
  }

  function update(dt) {
    if (shakeTimer > 0) {
      shakeTimer = Math.max(0, shakeTimer - dt);
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += (p.vx * dt) / 1000;
      p.y += (p.vy * dt) / 1000;
      p.vy += (480 * dt) / 1000;
      p.life -= dt / 450;
      if (p.life <= 0) {
        particles.splice(i, 1);
      }
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= (36 * dt) / 1000;
      ft.life -= dt / 750;
      if (ft.life <= 0) {
        floatingTexts.splice(i, 1);
      }
    }

    if (gameState !== "playing") return;

    if (remainingTime !== null) {
      remainingTime -= dt / 1000;
      if (remainingTime <= 0) {
        remainingTime = 0;
        triggerGameOver("TIME'S UP!");
        return;
      }
      const currentSec = Math.ceil(remainingTime);
      if (currentSec !== lastDisplayedSecond) {
        lastDisplayedSecond = currentSec;
        updateHUD();
      }
    }

    if (clearingRows.length > 0) {
      clearAnimTimer -= dt;
      if (clearAnimTimer <= 0) {
        finishLineClear();
      }
      return;
    }

    // Update moving blockers (predictable horizontal patrol)
    for (const b of movingBlockers) {
      b.timer += dt;
      if (b.timer >= b.interval) {
        b.timer = 0;
        const nextCol = b.col + b.dir;
        if (nextCol < 0 || nextCol + b.width > COLS) {
          b.dir *= -1;
        } else {
          b.col = nextCol;
        }
      }
    }

    // Smooth visual interpolation for active piece
    if (currentPiece) {
      const lerpFactor = Math.min(1, dt / 45);
      currentPiece.visualX += (currentPiece.x - currentPiece.visualX) * lerpFactor;
      currentPiece.visualY += (currentPiece.y - currentPiece.visualY) * lerpFactor;
    }

    // Handle held directional keys (DAS / ARR)
    for (const dir of ["left", "right", "down"]) {
      const state = keys[dir];
      if (!state.down) continue;
      state.timer += dt;
      const threshold = state.repeating ? (dir === "down" ? SOFT_DROP_ARR : ARR) : DAS;
      if (state.timer >= threshold) {
        state.timer = 0;
        state.repeating = true;
        if (dir === "left") movePiece(-1, 0);
        if (dir === "right") movePiece(1, 0);
        if (dir === "down") {
          if (movePiece(0, 1)) {
            score += 1;
            updateHUD();
          }
        }
      }
    }

    // Gravity drop
    dropTimer += dt;
    if (dropTimer >= getDropInterval()) {
      dropTimer = 0;
      if (!movePiece(0, 1)) {
        lockPiece();
      }
    }
  }

  function render() {
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (shakeTimer > 0) {
      const mag = (shakeTimer / 80) * 3;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // Subtle grid lines
    ctx.strokeStyle = "rgba(148, 163, 184, 0.06)";
    ctx.lineWidth = 1;
    for (let c = 1; c < COLS; c++) {
      ctx.beginPath();
      ctx.moveTo(c * BLOCK_SIZE, 0);
      ctx.lineTo(c * BLOCK_SIZE, canvas.height);
      ctx.stroke();
    }
    for (let r = 1; r < ROWS; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * BLOCK_SIZE);
      ctx.lineTo(canvas.width, r * BLOCK_SIZE);
      ctx.stroke();
    }

    // Locked blocks
    for (let r = 0; r < ROWS; r++) {
      const isClearing = clearingRows.includes(r);
      const flashAlpha = isClearing
        ? Math.max(0.15, clearAnimTimer / CLEAR_ANIM_DURATION)
        : 1;

      for (let c = 0; c < COLS; c++) {
        const color = board[r][c];
        if (color) {
          drawBlock(ctx, c, r, BLOCK_SIZE, isClearing ? "#ffffff" : color, flashAlpha);
        }
      }
    }

    // Moving blockers
    for (const b of movingBlockers) {
      for (let i = 0; i < b.width; i++) {
        drawBlock(ctx, b.col + i, b.row, BLOCK_SIZE, b.color, 0.95);
      }
    }

    // Ghost & active piece
    if (currentPiece && clearingRows.length === 0 && gameState !== "idle") {
      const ghostY = getGhostY();
      const { matrix, x, visualX, visualY, color } = currentPiece;

      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix[r].length; c++) {
          if (!matrix[r][c]) continue;
          if (ghostY + r >= 0) {
            drawBlock(ctx, x + c, ghostY + r, BLOCK_SIZE, color, 0.18);
          }
          if (visualY + r >= -0.5) {
            drawBlock(ctx, visualX + c, visualY + r, BLOCK_SIZE, color, 1, currentPiece.special);
          }
        }
      }
    }

    // Particles
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      ctx.restore();
    }

    // Floating score popups
    for (const ft of floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life);
      ctx.font = "800 18px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#fbbf24";
      ctx.shadowColor = "rgba(251, 191, 36, 0.65)";
      ctx.shadowBlur = 10;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();
  }

  function gameLoop(timestamp) {
    const dt = lastTime ? Math.min(50, timestamp - lastTime) : 0;
    lastTime = timestamp;
    update(dt);
    render();
    requestAnimationFrame(gameLoop);
  }

  // Keyboard listeners
  window.addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", "Space"].includes(e.code)) {
      e.preventDefault();
    }

    if (e.code === "KeyP" || e.code === "Escape") {
      if (gameState === "playing" || gameState === "paused") {
        togglePause();
      }
      return;
    }

    if (e.code === "KeyR") {
      startGame();
      return;
    }

    if (gameState !== "playing") {
      if (e.code === "Enter" || e.code === "Space") {
        if (gameState === "idle" || gameState === "gameover") startGame();
        else if (gameState === "paused") togglePause();
      }
      return;
    }

    if (e.repeat) return;

    switch (e.code) {
      case "ArrowLeft":
      case "KeyA":
        keys.left = { down: true, timer: 0, repeating: false };
        movePiece(-1, 0);
        break;
      case "ArrowRight":
      case "KeyD":
        keys.right = { down: true, timer: 0, repeating: false };
        movePiece(1, 0);
        break;
      case "ArrowDown":
      case "KeyS":
        keys.down = { down: true, timer: 0, repeating: false };
        if (movePiece(0, 1)) {
          score += 1;
          updateHUD();
        }
        break;
      case "ArrowUp":
      case "KeyW":
      case "KeyX":
        tryRotate(1);
        break;
      case "KeyZ":
        tryRotate(-1);
        break;
      case "Space":
        hardDrop();
        break;
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      keys.left.down = false;
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      keys.right.down = false;
    } else if (e.code === "ArrowDown" || e.code === "KeyS") {
      keys.down.down = false;
    }
  });

  btnStart.addEventListener("click", () => {
    if (gameState === "paused") {
      togglePause();
    } else if (gameState === "levelcomplete") {
      level = pendingNextLevel;
      board = createBoard();
      remainingTime = level === 2 ? 120 : 150;
      if (level === 2) seedLevel2Obstacles();
      else if (level >= 3) seedLevel3Obstacles();
      seedMovingBlockers();
      gameState = "playing";
      hideOverlay();
      spawnNextPiece();
      updateHUD();
    } else {
      startGame();
    }
  });

  btnMute.addEventListener("click", () => {
    isMuted = !isMuted;
    btnMute.textContent = isMuted ? "🔇 Muted" : "🔊 Sound";
  });

  btnPause.addEventListener("click", togglePause);
  btnRestart.addEventListener("click", startGame);

  function setActiveNav(activeBtn) {
    [navPlay, navInstructions, navLevels].forEach((btn) => btn.classList.remove("active"));
    activeBtn.classList.add("active");
  }

  function closeInfoModals() {
    instructionsOverlay.classList.remove("visible");
    levelsOverlay.classList.remove("visible");
    setActiveNav(navPlay);
  }

  navPlay.addEventListener("click", closeInfoModals);

  navInstructions.addEventListener("click", () => {
    if (gameState === "playing") togglePause();
    levelsOverlay.classList.remove("visible");
    instructionsOverlay.classList.add("visible");
    setActiveNav(navInstructions);
  });

  navLevels.addEventListener("click", () => {
    if (gameState === "playing") togglePause();
    instructionsOverlay.classList.remove("visible");
    levelsOverlay.classList.add("visible");
    setActiveNav(navLevels);
  });

  btnCloseInstructions.addEventListener("click", closeInfoModals);
  btnCloseLevels.addEventListener("click", closeInfoModals);

  levelButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      levelButtons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      startingLevel = Number(btn.dataset.level) || 1;
      level = startingLevel;
      updateHUD();
    });
  });

  updateHUD();
  requestAnimationFrame(gameLoop);
})();
