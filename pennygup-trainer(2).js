/**
 * pennygup-trainer.js
 * Coordinates training between GuppyGambit and MinnowMind
 * Now with auto-save and checkpoint system!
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
    
    // Storage system
    this.storage = new PennyGupStorage();
    this.autoSave = new AutoSaveManager(this.storage, 100); // Auto-save every 100 games
    
    // Try to load saved progress
    this.loadProgress();
    
    console.log('ðŸŽ“ PennyGup Trainer ready!');
    console.log(`   GuppyGambit vs MinnowMind`);
  }

  /**
   * Load saved progress from localStorage
   */
  loadProgress() {
    const saved = this.storage.loadFromLocalStorage();
    if (saved && saved.ais) {
      this.storage.restoreAI(this.guppyGambit, saved.ais.GuppyGambit);
      this.storage.restoreAI(this.minnowMind, saved.ais.MinnowMind);
      this.totalGames = saved.totalGames || 0;
      console.log(`ðŸ“‚ Resumed from ${this.totalGames} games`);
    }
  }

  /**
   * Run one game
   */
  async runGame(display = false) {
    // Reset game (resets gold too!)
    this.gameEngine.initBoard();
    
    const MAX_TURNS = 50;
    let turns = 0;
    
    while (!this.gameEngine.gameOver && turns < MAX_TURNS) {
      const beforeState = this.getState();
      const ai = beforeState.turn === 'w' ? this.guppyGambit : this.minnowMind;
      
      const move = ai.chooseMove(beforeState, (x, y) => this.gameEngine.computeLegalMoves(x, y));
      
      let moveInfo = { type: 'pass' };
      
      if (move) {
        // Capture state before move
        const capturedPiece = move.type === 'move' && move.to 
          ? this.gameEngine.board[move.to.x]?.[move.to.y]?.type 
          : null;
        
        // Execute move
        this.executeMove(move);
        
        // Build move info for reward calculation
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
      
      // Calculate reward
      const afterState = this.getState();
      const reward = ai.calculateReward(beforeState, afterState, moveInfo);
      
      // Store experience (for future neural network training)
      ai.remember(beforeState, move, reward, afterState, this.gameEngine.gameOver);
      
      turns++;
      
      if (display) await this.sleep(100);
    }
    
    // Draw if hit turn limit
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
    console.log(`ðŸŽ® Training: ${count} games`);
    this.trainingActive = true;
    
    for (let i = 0; i < count && this.trainingActive; i++) {
      const shouldDisplay = displayEvery > 0 && (i + 1) % displayEvery === 0;
      const result = await this.runGame(shouldDisplay);
      
      // Store game in history
      this.gameHistory.push({
        gameNumber: this.totalGames,
        winner: result.winner,
        turns: result.turns
      });
      
      // Auto-save check
      this.autoSave.autoSave(this.guppyGambit, this.minnowMind, this.totalGames);
      
      // Checkpoint at milestones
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
    
    // Final save
    this.storage.saveToLocalStorage(this.guppyGambit, this.minnowMind, this.totalGames);
    
    console.log('âœ… Training complete!');
    this.printStats();
  }

  printStats() {
    const g = this.guppyGambit.getStats();
    const m = this.minnowMind.getStats();
    console.log(`   GuppyGambit: ${g.wins}W ${g.losses}L ${g.draws}D (${g.winRate}) Îµ:${g.epsilon}`);
    console.log(`   MinnowMind:  ${m.wins}W ${m.losses}L ${m.draws}D (${m.winRate}) Îµ:${m.epsilon}`);
  }

  stop() {
    this.trainingActive = false;
  }

  sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  /**
   * Manual save
   */
  saveProgress() {
    this.storage.saveToLocalStorage(this.guppyGambit, this.minnowMind, this.totalGames);
    console.log('ðŸ’¾ Progress saved manually');
  }

  /**
   * Download training data
   */
  downloadData() {
    this.storage.downloadTrainingData(
      this.guppyGambit, 
      this.minnowMind, 
      this.totalGames,
      this.gameHistory
    );
  }

  /**
   * Export stats as CSV
   */
  exportStats() {
    this.storage.exportStatsCSV(this.gameHistory);
  }

  /**
   * Reset everything (clear training)
   */
  resetTraining() {
    if (confirm('Reset ALL training data? This cannot be undone!')) {
      this.storage.clearStorage();
      this.guppyGambit = new PennyGupAI(AI_CONFIGS.GuppyGambit);
      this.minnowMind = new PennyGupAI(AI_CONFIGS.MinnowMind);
      this.totalGames = 0;
      this.gameHistory = [];
      console.log('ðŸ—‘ï¸ Training reset');
    }
  }

  /**
   * Get storage info
   */
  getStorageInfo() {
    return this.storage.getStorageInfo();
  }
}
