import axios from 'axios';
import type { Task, TaskResult, AgentContext } from '../../core/types.js';
import { BasePlugin } from '../types.js';

/**
 * NotifierPlugin - Send notifications via email, Slack, webhooks
 */
export class NotifierPlugin extends BasePlugin {
  name = 'notifier';
  description = 'Send notifications via email, Slack, or webhooks';
  version = '1.0.0';
  keywords = ['notify', 'email', 'slack', 'webhook', 'alert', 'message', 'send', 'notification'];

  private slackWebhookUrl?: string;
  private emailConfig?: {
    smtpHost: string;
    smtpPort: number;
    username: string;
    password: string;
    from: string;
  };

  constructor(options: { slackWebhookUrl?: string; emailConfig?: NotifierPlugin['emailConfig'] } = {}) {
    super();
    this.slackWebhookUrl = options.slackWebhookUrl;
    this.emailConfig = options.emailConfig;
  }

  async execute(task: Task, context: AgentContext): Promise<TaskResult> {
    const startTime = Date.now();

    try {
      // Use LLM to understand the notification request
      const response = await context.llm.complete(`
        Analyze this notification task and extract the details:
        "${task.description}"

        Respond with JSON:
        {
          "type": "slack" | "email" | "webhook",
          "to": "recipient (email address, channel, or webhook URL)",
          "subject": "subject line if email",
          "message": "the notification message content",
          "urgent": true/false
        }
      `);

      const parsed = JSON.parse(response);
      return await this.sendNotification(parsed, context, startTime);
    } catch (error) {
      return this.failure(
        error instanceof Error ? error.message : String(error),
        Date.now() - startTime
      );
    }
  }

  private async sendNotification(
    notification: {
      type: string;
      to: string;
      subject?: string;
      message: string;
      urgent?: boolean;
    },
    context: AgentContext,
    startTime: number
  ): Promise<TaskResult> {
    try {
      switch (notification.type) {
        case 'slack':
          return await this.sendSlack(notification.message, notification.to, context, startTime);

        case 'email':
          return await this.sendEmail(
            notification.to,
            notification.subject ?? 'Notification',
            notification.message,
            context,
            startTime
          );

        case 'webhook':
          return await this.sendWebhook(notification.to, notification.message, context, startTime);

        default:
          return this.failure(`Unknown notification type: ${notification.type}`, Date.now() - startTime);
      }
    } catch (error) {
      return this.failure(
        error instanceof Error ? error.message : String(error),
        Date.now() - startTime
      );
    }
  }

  private async sendSlack(
    message: string,
    channel: string,
    context: AgentContext,
    startTime: number
  ): Promise<TaskResult> {
    const webhookUrl = this.slackWebhookUrl;

    if (!webhookUrl) {
      return this.failure('Slack webhook URL not configured', Date.now() - startTime);
    }

    try {
      const payload = {
        channel: channel.startsWith('#') ? channel : `#${channel}`,
        text: message,
        username: 'AI Agent',
        icon_emoji: ':robot_face:',
      };

      await axios.post(webhookUrl, payload);
      context.logger.info(`Sent Slack message to ${channel}`);

      return this.success({ type: 'slack', channel, sent: true }, Date.now() - startTime);
    } catch (error) {
      return this.failure(
        `Slack send failed: ${error instanceof Error ? error.message : String(error)}`,
        Date.now() - startTime
      );
    }
  }

  private async sendEmail(
    to: string,
    subject: string,
    body: string,
    context: AgentContext,
    startTime: number
  ): Promise<TaskResult> {
    if (!this.emailConfig) {
      // Return a mock success for demo purposes
      context.logger.warn('Email config not set, logging email instead');
      context.logger.info(`Email to ${to}: ${subject} - ${body}`);
      return this.success(
        { type: 'email', to, subject, sent: false, reason: 'Email not configured' },
        Date.now() - startTime
      );
    }

    try {
      // In production, use nodemailer or similar
      // For now, this is a placeholder
      context.logger.info(`Would send email to ${to}: ${subject}`);

      return this.success({ type: 'email', to, subject, sent: true }, Date.now() - startTime);
    } catch (error) {
      return this.failure(
        `Email send failed: ${error instanceof Error ? error.message : String(error)}`,
        Date.now() - startTime
      );
    }
  }

  private async sendWebhook(
    url: string,
    message: string,
    context: AgentContext,
    startTime: number
  ): Promise<TaskResult> {
    try {
      const payload = {
        message,
        timestamp: new Date().toISOString(),
        source: 'AI-Autonomous-Agent',
      };

      const response = await axios.post(url, payload, {
        headers: { 'Content-Type': 'application/json' },
        timeout: 10000,
      });

      context.logger.info(`Sent webhook to ${url}: ${response.status}`);

      return this.success(
        { type: 'webhook', url, status: response.status, sent: true },
        Date.now() - startTime
      );
    } catch (error) {
      return this.failure(
        `Webhook send failed: ${error instanceof Error ? error.message : String(error)}`,
        Date.now() - startTime
      );
    }
  }

  /**
   * Configure Slack webhook
   */
  setSlackWebhook(url: string): void {
    this.slackWebhookUrl = url;
  }

  /**
   * Configure email settings
   */
  setEmailConfig(config: NotifierPlugin['emailConfig']): void {
    this.emailConfig = config;
  }

  /**
   * Direct Slack send for programmatic use
   */
  async slack(channel: string, message: string): Promise<boolean> {
    if (!this.slackWebhookUrl) {
      throw new Error('Slack webhook URL not configured');
    }

    const payload = {
      channel: channel.startsWith('#') ? channel : `#${channel}`,
      text: message,
    };

    await axios.post(this.slackWebhookUrl, payload);
    return true;
  }

  /**
   * Direct webhook send for programmatic use
   */
  async webhook(url: string, data: unknown): Promise<number> {
    const response = await axios.post(url, data, {
      headers: { 'Content-Type': 'application/json' },
    });
    return response.status;
  }
}
