import { v4 as uuidv4 } from 'uuid';
import type { Task, TaskPriority, TaskStatus } from './types.js';
import { LLMExecutor } from '../llm/LLMExecutor.js';
import { createLogger } from '../utils/logger.js';

interface TaskDecomposition {
  tasks: {
    description: string;
    priority: TaskPriority;
    requiresApproval: boolean;
    dependencies: number[];
    subtasks?: TaskDecomposition['tasks'];
  }[];
}

/**
 * TaskPlanner - Decomposes goals into executable tasks
 */
export class TaskPlanner {
  private llm: LLMExecutor;
  private logger: ReturnType<typeof createLogger>;

  constructor(llm: LLMExecutor) {
    this.llm = llm;
    this.logger = createLogger('TaskPlanner');
  }

  /**
   * Decompose a goal into a list of tasks
   */
  async planGoal(agentId: string, goal: string): Promise<Task[]> {
    this.logger.info(`Planning goal: ${goal}`);

    try {
      const decomposition = await this.decomposeGoal(goal);
      const tasks = this.buildTaskTree(agentId, decomposition.tasks);

      this.logger.info(`Planned ${tasks.length} tasks for goal: ${goal}`);
      return tasks;
    } catch (error) {
      this.logger.error(`Failed to plan goal: ${goal}`, { error });
      // Return a single task if decomposition fails
      return [this.createTask(agentId, goal, 'high', false)];
    }
  }

  /**
   * Use LLM to decompose a goal into tasks
   */
  private async decomposeGoal(goal: string): Promise<TaskDecomposition> {
    const prompt = `You are a task planning AI. Decompose the following goal into actionable tasks.

Goal: ${goal}

Respond with a JSON object containing an array of tasks. Each task should have:
- description: A clear, actionable description
- priority: "low", "medium", "high", or "critical"
- requiresApproval: true if this task needs human approval (e.g., sending emails, making purchases, deleting data)
- dependencies: Array of task indices (0-based) that must complete before this task
- subtasks: Optional array of smaller tasks (same structure)

Example response:
{
  "tasks": [
    {
      "description": "Research competitor products",
      "priority": "high",
      "requiresApproval": false,
      "dependencies": [],
      "subtasks": [
        {
          "description": "Identify top 5 competitors",
          "priority": "high",
          "requiresApproval": false,
          "dependencies": []
        }
      ]
    }
  ]
}

Respond ONLY with valid JSON, no markdown or explanation.`;

    const response = await this.llm.complete(prompt, {
      temperature: 0.3,
      maxTokens: 2000,
    });

    // Parse JSON response
    const cleaned = response.replace(/```json\n?|\n?```/g, '').trim();
    return JSON.parse(cleaned) as TaskDecomposition;
  }

  /**
   * Build a task tree from decomposition
   */
  private buildTaskTree(
    agentId: string,
    decomposition: TaskDecomposition['tasks'],
    parentTaskId?: string
  ): Task[] {
    const tasks: Task[] = [];
    const taskIdMap: Map<number, string> = new Map();

    // First pass: create all tasks
    for (let i = 0; i < decomposition.length; i++) {
      const item = decomposition[i];
      const task = this.createTask(
        agentId,
        item.description,
        item.priority,
        item.requiresApproval,
        parentTaskId
      );
      taskIdMap.set(i, task.id);
      tasks.push(task);
    }

    // Second pass: handle subtasks and sort by dependencies
    for (let i = 0; i < decomposition.length; i++) {
      const item = decomposition[i];
      const task = tasks[i];

      // Add subtasks
      if (item.subtasks && item.subtasks.length > 0) {
        task.subTasks = this.buildTaskTree(agentId, item.subtasks, task.id);
      }
    }

    // Sort tasks by dependencies (topological sort)
    return this.sortByDependencies(tasks, decomposition);
  }

  /**
   * Sort tasks ensuring dependencies are executed first
   */
  private sortByDependencies(
    tasks: Task[],
    decomposition: TaskDecomposition['tasks']
  ): Task[] {
    const sorted: Task[] = [];
    const visited = new Set<number>();
    const visiting = new Set<number>();

    const visit = (index: number): void => {
      if (visited.has(index)) return;
      if (visiting.has(index)) {
        this.logger.warn('Circular dependency detected in task planning');
        return;
      }

      visiting.add(index);

      const deps = decomposition[index].dependencies || [];
      for (const depIndex of deps) {
        if (depIndex < tasks.length) {
          visit(depIndex);
        }
      }

      visiting.delete(index);
      visited.add(index);
      sorted.push(tasks[index]);
    };

    for (let i = 0; i < tasks.length; i++) {
      visit(i);
    }

    return sorted;
  }

  /**
   * Create a task object
   */
  private createTask(
    agentId: string,
    description: string,
    priority: TaskPriority,
    requiresApproval: boolean,
    parentTaskId?: string
  ): Task {
    const now = new Date();
    return {
      id: uuidv4(),
      agentId,
      description,
      status: 'pending' as TaskStatus,
      priority,
      parentTaskId,
      subTasks: [],
      retryCount: 0,
      maxRetries: 3,
      requiresApproval,
      createdAt: now,
      updatedAt: now,
    };
  }

  /**
   * Replan failed tasks with more granular decomposition
   */
  async replanTask(task: Task, errorContext: string): Promise<Task[]> {
    this.logger.info(`Replanning failed task: ${task.description}`);

    const prompt = `A task has failed and needs to be broken down into smaller steps.

Failed Task: ${task.description}
Error: ${errorContext}

Please decompose this into smaller, more specific tasks that might succeed.
Respond with JSON in the same format as before.`;

    try {
      const response = await this.llm.complete(prompt, {
        temperature: 0.3,
        maxTokens: 1500,
      });

      const cleaned = response.replace(/```json\n?|\n?```/g, '').trim();
      const decomposition = JSON.parse(cleaned) as TaskDecomposition;

      return this.buildTaskTree(task.agentId, decomposition.tasks, task.parentTaskId);
    } catch (error) {
      this.logger.error(`Failed to replan task: ${task.description}`, { error });
      return [];
    }
  }

  /**
   * Estimate complexity of a goal
   */
  async estimateComplexity(goal: string): Promise<{
    estimatedTasks: number;
    complexity: 'simple' | 'moderate' | 'complex';
    suggestedPlugins: string[];
  }> {
    const prompt = `Analyze the complexity of this goal and estimate what's needed.

Goal: ${goal}

Respond with JSON:
{
  "estimatedTasks": <number>,
  "complexity": "simple" | "moderate" | "complex",
  "suggestedPlugins": ["plugin1", "plugin2"],
  "reasoning": "brief explanation"
}`;

    try {
      const response = await this.llm.complete(prompt, {
        temperature: 0.2,
        maxTokens: 500,
      });

      const cleaned = response.replace(/```json\n?|\n?```/g, '').trim();
      return JSON.parse(cleaned);
    } catch {
      return {
        estimatedTasks: 5,
        complexity: 'moderate',
        suggestedPlugins: [],
      };
    }
  }
}