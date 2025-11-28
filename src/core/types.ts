import { z } from 'zod';

// Agent Status
export type AgentStatus = 'idle' | 'running' | 'paused' | 'completed' | 'failed';

// Task Status
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'failed' | 'waiting_approval';

// Task Priority
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';

// Agent Configuration Schema
export const AgentConfigSchema = z.object({
  name: z.string().min(1),
  goals: z.array(z.string()).min(1),
  plugins: z.array(z.string()).optional().default([]),
  llmProvider: z.enum(['openai', 'claude']).optional().default('openai'),
  maxConcurrentTasks: z.number().positive().optional().default(3),
  retryAttempts: z.number().nonnegative().optional().default(3),
  requireApproval: z.boolean().optional().default(false),
});

export type AgentConfig = z.infer<typeof AgentConfigSchema>;
export type AgentConfigInput = z.input<typeof AgentConfigSchema>;

// Agent Interface
export interface Agent {
  id: string;
  name: string;
  goals: string[];
  status: AgentStatus;
  plugins: string[];
  currentTasks: Task[];
  createdAt: Date;
  updatedAt: Date;
  config: AgentConfig;
}

// Task Interface
export interface Task {
  id: string;
  agentId: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  parentTaskId?: string;
  subTasks: Task[];
  result?: TaskResult;
  retryCount: number;
  maxRetries: number;
  requiresApproval: boolean;
  approvalStatus?: 'pending' | 'approved' | 'rejected';
  scheduledAt?: Date;
  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  metadata?: Record<string, unknown>;
}

// Task Result
export interface TaskResult {
  success: boolean;
  output?: unknown;
  error?: string;
  executionTime: number;
}

// Agent Context - passed to plugins
export interface AgentContext {
  agent: Agent;
  task: Task;
  memory: MemoryContext;
  llm: LLMContext;
  logger: LoggerContext;
}

// Memory Context
export interface MemoryContext {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, ttl?: number): Promise<void>;
  delete(key: string): Promise<void>;
  search(query: string): Promise<MemoryEntry[]>;
}

// Memory Entry
export interface MemoryEntry {
  id: string;
  agentId: string;
  type: 'short_term' | 'long_term' | 'semantic';
  content: unknown;
  embedding?: number[];
  createdAt: Date;
  expiresAt?: Date;
}

// LLM Context
export interface LLMContext {
  complete(prompt: string, options?: LLMOptions): Promise<string>;
  chat(messages: ChatMessage[], options?: LLMOptions): Promise<string>;
  embed(text: string): Promise<number[]>;
}

// LLM Options
export interface LLMOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  stopSequences?: string[];
}

// Chat Message
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

// Logger Context
export interface LoggerContext {
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
  debug(message: string, meta?: Record<string, unknown>): void;
}

// Plugin Interface
export interface SkillPlugin {
  name: string;
  description: string;
  version: string;
  dependencies?: string[];
  execute(task: Task, context: AgentContext): Promise<TaskResult>;
  validate?(task: Task): boolean;
  cleanup?(): Promise<void>;
}

// Plugin Registry Entry
export interface PluginRegistryEntry {
  plugin: SkillPlugin;
  enabled: boolean;
  loadedAt: Date;
}

// Event Types
export type AgentEvent =
  | { type: 'agent:created'; agent: Agent }
  | { type: 'agent:started'; agentId: string }
  | { type: 'agent:paused'; agentId: string }
  | { type: 'agent:resumed'; agentId: string }
  | { type: 'agent:completed'; agentId: string }
  | { type: 'agent:failed'; agentId: string; error: string }
  | { type: 'task:created'; task: Task }
  | { type: 'task:started'; taskId: string }
  | { type: 'task:completed'; taskId: string; result: TaskResult }
  | { type: 'task:failed'; taskId: string; error: string }
  | { type: 'task:approval_required'; taskId: string }
  | { type: 'task:approved'; taskId: string }
  | { type: 'task:rejected'; taskId: string };

// Scheduler Types
export interface ScheduledTask {
  id: string;
  agentId: string;
  taskId: string;
  cronExpression?: string;
  runAt?: Date;
  recurring: boolean;
  enabled: boolean;
  lastRun?: Date;
  nextRun?: Date;
}

// Approval Request
export interface ApprovalRequest {
  id: string;
  taskId: string;
  agentId: string;
  description: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: Date;
  resolvedAt?: Date;
  resolvedBy?: string;
  notes?: string;
}

// Database Types (for PostgreSQL)
export interface DbAgent {
  id: string;
  name: string;
  goals: string[];
  status: AgentStatus;
  config: AgentConfig;
  created_at: Date;
  updated_at: Date;
}

export interface DbTask {
  id: string;
  agent_id: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  parent_task_id?: string;
  result?: TaskResult;
  retry_count: number;
  max_retries: number;
  requires_approval: boolean;
  approval_status?: string;
  scheduled_at?: Date;
  started_at?: Date;
  completed_at?: Date;
  created_at: Date;
  updated_at: Date;
  metadata?: Record<string, unknown>;
}

export interface DbMemoryEntry {
  id: string;
  agent_id: string;
  type: string;
  content: unknown;
  embedding?: number[];
  created_at: Date;
  expires_at?: Date;
}