/**
 * pennygup-network.js
 * TensorFlow.js Neural Network for Chess AI
 * 
 * Architecture:
 * - State encoder: 12x12x13 board (12 piece types + empty)
 * - Actor network: Outputs move probabilities
 * - Critic network: Outputs state value estimate
 * - Shared convolutional layers for feature extraction
 */

// Import TensorFlow.js (loaded via CDN in HTML)
// Assumes: <script src="https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.11.0"></script>

const COLS = 12, ROWS = 12;

// Board encoding channels (one-hot per piece type)
const PIECE_CHANNELS = {
  'p': 0,  // White pawn
  'P': 1,  // Black pawn
  'n': 2,  // White knight
  'N': 3,  // Black knight
  'b': 4,  // White bishop
  'B': 5,  // Black bishop
  'r': 6,  // White rook
  'R': 7,  // Black rook
  'd': 8,  // White dragonfly
  'D': 9,  // Black dragonfly
  'q': 10, // White queen
  'Q': 11, // Black queen
  'k': 12  // King (either color, special handling)
};

export class PennyGupNetwork {
  constructor(config = {}) {
    this.learningRate = config.learningRate || 0.0001;
    this.batchSize = config.batchSize || 32;
    this.gamma = config.gamma || 0.95;
    
    this.actorModel = null;
    this.criticModel = null;
    this.optimizer = null;
    
    this.trainingHistory = {
      actorLoss: [],
      criticLoss: [],
      episodeRewards: []
    };
    
    console.log('🧠 Initializing TensorFlow.js networks...');
    this.buildNetworks();
  }

  /**
   * Build Actor-Critic neural networks
   */
  buildNetworks() {
    // Check if TensorFlow.js is available
    if (typeof tf === 'undefined') {
      console.error('❌ TensorFlow.js not loaded!');
      return;
    }

    // Shared feature extractor
    const boardInput = tf.input({ shape: [ROWS, COLS, 13], name: 'board_input' });
    const metaInput = tf.input({ shape: [6], name: 'meta_input' }); // [myGold, enemyGold, turnNum, myMaterial, enemyMaterial, territoryAdvantage]
    
    // Convolutional layers for spatial features
    let conv1 = tf.layers.conv2d({
      filters: 64,
      kernelSize: 3,
      padding: 'same',
      activation: 'relu',
      name: 'conv1'
    }).apply(boardInput);
    
    let conv2 = tf.layers.conv2d({
      filters: 128,
      kernelSize: 3,
      padding: 'same',
      activation: 'relu',
      name: 'conv2'
    }).apply(conv1);
    
    let conv3 = tf.layers.conv2d({
      filters: 128,
      kernelSize: 3,
      padding: 'same',
      activation: 'relu',
      name: 'conv3'
    }).apply(conv2);
    
    // Flatten spatial features
    let flattened = tf.layers.flatten({ name: 'flatten' }).apply(conv3);
    
    // Combine with metadata
    let combined = tf.layers.concatenate({ name: 'combine_features' })
      .apply([flattened, metaInput]);
    
    let dense1 = tf.layers.dense({
      units: 512,
      activation: 'relu',
      name: 'shared_dense1'
    }).apply(combined);
    
    let dense2 = tf.layers.dense({
      units: 256,
      activation: 'relu',
      name: 'shared_dense2'
    }).apply(dense1);
    
    // ACTOR HEAD: Policy network (action probabilities)
    let actorHidden = tf.layers.dense({
      units: 128,
      activation: 'relu',
      name: 'actor_hidden'
    }).apply(dense2);
    
    // Output: Move type probabilities [standard_move, purchase, pass]
    let actorOutput = tf.layers.dense({
      units: 3,
      activation: 'softmax',
      name: 'actor_output'
    }).apply(actorHidden);
    
    this.actorModel = tf.model({
      inputs: [boardInput, metaInput],
      outputs: actorOutput,
      name: 'actor_network'
    });
    
    // CRITIC HEAD: Value network (state evaluation)
    let criticHidden = tf.layers.dense({
      units: 128,
      activation: 'relu',
      name: 'critic_hidden'
    }).apply(dense2);
    
    // Output: Single value estimate
    let criticOutput = tf.layers.dense({
      units: 1,
      activation: 'linear',
      name: 'critic_output'
    }).apply(criticHidden);
    
    this.criticModel = tf.model({
      inputs: [boardInput, metaInput],
      outputs: criticOutput,
      name: 'critic_network'
    });
    
    // Optimizer
    this.optimizer = tf.train.adam(this.learningRate);
    
    console.log('✅ Networks built!');
    console.log(`   Actor params: ${this.actorModel.countParams()}`);
    console.log(`   Critic params: ${this.criticModel.countParams()}`);
  }

  /**
   * Encode game state as tensor
   */
  encodeState(gameState) {
    const { board, gold, turnNumber, myColor } = gameState;
    
    return tf.tidy(() => {
      // Board encoding: 12x12x13 tensor
      const boardArray = new Float32Array(ROWS * COLS * 13);
      
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const piece = board[x][y];
          const baseIdx = (y * COLS + x) * 13;
          
          if (piece) {
            // Encode piece type and color
            const pieceChar = piece.color === myColor 
              ? piece.type.toLowerCase() 
              : piece.type.toUpperCase();
            
            const channel = PIECE_CHANNELS[pieceChar];
            if (channel !== undefined) {
              boardArray[baseIdx + channel] = 1.0;
            }
          }
        }
      }
      
      const boardTensor = tf.tensor4d(boardArray, [1, ROWS, COLS, 13]);
      
      // Metadata encoding: [myGold, enemyGold, turnNum, myMaterial, enemyMaterial, territoryAdv]
      const enemyColor = myColor === 'w' ? 'b' : 'w';
      const myGold = gold[myColor] / 1000.0; // Normalize
      const enemyGold = gold[enemyColor] / 1000.0;
      const turnNorm = turnNumber / 50.0;
      
      // Calculate material and territory (simplified)
      let myMaterial = 0, enemyMaterial = 0;
      const tonnage = { p:1, n:3, b:3, r:5, d:6, q:9, k:100 };
      
      for (let x = 0; x < COLS; x++) {
        for (let y = 0; y < ROWS; y++) {
          const p = board[x][y];
          if (p && p.type !== 'k') {
            const val = tonnage[p.type] || 0;
            if (p.color === myColor) myMaterial += val;
            else enemyMaterial += val;
          }
        }
      }
      
      const myMatNorm = myMaterial / 100.0;
      const enemyMatNorm = enemyMaterial / 100.0;
      const territoryAdv = 0; // Placeholder
      
      const metaTensor = tf.tensor2d([[
        myGold, enemyGold, turnNorm, myMatNorm, enemyMatNorm, territoryAdv
      ]]);
      
      return { boardTensor, metaTensor };
    });
  }

  /**
   * Get action probabilities from actor network
   */
  async predictAction(gameState) {
    if (!this.actorModel) return null;
    
    const { boardTensor, metaTensor } = this.encodeState(gameState);
    
    try {
      const predictions = this.actorModel.predict([boardTensor, metaTensor]);
      const probs = await predictions.data();
      
      // Clean up
      boardTensor.dispose();
      metaTensor.dispose();
      predictions.dispose();
      
      return {
        moveProb: probs[0],      // Standard move
        purchaseProb: probs[1],  // Purchase
        passProb: probs[2]       // Pass
      };
    } catch (e) {
      console.error('Prediction error:', e);
      boardTensor.dispose();
      metaTensor.dispose();
      return null;
    }
  }

  /**
   * Get state value from critic network
   */
  async evaluateState(gameState) {
    if (!this.criticModel) return 0;
    
    const { boardTensor, metaTensor } = this.encodeState(gameState);
    
    try {
      const value = this.criticModel.predict([boardTensor, metaTensor]);
      const valueData = await value.data();
      
      boardTensor.dispose();
      metaTensor.dispose();
      value.dispose();
      
      return valueData[0];
    } catch (e) {
      console.error('Evaluation error:', e);
      boardTensor.dispose();
      metaTensor.dispose();
      return 0;
    }
  }

  /**
   * Train on batch of experiences
   */
  async trainOnBatch(experiences) {
    if (!this.actorModel || !this.criticModel || experiences.length === 0) {
      return { actorLoss: 0, criticLoss: 0 };
    }

    // Sample batch
    const batchSize = Math.min(this.batchSize, experiences.length);
    const batch = [];
    for (let i = 0; i < batchSize; i++) {
      const idx = Math.floor(Math.random() * experiences.length);
      batch.push(experiences[idx]);
    }

    const losses = await tf.tidy(() => {
      // Prepare batch data
      const states = batch.map(e => this.encodeState(e.state));
      const nextStates = batch.map(e => this.encodeState(e.nextState));
      const rewards = tf.tensor1d(batch.map(e => e.reward));
      const dones = tf.tensor1d(batch.map(e => e.done ? 0 : 1));

      // Stack tensors
      const boardBatch = tf.concat(states.map(s => s.boardTensor));
      const metaBatch = tf.concat(states.map(s => s.metaTensor));
      const nextBoardBatch = tf.concat(nextStates.map(s => s.boardTensor));
      const nextMetaBatch = tf.concat(nextStates.map(s => s.metaTensor));

      // CRITIC TRAINING: TD-learning
      const criticLoss = this.optimizer.minimize(() => {
        const currentValues = this.criticModel.predict([boardBatch, metaBatch]);
        const nextValues = this.criticModel.predict([nextBoardBatch, nextMetaBatch]);
        
        // TD target: r + gamma * V(s')
        const targets = rewards.add(nextValues.squeeze().mul(dones).mul(this.gamma));
        
        // MSE loss
        const loss = tf.losses.meanSquaredError(targets, currentValues.squeeze());
        return loss;
      });

      // ACTOR TRAINING: Policy gradient
      const actorLoss = this.optimizer.minimize(() => {
        const actionProbs = this.actorModel.predict([boardBatch, metaBatch]);
        const values = this.criticModel.predict([boardBatch, metaBatch]);
        
        // Advantage: A(s,a) = r + gamma*V(s') - V(s)
        const nextValues = this.criticModel.predict([nextBoardBatch, nextMetaBatch]);
        const advantages = rewards.add(nextValues.squeeze().mul(dones).mul(this.gamma)).sub(values.squeeze());
        
        // Policy gradient loss (negative log-likelihood weighted by advantage)
        const logProbs = actionProbs.log();
        const loss = logProbs.mul(advantages.expandDims(1)).mean().neg();
        return loss;
      });

      return {
        actorLoss: actorLoss.dataSync()[0],
        criticLoss: criticLoss.dataSync()[0]
      };
    });

    this.trainingHistory.actorLoss.push(losses.actorLoss);
    this.trainingHistory.criticLoss.push(losses.criticLoss);

    return losses;
  }

  /**
   * Save model weights
   */
  async saveWeights(name = 'pennygup') {
    if (!this.actorModel || !this.criticModel) return;
    
    try {
      await this.actorModel.save(`localstorage://${name}-actor`);
      await this.criticModel.save(`localstorage://${name}-critic`);
      console.log(`💾 Saved weights: ${name}`);
    } catch (e) {
      console.error('Save error:', e);
    }
  }

  /**
   * Load model weights
   */
  async loadWeights(name = 'pennygup') {
    try {
      this.actorModel = await tf.loadLayersModel(`localstorage://${name}-actor`);
      this.criticModel = await tf.loadLayersModel(`localstorage://${name}-critic`);
      console.log(`📂 Loaded weights: ${name}`);
      return true;
    } catch (e) {
      console.log(`ℹ️  No saved weights found for ${name}`);
      return false;
    }
  }

  /**
   * Get training statistics
   */
  getStats() {
    const recentActorLoss = this.trainingHistory.actorLoss.slice(-10);
    const recentCriticLoss = this.trainingHistory.criticLoss.slice(-10);
    
    const avgActorLoss = recentActorLoss.length > 0
      ? recentActorLoss.reduce((a, b) => a + b, 0) / recentActorLoss.length
      : 0;
    
    const avgCriticLoss = recentCriticLoss.length > 0
      ? recentCriticLoss.reduce((a, b) => a + b, 0) / recentCriticLoss.length
      : 0;

    return {
      totalUpdates: this.trainingHistory.actorLoss.length,
      avgActorLoss: avgActorLoss.toFixed(4),
      avgCriticLoss: avgCriticLoss.toFixed(4),
      memoryUsage: tf.memory()
    };
  }

  /**
   * Cleanup
   */
  dispose() {
    if (this.actorModel) this.actorModel.dispose();
    if (this.criticModel) this.criticModel.dispose();
  }
}
