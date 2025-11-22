/**
 * pennygup-trainer.js
 * Training coordinator with TensorFlow.js integration
 * Features:
 * - Batch training with experience replay
 * - Network weight persistence
 * - Training metrics tracking
 */

import { PennyGupAI, AI_CONFIGS } from './pennygup-ai.js';
import { PennyGupStorage, AutoSaveManager } from './pennygup-storage.js';

export class PennyGupTrainer {
  constructor(gameEngineRef) {
    this.gameEngine = gameEngineRef;
    this.guppyGambit = new PennyGupAI(AI_CONFIGS.GuppyGambit);
    this.minnowMind = new PennyGupAI(AI_CONFIGS.MinnowMind);
    
    this.totalGames = 0;
    this.trainingActive = false;
    this.gameHistory = [];
    
    // Training configuration
    this.trainEveryNGames = 10; // Train networks every N games
    this.trainingEpochs = 3; // Training epochs per session
    
    // Storage system
    this.storage = new PennyGupStorage();
    this.autoSave = new AutoSaveManager(this.storage, 100);
    
    // Try to load saved progress
    this.loadProgress();
    
    console.log('🎓 PennyGup Trainer ready!');
    console.log(`   GuppyGambit vs MinnowMind`);
    console.log(`   Neural networks: ${this.guppyGambit.network ? 'ACTIVE' : 'DISABLED'}`);
  }

  /**
   * Load saved progress
   */
  async loadProgress() {
    const saved = this.storage.loadFromLocalStorage();
    if (saved && saved.ais) {
      this.storage.restoreAI(this.guppyGambit, saved.ais.GuppyGambit);
      this.storage.restoreAI(this.minnowMind, saved.ais.MinnowMind);
      this.totalGames = saved.totalGames || 0;
      console.log(`📂 Resumed from ${this.totalGames} games`);
    }
    
    // Try to load neural network weights
    if (this.guppyGambit.network) {
      await this.guppyGambit.loadNetwork();
    }
    if (this.minnowMind.network) {
      await this.minnowMind.loadNetwork();
    }
  }

  /**
   * Run one game
   */
  async runGame(display = false) {
    this.gameEngine.initBoard();
    
    const MAX_TURNS = 50;
    let turns = 0;
    
    while (!this.gameEngine.gameOver && turns < MAX_TURNS) {
      const beforeState = this.getState();
      const ai = beforeState.turn === 'w' ? this.guppyGambit : this.minnowMind;
      
      const move = await ai.chooseMove(beforeState, (x, y) => this.gameEngine.computeLegalMoves(x, y));
      
      let moveInfo = { type: 'pass' };
      
      if (move) {
        const capturedPiece = move.type === 'move' && move.to 
          ? this.gameEngine.board[move.to.x]?.[move.to.y]?.type 
          : null;
        
        this.executeMove(move);
        
        if (move.type === 'purchase') {
          moveInfo = {
            type: 'purchase',
            pieceType: move.pieceType,
            source: move.source
          };
        } else {
          moveInfo = {
            type: move.type,
            from: move.from,
            to: move.to,
            captured: capturedPiece,
            source: move.source
          };
        }
      } else {
        this.gameEngine.passTurn();
      }
      
      const afterState = this.getState();
      const reward = ai.calculateReward(beforeState, afterState, moveInfo);
      
      ai.remember(beforeState, move, reward, afterState, this.gameEngine.gameOver);
      
      turns++;
      
      if (display) await this.sleep(100);
    }
    
    if (turns >= MAX_TURNS && !this.gameEngine.winner) {
      this.gameEngine.winner = null;
      this.gameEngine.gameOver = true;
    }
    
    const winner = this.gameEngine.winner;
    this.guppyGambit.recordGame(winner === 'w' ? 'win' : winner === 'b' ? 'loss' : 'draw');
    this.minnowMind.recordGame(winner === 'b' ? 'win' : winner === 'w' ? 'loss' : 'draw');
    
    this.totalGames++;
    
    return { winner: winner || 'draw', turns };
  }

  getState() {
    return {
      board: this.gameEngine.board,
      gold: { ...this.gameEngine.gold },
      turn: this.gameEngine.turn,
      turnNumber: this.gameEngine.turnNumber
    };
  }

  executeMove(move) {
    if (move.type === 'move') {
      this.gameEngine.tryMovePiece(move.from.x, move.from.y, move.to.x, move.to.y, { unpaid: false });
    } else if (move.type === 'purchase') {
      this.gameEngine.buyPiece(move.pieceType, move.spawnX, move.spawnY);
    } else if (move.type === 'pass') {
      this.gameEngine.passTurn();
    }
  }

  async runBatch(count, displayEvery = 0) {
    console.log(`🎮 Training: ${count} games`);
    this.trainingActive = true;
    
    for (let i = 0; i < count && this.trainingActive; i++) {
      const shouldDisplay = displayEvery > 0 && (i + 1) % displayEvery === 0;
      const result = await this.runGame(shouldDisplay);
      
      this.gameHistory.push({
        gameNumber: this.totalGames,
        winner: result.winner,
        turns: result.turns
      });
      
      // Neural network training
      if (this.totalGames % this.trainEveryNGames === 0) {
        await this.trainNetworks();
      }
      
      // Auto-save
      this.autoSave.autoSave(this.guppyGambit, this.minnowMind, this.totalGames);
      
      // Checkpoints
      this.autoSave.checkpointIfMilestone(
        this.guppyGambit, 
        this.minnowMind, 
        this.totalGames, 
        this.gameHistory
      );
      
      if ((i + 1) % 10 === 0) {
        console.log(`   ${i + 1}/${count} games`);
        this.printStats();
      }
    }
    
    // Final training pass
    await this.trainNetworks();
    
    // Save networks
    await this.saveNetworks();
    
    // Final save
    this.storage.saveToLocalStorage(this.guppyGambit, this.minnowMind, this.totalGames);
    
    console.log('✅ Training complete!');
    this.printStats();
  }

  /**
   * Train both neural networks
   */
  async trainNetworks() {
    if (this.guppyGambit.network && this.guppyGambit.replayBuffer.size() >= 100) {
      const gLosses = await this.guppyGambit.train(this.trainingEpochs);
      if (gLosses) {
        console.log(`   🧠 GuppyGambit: Actor=${gLosses.actorLoss.toFixed(4)}, Critic=${gLosses.criticLoss.toFixed(4)}`);
      }
    }
    
    if (this.minnowMind.network && this.minnowMind.replayBuffer.size() >= 100) {
      const mLosses = await this.minnowMind.train(this.trainingEpochs);
      if (mLosses) {
        console.log(`   🧠 MinnowMind: Actor=${mLosses.actorLoss.toFixed(4)}, Critic=${mLosses.criticLoss.toFixed(4)}`);
      }
    }
  }

  /**
   * Save neural networks
   */
  async saveNetworks() {
    if (this.guppyGambit.network) {
      await this.guppyGambit.saveNetwork();
    }
    if (this.minnowMind.network) {
      await this.minnowMind.saveNetwork();
    }
  }

  printStats() {
    const g = this.guppyGambit.getStats();
    const m = this.minnowMind.getStats();
    
    let gStr = `   GuppyGambit: ${g.wins}W ${g.losses}L ${g.draws}D (${g.winRate}) ε:${g.epsilon}`;
    if (g.networkUpdates) gStr += ` [Net:${g.networkUpdates} updates]`;
    
    let mStr = `   MinnowMind:  ${m.wins}W ${m.losses}L ${m.draws}D (${m.winRate}) ε:${m.epsilon}`;
    if (m.networkUpdates) mStr += ` [Net:${m.networkUpdates} updates]`;
    
    console.log(gStr);
    console.log(mStr);
  }

  stop() {
    this.trainingActive = false;
  }

  sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  saveProgress() {
    this.storage.saveToLocalStorage(this.guppyGambit, this.minnowMind, this.totalGames);
    console.log('💾 Progress saved manually');
  }

  downloadData() {
    this.storage.downloadTrainingData(
      this.guppyGambit, 
      this.minnowMind, 
      this.totalGames,
      this.gameHistory
    );
  }

  exportStats() {
    this.storage.exportStatsCSV(this.gameHistory);
  }

  resetTraining() {
    if (confirm('Reset ALL training data? This cannot be undone!')) {
      this.storage.clearStorage();
      
      // Clear replay buffers
      if (this.guppyGambit.replayBuffer) {
        this.guppyGambit.replayBuffer.clear();
      }
      if (this.minnowMind.replayBuffer) {
        this.minnowMind.replayBuffer.clear();
      }
      
      this.guppyGambit = new PennyGupAI(AI_CONFIGS.GuppyGambit);
      this.minnowMind = new PennyGupAI(AI_CONFIGS.MinnowMind);
      this.totalGames = 0;
      this.gameHistory = [];
      console.log('🗑️ Training reset');
    }
  }

  getStorageInfo() {
    return this.storage.getStorageInfo();
  }
}
