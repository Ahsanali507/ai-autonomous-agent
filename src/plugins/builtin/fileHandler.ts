import * as fs from 'fs/promises';
import * as path from 'path';
import type { Task, TaskResult, AgentContext } from '../../core/types.js';
import { BasePlugin } from '../types.js';

/**
 * FileHandlerPlugin - File system operations
 */
export class FileHandlerPlugin extends BasePlugin {
  name = 'fileHandler';
  description = 'File system operations: read, write, list, delete files';
  version = '1.0.0';
  keywords = ['file', 'read', 'write', 'save', 'load', 'delete', 'create', 'folder', 'directory'];

  private allowedPaths: string[];

  constructor(allowedPaths: string[] = [process.cwd()]) {
    super();
    this.allowedPaths = allowedPaths;
  }

  async execute(task: Task, context: AgentContext): Promise<TaskResult> {
    const startTime = Date.now();

    try {
      // Use LLM to understand the file operation
      const response = await context.llm.complete(`
        Analyze this file operation task and extract the details:
        "${task.description}"

        Respond with JSON:
        {
          "operation": "read" | "write" | "append" | "delete" | "list" | "exists" | "mkdir",
          "path": "file or directory path",
          "content": "content to write (if applicable)",
          "recursive": true/false (for list/mkdir)
        }
      `);

      const parsed = JSON.parse(response);
      return await this.executeOperation(parsed, context, startTime);
    } catch (error) {
      return this.failure(
        error instanceof Error ? error.message : String(error),
        Date.now() - startTime
      );
    }
  }

  private async executeOperation(
    operation: {
      operation: string;
      path: string;
      content?: string;
      recursive?: boolean;
    },
    context: AgentContext,
    startTime: number
  ): Promise<TaskResult> {
    const filePath = this.resolvePath(operation.path);

    // Security check
    if (!this.isPathAllowed(filePath)) {
      return this.failure(`Path not allowed: ${filePath}`, Date.now() - startTime);
    }

    try {
      switch (operation.operation) {
        case 'read': {
          const content = await fs.readFile(filePath, 'utf-8');
          context.logger.info(`Read file: ${filePath} (${content.length} chars)`);
          return this.success({ path: filePath, content }, Date.now() - startTime);
        }

        case 'write': {
          if (!operation.content) {
            return this.failure('No content provided for write', Date.now() - startTime);
          }
          await fs.writeFile(filePath, operation.content, 'utf-8');
          context.logger.info(`Wrote file: ${filePath}`);
          return this.success({ path: filePath, written: true }, Date.now() - startTime);
        }

        case 'append': {
          if (!operation.content) {
            return this.failure('No content provided for append', Date.now() - startTime);
          }
          await fs.appendFile(filePath, operation.content, 'utf-8');
          context.logger.info(`Appended to file: ${filePath}`);
          return this.success({ path: filePath, appended: true }, Date.now() - startTime);
        }

        case 'delete': {
          await fs.unlink(filePath);
          context.logger.info(`Deleted file: ${filePath}`);
          return this.success({ path: filePath, deleted: true }, Date.now() - startTime);
        }

        case 'list': {
          const entries = await this.listDirectory(filePath, operation.recursive ?? false);
          context.logger.info(`Listed directory: ${filePath} (${entries.length} entries)`);
          return this.success({ path: filePath, entries }, Date.now() - startTime);
        }

        case 'exists': {
          try {
            await fs.access(filePath);
            return this.success({ path: filePath, exists: true }, Date.now() - startTime);
          } catch {
            return this.success({ path: filePath, exists: false }, Date.now() - startTime);
          }
        }

        case 'mkdir': {
          await fs.mkdir(filePath, { recursive: operation.recursive ?? true });
          context.logger.info(`Created directory: ${filePath}`);
          return this.success({ path: filePath, created: true }, Date.now() - startTime);
        }

        default:
          return this.failure(`Unknown operation: ${operation.operation}`, Date.now() - startTime);
      }
    } catch (error) {
      return this.failure(
        error instanceof Error ? error.message : String(error),
        Date.now() - startTime
      );
    }
  }

  private async listDirectory(
    dirPath: string,
    recursive: boolean
  ): Promise<Array<{ name: string; type: string; path: string }>> {
    const entries: Array<{ name: string; type: string; path: string }> = [];
    const items = await fs.readdir(dirPath, { withFileTypes: true });

    for (const item of items) {
      const itemPath = path.join(dirPath, item.name);
      const type = item.isDirectory() ? 'directory' : 'file';

      entries.push({ name: item.name, type, path: itemPath });

      if (recursive && item.isDirectory()) {
        const subEntries = await this.listDirectory(itemPath, true);
        entries.push(...subEntries);
      }
    }

    return entries;
  }

  private resolvePath(inputPath: string): string {
    if (path.isAbsolute(inputPath)) {
      return inputPath;
    }
    return path.resolve(process.cwd(), inputPath);
  }

  private isPathAllowed(filePath: string): boolean {
    const normalizedPath = path.normalize(filePath);
    return this.allowedPaths.some((allowed) => normalizedPath.startsWith(path.normalize(allowed)));
  }

  /**
   * Set allowed paths for file operations
   */
  setAllowedPaths(paths: string[]): void {
    this.allowedPaths = paths;
  }
}
