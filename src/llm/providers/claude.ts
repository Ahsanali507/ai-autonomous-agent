import Anthropic from '@anthropic-ai/sdk';
import type { ChatMessage, LLMOptions } from '../../core/types.js';
import type { LLMProvider } from '../LLMExecutor.js';

/**
 * Claude Provider - Anthropic Claude models integration
 */
export class ClaudeProvider implements LLMProvider {
  private client: Anthropic;
  private defaultModel: string;

  constructor(options: { apiKey?: string; defaultModel?: string } = {}) {
    const apiKey = options.apiKey ?? process.env.ANTHROPIC_API_KEY;

    if (!apiKey) {
      throw new Error('Anthropic API key not provided. Set ANTHROPIC_API_KEY environment variable.');
    }

    this.client = new Anthropic({ apiKey });
    this.defaultModel = options.defaultModel ?? 'claude-3-5-sonnet-20241022';
  }

  async complete(prompt: string, options?: LLMOptions): Promise<string> {
    const response = await this.client.messages.create({
      model: options?.model ?? this.defaultModel,
      max_tokens: options?.maxTokens ?? 2000,
      messages: [{ role: 'user', content: prompt }],
    });

    // Extract text from response
    const textBlock = response.content.find((block) => block.type === 'text');
    return textBlock && 'text' in textBlock ? textBlock.text : '';
  }

  async chat(messages: ChatMessage[], options?: LLMOptions): Promise<string> {
    // Separate system message from other messages
    const systemMessage = messages.find((m) => m.role === 'system');
    const otherMessages = messages.filter((m) => m.role !== 'system');

    const formattedMessages = otherMessages.map((msg) => ({
      role: msg.role as 'user' | 'assistant',
      content: msg.content,
    }));

    const response = await this.client.messages.create({
      model: options?.model ?? this.defaultModel,
      max_tokens: options?.maxTokens ?? 2000,
      system: systemMessage?.content,
      messages: formattedMessages,
    });

    const textBlock = response.content.find((block) => block.type === 'text');
    return textBlock && 'text' in textBlock ? textBlock.text : '';
  }

  async embed(_text: string): Promise<number[]> {
    // Claude doesn't have a native embedding API
    // For production, use OpenAI embeddings or a dedicated embedding service
    throw new Error(
      'Claude does not support embeddings directly. Use OpenAI or another embedding provider.'
    );
  }

  /**
   * Stream completion
   */
  async *streamComplete(
    prompt: string,
    options?: LLMOptions
  ): AsyncGenerator<string, void, unknown> {
    const stream = await this.client.messages.stream({
      model: options?.model ?? this.defaultModel,
      max_tokens: options?.maxTokens ?? 2000,
      messages: [{ role: 'user', content: prompt }],
    });

    for await (const event of stream) {
      if (
        event.type === 'content_block_delta' &&
        event.delta.type === 'text_delta'
      ) {
        yield event.delta.text;
      }
    }
  }

  /**
   * Get available Claude models
   */
  getAvailableModels(): string[] {
    return [
      'claude-3-5-sonnet-20241022',
      'claude-3-opus-20240229',
      'claude-3-sonnet-20240229',
      'claude-3-haiku-20240307',
    ];
  }
}
