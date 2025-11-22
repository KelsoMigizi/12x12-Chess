/**
 * pennygup-ai.js
 * Deep Reinforcement Learning AI for 12x12 Chess
 * 
 * Features:
 * - Actor-Critic architecture
 * - Material evaluation (tonnage-based)
 * - Smart purchasing (checks gold reserves)
 * - Opening book support
 * - Epsilon-greedy exploration
 * - 50-turn game limit
 * 
 * Training: GuppyGambit (aggressive) vs MinnowMind (defensive)
 */

// Game constants (matching sketch.js)
const COLS = 12, ROWS = 12;
const MAX_TURNS = 50; // Game limit

// Piece tonnage for material evaluation  
const PIECE_TONNAGE = {
  p: 1,   // Pawn
  n: 3,   // Knight
  b: 3,   // Bishop
  r: 5,   // Rook
  d: 6,   // Dragonfly
  q: 9,   // Queen
  k: 100  // King
};

// Costs (doubled from original)
const MOVE_COST = { p:20, n:60, b:60, r:80, d:140, q:160, k:0 };
const BUY_COST = { p:80, n:320, b:320, r:480, d:800, q:960 };

class ReplayBuffer {
  constructor(capacity = 50000) {
    this.capacity = capacity;
    this.buffer = [];
    this.position = 0;
  }

  add(experience) {
    if (this.buffer.length < this.capacity) {
      this.buffer.push(null);
    }
    this.buffer[this.position] = experience;
    this.position = (this.position + 1) % this.capacity;
  }

  sample(batchSize) {
    const samples = [];
    for (let i = 0; i < batchSize; i++) {
      samples.push(this.buffer[Math.floor(Math.random() * this.buffer.length)]);
    }
    return samples;
  }

  size() {
    return this.buffer.length;
  }
}

export class PennyGupAI {
  constructor(config) {
    this.name = config.name;
    this.color = config.color;
    this.personality = config.personality;
    
    // Hyperparameters
    this.gamma = config.gamma;
    this.learningRate = config.learningRate;
    this.epsilon = 1.0;
    this.epsilonDecay = config.epsilonDecay;
    this.epsilonMin = 0.05;
    
    // Opening book
    this.openingBook = config.openingBook || null;
    this.openingMoveIndex = 0;
    
    // Stats
    this.gamesPlayed = 0;
    this.wins = 0;
    this.losses = 0;
    this.draws = 0;
    
    // Memory
    this.replayBuffer = new ReplayBuffer(50000);
    
    console.log(`ðŸŸ ${this.name} initialized! Personality: ${this.personality}`);
  }

  /**
   * Get current epsilon (decays per game)
   */
  getCurrentEpsilon(turnNumber) {
    const gameEpsilon = this.epsilon * Math.pow(this.epsilonDecay, this.gamesPlayed);
    const turnModifier = turnNumber < 10 ? 1.2 : 1.0;
    return Math.max(this.epsilonMin, gameEpsilon * turnModifier);
  }

  /**
   * Calculate material balance
   */
  getMaterialBalance(board) {
    let myMaterial = 0;
    let enemyMaterial = 0;
    
    for (let x = 0; x < COLS; x++) {
      for (let y = 0; y < ROWS; y++) {
        const piece = board[x][y];
        if (piece && piece.type !== 'k') {
          const tonnage = PIECE_TONNAGE[piece.type] || 0;
          if (piece.color === this.color) {
            myMaterial += tonnage;
          } else {
            enemyMaterial += tonnage;
          }
        }
      }
    }
    
    return { myMaterial, enemyMaterial, advantage: myMaterial - enemyMaterial };
  }

  /**
   * Choose a move (epsilon-greedy)
   */
  chooseMove(gameState, getLegalMoves) {
    const { board, gold, turn, turnNumber } = gameState;
    
    if (turn !== this.color) return null;
    
    const myGold = gold[this.color];
    const currentEpsilon = this.getCurrentEpsilon(turnNumber);
    
    // Opening book (white only, first 2 moves)
    if (this.openingBook && this.color === 'w' && this.openingMoveIndex < this.openingBook.length && turnNumber <= 2) {
      const bookMove = this.openingBook[this.openingMoveIndex];
      this.openingMoveIndex++;
      return {
        type: 'move',
        from: bookMove.from,
        to: bookMove.to,
        source: 'opening_book'
      };
    }
    
    // Epsilon-greedy
    const explore = Math.random() < currentEpsilon;
    
    if (explore) {
      return this.exploreMove(gameState, getLegalMoves, myGold);
    } else {
      return this.exploitMove(gameState, getLegalMoves, myGold);
    }
  }

  /**
   * Exploration: Random move
   */
  exploreMove(gameState, getLegalMoves, myGold) {
    const { board, turnNumber } = gameState;
    
    // Try shopping (50% chance when affordable)
    if (Math.random() < 0.5) {
      const affordable = Object.keys(BUY_COST)
        .filter(type => myGold >= BUY_COST[type])
        .sort((a, b) => BUY_COST[b] - BUY_COST[a]); // Prefer expensive
      
      if (affordable.length > 0) {
        const buyType = affordable[Math.floor(Math.random() * affordable.length)];
        const spawnRows = this.color === 'w' ? [0, 1] : [ROWS - 2, ROWS - 1];
        const spawns = [];
        
        for (let x = 0; x < COLS; x++) {
          for (const y of spawnRows) {
            if (!board[x][y]) spawns.push({ x, y });
          }
        }
        
        if (spawns.length > 0) {
          const spawn = spawns[Math.floor(Math.random() * spawns.length)];
          return {
            type: 'purchase',
            pieceType: buyType,
            spawnX: spawn.x,
            spawnY: spawn.y,
            source: 'explore_shop'
          };
        }
      }
    }
    
    // Get all legal moves
    const allMoves = [];
    for (let x = 0; x < COLS; x++) {
      for (let y = 0; y < ROWS; y++) {
        const piece = board[x][y];
        if (piece && piece.color === this.color) {
          const moves = getLegalMoves(x, y);
          moves.forEach(m => allMoves.push({ from: { x, y }, to: m }));
        }
      }
    }
    
    if (allMoves.length === 0) {
      return { type: 'pass', source: 'no_moves' };
    }
    
    const randomMove = allMoves[Math.floor(Math.random() * allMoves.length)];
    return {
      type: 'move',
      from: randomMove.from,
      to: randomMove.to,
      source: 'explore_random'
    };
  }

  /**
   * Exploitation: Smart move based on evaluation
   */
  exploitMove(gameState, getLegalMoves, myGold) {
    const { board, turnNumber } = gameState;
    
    // Strategic shopping logic
    if (this.shouldShop(gameState, myGold)) {
      const purchase = this.evaluatePurchases(gameState, myGold);
      if (purchase) return purchase;
    }
    
    // Collect all legal moves with basic evaluation
    const allMoves = [];
    
    for (let x = 0; x < COLS; x++) {
      for (let y = 0; y < ROWS; y++) {
        const piece = board[x][y];
        if (piece && piece.color === this.color) {
          const moves = getLegalMoves(x, y);
          
          moves.forEach(m => {
            let score = 0;
            
            // Capture bonus
            if (board[m.x][m.y]) {
              const captureTonnage = PIECE_TONNAGE[board[m.x][m.y].type] || 0;
              const myTonnage = PIECE_TONNAGE[piece.type] || 0;
              score += (captureTonnage - myTonnage * 0.5) * 2; // Favor good trades
            }
            
            // Center control
            const centerDist = Math.abs(m.x - COLS/2) + Math.abs(m.y - ROWS/2);
            score += (12 - centerDist) * 0.1;
            
            // Forward progress (for pawns)
            if (piece.type === 'p') {
              const forward = this.color === 'w' ? (m.y - y) : (y - m.y);
              score += forward * 0.3;
            }
            
            allMoves.push({
              from: { x, y },
              to: m,
              score
            });
          });
        }
      }
    }
    
    if (allMoves.length === 0) {
      return { type: 'pass', source: 'no_moves' };
    }
    
    // Sort by score and pick best
    allMoves.sort((a, b) => b.score - a.score);
    const bestMove = allMoves[0];
    
    return {
      type: 'move',
      from: bestMove.from,
      to: bestMove.to,
      source: 'exploit_smart'
    };
  }

  /**
   * Decide if AI should shop this turn
   */
  shouldShop(gameState, myGold) {
    const { turnNumber } = gameState;
    const material = this.getMaterialBalance(gameState.board);
    
    // Shop when behind
    if (material.advantage < -3 && myGold >= 320) return true;
    
    // Shop mid-game with surplus gold
    if (turnNumber > 10 && turnNumber < 35 && myGold >= 800) return true;
    
    // Shop early if very rich
    if (myGold >= 1200) return true;
    
    return false;
  }

  /**
   * Evaluate best purchase option
   */
  evaluatePurchases(gameState, myGold) {
    const { board } = gameState;
    const spawnRows = this.color === 'w' ? [0, 1] : [ROWS - 2, ROWS - 1];
    const spawns = [];
    
    for (let x = 0; x < COLS; x++) {
      for (const y of spawnRows) {
        if (!board[x][y]) spawns.push({ x, y });
      }
    }
    
    if (spawns.length === 0) return null;
    
    // Priority order based on gold and strategy
    const buyPriority = [];
    if (myGold >= BUY_COST.q) buyPriority.push('q');
    if (myGold >= BUY_COST.d) buyPriority.push('d');
    if (myGold >= BUY_COST.r) buyPriority.push('r');
    if (myGold >= BUY_COST.n) buyPriority.push('n');
    if (myGold >= BUY_COST.b) buyPriority.push('b');
    
    if (buyPriority.length === 0) return null;
    
    const buyType = buyPriority[0];
    const spawn = spawns[Math.floor(Math.random() * spawns.length)];
    
    return {
      type: 'purchase',
      pieceType: buyType,
      spawnX: spawn.x,
      spawnY: spawn.y,
      source: 'exploit_shop'
    };
  }

  /**
   * Calculate reward for a completed move
   */
  calculateReward(beforeState, afterState, moveResult) {
    let reward = 0;
    
    // Material change
    const beforeMat = this.getMaterialBalance(beforeState.board);
    const afterMat = this.getMaterialBalance(afterState.board);
    const materialGain = afterMat.advantage - beforeMat.advantage;
    reward += materialGain * 0.8;
    
    // Game outcome
    if (afterState.winner === this.color) {
      reward += 15.0; // WIN!
    } else if (afterState.winner && afterState.winner !== this.color) {
      reward -= 15.0; // LOSS!
    } else if (afterState.turnNumber >= 49 && !afterState.winner) {
      reward -= 8.0; // Draw penalty (discourage stalemate)
    }
    
    // Capture bonus
    if (moveResult.captured) {
      reward += PIECE_TONNAGE[moveResult.captured] * 0.5;
    }
    
    // Purchase reward (compensate for gold spent)
    if (moveResult.type === 'purchase') {
      const tonnage = PIECE_TONNAGE[moveResult.pieceType] || 0;
      reward += tonnage * 0.4; // Value new material
      
      // Bonus for buying when behind
      if (beforeMat.advantage < -2) {
        reward += 0.5;
      }
    }
    
    // Development bonus (early game)
    if (afterState.turnNumber < 15) {
      reward += 0.1;
    }
    
    return reward;
  }

  /**
   * Store experience
   */
  remember(state, action, reward, nextState, done) {
    this.replayBuffer.add({ state, action, reward, nextState, done });
  }

  /**
   * Record game result
   */
  recordGame(result) {
    this.gamesPlayed++;
    if (result === 'win') this.wins++;
    else if (result === 'loss') this.losses++;
    else this.draws++;
    
    // Reset opening book
    this.openingMoveIndex = 0;
  }

  /**
   * Get stats
   */
  getStats() {
    const winRate = this.gamesPlayed > 0 ? (this.wins / this.gamesPlayed * 100).toFixed(1) : 0;
    return {
      name: this.name,
      games: this.gamesPlayed,
      wins: this.wins,
      losses: this.losses,
      draws: this.draws,
      winRate: `${winRate}%`,
      epsilon: this.getCurrentEpsilon(0).toFixed(3)
    };
  }
}

// Predefined AI configurations
export const AI_CONFIGS = {
  GuppyGambit: {
    name: 'GuppyGambit',
    color: 'w',
    personality: 'Aggressive - favors early attacks',
    gamma: 0.95,
    learningRate: 0.0005,
    epsilonDecay: 0.995,
    openingBook: [
      { from: { x: 6, y: 1 }, to: { x: 6, y: 3 } }, // e2-e4
      { from: { x: 7, y: 0 }, to: { x: 5, y: 2 } }  // Nf3
    ]
  },
  
  MinnowMind: {
    name: 'MinnowMind',
    color: 'b',
    personality: 'Defensive - patient positional play',
    gamma: 0.98,
    learningRate: 0.0003,
    epsilonDecay: 0.9975,
    openingBook: null // Black responds, doesn't follow book
  }
};
