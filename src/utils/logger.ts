import chalk from 'chalk';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogEntry {
  timestamp: Date;
  level: LogLevel;
  context: string;
  message: string;
  meta?: Record<string, unknown>;
}

interface LoggerOptions {
  minLevel?: LogLevel;
  enableColors?: boolean;
  enableTimestamp?: boolean;
}

const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

class Logger {
  private context: string;
  private minLevel: LogLevel;
  private enableColors: boolean;
  private enableTimestamp: boolean;
  private static globalLevel: LogLevel = (process.env.LOG_LEVEL as LogLevel) ?? 'info';
  private static logs: LogEntry[] = [];
  private static maxLogEntries = 1000;

  constructor(context: string, options: LoggerOptions = {}) {
    this.context = context;
    this.minLevel = options.minLevel ?? Logger.globalLevel;
    this.enableColors = options.enableColors ?? true;
    this.enableTimestamp = options.enableTimestamp ?? true;
  }

  private shouldLog(level: LogLevel): boolean {
    return LOG_LEVELS[level] >= LOG_LEVELS[this.minLevel];
  }

  private formatMessage(level: LogLevel, message: string, meta?: Record<string, unknown>): string {
    const parts: string[] = [];

    // Timestamp
    if (this.enableTimestamp) {
      const timestamp = new Date().toISOString();
      parts.push(this.enableColors ? chalk.gray(timestamp) : timestamp);
    }

    // Level
    const levelStr = level.toUpperCase().padEnd(5);
    if (this.enableColors) {
      switch (level) {
        case 'debug':
          parts.push(chalk.blue(levelStr));
          break;
        case 'info':
          parts.push(chalk.green(levelStr));
          break;
        case 'warn':
          parts.push(chalk.yellow(levelStr));
          break;
        case 'error':
          parts.push(chalk.red(levelStr));
          break;
      }
    } else {
      parts.push(levelStr);
    }

    // Context
    const contextStr = `[${this.context}]`;
    parts.push(this.enableColors ? chalk.cyan(contextStr) : contextStr);

    // Message
    parts.push(message);

    // Meta
    if (meta && Object.keys(meta).length > 0) {
      const metaStr = JSON.stringify(meta);
      parts.push(this.enableColors ? chalk.gray(metaStr) : metaStr);
    }

    return parts.join(' ');
  }

  private log(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
    if (!this.shouldLog(level)) {
      return;
    }

    // Store log entry
    const entry: LogEntry = {
      timestamp: new Date(),
      level,
      context: this.context,
      message,
      meta,
    };

    Logger.logs.push(entry);
    if (Logger.logs.length > Logger.maxLogEntries) {
      Logger.logs.shift();
    }

    // Output
    const formatted = this.formatMessage(level, message, meta);
    switch (level) {
      case 'error':
        console.error(formatted);
        break;
      case 'warn':
        console.warn(formatted);
        break;
      default:
        console.log(formatted);
    }
  }

  debug(message: string, meta?: Record<string, unknown>): void {
    this.log('debug', message, meta);
  }

  info(message: string, meta?: Record<string, unknown>): void {
    this.log('info', message, meta);
  }

  warn(message: string, meta?: Record<string, unknown>): void {
    this.log('warn', message, meta);
  }

  error(message: string, meta?: Record<string, unknown>): void {
    this.log('error', message, meta);
  }

  /**
   * Create a child logger with additional context
   */
  child(subContext: string): Logger {
    return new Logger(`${this.context}:${subContext}`, {
      minLevel: this.minLevel,
      enableColors: this.enableColors,
      enableTimestamp: this.enableTimestamp,
    });
  }

  /**
   * Set the minimum log level for this logger
   */
  setLevel(level: LogLevel): void {
    this.minLevel = level;
  }

  /**
   * Set the global log level
   */
  static setGlobalLevel(level: LogLevel): void {
    Logger.globalLevel = level;
  }

  /**
   * Get recent log entries
   */
  static getRecentLogs(count: number = 100): LogEntry[] {
    return Logger.logs.slice(-count);
  }

  /**
   * Get logs filtered by level
   */
  static getLogsByLevel(level: LogLevel): LogEntry[] {
    return Logger.logs.filter((entry) => entry.level === level);
  }

  /**
   * Get logs filtered by context
   */
  static getLogsByContext(context: string): LogEntry[] {
    return Logger.logs.filter((entry) => entry.context.includes(context));
  }

  /**
   * Clear log history
   */
  static clearLogs(): void {
    Logger.logs = [];
  }

  /**
   * Export logs to JSON
   */
  static exportLogs(): string {
    return JSON.stringify(Logger.logs, null, 2);
  }
}

/**
 * Create a logger instance with the given context
 */
export function createLogger(context: string, options?: LoggerOptions): Logger {
  return new Logger(context, options);
}

export { Logger };
