import { v4 as uuidv4 } from 'uuid';
import { EventEmitter } from 'eventemitter3';
import type {
  Agent as IAgent,
  AgentConfig,
  AgentConfigInput,
  AgentStatus,
  AgentEvent,
  Task,
  TaskResult,
  AgentContext,
} from './types.js';
import { AgentConfigSchema } from './types.js';
import { TaskPlanner } from './TaskPlanner.js';
import { MemoryManager } from '../memory/MemoryManager.js';
import { PluginEngine } from '../plugins/PluginEngine.js';
import { LLMExecutor } from '../llm/LLMExecutor.js';
import { createLogger } from '../utils/logger.js';

export class Agent implements IAgent {
  public readonly id: string;
  public readonly name: string;
  public readonly goals: string[];
  public status: AgentStatus;
  public plugins: string[];
  public currentTasks: Task[];
  public readonly createdAt: Date;
  public updatedAt: Date;
  public readonly config: AgentConfig;

  private eventEmitter: EventEmitter<Record<string, AgentEvent>>;
  private taskPlanner: TaskPlanner;
  private memoryManager: MemoryManager;
  private pluginEngine: PluginEngine;
  private llmExecutor: LLMExecutor;
  private logger: ReturnType<typeof createLogger>;
  private taskQueue: Task[];
  private isProcessing: boolean;

  constructor(config: AgentConfigInput) {
    // Validate config and apply defaults
    const validatedConfig = AgentConfigSchema.parse(config);

    this.id = uuidv4();
    this.name = validatedConfig.name;
    this.goals = validatedConfig.goals;
    this.status = 'idle';
    this.plugins = validatedConfig.plugins || [];
    this.currentTasks = [];
    this.createdAt = new Date();
    this.updatedAt = new Date();
    this.config = validatedConfig;

    this.eventEmitter = new EventEmitter();
    this.taskQueue = [];
    this.isProcessing = false;
    this.logger = createLogger(`Agent:${this.name}`);

    // Initialize components
    this.memoryManager = new MemoryManager(this.id);
    this.pluginEngine = new PluginEngine();
    this.llmExecutor = new LLMExecutor(validatedConfig.llmProvider || 'openai');
    this.taskPlanner = new TaskPlanner(this.llmExecutor);

    this.logger.info('Agent created', { id: this.id, goals: this.goals });
  }

  /**
   * Initialize the agent - load plugins and prepare for execution
   */
  async initialize(): Promise<void> {
    this.logger.info('Initializing agent...');

    // Load requested plugins
    for (const pluginName of this.plugins) {
      try {
        await this.pluginEngine.loadPlugin(pluginName);
        this.logger.info(`Plugin loaded: ${pluginName}`);
      } catch (error) {
        this.logger.warn(`Failed to load plugin: ${pluginName}`, { error });
      }
    }

    // Initialize memory
    await this.memoryManager.initialize();

    this.emit({ type: 'agent:created', agent: this.toJSON() });
    this.logger.info('Agent initialized successfully');
  }

  /**
   * Start the agent - decompose goals into tasks and begin execution
   */
  async run(): Promise<void> {
    if (this.status === 'running') {
      this.logger.warn('Agent is already running');
      return;
    }

    this.status = 'running';
    this.updatedAt = new Date();
    this.emit({ type: 'agent:started', agentId: this.id });
    this.logger.info('Agent started');

    try {
      // Decompose goals into tasks
      for (const goal of this.goals) {
        const tasks = await this.taskPlanner.planGoal(this.id, goal);
        this.taskQueue.push(...tasks);
        this.logger.info(`Planned ${tasks.length} tasks for goal: ${goal}`);
      }

      // Start processing tasks
      await this.processTaskQueue();

      this.status = 'completed';
      this.emit({ type: 'agent:completed', agentId: this.id });
      this.logger.info('Agent completed all goals');
    } catch (error) {
      this.status = 'failed';
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.emit({ type: 'agent:failed', agentId: this.id, error: errorMessage });
      this.logger.error('Agent failed', { error: errorMessage });
      throw error;
    }
  }

  /**
   * Pause the agent execution
   */
  async pause(): Promise<void> {
    if (this.status !== 'running') {
      this.logger.warn('Agent is not running, cannot pause');
      return;
    }

    this.status = 'paused';
    this.updatedAt = new Date();
    this.emit({ type: 'agent:paused', agentId: this.id });
    this.logger.info('Agent paused');
  }

  /**
   * Resume the agent execution
   */
  async resume(): Promise<void> {
    if (this.status !== 'paused') {
      this.logger.warn('Agent is not paused, cannot resume');
      return;
    }

    this.status = 'running';
    this.updatedAt = new Date();
    this.emit({ type: 'agent:resumed', agentId: this.id });
    this.logger.info('Agent resumed');

    // Continue processing
    await this.processTaskQueue();
  }

  /**
   * Stop the agent and cleanup
   */
  async stop(): Promise<void> {
    this.status = 'idle';
    this.isProcessing = false;
    this.taskQueue = [];
    this.currentTasks = [];
    this.updatedAt = new Date();
    this.logger.info('Agent stopped');
  }

  /**
   * Add a new goal dynamically
   */
  async addGoal(goal: string): Promise<void> {
    this.goals.push(goal);
    const tasks = await this.taskPlanner.planGoal(this.id, goal);
    this.taskQueue.push(...tasks);
    this.updatedAt = new Date();
    this.logger.info(`Added new goal: ${goal}, planned ${tasks.length} tasks`);
  }

  /**
   * Process the task queue
   */
  private async processTaskQueue(): Promise<void> {
    if (this.isProcessing) return;
    this.isProcessing = true;

    while (this.taskQueue.length > 0 && this.status === 'running') {
      // Get tasks up to max concurrent limit
      const availableSlots = this.config.maxConcurrentTasks - this.currentTasks.length;
      const tasksToProcess = this.taskQueue.splice(0, availableSlots);

      if (tasksToProcess.length === 0) {
        // Wait for current tasks to complete
        await this.waitForTaskCompletion();
        continue;
      }

      // Execute tasks concurrently
      const taskPromises = tasksToProcess.map((task) => this.executeTask(task));
      await Promise.allSettled(taskPromises);
    }

    this.isProcessing = false;
  }

  /**
   * Execute a single task
   */
  private async executeTask(task: Task): Promise<TaskResult> {
    this.currentTasks.push(task);
    task.status = 'in_progress';
    task.startedAt = new Date();
    this.emit({ type: 'task:started', taskId: task.id });
    this.logger.info(`Starting task: ${task.description}`);

    const startTime = Date.now();

    try {
      // Check if task requires approval
      if (task.requiresApproval && task.approvalStatus !== 'approved') {
        task.status = 'waiting_approval';
        this.emit({ type: 'task:approval_required', taskId: task.id });
        this.logger.info(`Task requires approval: ${task.id}`);
        return {
          success: false,
          error: 'Waiting for approval',
          executionTime: Date.now() - startTime,
        };
      }

      // Build context for task execution
      const context = await this.buildContext(task);

      // Find appropriate plugin for task
      const plugin = await this.pluginEngine.findPluginForTask(task);

      let result: TaskResult;

      if (plugin) {
        // Execute via plugin
        result = await plugin.execute(task, context);
      } else {
        // Execute via LLM
        result = await this.executeViaLLM(task, context);
      }

      task.status = result.success ? 'completed' : 'failed';
      task.result = result;
      task.completedAt = new Date();

      // Store result in memory
      await this.memoryManager.store(`task:${task.id}:result`, result);

      if (result.success) {
        this.emit({ type: 'task:completed', taskId: task.id, result });
        this.logger.info(`Task completed: ${task.description}`);
      } else {
        this.emit({ type: 'task:failed', taskId: task.id, error: result.error || 'Unknown error' });
        this.logger.error(`Task failed: ${task.description}`, { error: result.error });

        // Handle retry
        if (task.retryCount < task.maxRetries) {
          task.retryCount++;
          task.status = 'pending';
          this.taskQueue.unshift(task);
          this.logger.info(`Retrying task (attempt ${task.retryCount}): ${task.description}`);
        }
      }

      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      const result: TaskResult = {
        success: false,
        error: errorMessage,
        executionTime: Date.now() - startTime,
      };

      task.status = 'failed';
      task.result = result;
      task.completedAt = new Date();

      this.emit({ type: 'task:failed', taskId: task.id, error: errorMessage });
      this.logger.error(`Task execution error: ${task.description}`, { error: errorMessage });

      return result;
    } finally {
      // Remove from current tasks
      this.currentTasks = this.currentTasks.filter((t) => t.id !== task.id);
    }
  }

  /**
   * Execute task via LLM when no plugin is available
   */
  private async executeViaLLM(task: Task, context: AgentContext): Promise<TaskResult> {
    const startTime = Date.now();

    try {
      const prompt = `You are an AI agent executing a task.

Task: ${task.description}
Agent Name: ${context.agent.name}
Agent Goals: ${context.agent.goals.join(', ')}

Please analyze this task and provide:
1. A step-by-step approach to complete the task
2. The expected output or result
3. Any dependencies or resources needed

Respond in JSON format:
{
  "approach": ["step1", "step2", ...],
  "expectedOutput": "description",
  "dependencies": ["dep1", "dep2", ...],
  "canComplete": true/false,
  "result": "actual result or null if cannot complete"
}`;

      const response = await this.llmExecutor.complete(prompt);
      const parsed = JSON.parse(response);

      return {
        success: parsed.canComplete,
        output: parsed,
        executionTime: Date.now() - startTime,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        executionTime: Date.now() - startTime,
      };
    }
  }

  /**
   * Build execution context for a task
   */
  private async buildContext(task: Task): Promise<AgentContext> {
    return {
      agent: this.toJSON(),
      task,
      memory: {
        get: (key: string) => this.memoryManager.retrieve(key),
        set: (key: string, value: unknown, ttl?: number) =>
          this.memoryManager.store(key, value, ttl),
        delete: (key: string) => this.memoryManager.delete(key),
        search: (query: string) => this.memoryManager.search(query),
      },
      llm: {
        complete: (prompt: string, options) => this.llmExecutor.complete(prompt, options),
        chat: (messages, options) => this.llmExecutor.chat(messages, options),
        embed: (text: string) => this.llmExecutor.embed(text),
      },
      logger: this.logger,
    };
  }

  /**
   * Wait for at least one current task to complete
   */
  private async waitForTaskCompletion(): Promise<void> {
    return new Promise((resolve) => {
      const checkInterval = setInterval(() => {
        if (
          this.currentTasks.length < this.config.maxConcurrentTasks ||
          this.status !== 'running'
        ) {
          clearInterval(checkInterval);
          resolve();
        }
      }, 100);
    });
  }

  /**
   * Subscribe to agent events
   */
  on(eventType: AgentEvent['type'], handler: (event: AgentEvent) => void): void {
    this.eventEmitter.on(eventType, handler);
  }

  /**
   * Emit an event
   */
  private emit(event: AgentEvent): void {
    this.eventEmitter.emit(event.type, event);
  }

  /**
   * Get agent status summary
   */
  getStatus(): {
    id: string;
    name: string;
    status: AgentStatus;
    goals: string[];
    completedTasks: number;
    pendingTasks: number;
    currentTasks: number;
  } {
    return {
      id: this.id,
      name: this.name,
      status: this.status,
      goals: this.goals,
      completedTasks: this.currentTasks.filter((t) => t.status === 'completed').length,
      pendingTasks: this.taskQueue.length,
      currentTasks: this.currentTasks.length,
    };
  }

  /**
   * Convert to JSON-serializable object
   */
  toJSON(): IAgent {
    return {
      id: this.id,
      name: this.name,
      goals: this.goals,
      status: this.status,
      plugins: this.plugins,
      currentTasks: this.currentTasks,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      config: this.config,
    };
  }
}