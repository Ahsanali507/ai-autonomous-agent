// Core exports
export { Agent } from './core/Agent.js';
export { AgentManager, getAgentManager } from './core/AgentManager.js';
export { TaskPlanner } from './core/TaskPlanner.js';
export {
  AgentConfigSchema,
  type Agent as IAgent,
  type AgentConfig,
  type AgentStatus,
  type Task,
  type TaskStatus,
  type TaskPriority,
  type TaskResult,
  type AgentContext,
  type AgentEvent,
  type MemoryEntry,
  type MemoryContext,
  type LLMContext,
  type LLMOptions,
  type ChatMessage,
  type SkillPlugin,
  type ScheduledTask,
  type ApprovalRequest,
} from './core/types.js';

// Memory exports
export { MemoryManager, type MemoryManagerConfig } from './memory/MemoryManager.js';
export { ShortTermMemory } from './memory/ShortTermMemory.js';
export { LongTermMemory } from './memory/LongTermMemory.js';
export { VectorStore } from './memory/VectorStore.js';

// Plugin exports
export { PluginEngine } from './plugins/PluginEngine.js';
export {
  BasePlugin,
  type PluginConfig,
  type PluginRegistryEntry,
  type PluginLoadResult,
} from './plugins/types.js';

// Builtin plugins
export { WebScraperPlugin } from './plugins/builtin/webScraper.js';
export { FileHandlerPlugin } from './plugins/builtin/fileHandler.js';
export { ApiCallerPlugin } from './plugins/builtin/apiCaller.js';
export { NotifierPlugin } from './plugins/builtin/notifier.js';

// LLM exports
export { LLMExecutor, type LLMProvider, type LLMProviderType } from './llm/LLMExecutor.js';
export { OpenAIProvider } from './llm/providers/openai.js';
export { ClaudeProvider } from './llm/providers/claude.js';
export { PROMPTS, interpolate, getPrompt } from './llm/prompts/templates.js';

// Scheduler exports
export { Scheduler } from './scheduler/Scheduler.js';
export { EventQueue } from './scheduler/EventQueue.js';

// Approval exports
export { ApprovalManager } from './approval/ApprovalManager.js';

// Utility exports
export { createLogger, Logger, type LogLevel } from './utils/logger.js';

// Version
export const VERSION = '0.1.1';

// Import types for helper functions
import { Agent } from './core/Agent.js';
import { getAgentManager } from './core/AgentManager.js';
import type { TaskResult, AgentEvent } from './core/types.js';

/**
 * Quick start helper - Create and run an agent with minimal configuration
 */
export async function createAgent(options: {
  name: string;
  goals: string[];
  plugins?: string[];
  llmProvider?: 'openai' | 'claude';
}): Promise<Agent> {
  const manager = getAgentManager();
  const agent = await manager.create({
    name: options.name,
    goals: options.goals,
    plugins: options.plugins ?? [],
    llmProvider: options.llmProvider ?? 'openai',
  });
  return agent;
}

/**
 * Quick start helper - Create, initialize, and run an agent
 */
export async function runAgent(options: {
  name: string;
  goals: string[];
  plugins?: string[];
  llmProvider?: 'openai' | 'claude';
  onTaskStart?: (taskId: string) => void;
  onTaskComplete?: (taskId: string, result: TaskResult) => void;
  onTaskFail?: (taskId: string, error: string) => void;
}): Promise<void> {
  const agent = await createAgent(options);

  // Set up event listeners
  if (options.onTaskStart) {
    agent.on('task:started', (event: AgentEvent) => {
      if (event.type === 'task:started') {
        options.onTaskStart!(event.taskId);
      }
    });
  }

  if (options.onTaskComplete) {
    agent.on('task:completed', (event: AgentEvent) => {
      if (event.type === 'task:completed') {
        options.onTaskComplete!(event.taskId, event.result);
      }
    });
  }

  if (options.onTaskFail) {
    agent.on('task:failed', (event: AgentEvent) => {
      if (event.type === 'task:failed') {
        options.onTaskFail!(event.taskId, event.error);
      }
    });
  }

  await agent.run();
}
