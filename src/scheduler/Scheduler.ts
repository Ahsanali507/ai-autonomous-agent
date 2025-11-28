import cron from 'node-cron';
import { v4 as uuidv4 } from 'uuid';
import type { ScheduledTask } from '../core/types.js';
import { getAgentManager } from '../core/AgentManager.js';
import { createLogger } from '../utils/logger.js';

interface SchedulerOptions {
  timezone?: string;
}

/**
 * Scheduler - Cron-based task scheduling
 */
export class Scheduler {
  private scheduledTasks: Map<string, ScheduledTask>;
  private cronJobs: Map<string, cron.ScheduledTask>;
  private logger: ReturnType<typeof createLogger>;
  private timezone: string;

  constructor(options: SchedulerOptions = {}) {
    this.scheduledTasks = new Map();
    this.cronJobs = new Map();
    this.logger = createLogger('Scheduler');
    this.timezone = options.timezone ?? 'UTC';
  }

  /**
   * Schedule a task with a cron expression
   */
  schedule(
    agentId: string,
    taskId: string,
    cronExpression: string,
    recurring: boolean = true
  ): string {
    // Validate cron expression
    if (!cron.validate(cronExpression)) {
      throw new Error(`Invalid cron expression: ${cronExpression}`);
    }

    const id = uuidv4();
    const scheduledTask: ScheduledTask = {
      id,
      agentId,
      taskId,
      cronExpression,
      recurring,
      enabled: true,
      nextRun: this.getNextRun(cronExpression),
    };

    this.scheduledTasks.set(id, scheduledTask);

    // Create cron job
    const job = cron.schedule(
      cronExpression,
      async () => {
        await this.executeScheduledTask(id);
      },
      {
        timezone: this.timezone,
      }
    );

    this.cronJobs.set(id, job);
    this.logger.info(`Scheduled task: ${id} with cron: ${cronExpression}`);

    return id;
  }

  /**
   * Schedule a one-time task at a specific date/time
   */
  scheduleOnce(agentId: string, taskId: string, runAt: Date): string {
    const id = uuidv4();
    const scheduledTask: ScheduledTask = {
      id,
      agentId,
      taskId,
      runAt,
      recurring: false,
      enabled: true,
      nextRun: runAt,
    };

    this.scheduledTasks.set(id, scheduledTask);

    // Calculate delay
    const delay = runAt.getTime() - Date.now();
    if (delay <= 0) {
      throw new Error('Run time must be in the future');
    }

    // Use setTimeout for one-time tasks
    const timeout = setTimeout(async () => {
      await this.executeScheduledTask(id);
      this.unschedule(id);
    }, delay);

    // Store the timeout reference (cast to any for Map storage)
    this.cronJobs.set(id, timeout as unknown as cron.ScheduledTask);
    this.logger.info(`Scheduled one-time task: ${id} for ${runAt.toISOString()}`);

    return id;
  }

  /**
   * Execute a scheduled task
   */
  private async executeScheduledTask(scheduleId: string): Promise<void> {
    const scheduled = this.scheduledTasks.get(scheduleId);
    if (!scheduled || !scheduled.enabled) {
      return;
    }

    this.logger.info(`Executing scheduled task: ${scheduleId}`);
    scheduled.lastRun = new Date();

    try {
      const manager = getAgentManager();
      const agent = manager.get(scheduled.agentId);

      if (!agent) {
        this.logger.warn(`Agent not found for scheduled task: ${scheduled.agentId}`);
        return;
      }

      // Run the agent
      await manager.run(scheduled.agentId);

      // Update next run time
      if (scheduled.recurring && scheduled.cronExpression) {
        scheduled.nextRun = this.getNextRun(scheduled.cronExpression);
      }
    } catch (error) {
      this.logger.error(`Failed to execute scheduled task: ${scheduleId}`, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Unschedule a task
   */
  unschedule(scheduleId: string): boolean {
    const job = this.cronJobs.get(scheduleId);
    if (job) {
      if ('stop' in job) {
        job.stop();
      } else {
        // It's a setTimeout
        clearTimeout(job as unknown as NodeJS.Timeout);
      }
      this.cronJobs.delete(scheduleId);
    }

    const deleted = this.scheduledTasks.delete(scheduleId);
    if (deleted) {
      this.logger.info(`Unscheduled task: ${scheduleId}`);
    }
    return deleted;
  }

  /**
   * Enable a scheduled task
   */
  enable(scheduleId: string): boolean {
    const scheduled = this.scheduledTasks.get(scheduleId);
    if (!scheduled) return false;

    scheduled.enabled = true;
    const job = this.cronJobs.get(scheduleId);
    if (job && 'start' in job) {
      job.start();
    }

    this.logger.info(`Enabled scheduled task: ${scheduleId}`);
    return true;
  }

  /**
   * Disable a scheduled task
   */
  disable(scheduleId: string): boolean {
    const scheduled = this.scheduledTasks.get(scheduleId);
    if (!scheduled) return false;

    scheduled.enabled = false;
    const job = this.cronJobs.get(scheduleId);
    if (job && 'stop' in job) {
      job.stop();
    }

    this.logger.info(`Disabled scheduled task: ${scheduleId}`);
    return true;
  }

  /**
   * Get all scheduled tasks
   */
  list(): ScheduledTask[] {
    return Array.from(this.scheduledTasks.values());
  }

  /**
   * Get scheduled tasks for an agent
   */
  listByAgent(agentId: string): ScheduledTask[] {
    return this.list().filter((t) => t.agentId === agentId);
  }

  /**
   * Get a scheduled task by ID
   */
  get(scheduleId: string): ScheduledTask | undefined {
    return this.scheduledTasks.get(scheduleId);
  }

  /**
   * Calculate next run time from cron expression
   */
  private getNextRun(_cronExpression: string): Date {
    // Simple implementation - in production use a proper cron parser
    const now = new Date();
    // Add 1 minute as approximation
    return new Date(now.getTime() + 60000);
  }

  /**
   * Stop all scheduled tasks
   */
  stopAll(): void {
    for (const [, job] of this.cronJobs) {
      if ('stop' in job) {
        job.stop();
      } else {
        clearTimeout(job as unknown as NodeJS.Timeout);
      }
    }
    this.cronJobs.clear();
    this.scheduledTasks.clear();
    this.logger.info('All scheduled tasks stopped');
  }
}
