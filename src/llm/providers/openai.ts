import OpenAI from 'openai';
import type { ChatMessage, LLMOptions } from '../../core/types.js';
import type { LLMProvider } from '../LLMExecutor.js';

/**
 * OpenAI Provider - GPT models integration
 */
export class OpenAIProvider implements LLMProvider {
  private client: OpenAI;
  private defaultModel: string;
  private embeddingModel: string;

  constructor(options: { apiKey?: string; defaultModel?: string; embeddingModel?: string } = {}) {
    const apiKey = options.apiKey ?? process.env.OPENAI_API_KEY;

    if (!apiKey) {
      throw new Error('OpenAI API key not provided. Set OPENAI_API_KEY environment variable.');
    }

    this.client = new OpenAI({ apiKey });
    this.defaultModel = options.defaultModel ?? 'gpt-4-turbo-preview';
    this.embeddingModel = options.embeddingModel ?? 'text-embedding-3-small';
  }

  async complete(prompt: string, options?: LLMOptions): Promise<string> {
    const response = await this.client.chat.completions.create({
      model: options?.model ?? this.defaultModel,
      messages: [{ role: 'user', content: prompt }],
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.maxTokens ?? 2000,
      stop: options?.stopSequences,
    });

    return response.choices[0]?.message?.content ?? '';
  }

  async chat(messages: ChatMessage[], options?: LLMOptions): Promise<string> {
    const formattedMessages = messages.map((msg) => ({
      role: msg.role as 'system' | 'user' | 'assistant',
      content: msg.content,
    }));

    const response = await this.client.chat.completions.create({
      model: options?.model ?? this.defaultModel,
      messages: formattedMessages,
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.maxTokens ?? 2000,
      stop: options?.stopSequences,
    });

    return response.choices[0]?.message?.content ?? '';
  }

  async embed(text: string): Promise<number[]> {
    const response = await this.client.embeddings.create({
      model: this.embeddingModel,
      input: text,
    });

    return response.data[0]?.embedding ?? [];
  }

  /**
   * Stream completion
   */
  async *streamComplete(
    prompt: string,
    options?: LLMOptions
  ): AsyncGenerator<string, void, unknown> {
    const stream = await this.client.chat.completions.create({
      model: options?.model ?? this.defaultModel,
      messages: [{ role: 'user', content: prompt }],
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.maxTokens ?? 2000,
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        yield content;
      }
    }
  }

  /**
   * Get available models
   */
  async listModels(): Promise<string[]> {
    const models = await this.client.models.list();
    return models.data
      .filter((m) => m.id.startsWith('gpt'))
      .map((m) => m.id);
  }
}
