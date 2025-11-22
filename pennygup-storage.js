/**
 * pennygup-storage.js
 * Handles saving/loading training data and model checkpoints
 * 
 * Storage Format:
 * - Browser localStorage for quick saves
 * - File download for backups/sharing
 * - Standard JSON format for compatibility
 */

export class PennyGupStorage {
  constructor() {
    this.storageKey = 'pennygup_training_data';
  }

  /**
   * Save both AIs to localStorage (quick save)
   */
  saveToLocalStorage(guppyGambit, minnowMind, totalGames) {
    const data = {
      version: '1.0',
      timestamp: new Date().toISOString(),
      totalGames: totalGames,
      ais: {
        GuppyGambit: this.serializeAI(guppyGambit),
        MinnowMind: this.serializeAI(minnowMind)
      }
    };
    
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(data));
      console.log('✅ Saved to localStorage');
      return true;
    } catch (e) {
      console.error('❌ localStorage save failed:', e);
      return false;
    }
  }

  /**
   * Load from localStorage
   */
  loadFromLocalStorage() {
    try {
      const data = localStorage.getItem(this.storageKey);
      if (!data) return null;
      
      const parsed = JSON.parse(data);
      console.log(`📂 Loaded training data: ${parsed.totalGames} games`);
      return parsed;
    } catch (e) {
      console.error('❌ localStorage load failed:', e);
      return null;
    }
  }

  /**
   * Download training data as JSON file
   */
  downloadTrainingData(guppyGambit, minnowMind, totalGames, gameHistory) {
    const data = {
      version: '1.0',
      timestamp: new Date().toISOString(),
      totalGames: totalGames,
      gameHistory: gameHistory.slice(-100), // Last 100 games
      ais: {
        GuppyGambit: this.serializeAI(guppyGambit),
        MinnowMind: this.serializeAI(minnowMind)
      },
      summary: {
        guppyWinRate: guppyGambit.gamesPlayed > 0 
          ? (guppyGambit.wins / guppyGambit.gamesPlayed * 100).toFixed(1) 
          : 0,
        minnowWinRate: minnowMind.gamesPlayed > 0
          ? (minnowMind.wins / minnowMind.gamesPlayed * 100).toFixed(1)
          : 0
      }
    };
    
    const blob = new Blob([JSON.stringify(data, null, 2)], { 
      type: 'application/json' 
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pennygup-training-${totalGames}games-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    
    console.log(`💾 Downloaded training data (${totalGames} games)`);
  }

  /**
   * Serialize AI to JSON-friendly format
   */
  serializeAI(ai) {
    return {
      name: ai.name,
      color: ai.color,
      personality: ai.personality,
      config: {
        gamma: ai.gamma,
        learningRate: ai.learningRate,
        epsilonDecay: ai.epsilonDecay,
        openingBook: ai.openingBook
      },
      stats: {
        gamesPlayed: ai.gamesPlayed,
        wins: ai.wins,
        losses: ai.losses,
        draws: ai.draws,
        currentEpsilon: ai.getCurrentEpsilon(0)
      },
      // Note: Neural network weights will be saved separately when we add them
      hasNeuralNetwork: false
    };
  }

  /**
   * Restore AI stats from saved data
   */
  restoreAI(ai, savedData) {
    if (!savedData) return false;
    
    try {
      ai.gamesPlayed = savedData.stats.gamesPlayed;
      ai.wins = savedData.stats.wins;
      ai.losses = savedData.stats.losses;
      ai.draws = savedData.stats.draws;
      
      // Recalculate epsilon based on games played
      ai.epsilon = 1.0 * Math.pow(ai.epsilonDecay, ai.gamesPlayed);
      
      console.log(`✅ Restored ${ai.name}: ${ai.gamesPlayed} games played`);
      return true;
    } catch (e) {
      console.error(`❌ Failed to restore ${ai.name}:`, e);
      return false;
    }
  }

  /**
   * Create checkpoint (milestone save)
   */
  createCheckpoint(guppyGambit, minnowMind, totalGames, gameHistory) {
    const milestone = Math.floor(totalGames / 100) * 100; // Round to nearest 100
    const data = {
      checkpoint: milestone,
      version: '1.0',
      timestamp: new Date().toISOString(),
      totalGames: totalGames,
      ais: {
        GuppyGambit: this.serializeAI(guppyGambit),
        MinnowMind: this.serializeAI(minnowMind)
      },
      recentGames: gameHistory.slice(-20) // Last 20 games
    };
    
    const blob = new Blob([JSON.stringify(data, null, 2)], { 
      type: 'application/json' 
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pennygup-checkpoint-${milestone}games.json`;
    a.click();
    URL.revokeObjectURL(url);
    
    console.log(`📸 Checkpoint saved at ${milestone} games`);
  }

  /**
   * Load training data from uploaded file
   */
  async loadFromFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      
      reader.onload = (e) => {
        try {
          const data = JSON.parse(e.target.result);
          console.log(`📂 Loaded file: ${data.totalGames} games`);
          resolve(data);
        } catch (err) {
          reject(new Error('Invalid JSON file'));
        }
      };
      
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsText(file);
    });
  }

  /**
   * Export training statistics as CSV
   */
  exportStatsCSV(gameHistory) {
    const csv = ['Game,Winner,Turns'];
    
    gameHistory.forEach(game => {
      csv.push(`${game.gameNumber},${game.winner},${game.turns}`);
    });
    
    const blob = new Blob([csv.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pennygup-stats-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    
    console.log('📊 Stats exported to CSV');
  }

  /**
   * Clear all saved data
   */
  clearStorage() {
    localStorage.removeItem(this.storageKey);
    console.log('🗑️ Cleared localStorage');
  }

  /**
   * Get storage info
   */
  getStorageInfo() {
    const data = this.loadFromLocalStorage();
    if (!data) {
      return { exists: false };
    }
    
    return {
      exists: true,
      totalGames: data.totalGames,
      timestamp: data.timestamp,
      ais: Object.keys(data.ais)
    };
  }
}

/**
 * Auto-save system: saves every N games
 */
export class AutoSaveManager {
  constructor(storage, interval = 100) {
    this.storage = storage;
    this.interval = interval; // Save every N games
    this.lastSave = 0;
  }

  /**
   * Check if we should auto-save
   */
  shouldSave(totalGames) {
    return totalGames - this.lastSave >= this.interval;
  }

  /**
   * Perform auto-save
   */
  autoSave(guppyGambit, minnowMind, totalGames) {
    if (this.shouldSave(totalGames)) {
      this.storage.saveToLocalStorage(guppyGambit, minnowMind, totalGames);
      this.lastSave = totalGames;
      console.log(`💾 Auto-saved at ${totalGames} games`);
      return true;
    }
    return false;
  }

  /**
   * Create checkpoint at milestones (100, 500, 1000, etc.)
   */
  checkpointIfMilestone(guppyGambit, minnowMind, totalGames, gameHistory) {
    const milestones = [100, 250, 500, 1000, 2000, 5000];
    
    if (milestones.includes(totalGames)) {
      this.storage.createCheckpoint(guppyGambit, minnowMind, totalGames, gameHistory);
      return true;
    }
    return false;
  }
}
