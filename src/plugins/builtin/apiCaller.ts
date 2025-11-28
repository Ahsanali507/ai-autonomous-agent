import axios, { type AxiosRequestConfig, type Method } from 'axios';
import type { Task, TaskResult, AgentContext } from '../../core/types.js';
import { BasePlugin } from '../types.js';

/**
 * ApiCallerPlugin - HTTP API calls
 */
export class ApiCallerPlugin extends BasePlugin {
  name = 'apiCaller';
  description = 'Make HTTP API calls (GET, POST, PUT, DELETE, etc.)';
  version = '1.0.0';
  keywords = ['api', 'http', 'request', 'get', 'post', 'put', 'delete', 'fetch', 'call', 'endpoint'];

  private defaultHeaders: Record<string, string>;
  private timeout: number;

  constructor(options: { defaultHeaders?: Record<string, string>; timeout?: number } = {}) {
    super();
    this.defaultHeaders = options.defaultHeaders ?? {
      'Content-Type': 'application/json',
      'User-Agent': 'AI-Autonomous-Agent/1.0',
    };
    this.timeout = options.timeout ?? 30000;
  }

  async execute(task: Task, context: AgentContext): Promise<TaskResult> {
    const startTime = Date.now();

    try {
      // Use LLM to understand the API request
      const response = await context.llm.complete(`
        Analyze this API request task and extract the details:
        "${task.description}"

        Respond with JSON:
        {
          "url": "the full URL",
          "method": "GET" | "POST" | "PUT" | "DELETE" | "PATCH",
          "headers": { "key": "value" },
          "body": { ... } or null,
          "queryParams": { "key": "value" } or null
        }
      `);

      const parsed = JSON.parse(response);
      return await this.makeRequest(parsed, context, startTime);
    } catch (error) {
      return this.failure(
        error instanceof Error ? error.message : String(error),
        Date.now() - startTime
      );
    }
  }

  private async makeRequest(
    request: {
      url: string;
      method: string;
      headers?: Record<string, string>;
      body?: unknown;
      queryParams?: Record<string, string>;
    },
    context: AgentContext,
    startTime: number
  ): Promise<TaskResult> {
    try {
      const config: AxiosRequestConfig = {
        url: request.url,
        method: request.method as Method,
        headers: {
          ...this.defaultHeaders,
          ...request.headers,
        },
        timeout: this.timeout,
        validateStatus: () => true, // Don't throw on any status
      };

      if (request.body) {
        config.data = request.body;
      }

      if (request.queryParams) {
        config.params = request.queryParams;
      }

      context.logger.info(`Making ${request.method} request to ${request.url}`);

      const response = await axios(config);

      const result = {
        url: request.url,
        method: request.method,
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
        data: response.data,
      };

      context.logger.info(`API response: ${response.status} ${response.statusText}`);

      return this.success(result, Date.now() - startTime);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        return this.failure(
          `API Error: ${error.message}`,
          Date.now() - startTime
        );
      }
      return this.failure(
        error instanceof Error ? error.message : String(error),
        Date.now() - startTime
      );
    }
  }

  /**
   * Direct API call method for programmatic use
   */
  async call(options: {
    url: string;
    method?: Method;
    headers?: Record<string, string>;
    body?: unknown;
    queryParams?: Record<string, string>;
  }): Promise<{
    status: number;
    statusText: string;
    headers: Record<string, unknown>;
    data: unknown;
  }> {
    const config: AxiosRequestConfig = {
      url: options.url,
      method: options.method ?? 'GET',
      headers: {
        ...this.defaultHeaders,
        ...options.headers,
      },
      timeout: this.timeout,
      validateStatus: () => true,
    };

    if (options.body) {
      config.data = options.body;
    }

    if (options.queryParams) {
      config.params = options.queryParams;
    }

    const response = await axios(config);

    return {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers as Record<string, unknown>,
      data: response.data,
    };
  }

  /**
   * Set default headers
   */
  setDefaultHeaders(headers: Record<string, string>): void {
    this.defaultHeaders = { ...this.defaultHeaders, ...headers };
  }

  /**
   * Set timeout
   */
  setTimeout(timeout: number): void {
    this.timeout = timeout;
  }
}
