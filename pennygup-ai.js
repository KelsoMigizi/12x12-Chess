/**
 * pennygup-ai.js
 * Deep Reinforcement Learning AI with TensorFlow.js
 * 
 * Features:
 * - Real neural networks (Actor-Critic)
 * - Experience replay with training
 * - Strategic shopping
 * - Persistent weight storage
 */

import { PennyGupNetwork } from './pennygup-network.js';

const COLS = 12, ROWS = 12;
const MAX_TURNS = 50;

const PIECE_TONNAGE = {
  p: 1, n: 3, b: 3, r: 5, d: 6, q: 9, k: 100
};

const MOVE_COST = { p:10, n:30, b:30, r:40, d:70, q:80, k:0 };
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
  
  clear() {
    this.buffer = [];
    this.position = 0;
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
    
    // Neural network
    this.useNeuralNet = config.useNeuralNet !== false;
    this.network = null;
    
    if (this.useNeuralNet && typeof tf !== 'undefined') {
      this.network = new PennyGupNetwork({
        learningRate: this.learningRate,
        gamma: this.gamma,
        batchSize: 32
      });
    }
    
    console.log(`🐟 ${this.name} initialized! Personality: ${this.personality}`);
    if (this.network) {
      console.log(`   🧠 Neural network: ACTIVE`);
    } else {
      console.log(`   ⚙️  Neural network: DISABLED (using heuristics)`);
    }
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
   * Choose a move (epsilon-greedy with neural network guidance)
   */
  async chooseMove(gameState, getLegalMoves) {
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
      return await this.exploitMove(gameState, getLegalMoves, myGold);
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
   * Exploitation: Neural network + heuristics
   */
  async exploitMove(gameState, getLegalMoves, myGold) {
    const { board, turnNumber } = gameState;
    
    // Try neural network prediction
    if (this.network) {
      try {
        const actionProbs = await this.network.predictAction({
          ...gameState,
          myColor: this.color
        });
        
        if (actionProbs) {
          // Use network's action preferences
          const rand = Math.random();
          
          // Weighted decision based on network output
          if (rand < actionProbs.purchaseProb && this.shouldShop(gameState, myGold)) {
            const purchase = this.evaluatePurchases(gameState, myGold);
            if (purchase) return purchase;
          }
          
          if (rand < actionProbs.passProb + actionProbs.purchaseProb && turnNumber > 30) {
            // Consider passing late game
            return { type: 'pass', source: 'network_pass' };
          }
        }
      } catch (e) {
        console.error('Network prediction failed:', e);
      }
    }
    
    // Fallback: Strategic shopping
    if (this.shouldShop(gameState, myGold)) {
      const purchase = this.evaluatePurchases(gameState, myGold);
      if (purchase) return purchase;
    }
    
    // Fallback: Heuristic move selection
    return this.heuristicMove(gameState, getLegalMoves);
  }

  /**
   * Heuristic-based move selection
   */
  heuristicMove(gameState, getLegalMoves) {
    const { board } = gameState;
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
              score += (captureTonnage - myTonnage * 0.5) * 2;
            }
            
            // Center control
            const centerDist = Math.abs(m.x - COLS/2) + Math.abs(m.y - ROWS/2);
            score += (12 - centerDist) * 0.1;
            
            // Forward progress (for pawns)
            if (piece.type === 'p') {
              const forward = this.color === 'w' ? (m.y - y) : (y - m.y);
              score += forward * 0.3;
            }
            
            allMoves.push({ from: { x, y }, to: m, score });
          });
        }
      }
    }
    
    if (allMoves.length === 0) {
      return { type: 'pass', source: 'no_moves' };
    }
    
    allMoves.sort((a, b) => b.score - a.score);
    const bestMove = allMoves[0];
    
    return {
      type: 'move',
      from: bestMove.from,
      to: bestMove.to,
      source: 'heuristic'
    };
  }

  /**
   * Decide if AI should shop this turn
   */
  shouldShop(gameState, myGold) {
    const { turnNumber } = gameState;
    const material = this.getMaterialBalance(gameState.board);
    
    if (material.advantage < -3 && myGold >= 320) return true;
    if (turnNumber > 10 && turnNumber < 35 && myGold >= 800) return true;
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
    
    const beforeMat = this.getMaterialBalance(beforeState.board);
    const afterMat = this.getMaterialBalance(afterState.board);
    const materialGain = afterMat.advantage - beforeMat.advantage;
    reward += materialGain * 0.8;
    
    if (afterState.winner === this.color) {
      reward += 15.0;
    } else if (afterState.winner && afterState.winner !== this.color) {
      reward -= 15.0;
    } else if (afterState.turnNumber >= 49 && !afterState.winner) {
      reward -= 8.0; // Draw penalty
    }
    
    if (moveResult.captured) {
      reward += PIECE_TONNAGE[moveResult.captured] * 0.5;
    }
    
    if (moveResult.type === 'purchase') {
      const tonnage = PIECE_TONNAGE[moveResult.pieceType] || 0;
      reward += tonnage * 0.4;
      
      if (beforeMat.advantage < -2) {
        reward += 0.5;
      }
    }
    
    if (afterState.turnNumber < 15) {
      reward += 0.1;
    }
    
    return reward;
  }

  /**
   * Store experience
   */
  remember(state, action, reward, nextState, done) {
    this.replayBuffer.add({ 
      state: {
        ...state,
        myColor: this.color
      }, 
      action, 
      reward, 
      nextState: {
        ...nextState,
        myColor: this.color
      }, 
      done 
    });
  }

  /**
   * Train neural network
   */
  async train(epochs = 1) {
    if (!this.network || this.replayBuffer.size() < 100) {
      return null;
    }
    
    const experiences = this.replayBuffer.sample(Math.min(1000, this.replayBuffer.size()));
    
    let totalActorLoss = 0;
    let totalCriticLoss = 0;
    
    for (let i = 0; i < epochs; i++) {
      const losses = await this.network.trainOnBatch(experiences);
      totalActorLoss += losses.actorLoss;
      totalCriticLoss += losses.criticLoss;
    }
    
    return {
      actorLoss: totalActorLoss / epochs,
      criticLoss: totalCriticLoss / epochs
    };
  }

  /**
   * Record game result
   */
  recordGame(result) {
    this.gamesPlayed++;
    if (result === 'win') this.wins++;
    else if (result === 'loss') this.losses++;
    else this.draws++;
    
    this.openingMoveIndex = 0;
  }

  /**
   * Get stats
   */
  getStats() {
    const winRate = this.gamesPlayed > 0 ? (this.wins / this.gamesPlayed * 100).toFixed(1) : 0;
    const stats = {
      name: this.name,
      games: this.gamesPlayed,
      wins: this.wins,
      losses: this.losses,
      draws: this.draws,
      winRate: `${winRate}%`,
      epsilon: this.getCurrentEpsilon(0).toFixed(3),
      replaySize: this.replayBuffer.size()
    };
    
    if (this.network) {
      const netStats = this.network.getStats();
      stats.networkUpdates = netStats.totalUpdates;
      stats.actorLoss = netStats.avgActorLoss;
      stats.criticLoss = netStats.avgCriticLoss;
    }
    
    return stats;
  }

  /**
   * Save neural network
   */
  async saveNetwork() {
    if (this.network) {
      await this.network.saveWeights(this.name.toLowerCase());
    }
  }

  /**
   * Load neural network
   */
  async loadNetwork() {
    if (this.network) {
      return await this.network.loadWeights(this.name.toLowerCase());
    }
    return false;
  }
}

// AI configurations
export const AI_CONFIGS = {
  GuppyGambit: {
    name: 'GuppyGambit',
    color: 'w',
    personality: 'Aggressive - neural network guided',
    gamma: 0.95,
    learningRate: 0.0001,
    epsilonDecay: 0.995,
    useNeuralNet: true,
    openingBook: [
      { from: { x: 6, y: 1 }, to: { x: 6, y: 3 } },
      { from: { x: 7, y: 0 }, to: { x: 5, y: 2 } }
    ]
  },
  
  MinnowMind: {
    name: 'MinnowMind',
    color: 'b',
    personality: 'Defensive - neural network guided',
    gamma: 0.98,
    learningRate: 0.0001,
    epsilonDecay: 0.9975,
    useNeuralNet: true,
    openingBook: null
  }
};
