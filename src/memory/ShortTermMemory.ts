interface MemoryItem {
  value: unknown;
  expiresAt?: number;
}

/**
 * ShortTermMemory - In-memory key-value store with optional TTL
 */
export class ShortTermMemory {
  private store: Map<string, MemoryItem>;
  private defaultTTL: number;
  private cleanupInterval: ReturnType<typeof setInterval> | null;

  constructor(defaultTTL: number = 3600000) {
    this.store = new Map();
    this.defaultTTL = defaultTTL;
    this.cleanupInterval = null;

    // Start cleanup interval
    this.startCleanup();
  }

  /**
   * Set a value with optional TTL
   */
  set(key: string, value: unknown, ttl?: number): void {
    const expiresAt = ttl !== undefined ? Date.now() + ttl : undefined;
    this.store.set(key, { value, expiresAt });
  }

  /**
   * Get a value by key
   */
  get(key: string): unknown {
    const item = this.store.get(key);
    if (!item) {
      return undefined;
    }

    // Check expiration
    if (item.expiresAt && Date.now() > item.expiresAt) {
      this.store.delete(key);
      return undefined;
    }

    return item.value;
  }

  /**
   * Check if a key exists and is not expired
   */
  has(key: string): boolean {
    const value = this.get(key);
    return value !== undefined;
  }

  /**
   * Delete a key
   */
  delete(key: string): boolean {
    return this.store.delete(key);
  }

  /**
   * Get all keys
   */
  keys(): string[] {
    this.cleanup();
    return Array.from(this.store.keys());
  }

  /**
   * Get all entries
   */
  entries(): Array<[string, unknown]> {
    this.cleanup();
    return Array.from(this.store.entries()).map(([key, item]) => [key, item.value]);
  }

  /**
   * Get the number of items
   */
  size(): number {
    this.cleanup();
    return this.store.size;
  }

  /**
   * Clear all items
   */
  clear(): void {
    this.store.clear();
  }

  /**
   * Set multiple values at once
   */
  setMany(items: Array<{ key: string; value: unknown; ttl?: number }>): void {
    for (const { key, value, ttl } of items) {
      this.set(key, value, ttl);
    }
  }

  /**
   * Get multiple values at once
   */
  getMany(keys: string[]): Map<string, unknown> {
    const result = new Map<string, unknown>();
    for (const key of keys) {
      const value = this.get(key);
      if (value !== undefined) {
        result.set(key, value);
      }
    }
    return result;
  }

  /**
   * Update TTL for an existing key
   */
  touch(key: string, ttl?: number): boolean {
    const item = this.store.get(key);
    if (!item) {
      return false;
    }

    const newTTL = ttl ?? this.defaultTTL;
    item.expiresAt = Date.now() + newTTL;
    return true;
  }

  /**
   * Get remaining TTL for a key
   */
  ttl(key: string): number | undefined {
    const item = this.store.get(key);
    if (!item || !item.expiresAt) {
      return undefined;
    }

    const remaining = item.expiresAt - Date.now();
    return remaining > 0 ? remaining : 0;
  }

  /**
   * Clean up expired items
   */
  private cleanup(): void {
    const now = Date.now();
    for (const [key, item] of this.store.entries()) {
      if (item.expiresAt && now > item.expiresAt) {
        this.store.delete(key);
      }
    }
  }

  /**
   * Start automatic cleanup interval
   */
  private startCleanup(): void {
    // Run cleanup every minute
    this.cleanupInterval = setInterval(() => {
      this.cleanup();
    }, 60000);

    // Allow the interval to not block process exit
    if (this.cleanupInterval.unref) {
      this.cleanupInterval.unref();
    }
  }

  /**
   * Stop the cleanup interval
   */
  stopCleanup(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }

  /**
   * Destroy the memory store
   */
  destroy(): void {
    this.stopCleanup();
    this.clear();
  }
}