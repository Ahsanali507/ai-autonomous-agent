import { EventEmitter } from 'eventemitter3';
import { v4 as uuidv4 } from 'uuid';
import type { AgentEvent } from '../core/types.js';
import { createLogger } from '../utils/logger.js';

interface QueuedEvent {
  id: string;
  event: AgentEvent;
  priority: number;
  createdAt: Date;
  processAfter?: Date;
  retryCount: number;
  maxRetries: number;
}

interface EventQueueOptions {
  maxSize?: number;
  processInterval?: number;
  maxRetries?: number;
}

/**
 * EventQueue - Priority-based event queue with retry support
 */
export class EventQueue extends EventEmitter {
  private queue: QueuedEvent[];
  private processing: boolean;
  private processInterval: number;
  private maxSize: number;
  private maxRetries: number;
  private logger: ReturnType<typeof createLogger>;
  private intervalId: ReturnType<typeof setInterval> | null;

  constructor(options: EventQueueOptions = {}) {
    super();
    this.queue = [];
    this.processing = false;
    this.processInterval = options.processInterval ?? 100;
    this.maxSize = options.maxSize ?? 10000;
    this.maxRetries = options.maxRetries ?? 3;
    this.logger = createLogger('EventQueue');
    this.intervalId = null;
  }

  /**
   * Start processing the queue
   */
  start(): void {
    if (this.intervalId) return;

    this.intervalId = setInterval(() => {
      this.processQueue();
    }, this.processInterval);

    this.logger.info('Event queue started');
  }

  /**
   * Stop processing the queue
   */
  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.logger.info('Event queue stopped');
  }

  /**
   * Enqueue an event
   */
  enqueue(event: AgentEvent, priority: number = 0, delay?: number): string {
    if (this.queue.length >= this.maxSize) {
      throw new Error('Event queue is full');
    }

    const queuedEvent: QueuedEvent = {
      id: uuidv4(),
      event,
      priority,
      createdAt: new Date(),
      processAfter: delay ? new Date(Date.now() + delay) : undefined,
      retryCount: 0,
      maxRetries: this.maxRetries,
    };

    // Insert in priority order (higher priority first)
    const insertIndex = this.queue.findIndex((e) => e.priority < priority);
    if (insertIndex === -1) {
      this.queue.push(queuedEvent);
    } else {
      this.queue.splice(insertIndex, 0, queuedEvent);
    }

    this.logger.debug(`Event enqueued: ${event.type} (priority: ${priority})`);
    return queuedEvent.id;
  }

  /**
   * Process the next event in the queue
   */
  private async processQueue(): Promise<void> {
    if (this.processing || this.queue.length === 0) return;

    this.processing = true;

    try {
      // Find the first event ready to process
      const now = new Date();
      const index = this.queue.findIndex(
        (e) => !e.processAfter || e.processAfter <= now
      );

      if (index === -1) {
        this.processing = false;
        return;
      }

      const queuedEvent = this.queue.splice(index, 1)[0];

      try {
        // Emit the event for handlers
        this.emit(queuedEvent.event.type, queuedEvent.event);
        this.emit('processed', queuedEvent);
        this.logger.debug(`Event processed: ${queuedEvent.event.type}`);
      } catch (error) {
        // Handle retry
        if (queuedEvent.retryCount < queuedEvent.maxRetries) {
          queuedEvent.retryCount++;
          queuedEvent.processAfter = new Date(Date.now() + 1000 * queuedEvent.retryCount);
          this.queue.push(queuedEvent);
          this.logger.warn(`Event retry ${queuedEvent.retryCount}: ${queuedEvent.event.type}`);
        } else {
          this.emit('failed', { event: queuedEvent, error });
          this.logger.error(`Event failed after ${queuedEvent.maxRetries} retries: ${queuedEvent.event.type}`);
        }
      }
    } finally {
      this.processing = false;
    }
  }

  /**
   * Get queue size
   */
  size(): number {
    return this.queue.length;
  }

  /**
   * Clear the queue
   */
  clear(): void {
    this.queue = [];
    this.logger.info('Event queue cleared');
  }

  /**
   * Get queue statistics
   */
  stats(): {
    size: number;
    processing: boolean;
    byType: Record<string, number>;
  } {
    const byType: Record<string, number> = {};
    for (const event of this.queue) {
      byType[event.event.type] = (byType[event.event.type] || 0) + 1;
    }

    return {
      size: this.queue.length,
      processing: this.processing,
      byType,
    };
  }

  /**
   * Peek at the next event without removing it
   */
  peek(): QueuedEvent | undefined {
    return this.queue[0];
  }

  /**
   * Remove a specific event by ID
   */
  remove(eventId: string): boolean {
    const index = this.queue.findIndex((e) => e.id === eventId);
    if (index === -1) return false;

    this.queue.splice(index, 1);
    return true;
  }
}
