import type { ChatMessage, LLMOptions } from '../core/types.js';
import { OpenAIProvider } from './providers/openai.js';
import { ClaudeProvider } from './providers/claude.js';
import { createLogger } from '../utils/logger.js';

export type LLMProviderType = 'openai' | 'claude';

export interface LLMProvider {
  complete(prompt: string, options?: LLMOptions): Promise<string>;
  chat(messages: ChatMessage[], options?: LLMOptions): Promise<string>;
  embed(text: string): Promise<number[]>;
}

/**
 * LLMExecutor - Orchestrates LLM provider calls
 */
export class LLMExecutor {
  private provider: LLMProvider;
  private providerType: LLMProviderType;
  private logger: ReturnType<typeof createLogger>;
  private defaultOptions: LLMOptions;

  constructor(providerType: LLMProviderType = 'openai', options: LLMOptions = {}) {
    this.providerType = providerType;
    this.defaultOptions = {
      temperature: options.temperature ?? 0.7,
      maxTokens: options.maxTokens ?? 2000,
    };
    this.logger = createLogger('LLMExecutor');

    // Initialize provider
    this.provider = this.createProvider(providerType);
    this.logger.info(`LLM Executor initialized with provider: ${providerType}`);
  }

  private createProvider(type: LLMProviderType): LLMProvider {
    switch (type) {
      case 'openai':
        return new OpenAIProvider();
      case 'claude':
        return new ClaudeProvider();
      default:
        throw new Error(`Unknown LLM provider: ${type}`);
    }
  }

  /**
   * Complete a prompt
   */
  async complete(prompt: string, options?: LLMOptions): Promise<string> {
    const mergedOptions = { ...this.defaultOptions, ...options };

    this.logger.debug(`Completing prompt (${prompt.length} chars)`);
    const startTime = Date.now();

    try {
      const result = await this.provider.complete(prompt, mergedOptions);
      this.logger.debug(`Completion done in ${Date.now() - startTime}ms`);
      return result;
    } catch (error) {
      this.logger.error('Completion failed', { error });
      throw error;
    }
  }

  /**
   * Chat with the model
   */
  async chat(messages: ChatMessage[], options?: LLMOptions): Promise<string> {
    const mergedOptions = { ...this.defaultOptions, ...options };

    this.logger.debug(`Chat with ${messages.length} messages`);
    const startTime = Date.now();

    try {
      const result = await this.provider.chat(messages, mergedOptions);
      this.logger.debug(`Chat done in ${Date.now() - startTime}ms`);
      return result;
    } catch (error) {
      this.logger.error('Chat failed', { error });
      throw error;
    }
  }

  /**
   * Generate embeddings for text
   */
  async embed(text: string): Promise<number[]> {
    this.logger.debug(`Generating embedding for ${text.length} chars`);
    const startTime = Date.now();

    try {
      const result = await this.provider.embed(text);
      this.logger.debug(`Embedding done in ${Date.now() - startTime}ms`);
      return result;
    } catch (error) {
      this.logger.error('Embedding failed', { error });
      throw error;
    }
  }

  /**
   * Switch to a different provider
   */
  switchProvider(providerType: LLMProviderType): void {
    this.providerType = providerType;
    this.provider = this.createProvider(providerType);
    this.logger.info(`Switched to provider: ${providerType}`);
  }

  /**
   * Get current provider type
   */
  getProviderType(): LLMProviderType {
    return this.providerType;
  }

  /**
   * Set default options
   */
  setDefaultOptions(options: LLMOptions): void {
    this.defaultOptions = { ...this.defaultOptions, ...options };
  }

  /**
   * Structured output with schema validation
   */
  async completeJSON<T>(prompt: string, options?: LLMOptions): Promise<T> {
    const response = await this.complete(prompt, options);

    // Try to parse JSON from response
    const jsonMatch = response.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (!jsonMatch) {
      throw new Error('No JSON found in response');
    }

    return JSON.parse(jsonMatch[0]) as T;
  }

  /**
   * Multi-step reasoning
   */
  async reason(
    problem: string,
    steps: number = 3
  ): Promise<{ steps: string[]; conclusion: string }> {
    const prompt = `You are a reasoning AI. Break down this problem into ${steps} logical steps.

Problem: ${problem}

Respond with JSON:
{
  "steps": ["Step 1: ...", "Step 2: ...", ...],
  "conclusion": "Final answer/conclusion"
}`;

    return this.completeJSON(prompt);
  }
}
