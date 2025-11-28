import type { Task, TaskResult, AgentContext } from '../core/types.js';

/**
 * SkillPlugin interface - All plugins must implement this
 */
export interface SkillPlugin {
  /** Unique name for the plugin */
  name: string;

  /** Human-readable description */
  description: string;

  /** Plugin version */
  version: string;

  /** Other plugins this depends on */
  dependencies?: string[];

  /** Keywords for task matching */
  keywords?: string[];

  /**
   * Execute the plugin for a given task
   */
  execute(task: Task, context: AgentContext): Promise<TaskResult>;

  /**
   * Validate if this plugin can handle the task
   */
  validate?(task: Task): boolean;

  /**
   * Initialize the plugin
   */
  initialize?(): Promise<void>;

  /**
   * Cleanup resources
   */
  cleanup?(): Promise<void>;
}

/**
 * Plugin configuration options
 */
export interface PluginConfig {
  enabled?: boolean;
  options?: Record<string, unknown>;
}

/**
 * Plugin registry entry
 */
export interface PluginRegistryEntry {
  plugin: SkillPlugin;
  config: PluginConfig;
  loadedAt: Date;
  enabled: boolean;
}

/**
 * Plugin load result
 */
export interface PluginLoadResult {
  success: boolean;
  pluginName: string;
  error?: string;
}

/**
 * Base class for plugins to extend
 */
export abstract class BasePlugin implements SkillPlugin {
  abstract name: string;
  abstract description: string;
  abstract version: string;
  dependencies?: string[];
  keywords?: string[];

  abstract execute(task: Task, context: AgentContext): Promise<TaskResult>;

  validate(task: Task): boolean {
    // Default implementation: check if task description contains any keywords
    if (!this.keywords || this.keywords.length === 0) {
      return false;
    }

    const description = task.description.toLowerCase();
    return this.keywords.some((keyword) => description.includes(keyword.toLowerCase()));
  }

  async initialize(): Promise<void> {
    // Override in subclasses if needed
  }

  async cleanup(): Promise<void> {
    // Override in subclasses if needed
  }

  /**
   * Helper to create a successful result
   */
  protected success(output: unknown, executionTime: number): TaskResult {
    return {
      success: true,
      output,
      executionTime,
    };
  }

  /**
   * Helper to create a failed result
   */
  protected failure(error: string, executionTime: number): TaskResult {
    return {
      success: false,
      error,
      executionTime,
    };
  }
}