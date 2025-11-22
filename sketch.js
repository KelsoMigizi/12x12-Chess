// 12x12 Chess with Territory Control Income System
// Features:
// - Territory-based income (control = line of sight between your pieces)
// - AI opponent
// - 2 moves on turn 1
// - Linked pawn mechanics
// - Economy system with shop
// - ðŸŸ PennyGup AI Training System

import { PennyGupTrainer } from './pennygup-trainer-v2.js';

const COLS = 12, ROWS = 12;
let S; // cell size
let board; // 2D array of pieces
let selected = null;
let legalMoves = [];
let turn = 'w';

// Turn tracking
let turnNumber = 0;
let movesThisTurn = 0;
let maxMovesThisTurn = 1;

// Game End State
let gameOver = false;
let winner = null;

// UI Layout constants
const SIDEBAR_WIDTH = 300;
const BOARD_PADDING = 20;

// linking state (right-click)
let linkAnchor = null;
let linkPartner = null;
let linkedLegalMoves = [];

// Economy globals
let gold = { w: 250, b: 250 };
const BASE_INCOME = 2.5; // Base income per turn (reduced by 10x)
const TERRITORY_INCOME = 5; // Income per controlled square
const CAPTURE_GOLD = 30;
const PASS_BONUS = 25;

const MOVE_COST = { p:10, n:30, b:30, r:40, d:70, q:80, k:0 }; // Movement halved
const BUY_COST = { p:80, n:320, b:320, r:480, d:800, q:960 }; // Purchases unchanged
const UNPAID_DEFECT_CHANCE = 0.4;
const PIECE_VALUE = { p:100, n:320, b:330, r:500, d:750, q:900, k:20000 };

// UI / mode state
let unpaidMoveMode = false;
let shopOpen = false;
let shopSelected = null;
let shopSpawnHighlight = [];
let aiEnabled = false;

// Calculated UI Layout Positions
let uiLayout = {};

// Territory control visualization
let territoryMap = { w: [], b: [] };

// PennyGup AI trainer (initialized in setup)
let pennyGupTrainer = null;

// Make p5 functions global for module context
window.setup = setup;
window.draw = draw;
window.windowResized = windowResized;
window.mousePressed = mousePressed;

function setup() {
  const holder = document.getElementById('sketch-holder') || document.body;
  const dims = calcCanvasDimensions();
  const canvas = createCanvas(dims.width, dims.height);
  canvas.parent(holder);
  canvas.elt.oncontextmenu = (e) => false;
  S = dims.boardSize / COLS;
  textFont('Arial');
  initBoard();
  calculateUILayout();
  
  // Initialize PennyGup trainer
  const gameEngineProxy = {
    initBoard: () => initBoard(),
    computeLegalMoves: (x, y) => computeLegalMoves(x, y),
    tryMovePiece: (sx, sy, tx, ty, opts) => tryMovePiece(sx, sy, tx, ty, opts),
    buyPiece: (type, x, y) => buyPiece(type, x, y),
    passTurn: () => passTurn(),
    get board() { return board; },
    get gold() { return gold; },
    get turn() { return turn; },
    get turnNumber() { return turnNumber; },
    get gameOver() { return gameOver; },
    get winner() { return winner; },
    set winner(val) { winner = val; },
    set gameOver(val) { gameOver = val; }
  };
  
  pennyGupTrainer = new PennyGupTrainer(gameEngineProxy);
  window.pennyGupTrainer = pennyGupTrainer; // Make globally accessible
  
  console.log('ðŸŽ® Chess game + PennyGup trainer ready!');
}

function calcCanvasDimensions() {
  const pad = 20;
  const maxHeight = windowHeight - pad;
  const maxWidth = windowWidth - pad;
  let boardSize = Math.min(maxHeight, maxWidth - SIDEBAR_WIDTH - BOARD_PADDING);
  boardSize = Math.max(boardSize, 320);
  return {
    width: boardSize + SIDEBAR_WIDTH + BOARD_PADDING,
    height: boardSize,
    boardSize: boardSize
  };
}

function windowResized() {
  const dims = calcCanvasDimensions();
  resizeCanvas(dims.width, dims.height);
  S = dims.boardSize / COLS;
  calculateUILayout();
}

function calculateUILayout() {
  let yPos = 20;
  yPos += 75;
  yPos += 25 + 35 + 50;
  yPos += 25;

  const passBtn = { x: 20, y: yPos, w: SIDEBAR_WIDTH - 40, h: 40 };
  yPos += 50;

  const shopBtn = { x: 20, y: yPos, w: SIDEBAR_WIDTH - 40, h: 40 };
  yPos += 50;

  const aiBtn = { x: 20, y: yPos, w: SIDEBAR_WIDTH - 40, h: 40 };
  yPos += 50;

  const unpaidBtn = { x: 20, y: yPos, w: SIDEBAR_WIDTH - 40, h: 40 };
  yPos += 45;

  if (unpaidMoveMode) yPos += 20;
  yPos += 15;

  let shopItems = [];
  if (shopOpen) {
    yPos += 25;
    yPos += 20;
    const types = ['p', 'n', 'b', 'r', 'd', 'q'];
    const names = ['Pawn', 'Knight', 'Bishop', 'Rook', 'Dragonfly', 'Queen'];
    for(let i=0; i<types.length; i++) {
      shopItems.push({
        type: types[i],
        name: names[i],
        cost: BUY_COST[types[i]],
        rect: { x: 20, y: yPos, w: SIDEBAR_WIDTH - 40, h: 36 }
      });
      yPos += 42;
    }
  }

  uiLayout = { passBtn, shopBtn, aiBtn, unpaidBtn, shopItems };
}

function initBoard() {
  gameOver = false;
  winner = null;
  turnNumber = 0;
  movesThisTurn = 0;
  maxMovesThisTurn = 2; // First turn gets 2 moves!
  
  // CRITICAL: Reset gold for fresh economy each game
  gold = { w: 250, b: 250 };
  
  board = Array.from({ length: COLS }, () => Array(ROWS).fill(null));
  function place(col, row, type, color) {
    board[col][row] = new Piece(type, color, col, row);
  }

  const backOrder = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];

  // White centered (2..9)
  for (let i = 0; i < 8; i++) {
    const col = 2 + i;
    place(col, 0, backOrder[i], 'w');
    place(col, 1, 'p', 'w');
  }

  // Black mirrored top (2..9)
  for (let i = 0; i < 8; i++) {
    const col = 2 + i;
    place(col, 11, backOrder[i], 'b');
    place(col, 10, 'p', 'b');
  }

  // Flank pawns
  const flankCols = [0, 1, 10, 11];
  for (const c of flankCols) {
    place(c, 1, 'p', 'w');
    place(c, 10, 'p', 'b');
  }

  // Dragonflies in corners
  place(0, 0, 'd', 'w');
  place(11, 0, 'd', 'w');
  place(0, 11, 'd', 'b');
  place(11, 11, 'd', 'b');

  turn = 'w';
  selected = null;
  legalMoves = [];
  clearLinking();
  calculateTerritoryControl();
  startTurn(turn);
}

function draw() {
  calculateUILayout();
  background(25, 30, 40);
  
  push();
  drawBoard();
  drawPieces();
  pop();
  
  push();
  translate(width - SIDEBAR_WIDTH, 0);
  drawSidebar();
  pop();

  if (gameOver) {
    fill(0, 0, 0, 200);
    rect(0, 0, width, height);
    fill(winner === 'w' ? 255 : 200);
    textSize(60);
    textAlign(CENTER, CENTER);
    text((winner === 'w' ? "WHITE" : "BLACK") + " WINS!", width/2, height/2);
    textSize(20);
    text("Click sidebar to restart", width/2, height/2 + 50);
  }
}

function drawBoard() {
  const boardSize = width - SIDEBAR_WIDTH - BOARD_PADDING;
  fill(45, 50, 60);
  noStroke();
  rect(0, 0, boardSize, height);
  
  stroke(80);
  for (let x = 0; x < COLS; x++) {
    for (let y = 0; y < ROWS; y++) {
      const gx = x * S;
      const gy = (ROWS - 1 - y) * S;
      
      // Base checkerboard pattern
      if ((x + y) % 2 === 0) {
        fill(220, 210, 190);
      } else {
        fill(140, 110, 80);
      }
      rect(gx, gy, S, S);
      
      // Territory control overlay on top
      const inWhiteTerritory = territoryMap.w.some(sq => sq.x === x && sq.y === y);
      const inBlackTerritory = territoryMap.b.some(sq => sq.x === x && sq.y === y);
      
      if (inWhiteTerritory && !board[x][y]) {
        noStroke();
        fill(100, 150, 255, 80);
        rect(gx, gy, S, S);
        stroke(80);
      } else if (inBlackTerritory && !board[x][y]) {
        noStroke();
        fill(255, 100, 100, 80);
        rect(gx, gy, S, S);
        stroke(80);
      }

      noStroke();
      fill(255, 255, 255, 180);
      textSize(Math.max(10, S * 0.14));
      textAlign(LEFT, BOTTOM);
      if (y === 0) text(String.fromCharCode(65 + x), gx + 3, gy + S - 2);
      textAlign(LEFT, TOP);
      if (x === 0) text((y + 1).toString(), gx + 3, gy + 3);
      stroke(80);
    }
  }

  if (selected) {
    const [sx, sy] = selected;
    noFill();
    strokeWeight(3);
    stroke(255, 200, 0);
    rect(sx * S + 2, (ROWS - 1 - sy) * S + 2, S - 4, S - 4);
    strokeWeight(1);
  }

  for (const m of legalMoves) {
    const gx = m.x * S + S / 2;
    const gy = (ROWS - 1 - m.y) * S + S / 2;
    noStroke();
    if (board[m.x][m.y] && board[m.x][m.y].color !== turn) {
      fill(200, 30, 30, 180);
      ellipse(gx, gy, S * 0.65);
    } else {
      fill(50, 180, 50, 180);
      ellipse(gx, gy, S * 0.28);
    }
  }

  if (linkAnchor) {
    noFill();
    strokeWeight(3);
    stroke(60, 140, 220);
    rect(linkAnchor.x * S + 3, (ROWS - 1 - linkAnchor.y) * S + 3, S - 6, S - 6);
    strokeWeight(1);
  }
  if (linkPartner) {
    noFill();
    strokeWeight(3);
    stroke(60, 140, 220);
    rect(linkPartner.x * S + 3, (ROWS - 1 - linkPartner.y) * S + 3, S - 6, S - 6);
    strokeWeight(1);

    for (const m of linkedLegalMoves) {
      const d = m.d;
      const dir = (turn === 'w') ? 1 : -1;
      const t1x = linkAnchor.x, t1y = linkAnchor.y + dir * d;
      const t2x = linkPartner.x, t2y = linkPartner.y + dir * d;
      noStroke();
      fill(80, 200, 120, 200);
      const r = S * 0.22;
      ellipse(t1x * S + S / 2, (ROWS - 1 - t1y) * S + S / 2, r);
      ellipse(t2x * S + S / 2, (ROWS - 1 - t2y) * S + S / 2, r);
      fill(10);
      textSize(Math.max(10, S * 0.14));
      textAlign(CENTER, CENTER);
      text(d.toString(), t1x * S + S / 2, (ROWS - 1 - t1y) * S + S / 2);
    }
  }

  if (shopOpen && shopSelected && shopSpawnHighlight.length) {
    noStroke();
    fill(200, 200, 60, 120);
    for (const cell of shopSpawnHighlight) {
      rect(cell.x * S + 4, (ROWS - 1 - cell.y) * S + 4, S - 8, S - 8);
    }
  }
}

function drawPieces() {
  for (let x = 0; x < COLS; x++) {
    for (let y = 0; y < ROWS; y++) {
      const p = board[x][y];
      if (!p) continue;
      push();
      translate(x * S + S / 2, (ROWS - 1 - y) * S + S / 2);
      const fillCol = p.color === 'w' ? color(235, 235, 220) : color(30, 30, 35);
      const strokeCol = p.color === 'w' ? color(20) : color(220);
      stroke(strokeCol);
      strokeWeight(max(1.5, S * 0.035));
      strokeJoin(ROUND);
      drawPieceShape(p.type, fillCol);
      pop();
    }
  }
}

function drawPieceShape(type, fillCol) {
  fill(fillCol);
  
  switch (type) {
    case 'd': // Dragonfly
      push();
      translate(0, S * 0.1);
      ellipse(0, 0, S * 0.15, S * 0.6);
      ellipse(0, -S * 0.25, S * 0.2);
      
      fill(fillCol.levels[0] > 128 ? 235 : 150, 180);
      noStroke();
      beginShape();
      vertex(0, -S * 0.05);
      vertex(-S * 0.45, -S * 0.1);
      vertex(-S * 0.25, S * 0.05);
      endShape(CLOSE);
      
      beginShape();
      vertex(0, -S * 0.05);
      vertex(S * 0.45, -S * 0.1);
      vertex(S * 0.25, S * 0.05);
      endShape(CLOSE);
      
      beginShape();
      vertex(0, S * 0.1);
      vertex(-S * 0.35, S * 0.2);
      vertex(-S * 0.2, S * 0.3);
      endShape(CLOSE);
      
      beginShape();
      vertex(0, S * 0.1);
      vertex(S * 0.35, S * 0.2);
      vertex(S * 0.2, S * 0.3);
      endShape(CLOSE);
      
      stroke(fillCol.levels[0] > 128 ? 20 : 220);
      strokeWeight(max(1.5, S * 0.035));
      fill(fillCol);
      ellipse(0, 0, S * 0.15, S * 0.6);
      ellipse(0, -S * 0.25, S * 0.2);
      pop();
      break;
      
    case 'p':
      rectMode(CENTER);
      rect(0, S*0.35, S*0.5, S*0.15, 4);
      beginShape();
      vertex(-S*0.15, S*0.3);
      bezierVertex(-S*0.1, S*0.1, -S*0.05, 0, -S*0.08, -S*0.1);
      vertex(S*0.08, -S*0.1);
      bezierVertex(S*0.05, 0, S*0.1, S*0.1, S*0.15, S*0.3);
      endShape(CLOSE);
      ellipse(0, -S*0.1, S*0.22, S*0.08);
      ellipse(0, -S*0.22, S*0.28);
      break;
      
    case 'r':
      push();
      rectMode(CENTER);
      rect(0, S*0.35, S*0.55, S*0.15, 2);
      rect(0, S*0.15, S*0.35, S*0.35);
      beginShape();
      vertex(-S*0.175, -S*0.025);
      vertex(-S*0.25, -S*0.25);
      vertex(S*0.25, -S*0.25);
      vertex(S*0.175, -S*0.025);
      endShape(CLOSE);
      rect(0, -S*0.25, S*0.08, S*0.12);
      rect(-S*0.2, -S*0.25, S*0.08, S*0.12);
      rect(S*0.2, -S*0.25, S*0.08, S*0.12);
      pop();
      break;
      
    case 'n':
      push();
      translate(0, S*0.1);
      beginShape();
      vertex(-S*0.25, S*0.25);
      vertex(S*0.25, S*0.25);
      bezierVertex(S*0.15, S*0.1, S*0.2, -S*0.1, S*0.1, -S*0.3);
      vertex(S*0.05, -S*0.45);
      vertex(-S*0.05, -S*0.35);
      bezierVertex(-S*0.15, -S*0.35, -S*0.25, -S*0.25, -S*0.3, -S*0.1);
      vertex(-S*0.2, -S*0.05);
      bezierVertex(-S*0.1, -S*0.05, -S*0.1, S*0.15, -S*0.25, S*0.25);
      endShape(CLOSE);
      fill(fillCol.levels[0] > 128 ? 20 : 235);
      ellipse(-S*0.12, -S*0.2, S*0.04);
      pop();
      break;
      
    case 'b':
      push();
      rectMode(CENTER);
      rect(0, S*0.35, S*0.5, S*0.12, 3);
      beginShape();
      vertex(-S*0.15, S*0.3);
      bezierVertex(-S*0.25, 0, -S*0.1, -S*0.35, 0, -S*0.45);
      bezierVertex(S*0.1, -S*0.35, S*0.25, 0, S*0.15, S*0.3);
      endShape(CLOSE);
      noFill();
      stroke(fillCol.levels[0] > 128 ? 20 : 220);
      strokeWeight(S*0.03);
      line(-S*0.05, -S*0.35, S*0.05, -S*0.15);
      line(0, -S*0.45, 0, -S*0.5);
      fill(fillCol);
      rectMode(CENTER);
      rect(0, 0, S*0.2, S*0.05);
      pop();
      break;
      
    case 'q':
      push();
      rectMode(CENTER);
      rect(0, S*0.38, S*0.6, S*0.12, 3);
      beginShape();
      vertex(-S*0.2, S*0.32);
      bezierVertex(-S*0.1, S*0.1, -S*0.05, 0, -S*0.1, -S*0.1);
      vertex(S*0.1, -S*0.1);
      bezierVertex(S*0.05, 0, S*0.1, S*0.1, S*0.2, S*0.32);
      endShape(CLOSE);
      ellipse(0, -S*0.1, S*0.3, S*0.1);
      beginShape();
      vertex(-S*0.15, -S*0.1);
      vertex(-S*0.25, -S*0.35);
      vertex(-S*0.08, -S*0.15);
      vertex(0, -S*0.4);
      vertex(S*0.08, -S*0.15);
      vertex(S*0.25, -S*0.35);
      vertex(S*0.15, -S*0.1);
      endShape(CLOSE);
      pop();
      break;
      
    case 'k':
      push();
      rectMode(CENTER);
      rect(0, S*0.38, S*0.6, S*0.12, 3);
      beginShape();
      vertex(-S*0.2, S*0.32);
      bezierVertex(-S*0.15, 0, -S*0.2, -S*0.2, -S*0.1, -S*0.25);
      vertex(S*0.1, -S*0.25);
      bezierVertex(S*0.2, -S*0.2, S*0.15, 0, S*0.2, S*0.32);
      endShape(CLOSE);
      translate(0, -S*0.35);
      rect(0, 0, S*0.1, S*0.25);
      rect(0, -S*0.02, S*0.25, S*0.1);
      pop();
      break;
      
    default:
      ellipse(0, 0, S * 0.7);
      break;
  }
}

function drawSidebar() {
  fill(35, 40, 50);
  noStroke();
  rect(0, 0, SIDEBAR_WIDTH, height);
  
  stroke(60, 65, 75);
  strokeWeight(2);
  line(0, 0, 0, height);
  strokeWeight(1);
  
  let yPos = 20;
  
  noStroke();
  fill(255);
  textSize(16);
  textAlign(LEFT, TOP);
  text("CURRENT TURN", 20, yPos);
  yPos += 25;
  
  const turnColor = turn === 'w' ? color(245, 245, 245) : color(40, 40, 40);
  const turnBg = turn === 'w' ? color(40) : color(200);
  fill(turnBg);
  rect(20, yPos, SIDEBAR_WIDTH - 40, 35, 8);
  fill(turnColor);
  textSize(20);
  textAlign(CENTER, CENTER);
  text(turn === 'w' ? 'WHITE' : 'BLACK', SIDEBAR_WIDTH/2, yPos + 17);
  yPos += 50;
  
  fill(255);
  textSize(16);
  textAlign(LEFT, TOP);
  text("TREASURY", 20, yPos);
  yPos += 25;
  
  fill(50, 50, 60);
  rect(20, yPos, SIDEBAR_WIDTH - 40, 30, 6);
  fill(255, 215, 0);
  textSize(14);
  textAlign(LEFT, TOP);
  text("â¬œ White: " + gold.w + " gold", 30, yPos + 8);
  yPos += 35;
  
  fill(50, 50, 60);
  rect(20, yPos, SIDEBAR_WIDTH - 40, 30, 6);
  fill(255, 215, 0);
  text("â¬› Black: " + gold.b + " gold", 30, yPos + 8);
  yPos += 35;
  
  // Territory control display with weighted values
  fill(180);
  textSize(11);
  textAlign(LEFT, TOP);
  
  // Calculate weighted territory for display
  let whiteWeighted = 0;
  territoryMap.w.forEach(sq => {
    const depth = sq.y / ROWS;
    whiteWeighted += (0.5 + depth);
  });
  let blackWeighted = 0;
  territoryMap.b.forEach(sq => {
    const depth = 1 - sq.y / ROWS;
    blackWeighted += (0.5 + depth);
  });
  
  text("Territory: â¬œ" + territoryMap.w.length + " (Ã—" + whiteWeighted.toFixed(1) + ") â¬›" + territoryMap.b.length + " (Ã—" + blackWeighted.toFixed(1) + ")", 30, yPos);
  yPos += 25;
  
  // Moves remaining display
  fill(200, 200, 100);
  textSize(12);
  text("Moves left: " + (maxMovesThisTurn - movesThisTurn), 30, yPos);
  yPos += 25;
  
  fill(255);
  textSize(16);
  textAlign(LEFT, TOP);
  text("ACTIONS", 20, yPos);
  yPos += 25;
  
  const pb = uiLayout.passBtn;
  if (isMouseOverButton(pb)) fill(140, 220, 140);
  else fill(100, 180, 100);
  rect(pb.x, pb.y, pb.w, pb.h, 6);
  fill(255);
  textSize(14);
  textAlign(CENTER, CENTER);
  text("PASS TURN (+25 gold)", SIDEBAR_WIDTH/2, pb.y + pb.h/2);
  
  const sb = uiLayout.shopBtn;
  if (shopOpen) fill(220, 180, 80);
  else if (isMouseOverButton(sb)) fill(180, 160, 100);
  else fill(140, 120, 60);
  rect(sb.x, sb.y, sb.w, sb.h, 6);
  fill(255);
  text(shopOpen ? "CLOSE SHOP" : "OPEN SHOP", SIDEBAR_WIDTH/2, sb.y + sb.h/2);

  const ab = uiLayout.aiBtn;
  if (aiEnabled) fill(100, 150, 255);
  else if (isMouseOverButton(ab)) fill(100, 100, 120);
  else fill(80, 80, 100);
  rect(ab.x, ab.y, ab.w, ab.h, 6);
  fill(255);
  text(aiEnabled ? "CPU OPPONENT: ON" : "CPU OPPONENT: OFF", SIDEBAR_WIDTH/2, ab.y + ab.h/2);
  
  const ub = uiLayout.unpaidBtn;
  if (unpaidMoveMode) fill(200, 60, 60);
  else if (isMouseOverButton(ub)) fill(120, 120, 140);
  else fill(80, 80, 100);
  rect(ub.x, ub.y, ub.w, ub.h, 6);
  fill(255);
  text(unpaidMoveMode ? "RISKY MODE: ON" : "RISKY MODE: OFF", SIDEBAR_WIDTH/2, ub.y + ub.h/2);
  
  // PennyGup Training Section
  let pennyY = ub.y + ub.h + (unpaidMoveMode ? 35 : 15);
  fill(255);
  textSize(16);
  textAlign(LEFT, TOP);
  text("ðŸŸ PENNYGUP TRAINING", 20, pennyY);
  pennyY += 25;
  
  fill(180);
  textSize(11);
  text("Train AI through self-play", 20, pennyY);
  pennyY += 20;
  
  // Training buttons
  const trainBtn = { x: 20, y: pennyY, w: (SIDEBAR_WIDTH - 50) / 2, h: 35 };
  const stopBtn = { x: trainBtn.x + trainBtn.w + 10, y: pennyY, w: trainBtn.w, h: 35 };
  
  if (isMouseOverButton(trainBtn)) fill(100, 180, 100);
  else fill(80, 150, 80);
  rect(trainBtn.x, trainBtn.y, trainBtn.w, trainBtn.h, 6);
  fill(255);
  textSize(12);
  textAlign(CENTER, CENTER);
  text("Train 100", trainBtn.x + trainBtn.w/2, trainBtn.y + trainBtn.h/2);
  
  if (isMouseOverButton(stopBtn)) fill(200, 100, 100);
  else fill(150, 80, 80);
  rect(stopBtn.x, stopBtn.y, stopBtn.w, stopBtn.h, 6);
  fill(255);
  text("Stop", stopBtn.x + stopBtn.w/2, stopBtn.y + stopBtn.h/2);
  
  pennyY += 45;
  
  // Save/Export buttons (smaller)
  const saveBtn = { x: 20, y: pennyY, w: (SIDEBAR_WIDTH - 60) / 3, h: 30 };
  const exportBtn = { x: saveBtn.x + saveBtn.w + 10, y: pennyY, w: saveBtn.w, h: 30 };
  const resetBtn = { x: exportBtn.x + exportBtn.w + 10, y: pennyY, w: saveBtn.w, h: 30 };
  
  if (isMouseOverButton(saveBtn)) fill(100, 150, 200);
  else fill(80, 120, 160);
  rect(saveBtn.x, saveBtn.y, saveBtn.w, saveBtn.h, 4);
  fill(255);
  textSize(10);
  text("Save", saveBtn.x + saveBtn.w/2, saveBtn.y + saveBtn.h/2);
  
  if (isMouseOverButton(exportBtn)) fill(120, 160, 100);
  else fill(100, 130, 80);
  rect(exportBtn.x, exportBtn.y, exportBtn.w, exportBtn.h, 4);
  fill(255);
  text("Export", exportBtn.x + exportBtn.w/2, exportBtn.y + exportBtn.h/2);
  
  if (isMouseOverButton(resetBtn)) fill(180, 80, 80);
  else fill(140, 60, 60);
  rect(resetBtn.x, resetBtn.y, resetBtn.w, resetBtn.h, 4);
  fill(255);
  text("Reset", resetBtn.x + resetBtn.w/2, resetBtn.y + resetBtn.h/2);
  
  pennyY += 40;
  
  // Training stats (if available)
  if (window.pennyGupTrainer) {
    fill(50, 50, 60);
    rect(20, pennyY, SIDEBAR_WIDTH - 40, 60, 6);
    fill(255);
    textSize(11);
    textAlign(LEFT, TOP);
    const trainer = window.pennyGupTrainer;
    text(`Games: ${trainer.totalGames}`, 30, pennyY + 8);
    const gStats = trainer.guppyGambit.getStats();
    const mStats = trainer.minnowMind.getStats();
    text(`ðŸŸ GuppyGambit: ${gStats.wins}W ${gStats.losses}L`, 30, pennyY + 25);
    text(`ðŸ  MinnowMind: ${mStats.wins}W ${mStats.losses}L`, 30, pennyY + 42);
  }
  
  if (unpaidMoveMode) {
    fill(255, 100, 100);
    textSize(11);
    textAlign(LEFT, TOP);
    text("âš  40% chance pieces defect!", 20, ub.y + ub.h + 5);
  }
  
  if (shopOpen) {
    drawShopPanel();
  } else {
    let infoY = ub.y + ub.h + (unpaidMoveMode ? 35 : 15);
    drawGameInfo(infoY);
  }
}

function drawShopPanel() {
  let startY = uiLayout.shopItems[0].rect.y - 45;
  fill(255);
  textSize(16);
  textAlign(LEFT, TOP);
  text("UNIT SHOP", 20, startY);
  fill(180);
  textSize(11);
  text("Click unit, then click board", 20, startY + 25);
  
  for (let item of uiLayout.shopItems) {
    const btn = item.rect;
    const canAfford = gold[turn] >= item.cost;
    if (shopSelected === item.type) fill(100, 200, 120);
    else if (!canAfford) fill(60, 60, 70);
    else if (isMouseOverButton(btn)) fill(90, 90, 110);
    else fill(70, 70, 85);
    rect(btn.x, btn.y, btn.w, btn.h, 4);
    fill(canAfford ? 255 : 120);
    textSize(13);
    textAlign(LEFT, CENTER);
    text(item.name, 30, btn.y + btn.h/2);
    textAlign(RIGHT, CENTER);
    text(item.cost + " gold", SIDEBAR_WIDTH - 30, btn.y + btn.h/2);
  }
  
  const last = uiLayout.shopItems[uiLayout.shopItems.length-1];
  fill(150);
  textSize(10);
  textAlign(LEFT, TOP);
  text("Units spawn on back 2 rows", 20, last.rect.y + last.rect.h + 10);
}

function drawGameInfo(startY) {
  let yPos = startY;
  fill(255);
  textSize(16);
  textAlign(LEFT, TOP);
  text("CONTROLS", 20, yPos);
  yPos += 25;
  fill(180);
  textSize(12);
  textAlign(LEFT, TOP);
  const controls = [
    "LEFT CLICK: Select & move",
    "RIGHT CLICK: Link pawns",
    "Turn 1: Get 2 moves!",
    "",
    "INCOME SYSTEM:",
    "â€¢ Base: +25 gold/turn",
    "â€¢ Territory: +5/square",
    "â€¢ Territory = line of sight",
    "  between your pieces",
    "",
    "WIN: Capture enemy King"
  ];
  for (let line of controls) {
    if (line === "") {
      yPos += 8;
    } else if (line.startsWith("INCOME") || line.startsWith("WIN")) {
      fill(255);
      text(line, 20, yPos);
      fill(180);
      yPos += 18;
    } else {
      text(line, 20, yPos);
      yPos += 16;
    }
  }
}

function isMouseOverButton(btn) {
  if (!btn) return false;
  const mx = mouseX - (width - SIDEBAR_WIDTH);
  const my = mouseY;
  return mx >= btn.x && mx <= btn.x + btn.w &&
         my >= btn.y && my <= btn.y + btn.h;
}

function mousePressed() {
  if (gameOver) {
    initBoard();
    return;
  }
  if (mouseX >= width - SIDEBAR_WIDTH) {
    handleSidebarClick();
    return;
  }
  handleBoardClick();
}

function handleSidebarClick() {
  const mx = mouseX - (width - SIDEBAR_WIDTH);
  const my = mouseY;
  function hit(btn) {
    return mx >= btn.x && mx <= btn.x + btn.w && my >= btn.y && my <= btn.y + btn.h;
  }
  if (hit(uiLayout.passBtn)) { passTurn(); return; }
  if (hit(uiLayout.shopBtn)) {
    shopOpen = !shopOpen;
    shopSelected = null;
    recalcShopSpawns();
    return;
  }
  if (hit(uiLayout.unpaidBtn)) { unpaidMoveMode = !unpaidMoveMode; return; }
  if (hit(uiLayout.aiBtn)) {
    aiEnabled = !aiEnabled;
    if (aiEnabled && turn === 'b' && movesThisTurn === 0) setTimeout(makeAIMove, 500);
    return;
  }
  
  // PennyGup training buttons
  const pennyY = uiLayout.unpaidBtn.y + uiLayout.unpaidBtn.h + (unpaidMoveMode ? 35 : 15) + 45;
  const trainBtn = { x: 20, y: pennyY, w: (SIDEBAR_WIDTH - 50) / 2, h: 35 };
  const stopBtn = { x: trainBtn.x + trainBtn.w + 10, y: pennyY, w: trainBtn.w, h: 35 };
  
  if (hit(trainBtn)) {
    if (pennyGupTrainer) {
      pennyGupTrainer.runBatch(100, 10); // Train 100 games, display every 10th
    }
    return;
  }
  
  if (hit(stopBtn)) {
    if (pennyGupTrainer) {
      pennyGupTrainer.stop();
    }
    return;
  }
  
  // Save/Export/Reset buttons
  const saveBtn = { x: 20, y: pennyY + 45, w: (SIDEBAR_WIDTH - 60) / 3, h: 30 };
  const exportBtn = { x: saveBtn.x + saveBtn.w + 10, y: pennyY + 45, w: saveBtn.w, h: 30 };
  const resetBtn = { x: exportBtn.x + exportBtn.w + 10, y: pennyY + 45, w: saveBtn.w, h: 30 };
  
  if (hit(saveBtn)) {
    if (pennyGupTrainer) {
      pennyGupTrainer.downloadData();
    }
    return;
  }
  
  if (hit(exportBtn)) {
    if (pennyGupTrainer) {
      pennyGupTrainer.exportStats();
    }
    return;
  }
  
  if (hit(resetBtn)) {
    if (pennyGupTrainer) {
      pennyGupTrainer.resetTraining();
    }
    return;
  }
  
  if (shopOpen) {
    for (let item of uiLayout.shopItems) {
      if (hit(item.rect)) {
        if (gold[turn] >= item.cost) {
          shopSelected = item.type;
          recalcShopSpawns();
        }
        return;
      }
    }
  }
}

function handleBoardClick() {
  if (turn === 'b' && aiEnabled) return;
  
  const mx = floor(mouseX / S);
  const my = ROWS - 1 - floor(mouseY / S);
  if (mx < 0 || mx >= COLS || my < 0 || my >= ROWS) return;
  
  if (mouseButton === LEFT) {
    if (shopOpen && shopSelected) {
      if (buyPiece(shopSelected, mx, my)) {
        shopOpen = false;
        shopSelected = null;
        shopSpawnHighlight = [];
      }
      return;
    }
    if (linkPartner && linkedLegalMoves.length > 0) {
      const dir = (turn === 'w') ? 1 : -1;
      for (const m of linkedLegalMoves) {
        const d = m.d;
        const t1x = linkAnchor.x, t1y = linkAnchor.y + dir * d;
        const t2x = linkPartner.x, t2y = linkPartner.y + dir * d;
        if ((mx === t1x && my === t1y) || (mx === t2x && my === t2y)) {
          tryLinkedMove(d, unpaidMoveMode);
          return;
        }
      }
    }
    const p = board[mx][my];
    if (selected && isMoveInList(mx, my, legalMoves)) {
      const success = tryMovePiece(selected[0], selected[1], mx, my, { unpaid: unpaidMoveMode });
      if (success) {
        selected = null;
        legalMoves = [];
      }
      return;
    }
    if (p && p.color === turn) {
      selected = [mx, my];
      legalMoves = computeLegalMoves(mx, my);
      clearLinking();
    } else {
      selected = null;
      legalMoves = [];
    }
  }
  if (mouseButton === RIGHT) handleRightClick();
}

function handleRightClick() {
  if (turn === 'b' && aiEnabled) return;
  const mx = floor(mouseX / S);
  const my = ROWS - 1 - floor(mouseY / S);
  if (mx < 0 || mx >= COLS || my < 0 || my >= ROWS) return;
  const p = board[mx][my];
  if (!p || p.type !== 'p' || p.color !== turn) {
    clearLinking();
    return;
  }
  if (!linkAnchor) {
    linkAnchor = { x: mx, y: my };
    linkPartner = null;
    linkedLegalMoves = [];
    return;
  }
  if (linkAnchor.x === mx && linkAnchor.y === my) {
    clearLinking();
    return;
  }
  if (p && p.color === turn && p.type === 'p') {
    if (isAdjacent(linkAnchor.x, linkAnchor.y, mx, my)) {
      linkPartner = { x: mx, y: my };
      computeLinkedLegalMoves();
    } else {
      linkAnchor = { x: mx, y: my };
      linkPartner = null;
      linkedLegalMoves = [];
    }
  } else {
    clearLinking();
  }
}

function clearLinking() {
  linkAnchor = null;
  linkPartner = null;
  linkedLegalMoves = [];
}

function computeLinkedLegalMoves() {
  linkedLegalMoves = [];
  if (!linkAnchor || !linkPartner) return;
  const dir = (turn === 'w') ? 1 : -1;
  for (const d of [1,2]) {
    const t1x = linkAnchor.x, t1y = linkAnchor.y + dir * d;
    const t2x = linkPartner.x, t2y = linkPartner.y + dir * d;
    if (!onBoard(t1x, t1y) || !onBoard(t2x, t2y)) continue;
    if (!board[t1x][t1y] && !board[t2x][t2y]) {
      linkedLegalMoves.push({ d });
    }
  }
}

// Territory Control Calculation
function calculateTerritoryControl() {
  territoryMap = { w: [], b: [] };
  
  // For each color, find all their pieces
  const whitePieces = [];
  const blackPieces = [];
  
  for (let x = 0; x < COLS; x++) {
    for (let y = 0; y < ROWS; y++) {
      const p = board[x][y];
      if (p) {
        if (p.color === 'w') whitePieces.push({x, y});
        else blackPieces.push({x, y});
      }
    }
  }
  
  // Check every empty square
  for (let x = 0; x < COLS; x++) {
    for (let y = 0; y < ROWS; y++) {
      if (board[x][y]) continue; // Skip occupied squares
      
      // Check if white controls this square
      let whiteControls = false;
      for (let i = 0; i < whitePieces.length && !whiteControls; i++) {
        for (let j = i + 1; j < whitePieces.length; j++) {
          if (hasLineOfSight(whitePieces[i].x, whitePieces[i].y, whitePieces[j].x, whitePieces[j].y, x, y)) {
            whiteControls = true;
            break;
          }
        }
      }
      
      // Check if black controls this square
      let blackControls = false;
      for (let i = 0; i < blackPieces.length && !blackControls; i++) {
        for (let j = i + 1; j < blackPieces.length; j++) {
          if (hasLineOfSight(blackPieces[i].x, blackPieces[i].y, blackPieces[j].x, blackPieces[j].y, x, y)) {
            blackControls = true;
            break;
          }
        }
      }
      
      // Add to territory if controlled by one side only
      if (whiteControls && !blackControls) {
        territoryMap.w.push({x, y});
      } else if (blackControls && !whiteControls) {
        territoryMap.b.push({x, y});
      }
    }
  }
}

// Check if square (sx, sy) is on the line between (x1, y1) and (x2, y2)
// and no opponent pieces block the line
function hasLineOfSight(x1, y1, x2, y2, sx, sy) {
  // Check if (sx, sy) is on the line between (x1, y1) and (x2, y2)
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dsx = sx - x1;
  const dsy = sy - y1;
  
  // Cross product to check if point is on line
  const cross = dsx * dy - dsy * dx;
  if (abs(cross) > 0.1) return false; // Not on line
  
  // Check if point is between the two pieces
  const dot = dsx * dx + dsy * dy;
  const lenSq = dx * dx + dy * dy;
  if (dot < 0 || dot > lenSq) return false;
  
  // Check for blocking pieces along the line
  const steps = max(abs(dx), abs(dy));
  if (steps === 0) return false;
  
  const stepX = dx / steps;
  const stepY = dy / steps;
  
  for (let i = 1; i < steps; i++) {
    const checkX = Math.round(x1 + stepX * i);
    const checkY = Math.round(y1 + stepY * i);
    if (onBoard(checkX, checkY) && board[checkX][checkY]) {
      return false; // Blocked
    }
  }
  
  return true;
}

function startTurn(player) {
  // Calculate income based on territory control with depth weighting
  let weightedTerritory = 0;
  
  territoryMap[player].forEach(sq => {
    // Calculate "depth" into enemy territory
    // For white: higher y values = deeper into enemy territory
    // For black: lower y values = deeper into enemy territory
    const depth = player === 'w' 
      ? (sq.y / ROWS)           // 0 at y=0 (own backline), 1 at y=12 (enemy backline)
      : (1 - sq.y / ROWS);      // 1 at y=0 (enemy backline), 0 at y=12 (own backline)
    
    // Weight ranges from 0.5 (own backline) to 1.5 (enemy backline)
    // This makes advancing strategically valuable!
    const weight = 0.5 + depth;
    weightedTerritory += weight;
  });
  
  const territoryIncome = weightedTerritory * TERRITORY_INCOME;
  const totalIncome = BASE_INCOME + territoryIncome;
  gold[player] += totalIncome;
  
  if (player === 'b' && aiEnabled && !gameOver) {
    setTimeout(makeAIMove, 600);
  }
}

function endMoveOrTurn() {
  if (gameOver) return;
  
  movesThisTurn++;
  
  // Check if we have moves remaining
  if (movesThisTurn < maxMovesThisTurn) {
    // More moves available this turn
    calculateTerritoryControl();
    return;
  }
  
  // End turn
  turn = (turn === 'w') ? 'b' : 'w';
  turnNumber++;
  movesThisTurn = 0;
  
  // Turn 1 gets 2 moves, all others get 1
  maxMovesThisTurn = (turnNumber <= 1) ? 2 : 1;
  
  selected = null;
  legalMoves = [];
  clearLinking();
  calculateTerritoryControl();
  startTurn(turn);
}

function tryMovePiece(sx, sy, tx, ty, options = { unpaid: false }) {
  const p = board[sx][sy];
  if (!p) return false;
  const player = p.color;
  const legal = computeLegalMoves(sx, sy).some(m => m.x === tx && m.y === ty);
  if (!legal) return false;

  if (options.unpaid) {
    executeMove(sx, sy, tx, ty);
    if (random() < UNPAID_DEFECT_CHANCE) {
      board[tx][ty].color = (player === 'w') ? 'b' : 'w';
    }
    endMoveOrTurn();
    return true;
  } else {
    const cost = MOVE_COST[p.type] || 0;
    if (gold[player] < cost) return false;
    gold[player] -= cost;
    executeMove(sx, sy, tx, ty);
    endMoveOrTurn();
    return true;
  }
}

function executeMove(sx, sy, tx, ty) {
  if (board[tx][ty] && board[tx][ty].type === 'k') {
    gameOver = true;
    winner = board[sx][sy].color;
  }

  if (board[tx][ty]) {
    const capturer = board[sx][sy].color;
    gold[capturer] += CAPTURE_GOLD;
  }
  board[tx][ty] = board[sx][sy];
  board[sx][sy] = null;
  board[tx][ty].x = tx; board[tx][ty].y = ty;

  if (board[tx][ty].type === 'p') {
    if ((board[tx][ty].color === 'w' && ty === ROWS - 1) || (board[tx][ty].color === 'b' && ty === 0)) {
      board[tx][ty].type = 'q';
    }
  }
}

function isSquareAttacked(tx, ty, attackerColor) {
  const dir = (attackerColor === 'w') ? 1 : -1;
  const pawnY = ty - dir;
  if (onBoard(tx-1, pawnY)) {
    let p = board[tx-1][pawnY];
    if (p && p.color === attackerColor && p.type === 'p') return true;
  }
  if (onBoard(tx+1, pawnY)) {
    let p = board[tx+1][pawnY];
    if (p && p.color === attackerColor && p.type === 'p') return true;
  }

  const knightMoves = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, 2], [-2, 1], [-2, -1], [-1, -2]];
  for (let m of knightMoves) {
    let nx = tx + m[0], ny = ty + m[1];
    if (onBoard(nx, ny)) {
      let p = board[nx][ny];
      if (p && p.color === attackerColor && p.type === 'n') return true;
    }
  }
  
  // Dragonfly: L-jumps + orthogonal adjacency
  const dfMoves = [[3, 1], [1, 3], [3, -1], [1, -3], [-3, 1], [-1, 3], [-3, -1], [-1, -3]];
  for (let m of dfMoves) {
    let nx = tx + m[0], ny = ty + m[1];
    if (onBoard(nx, ny)) {
      let p = board[nx][ny];
      if (p && p.color === attackerColor && p.type === 'd') return true;
    }
  }
  
  // Dragonfly adjacent (orthogonal 1-square)
  const dfAdjacent = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  for (let m of dfAdjacent) {
    let nx = tx + m[0], ny = ty + m[1];
    if (onBoard(nx, ny)) {
      let p = board[nx][ny];
      if (p && p.color === attackerColor && p.type === 'd') return true;
    }
  }

  const diags = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (let d of diags) {
    let nx = tx + d[0], ny = ty + d[1];
    let dist = 0;
    while (onBoard(nx, ny)) {
      dist++;
      let p = board[nx][ny];
      if (p) {
        if (p.color === attackerColor) {
          if (p.type === 'b' || p.type === 'q') return true;
          if (dist === 1 && p.type === 'k') return true;
        }
        break;
      }
      nx += d[0];
      ny += d[1];
    }
  }

  const straights = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let s of straights) {
    let nx = tx + s[0], ny = ty + s[1];
    let dist = 0;
    while (onBoard(nx, ny)) {
      dist++;
      let p = board[nx][ny];
      if (p) {
        if (p.color === attackerColor) {
          if (p.type === 'r' || p.type === 'q') return true;
          if (dist === 1 && p.type === 'k') return true;
        }
        break;
      }
      nx += s[0];
      ny += s[1];
    }
  }
  
  return false;
}

function makeAIMove() {
  if (gameOver || turn !== 'b' || !aiEnabled) return;
  
  // If AI has used all its moves, don't continue
  if (movesThisTurn >= maxMovesThisTurn) return;

  // Shopping logic
  if (gold.b >= 500 && random() > 0.3) {
    const buyOptions = ['q', 'r', 'd', 'n'];
    const allowedRows = [ROWS-2, ROWS-1];
    let spots = [];
    for(let x=0; x<COLS; x++) {
      for(let y of allowedRows) {
        if (!board[x][y]) spots.push({x,y});
      }
    }
    if (spots.length > 0) {
      for (let type of buyOptions) {
        if (gold.b >= BUY_COST[type]) {
          const s = random(spots);
          buyPiece(type, s.x, s.y);
          return;
        }
      }
    }
  }

  // Generate all possible moves
  let allMoves = [];
  
  for (let x=0; x<COLS; x++) {
    for (let y=0; y<ROWS; y++) {
      const p = board[x][y];
      if (p && p.color === 'b') {
        const moves = computeLegalMoves(x, y);
        const cost = MOVE_COST[p.type];
        if (gold.b >= cost) {
          moves.forEach(m => allMoves.push({
            type: 'standard', from:{x,y}, to:m, piece:p, cost:cost
          }));
        }
      }
    }
  }

  // Linked moves
  let pawns = [];
  for(let x=0; x<COLS; x++) {
    for(let y=0; y<ROWS; y++) {
      if(board[x][y] && board[x][y].color === 'b' && board[x][y].type === 'p') {
        pawns.push({x,y});
      }
    }
  }
  if (gold.b >= MOVE_COST['p']*2) {
    for(let i=0; i<pawns.length; i++) {
      for(let j=i+1; j<pawns.length; j++) {
        let p1 = pawns[i];
        let p2 = pawns[j];
        if(isAdjacent(p1.x, p1.y, p2.x, p2.y)) {
          const dir = -1;
          for (let d of [1, 2]) {
            let t1x = p1.x, t1y = p1.y + dir*d;
            let t2x = p2.x, t2y = p2.y + dir*d;
            if(onBoard(t1x, t1y) && !board[t1x][t1y] && onBoard(t2x, t2y) && !board[t2x][t2y]) {
              allMoves.push({type: 'linked', anchor: p1, partner: p2, distance: d, cost: MOVE_COST['p']*2});
            }
          }
        }
      }
    }
  }

  if (allMoves.length === 0) {
    passTurn();
    return;
  }

  // Score and simulate moves
  let bestMove = null;
  let maxScore = -999999;

  for (let m of allMoves) {
    let score = 0;
    let myKing = null;

    if (m.type === 'standard') {
      let captured = board[m.to.x][m.to.y];
      let mover = board[m.from.x][m.from.y];
      
      board[m.to.x][m.to.y] = mover;
      board[m.from.x][m.from.y] = null;
      mover.x = m.to.x; mover.y = m.to.y;

      for(let r=0;r<COLS;r++){
        for(let c=0;c<ROWS;c++){
          let piece = board[r][c];
          if(piece && piece.color === 'b' && piece.type === 'k') { myKing = piece; break;}
        }
        if(myKing) break;
      }
      
      if (myKing && isSquareAttacked(myKing.x, myKing.y, 'w')) {
        score -= 50000;
      }

      mover.x = m.from.x; mover.y = m.from.y;
      board[m.from.x][m.from.y] = mover;
      board[m.to.x][m.to.y] = captured;

      if (captured) {
        score += PIECE_VALUE[captured.type];
        if (captured.type === 'k') score += 100000;
      }
      score += (ROWS - 1 - m.to.y) * 3;

    } else if (m.type === 'linked') {
      const dir = -1;
      const d = m.distance;
      const t1x = m.anchor.x, t1y = m.anchor.y + dir * d;
      const t2x = m.partner.x, t2y = m.partner.y + dir * d;

      let a = board[m.anchor.x][m.anchor.y];
      let p = board[m.partner.x][m.partner.y];
      let ax = m.anchor.x, ay = m.anchor.y;
      let px = m.partner.x, py = m.partner.y;

      board[t1x][t1y] = a; board[ax][ay] = null;
      board[t2x][t2y] = p; board[px][py] = null;
      a.x = t1x; a.y = t1y;
      p.x = t2x; p.y = t2y;

      for(let r=0;r<COLS;r++){
        for(let c=0;c<ROWS;c++){
          let piece = board[r][c];
          if(piece && piece.color === 'b' && piece.type === 'k') { myKing = piece; break;}
        }
        if(myKing) break;
      }
      
      if (myKing && isSquareAttacked(myKing.x, myKing.y, 'w')) {
        score -= 50000;
      }

      a.x = ax; a.y = ay;
      p.x = px; p.y = py;
      board[ax][ay] = a; board[t1x][t1y] = null;
      board[px][py] = p; board[t2x][t2y] = null;

      score += 15;
      score += (ROWS - 1 - t1y) * 3;
      score += (ROWS - 1 - t2y) * 3;
    }
    
    score += random(0, 5);

    if (score > maxScore) {
      maxScore = score;
      bestMove = m;
    }
  }

  if (bestMove) {
    if (bestMove.type === 'linked') {
      linkAnchor = bestMove.anchor;
      linkPartner = bestMove.partner;
      tryLinkedMove(bestMove.distance, false);
    } else {
      tryMovePiece(bestMove.from.x, bestMove.from.y, bestMove.to.x, bestMove.to.y, {unpaid: false});
    }
    
    // If AI still has moves remaining, schedule another move
    if (!gameOver && turn === 'b' && movesThisTurn < maxMovesThisTurn) {
      setTimeout(makeAIMove, 800);
    }
  } else {
    passTurn();
  }
}

function tryLinkedMove(d, unpaid=false) {
  if (!linkAnchor || !linkPartner) return false;
  computeLinkedLegalMoves();
  if (!linkedLegalMoves.some(m => m.d === d)) return false;
  const player = turn;
  if (unpaid) {
    performLinkedMove(d);
    if (random() < UNPAID_DEFECT_CHANCE) {
      const dir = (player === 'w') ? 1 : -1;
      const t1x = linkAnchor.x, t1y = linkAnchor.y + dir * d;
      const t2x = linkPartner.x, t2y = linkPartner.y + dir * d;
      if (onBoard(t1x,t1y) && board[t1x][t1y]) board[t1x][t1y].color = (player === 'w') ? 'b' : 'w';
      if (onBoard(t2x,t2y) && board[t2x][t2y]) board[t2x][t2y].color = (player === 'w') ? 'b' : 'w';
    }
    endMoveOrTurn();
    return true;
  } else {
    const cost = MOVE_COST['p'] * 2;
    if (gold[player] < cost) return false;
    gold[player] -= cost;
    performLinkedMove(d);
    endMoveOrTurn();
    return true;
  }
}

function performLinkedMove(d) {
  if (!linkAnchor || !linkPartner) return;
  const dir = (turn === 'w') ? 1 : -1;
  const aX = linkAnchor.x, aY = linkAnchor.y;
  const pX = linkPartner.x, pY = linkPartner.y;
  const t1x = aX, t1y = aY + dir * d;
  const t2x = pX, t2y = pY + dir * d;
  board[t1x][t1y] = board[aX][aY];
  board[aX][aY] = null;
  board[t2x][t2y] = board[pX][pY];
  board[pX][pY] = null;
  board[t1x][t1y].x = t1x; board[t1x][t1y].y = t1y;
  board[t2x][t2y].x = t2x; board[t2x][t2y].y = t2y;
  if (board[t1x][t1y].type === 'p') {
    if ((board[t1x][t1y].color === 'w' && t1y === ROWS - 1) || (board[t1x][t1y].color === 'b' && t1y === 0)) {
      board[t1x][t1y].type = 'q';
    }
  }
  if (board[t2x][t2y].type === 'p') {
    if ((board[t2x][t2y].color === 'w' && t2y === ROWS - 1) || (board[t2x][t2y].color === 'b' && t2y === 0)) {
      board[t2x][t2y].type = 'q';
    }
  }
  clearLinking();
}

function passTurn() {
  gold[turn] += PASS_BONUS;
  // Passing uses all remaining moves
  movesThisTurn = maxMovesThisTurn;
  endMoveOrTurn();
}

function recalcShopSpawns() {
  shopSpawnHighlight = [];
  if (!shopOpen || !shopSelected) return;
  const allowedRows = (turn === 'w') ? [0,1] : [ROWS-2, ROWS-1];
  for (let x=0;x<COLS;x++){
    for (let y of allowedRows) {
      if (!board[x][y]) shopSpawnHighlight.push({x,y});
    }
  }
}

function buyPiece(type, spawnX, spawnY) {
  const player = turn;
  const cost = BUY_COST[type];
  if (!cost || gold[player] < cost) return false;
  const allowedRows = (player === 'w') ? [0,1] : [ROWS-2, ROWS-1];
  if (!allowedRows.includes(spawnY) || board[spawnX][spawnY]) return false;
  gold[player] -= cost;
  board[spawnX][spawnY] = new Piece(type, player, spawnX, spawnY);
  movesThisTurn = maxMovesThisTurn; // Buying uses all moves
  endMoveOrTurn();
  return true;
}

function computeLegalMoves(x, y) {
  const p = board[x][y];
  if (!p) return [];
  
  if (p.type === 'p') return pawnMoves(x, y, p.color);
  if (p.type === 'r') return slideMoves(x, y, [[1, 0], [-1, 0], [0, 1], [0, -1]]);
  if (p.type === 'b') return slideMoves(x, y, [[1, 1], [1, -1], [-1, 1], [-1, -1]]);
  if (p.type === 'q') return slideMoves(x, y, [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]);
  
  if (p.type === 'd') {
    // Extended L-jumps (3,1) pattern
    const jumps = [[3, 1], [1, 3], [3, -1], [1, -3], [-3, 1], [-1, 3], [-3, -1], [-1, -3]];
    const jumpMoves = jumps
      .map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
      .filter(({ x, y }) => onBoard(x, y) && (!board[x][y] || board[x][y].color !== p.color));
    
    // Orthogonal 1-square moves (rook-like adjacency)
    const adjacent = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    const adjacentMoves = adjacent
      .map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
      .filter(({ x, y }) => onBoard(x, y) && (!board[x][y] || board[x][y].color !== p.color));
    
    return [...jumpMoves, ...adjacentMoves];
  }
  
  if (p.type === 'n') {
    const deltas = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, 2], [-2, 1], [-2, -1], [-1, -2]];
    return deltas
      .map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
      .filter(({ x, y }) => onBoard(x, y) && (!board[x][y] || board[x][y].color !== p.color));
  }
  if (p.type === 'k') {
    const res = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (dx || dy) {
          const nx = x + dx, ny = y + dy;
          if (onBoard(nx, ny) && (!board[nx][ny] || board[nx][ny].color !== p.color))
            res.push({ x: nx, y: ny });
        }
      }
    }
    return res;
  }
  return [];
}

function pawnMoves(x, y, color) {
  const dir = color === 'w' ? 1 : -1;
  const res = [];
  const startRow = color === 'w' ? 1 : ROWS - 2;
  const f1 = y + dir, f2 = y + dir * 2;
  if (onBoard(x, f1) && !board[x][f1]) {
    res.push({ x, y: f1 });
    if (y === startRow && onBoard(x, f2) && !board[x][f2]) res.push({ x, y: f2 });
  }
  for (const dx of [-1, 1]) {
    const cx = x + dx, cy = y + dir;
    if (onBoard(cx, cy) && board[cx][cy] && board[cx][cy].color !== color) res.push({ x: cx, y: cy });
  }
  return res;
}

function slideMoves(x, y, dirs) {
  const p = board[x][y];
  const res = [];
  for (const [dx, dy] of dirs) {
    let nx = x + dx, ny = y + dy;
    while (onBoard(nx, ny)) {
      if (!board[nx][ny]) res.push({ x: nx, y: ny });
      else {
        if (board[nx][ny].color !== p.color) res.push({ x: nx, y: ny });
        break;
      }
      nx += dx;
      ny += dy;
    }
  }
  return res;
}

function onBoard(x, y) {
  return x >= 0 && x < COLS && y >= 0 && y < ROWS;
}

function isMoveInList(x, y, list) {
  return list.some((m) => m.x === x && m.y === y);
}

function isAdjacent(x1, y1, x2, y2) {
  const dx = abs(x1 - x2), dy = abs(y1 - y2);
  return dx <= 1 && dy <= 1 && !(dx === 0 && dy === 0);
}

class Piece {
  constructor(type, color, x, y) {
    this.type = type;
    this.color = color;
    this.x = x;
    this.y = y;
  }
}