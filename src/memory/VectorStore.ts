import { v4 as uuidv4 } from 'uuid';
import type { MemoryEntry } from '../core/types.js';
import { createLogger } from '../utils/logger.js';

interface VectorEntry {
  id: string;
  agentId: string;
  key: string;
  content: unknown;
  textContent: string;
  embedding: number[];
  createdAt: Date;
}

/**
 * VectorStore - In-memory vector store for semantic search
 * Note: For production, integrate with pgvector, Pinecone, Weaviate, etc.
 */
export class VectorStore {
  private entries: Map<string, VectorEntry>;
  private logger: ReturnType<typeof createLogger>;
  private embedDimensions: number;

  constructor(embedDimensions: number = 1536) {
    this.entries = new Map();
    this.logger = createLogger('VectorStore');
    this.embedDimensions = embedDimensions;
  }

  /**
   * Initialize the vector store
   */
  async initialize(): Promise<void> {
    this.logger.info('Vector store initialized (in-memory mode)');
  }

  /**
   * Store a value with its embedding
   */
  async store(
    agentId: string,
    key: string,
    content: unknown,
    textContent: string
  ): Promise<void> {
    const embedding = await this.generateEmbedding(textContent);

    const entry: VectorEntry = {
      id: uuidv4(),
      agentId,
      key,
      content,
      textContent,
      embedding,
      createdAt: new Date(),
    };

    this.entries.set(`${agentId}:${key}`, entry);
    this.logger.debug(`Stored vector entry: ${key}`);
  }

  /**
   * Search for similar entries
   */
  async search(agentId: string, query: string, limit: number = 10): Promise<MemoryEntry[]> {
    const queryEmbedding = await this.generateEmbedding(query);

    // Get all entries for this agent
    const agentEntries = Array.from(this.entries.values()).filter(
      (e) => e.agentId === agentId
    );

    if (agentEntries.length === 0) {
      return [];
    }

    // Calculate cosine similarity for each entry
    const scored = agentEntries.map((entry) => ({
      entry,
      score: this.cosineSimilarity(queryEmbedding, entry.embedding),
    }));

    // Sort by similarity and take top results
    scored.sort((a, b) => b.score - a.score);
    const topResults = scored.slice(0, limit);

    return topResults.map((r) => ({
      id: r.entry.id,
      agentId: r.entry.agentId,
      type: 'semantic' as const,
      content: r.entry.content,
      embedding: r.entry.embedding,
      createdAt: r.entry.createdAt,
    }));
  }

  /**
   * Delete an entry
   */
  async delete(agentId: string, key: string): Promise<boolean> {
    return this.entries.delete(`${agentId}:${key}`);
  }

  /**
   * Clear all entries for an agent
   */
  async clearAgent(agentId: string): Promise<number> {
    let count = 0;
    for (const [key, entry] of this.entries) {
      if (entry.agentId === agentId) {
        this.entries.delete(key);
        count++;
      }
    }
    return count;
  }

  /**
   * Get entry count
   */
  count(agentId?: string): number {
    if (!agentId) {
      return this.entries.size;
    }
    return Array.from(this.entries.values()).filter((e) => e.agentId === agentId).length;
  }

  /**
   * Close the vector store
   */
  async close(): Promise<void> {
    this.entries.clear();
    this.logger.info('Vector store closed');
  }

  /**
   * Generate embedding for text
   * Note: This is a placeholder. In production, use OpenAI embeddings or similar.
   */
  private async generateEmbedding(text: string): Promise<number[]> {
    // Simple hash-based embedding for demo purposes
    // In production, use: await openai.embeddings.create({ model: "text-embedding-3-small", input: text })
    const embedding: number[] = new Array(this.embedDimensions).fill(0);

    // Simple deterministic embedding based on character codes
    for (let i = 0; i < text.length; i++) {
      const charCode = text.charCodeAt(i);
      const index = i % this.embedDimensions;
      embedding[index] += charCode / 1000;
    }

    // Normalize the vector
    const magnitude = Math.sqrt(embedding.reduce((sum, val) => sum + val * val, 0));
    if (magnitude > 0) {
      for (let i = 0; i < embedding.length; i++) {
        embedding[i] /= magnitude;
      }
    }

    return embedding;
  }

  /**
   * Calculate cosine similarity between two vectors
   */
  private cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) {
      return 0;
    }

    let dotProduct = 0;
    let magnitudeA = 0;
    let magnitudeB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      magnitudeA += a[i] * a[i];
      magnitudeB += b[i] * b[i];
    }

    magnitudeA = Math.sqrt(magnitudeA);
    magnitudeB = Math.sqrt(magnitudeB);

    if (magnitudeA === 0 || magnitudeB === 0) {
      return 0;
    }

    return dotProduct / (magnitudeA * magnitudeB);
  }
}