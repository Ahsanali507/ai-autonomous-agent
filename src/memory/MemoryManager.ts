import type { MemoryEntry } from '../core/types.js';
import { ShortTermMemory } from './ShortTermMemory.js';
import { LongTermMemory } from './LongTermMemory.js';
import { VectorStore } from './VectorStore.js';
import { createLogger } from '../utils/logger.js';

export interface MemoryManagerConfig {
  enableLongTerm?: boolean;
  enableVectorStore?: boolean;
  shortTermTTL?: number; // milliseconds
  postgresUrl?: string;
}

/**
 * MemoryManager - Orchestrates different memory stores
 */
export class MemoryManager {
  private agentId: string;
  private shortTerm: ShortTermMemory;
  private longTerm: LongTermMemory | null;
  private vectorStore: VectorStore | null;
  private config: MemoryManagerConfig;
  private logger: ReturnType<typeof createLogger>;

  constructor(agentId: string, config: MemoryManagerConfig = {}) {
    this.agentId = agentId;
    this.config = {
      enableLongTerm: config.enableLongTerm ?? false,
      enableVectorStore: config.enableVectorStore ?? false,
      shortTermTTL: config.shortTermTTL ?? 3600000, // 1 hour default
      postgresUrl: config.postgresUrl,
    };

    this.shortTerm = new ShortTermMemory(this.config.shortTermTTL);
    this.longTerm = null;
    this.vectorStore = null;
    this.logger = createLogger(`Memory:${agentId}`);
  }

  /**
   * Initialize memory stores
   */
  async initialize(): Promise<void> {
    this.logger.info('Initializing memory manager...');

    // Short-term memory is always available
    this.shortTerm = new ShortTermMemory(this.config.shortTermTTL);

    // Initialize long-term memory if enabled
    if (this.config.enableLongTerm && this.config.postgresUrl) {
      this.longTerm = new LongTermMemory(this.config.postgresUrl);
      await this.longTerm.initialize();
      this.logger.info('Long-term memory initialized');
    }

    // Initialize vector store if enabled
    if (this.config.enableVectorStore) {
      this.vectorStore = new VectorStore();
      await this.vectorStore.initialize();
      this.logger.info('Vector store initialized');
    }

    this.logger.info('Memory manager initialized');
  }

  /**
   * Store a value in memory
   */
  async store(key: string, value: unknown, ttl?: number): Promise<void> {
    const fullKey = `${this.agentId}:${key}`;

    // Always store in short-term memory
    this.shortTerm.set(fullKey, value, ttl);
    this.logger.debug(`Stored in short-term memory: ${key}`);

    // Optionally store in long-term memory
    if (this.longTerm) {
      await this.longTerm.store(this.agentId, key, value);
      this.logger.debug(`Stored in long-term memory: ${key}`);
    }
  }

  /**
   * Retrieve a value from memory
   */
  async retrieve(key: string): Promise<unknown> {
    const fullKey = `${this.agentId}:${key}`;

    // First check short-term memory
    const shortTermValue = this.shortTerm.get(fullKey);
    if (shortTermValue !== undefined) {
      this.logger.debug(`Retrieved from short-term memory: ${key}`);
      return shortTermValue;
    }

    // Check long-term memory if available
    if (this.longTerm) {
      const longTermValue = await this.longTerm.retrieve(this.agentId, key);
      if (longTermValue !== undefined) {
        // Cache in short-term memory
        this.shortTerm.set(fullKey, longTermValue);
        this.logger.debug(`Retrieved from long-term memory: ${key}`);
        return longTermValue;
      }
    }

    return undefined;
  }

  /**
   * Delete a value from memory
   */
  async delete(key: string): Promise<void> {
    const fullKey = `${this.agentId}:${key}`;

    this.shortTerm.delete(fullKey);

    if (this.longTerm) {
      await this.longTerm.delete(this.agentId, key);
    }

    this.logger.debug(`Deleted from memory: ${key}`);
  }

  /**
   * Search memory using semantic search
   */
  async search(query: string, limit: number = 10): Promise<MemoryEntry[]> {
    if (!this.vectorStore) {
      this.logger.warn('Vector store not enabled, semantic search unavailable');
      return [];
    }

    const results = await this.vectorStore.search(this.agentId, query, limit);
    this.logger.debug(`Semantic search for "${query}" returned ${results.length} results`);
    return results;
  }

  /**
   * Store a value with semantic embedding for later search
   */
  async storeWithEmbedding(
    key: string,
    value: unknown,
    textContent: string
  ): Promise<void> {
    // Store normally
    await this.store(key, value);

    // Store in vector store for semantic search
    if (this.vectorStore) {
      await this.vectorStore.store(this.agentId, key, value, textContent);
      this.logger.debug(`Stored with embedding: ${key}`);
    }
  }

  /**
   * Get all keys in short-term memory for this agent
   */
  getKeys(): string[] {
    return this.shortTerm.keys().filter((k) => k.startsWith(`${this.agentId}:`));
  }

  /**
   * Clear all short-term memory for this agent
   */
  clearShortTerm(): void {
    const keys = this.getKeys();
    for (const key of keys) {
      this.shortTerm.delete(key);
    }
    this.logger.info('Cleared short-term memory');
  }

  /**
   * Get memory statistics
   */
  getStats(): {
    shortTermEntries: number;
    shortTermSize: number;
    longTermEnabled: boolean;
    vectorStoreEnabled: boolean;
  } {
    return {
      shortTermEntries: this.getKeys().length,
      shortTermSize: this.shortTerm.size(),
      longTermEnabled: this.longTerm !== null,
      vectorStoreEnabled: this.vectorStore !== null,
    };
  }

  /**
   * Cleanup and close connections
   */
  async cleanup(): Promise<void> {
    this.clearShortTerm();

    if (this.longTerm) {
      await this.longTerm.close();
    }

    if (this.vectorStore) {
      await this.vectorStore.close();
    }

    this.logger.info('Memory manager cleaned up');
  }
}