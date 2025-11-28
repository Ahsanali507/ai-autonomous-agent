import pg from 'pg';
import { createLogger } from '../utils/logger.js';

const { Pool } = pg;

/**
 * LongTermMemory - PostgreSQL-backed persistent storage
 */
export class LongTermMemory {
  private pool: pg.Pool;
  private logger: ReturnType<typeof createLogger>;
  private initialized: boolean;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString });
    this.logger = createLogger('LongTermMemory');
    this.initialized = false;
  }

  /**
   * Initialize the database schema
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      await this.pool.query(`
        CREATE TABLE IF NOT EXISTS memory_entries (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          agent_id UUID NOT NULL,
          key TEXT NOT NULL,
          content JSONB NOT NULL,
          created_at TIMESTAMP DEFAULT NOW(),
          updated_at TIMESTAMP DEFAULT NOW(),
          UNIQUE(agent_id, key)
        );

        CREATE INDEX IF NOT EXISTS idx_memory_agent_id ON memory_entries(agent_id);
        CREATE INDEX IF NOT EXISTS idx_memory_key ON memory_entries(key);
      `);

      this.initialized = true;
      this.logger.info('Long-term memory initialized');
    } catch (error) {
      this.logger.error('Failed to initialize long-term memory', { error });
      throw error;
    }
  }

  /**
   * Store a value
   */
  async store(agentId: string, key: string, value: unknown): Promise<void> {
    try {
      await this.pool.query(
        `
        INSERT INTO memory_entries (agent_id, key, content, updated_at)
        VALUES ($1, $2, $3, NOW())
        ON CONFLICT (agent_id, key)
        DO UPDATE SET content = $3, updated_at = NOW()
        `,
        [agentId, key, JSON.stringify(value)]
      );
    } catch (error) {
      this.logger.error(`Failed to store key: ${key}`, { error });
      throw error;
    }
  }

  /**
   * Retrieve a value
   */
  async retrieve(agentId: string, key: string): Promise<unknown> {
    try {
      const result = await this.pool.query(
        `SELECT content FROM memory_entries WHERE agent_id = $1 AND key = $2`,
        [agentId, key]
      );

      if (result.rows.length === 0) {
        return undefined;
      }

      return result.rows[0].content;
    } catch (error) {
      this.logger.error(`Failed to retrieve key: ${key}`, { error });
      throw error;
    }
  }

  /**
   * Delete a value
   */
  async delete(agentId: string, key: string): Promise<boolean> {
    try {
      const result = await this.pool.query(
        `DELETE FROM memory_entries WHERE agent_id = $1 AND key = $2`,
        [agentId, key]
      );
      return (result.rowCount ?? 0) > 0;
    } catch (error) {
      this.logger.error(`Failed to delete key: ${key}`, { error });
      throw error;
    }
  }

  /**
   * List all keys for an agent
   */
  async listKeys(agentId: string): Promise<string[]> {
    try {
      const result = await this.pool.query(
        `SELECT key FROM memory_entries WHERE agent_id = $1`,
        [agentId]
      );
      return result.rows.map((row) => row.key);
    } catch (error) {
      this.logger.error('Failed to list keys', { error });
      throw error;
    }
  }

  /**
   * Get all entries for an agent
   */
  async getAll(agentId: string): Promise<Array<{ key: string; content: unknown; createdAt: Date }>> {
    try {
      const result = await this.pool.query(
        `SELECT key, content, created_at FROM memory_entries WHERE agent_id = $1`,
        [agentId]
      );
      return result.rows.map((row) => ({
        key: row.key,
        content: row.content,
        createdAt: row.created_at,
      }));
    } catch (error) {
      this.logger.error('Failed to get all entries', { error });
      throw error;
    }
  }

  /**
   * Search entries by key pattern
   */
  async searchByKey(agentId: string, pattern: string): Promise<Array<{ key: string; content: unknown }>> {
    try {
      const result = await this.pool.query(
        `SELECT key, content FROM memory_entries WHERE agent_id = $1 AND key LIKE $2`,
        [agentId, `%${pattern}%`]
      );
      return result.rows.map((row) => ({
        key: row.key,
        content: row.content,
      }));
    } catch (error) {
      this.logger.error('Failed to search by key', { error });
      throw error;
    }
  }

  /**
   * Clear all entries for an agent
   */
  async clear(agentId: string): Promise<number> {
    try {
      const result = await this.pool.query(
        `DELETE FROM memory_entries WHERE agent_id = $1`,
        [agentId]
      );
      return result.rowCount ?? 0;
    } catch (error) {
      this.logger.error('Failed to clear entries', { error });
      throw error;
    }
  }

  /**
   * Get entry count for an agent
   */
  async count(agentId: string): Promise<number> {
    try {
      const result = await this.pool.query(
        `SELECT COUNT(*) FROM memory_entries WHERE agent_id = $1`,
        [agentId]
      );
      return parseInt(result.rows[0].count, 10);
    } catch (error) {
      this.logger.error('Failed to count entries', { error });
      throw error;
    }
  }

  /**
   * Close the database connection
   */
  async close(): Promise<void> {
    await this.pool.end();
    this.logger.info('Long-term memory connection closed');
  }
}