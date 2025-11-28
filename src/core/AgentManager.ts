import { Agent } from './Agent.js';
import type { AgentConfigInput, AgentStatus, AgentEvent } from './types.js';
import { createLogger } from '../utils/logger.js';

interface ManagedAgent {
  agent: Agent;
  createdAt: Date;
}

/**
 * AgentManager - Manages the lifecycle of multiple agents
 */
export class AgentManager {
  private agents: Map<string, ManagedAgent>;
  private logger: ReturnType<typeof createLogger>;
  private static instance: AgentManager | null = null;

  private constructor() {
    this.agents = new Map();
    this.logger = createLogger('AgentManager');
  }

  /**
   * Get the singleton instance
   */
  static getInstance(): AgentManager {
    if (!AgentManager.instance) {
      AgentManager.instance = new AgentManager();
    }
    return AgentManager.instance;
  }

  /**
   * Create a new agent with the given configuration
   */
  async create(config: AgentConfigInput): Promise<Agent> {
    const agent = new Agent(config);
    await agent.initialize();

    this.agents.set(agent.id, {
      agent,
      createdAt: new Date(),
    });

    this.logger.info(`Agent created: ${agent.name} (${agent.id})`);
    return agent;
  }

  /**
   * Get an agent by ID
   */
  get(agentId: string): Agent | undefined {
    return this.agents.get(agentId)?.agent;
  }

  /**
   * Get all agents
   */
  list(): Agent[] {
    return Array.from(this.agents.values()).map((m) => m.agent);
  }

  /**
   * Get agents filtered by status
   */
  listByStatus(status: AgentStatus): Agent[] {
    return this.list().filter((agent) => agent.status === status);
  }

  /**
   * Run an agent by ID
   */
  async run(agentId: string): Promise<void> {
    const managed = this.agents.get(agentId);
    if (!managed) {
      throw new Error(`Agent not found: ${agentId}`);
    }

    this.logger.info(`Starting agent: ${managed.agent.name} (${agentId})`);
    await managed.agent.run();
  }

  /**
   * Pause an agent by ID
   */
  async pause(agentId: string): Promise<void> {
    const managed = this.agents.get(agentId);
    if (!managed) {
      throw new Error(`Agent not found: ${agentId}`);
    }

    this.logger.info(`Pausing agent: ${managed.agent.name} (${agentId})`);
    await managed.agent.pause();
  }

  /**
   * Resume an agent by ID
   */
  async resume(agentId: string): Promise<void> {
    const managed = this.agents.get(agentId);
    if (!managed) {
      throw new Error(`Agent not found: ${agentId}`);
    }

    this.logger.info(`Resuming agent: ${managed.agent.name} (${agentId})`);
    await managed.agent.resume();
  }

  /**
   * Stop an agent by ID
   */
  async stop(agentId: string): Promise<void> {
    const managed = this.agents.get(agentId);
    if (!managed) {
      throw new Error(`Agent not found: ${agentId}`);
    }

    this.logger.info(`Stopping agent: ${managed.agent.name} (${agentId})`);
    await managed.agent.stop();
  }

  /**
   * Delete an agent by ID
   */
  async delete(agentId: string): Promise<boolean> {
    const managed = this.agents.get(agentId);
    if (!managed) {
      return false;
    }

    // Stop the agent first
    if (managed.agent.status === 'running') {
      await managed.agent.stop();
    }

    this.agents.delete(agentId);
    this.logger.info(`Agent deleted: ${managed.agent.name} (${agentId})`);
    return true;
  }

  /**
   * Get status of an agent by ID
   */
  status(agentId: string): ReturnType<Agent['getStatus']> | undefined {
    const managed = this.agents.get(agentId);
    return managed?.agent.getStatus();
  }

  /**
   * Subscribe to events from all agents
   */
  onAny(
    eventType: AgentEvent['type'],
    handler: (agentId: string, event: AgentEvent) => void
  ): void {
    for (const [agentId, managed] of this.agents) {
      managed.agent.on(eventType, (event) => handler(agentId, event));
    }
  }

  /**
   * Subscribe to events from a specific agent
   */
  on(agentId: string, eventType: AgentEvent['type'], handler: (event: AgentEvent) => void): void {
    const managed = this.agents.get(agentId);
    if (managed) {
      managed.agent.on(eventType, handler);
    }
  }

  /**
   * Add a goal to an existing agent
   */
  async addGoal(agentId: string, goal: string): Promise<void> {
    const managed = this.agents.get(agentId);
    if (!managed) {
      throw new Error(`Agent not found: ${agentId}`);
    }

    await managed.agent.addGoal(goal);
    this.logger.info(`Goal added to agent ${agentId}: ${goal}`);
  }

  /**
   * Get summary statistics
   */
  getSummary(): {
    total: number;
    byStatus: Record<AgentStatus, number>;
  } {
    const agents = this.list();
    const byStatus: Record<AgentStatus, number> = {
      idle: 0,
      running: 0,
      paused: 0,
      completed: 0,
      failed: 0,
    };

    for (const agent of agents) {
      byStatus[agent.status]++;
    }

    return {
      total: agents.length,
      byStatus,
    };
  }

  /**
   * Shutdown all agents
   */
  async shutdown(): Promise<void> {
    this.logger.info('Shutting down all agents...');

    const stopPromises = Array.from(this.agents.values()).map(async (managed) => {
      try {
        await managed.agent.stop();
      } catch (error) {
        this.logger.error(`Error stopping agent ${managed.agent.id}`, { error });
      }
    });

    await Promise.all(stopPromises);
    this.agents.clear();
    this.logger.info('All agents shut down');
  }
}

// Export singleton creator
export const getAgentManager = (): AgentManager => AgentManager.getInstance();