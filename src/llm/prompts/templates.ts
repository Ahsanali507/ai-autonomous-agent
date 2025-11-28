/**
 * Prompt Templates for LLM interactions
 */

export const PROMPTS = {
  /**
   * Task decomposition prompt
   */
  TASK_DECOMPOSITION: `You are a task planning AI. Decompose the following goal into actionable tasks.

Goal: {{goal}}

Respond with a JSON object containing an array of tasks. Each task should have:
- description: A clear, actionable description
- priority: "low", "medium", "high", or "critical"
- requiresApproval: true if this task needs human approval (e.g., sending emails, making purchases, deleting data)
- dependencies: Array of task indices (0-based) that must complete before this task
- subtasks: Optional array of smaller tasks (same structure)

Respond ONLY with valid JSON, no markdown or explanation.`,

  /**
   * Task execution prompt
   */
  TASK_EXECUTION: `You are an AI agent executing a task.

Task: {{task}}
Agent Name: {{agentName}}
Agent Goals: {{goals}}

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
}`,

  /**
   * Multi-step reasoning prompt
   */
  REASONING: `You are a reasoning AI. Break down this problem into {{steps}} logical steps.

Problem: {{problem}}

Respond with JSON:
{
  "steps": ["Step 1: ...", "Step 2: ...", ...],
  "conclusion": "Final answer/conclusion"
}`,

  /**
   * Plugin selection prompt
   */
  PLUGIN_SELECTION: `Analyze this task and determine which plugin would be best to execute it.

Task: {{task}}

Available plugins:
{{plugins}}

Respond with JSON:
{
  "selectedPlugin": "plugin name or null",
  "reasoning": "why this plugin was selected",
  "alternativePlugins": ["other possible plugins"]
}`,

  /**
   * Error analysis prompt
   */
  ERROR_ANALYSIS: `A task has failed and needs analysis.

Task: {{task}}
Error: {{error}}

Analyze the error and suggest:
1. What went wrong
2. Possible solutions
3. Whether the task should be retried or broken down further

Respond with JSON:
{
  "analysis": "what went wrong",
  "solutions": ["solution1", "solution2"],
  "shouldRetry": true/false,
  "shouldDecompose": true/false,
  "decomposedTasks": ["task1", "task2"] // only if shouldDecompose is true
}`,

  /**
   * Context summarization prompt
   */
  CONTEXT_SUMMARY: `Summarize the following context for an AI agent.

Agent: {{agentName}}
Goals: {{goals}}
Completed Tasks: {{completedTasks}}
Current Task: {{currentTask}}
Memory Context: {{memoryContext}}

Provide a concise summary (max 500 words) that captures:
1. What has been accomplished
2. Current state
3. What remains to be done
4. Any important context from memory`,

  /**
   * Web scraping analysis prompt
   */
  WEB_SCRAPING: `Analyze this web scraping task and extract the details.

Task: {{task}}

Respond with JSON:
{
  "url": "the URL if found",
  "action": "scrape" | "screenshot" | "click" | "fill",
  "selector": "CSS selector if needed",
  "data": "data to fill if action is fill"
}`,

  /**
   * File operation prompt
   */
  FILE_OPERATION: `Analyze this file operation task and extract the details.

Task: {{task}}

Respond with JSON:
{
  "operation": "read" | "write" | "append" | "delete" | "list" | "exists" | "mkdir",
  "path": "file or directory path",
  "content": "content to write (if applicable)",
  "recursive": true/false (for list/mkdir)
}`,

  /**
   * API request prompt
   */
  API_REQUEST: `Analyze this API request task and extract the details.

Task: {{task}}

Respond with JSON:
{
  "url": "the full URL",
  "method": "GET" | "POST" | "PUT" | "DELETE" | "PATCH",
  "headers": { "key": "value" },
  "body": { ... } or null,
  "queryParams": { "key": "value" } or null
}`,

  /**
   * Notification prompt
   */
  NOTIFICATION: `Analyze this notification task and extract the details.

Task: {{task}}

Respond with JSON:
{
  "type": "slack" | "email" | "webhook",
  "to": "recipient (email address, channel, or webhook URL)",
  "subject": "subject line if email",
  "message": "the notification message content",
  "urgent": true/false
}`,
};

/**
 * Template interpolation function
 */
export function interpolate(template: string, variables: Record<string, string>): string {
  let result = template;
  for (const [key, value] of Object.entries(variables)) {
    result = result.replace(new RegExp(`{{${key}}}`, 'g'), value);
  }
  return result;
}

/**
 * Get a prompt with variables filled in
 */
export function getPrompt(
  templateName: keyof typeof PROMPTS,
  variables: Record<string, string>
): string {
  const template = PROMPTS[templateName];
  return interpolate(template, variables);
}
