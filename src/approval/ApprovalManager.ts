import { EventEmitter } from 'eventemitter3';
import { v4 as uuidv4 } from 'uuid';
import type { ApprovalRequest, Task } from '../core/types.js';
import { createLogger } from '../utils/logger.js';

interface ApprovalManagerOptions {
  webhookUrl?: string;
  autoApproveDelay?: number; // Auto-approve after X ms (for testing)
}

type ApprovalEvents = {
  'approval:requested': ApprovalRequest;
  'approval:approved': ApprovalRequest;
  'approval:rejected': ApprovalRequest;
  'approval:timeout': ApprovalRequest;
};

/**
 * ApprovalManager - Human-in-the-loop approval workflow
 */
export class ApprovalManager extends EventEmitter<ApprovalEvents> {
  private pendingApprovals: Map<string, ApprovalRequest>;
  private approvalHistory: ApprovalRequest[];
  private webhookUrl?: string;
  private autoApproveDelay?: number;
  private logger: ReturnType<typeof createLogger>;

  constructor(options: ApprovalManagerOptions = {}) {
    super();
    this.pendingApprovals = new Map();
    this.approvalHistory = [];
    this.webhookUrl = options.webhookUrl;
    this.autoApproveDelay = options.autoApproveDelay;
    this.logger = createLogger('ApprovalManager');
  }

  /**
   * Request approval for a task
   */
  async requestApproval(task: Task, description?: string): Promise<string> {
    const request: ApprovalRequest = {
      id: uuidv4(),
      taskId: task.id,
      agentId: task.agentId,
      description: description ?? task.description,
      status: 'pending',
      requestedAt: new Date(),
    };

    this.pendingApprovals.set(request.id, request);
    this.emit('approval:requested', request);
    this.logger.info(`Approval requested: ${request.id} for task ${task.id}`);

    // Send webhook if configured
    if (this.webhookUrl) {
      await this.sendWebhook(request);
    }

    // Auto-approve for testing if configured
    if (this.autoApproveDelay) {
      setTimeout(() => {
        if (this.pendingApprovals.has(request.id)) {
          this.approve(request.id, 'auto-approved');
        }
      }, this.autoApproveDelay);
    }

    return request.id;
  }

  /**
   * Approve a pending request
   */
  approve(requestId: string, approvedBy?: string, notes?: string): boolean {
    const request = this.pendingApprovals.get(requestId);
    if (!request) {
      this.logger.warn(`Approval request not found: ${requestId}`);
      return false;
    }

    request.status = 'approved';
    request.resolvedAt = new Date();
    request.resolvedBy = approvedBy;
    request.notes = notes;

    this.pendingApprovals.delete(requestId);
    this.approvalHistory.push(request);

    this.emit('approval:approved', request);
    this.logger.info(`Approval granted: ${requestId}`);

    return true;
  }

  /**
   * Reject a pending request
   */
  reject(requestId: string, rejectedBy?: string, notes?: string): boolean {
    const request = this.pendingApprovals.get(requestId);
    if (!request) {
      this.logger.warn(`Approval request not found: ${requestId}`);
      return false;
    }

    request.status = 'rejected';
    request.resolvedAt = new Date();
    request.resolvedBy = rejectedBy;
    request.notes = notes;

    this.pendingApprovals.delete(requestId);
    this.approvalHistory.push(request);

    this.emit('approval:rejected', request);
    this.logger.info(`Approval rejected: ${requestId}`);

    return true;
  }

  /**
   * Get a pending approval by ID
   */
  getPending(requestId: string): ApprovalRequest | undefined {
    return this.pendingApprovals.get(requestId);
  }

  /**
   * Get all pending approvals
   */
  listPending(): ApprovalRequest[] {
    return Array.from(this.pendingApprovals.values());
  }

  /**
   * Get pending approvals for an agent
   */
  listPendingByAgent(agentId: string): ApprovalRequest[] {
    return this.listPending().filter((r) => r.agentId === agentId);
  }

  /**
   * Get approval history
   */
  getHistory(limit: number = 100): ApprovalRequest[] {
    return this.approvalHistory.slice(-limit);
  }

  /**
   * Wait for approval (with optional timeout)
   */
  async waitForApproval(requestId: string, timeoutMs?: number): Promise<'approved' | 'rejected' | 'timeout'> {
    return new Promise((resolve) => {
      let timeoutId: ReturnType<typeof setTimeout> | undefined;

      const cleanup = () => {
        this.off('approval:approved', onApproved);
        this.off('approval:rejected', onRejected);
        if (timeoutId) clearTimeout(timeoutId);
      };

      const onApproved = (request: ApprovalRequest) => {
        if (request.id === requestId) {
          cleanup();
          resolve('approved');
        }
      };

      const onRejected = (request: ApprovalRequest) => {
        if (request.id === requestId) {
          cleanup();
          resolve('rejected');
        }
      };

      this.on('approval:approved', onApproved);
      this.on('approval:rejected', onRejected);

      if (timeoutMs) {
        timeoutId = setTimeout(() => {
          cleanup();
          const request = this.pendingApprovals.get(requestId);
          if (request) {
            this.emit('approval:timeout', request);
          }
          resolve('timeout');
        }, timeoutMs);
      }
    });
  }

  /**
   * Send webhook notification
   */
  private async sendWebhook(request: ApprovalRequest): Promise<void> {
    if (!this.webhookUrl) return;

    try {
      const response = await fetch(this.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'approval_requested',
          request,
          timestamp: new Date().toISOString(),
        }),
      });

      if (!response.ok) {
        this.logger.warn(`Webhook failed: ${response.status}`);
      }
    } catch (error) {
      this.logger.error('Webhook error', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Set webhook URL
   */
  setWebhookUrl(url: string): void {
    this.webhookUrl = url;
  }

  /**
   * Get statistics
   */
  stats(): {
    pending: number;
    approved: number;
    rejected: number;
    total: number;
  } {
    const approved = this.approvalHistory.filter((r) => r.status === 'approved').length;
    const rejected = this.approvalHistory.filter((r) => r.status === 'rejected').length;

    return {
      pending: this.pendingApprovals.size,
      approved,
      rejected,
      total: this.approvalHistory.length + this.pendingApprovals.size,
    };
  }

  /**
   * Clear all pending approvals
   */
  clearPending(): void {
    this.pendingApprovals.clear();
    this.logger.info('Cleared all pending approvals');
  }
}
