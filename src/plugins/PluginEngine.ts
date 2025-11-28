import type { Task } from '../core/types.js';
import type { SkillPlugin, PluginRegistryEntry, PluginLoadResult, PluginConfig } from './types.js';
import { createLogger } from '../utils/logger.js';

// Import builtin plugins
import { WebScraperPlugin } from './builtin/webScraper.js';
import { FileHandlerPlugin } from './builtin/fileHandler.js';
import { ApiCallerPlugin } from './builtin/apiCaller.js';
import { NotifierPlugin } from './builtin/notifier.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PluginConstructor = new (...args: any[]) => SkillPlugin;

/**
 * PluginEngine - Manages loading and execution of skill plugins
 */
export class PluginEngine {
  private registry: Map<string, PluginRegistryEntry>;
  private logger: ReturnType<typeof createLogger>;
  private builtinPlugins: Map<string, PluginConstructor>;

  constructor() {
    this.registry = new Map();
    this.logger = createLogger('PluginEngine');

    // Register builtin plugin constructors
    this.builtinPlugins = new Map<string, PluginConstructor>([
      ['webScraper', WebScraperPlugin],
      ['fileHandler', FileHandlerPlugin],
      ['apiCaller', ApiCallerPlugin],
      ['notifier', NotifierPlugin],
    ]);
  }

  /**
   * Load a plugin by name
   */
  async loadPlugin(name: string, config: PluginConfig = {}): Promise<PluginLoadResult> {
    try {
      // Check if already loaded
      if (this.registry.has(name)) {
        this.logger.warn(`Plugin already loaded: ${name}`);
        return { success: true, pluginName: name };
      }

      let plugin: SkillPlugin;

      // Check if it's a builtin plugin
      const BuiltinPlugin = this.builtinPlugins.get(name);
      if (BuiltinPlugin) {
        plugin = new BuiltinPlugin();
      } else {
        // Try to load as external plugin
        try {
          const module = await import(name);
          plugin = module.default || module;
        } catch {
          throw new Error(`Plugin not found: ${name}`);
        }
      }

      // Initialize plugin
      if (plugin.initialize) {
        await plugin.initialize();
      }

      // Register plugin
      this.registry.set(plugin.name, {
        plugin,
        config: {
          enabled: config.enabled ?? true,
          options: config.options ?? {},
        },
        loadedAt: new Date(),
        enabled: config.enabled ?? true,
      });

      this.logger.info(`Plugin loaded: ${plugin.name} v${plugin.version}`);
      return { success: true, pluginName: plugin.name };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to load plugin: ${name}`, { error: errorMessage });
      return { success: false, pluginName: name, error: errorMessage };
    }
  }

  /**
   * Unload a plugin
   */
  async unloadPlugin(name: string): Promise<boolean> {
    const entry = this.registry.get(name);
    if (!entry) {
      return false;
    }

    // Cleanup plugin
    if (entry.plugin.cleanup) {
      await entry.plugin.cleanup();
    }

    this.registry.delete(name);
    this.logger.info(`Plugin unloaded: ${name}`);
    return true;
  }

  /**
   * Get a plugin by name
   */
  getPlugin(name: string): SkillPlugin | undefined {
    return this.registry.get(name)?.plugin;
  }

  /**
   * Find the best plugin for a task
   */
  async findPluginForTask(task: Task): Promise<SkillPlugin | undefined> {
    for (const [, entry] of this.registry) {
      if (!entry.enabled) continue;

      const plugin = entry.plugin;

      // Check if plugin can validate the task
      if (plugin.validate && plugin.validate(task)) {
        this.logger.debug(`Found matching plugin for task: ${plugin.name}`);
        return plugin;
      }
    }

    return undefined;
  }

  /**
   * Get all matching plugins for a task
   */
  findAllPluginsForTask(task: Task): SkillPlugin[] {
    const matches: SkillPlugin[] = [];

    for (const [, entry] of this.registry) {
      if (!entry.enabled) continue;

      const plugin = entry.plugin;
      if (plugin.validate && plugin.validate(task)) {
        matches.push(plugin);
      }
    }

    return matches;
  }

  /**
   * Enable a plugin
   */
  enablePlugin(name: string): boolean {
    const entry = this.registry.get(name);
    if (!entry) return false;

    entry.enabled = true;
    this.logger.info(`Plugin enabled: ${name}`);
    return true;
  }

  /**
   * Disable a plugin
   */
  disablePlugin(name: string): boolean {
    const entry = this.registry.get(name);
    if (!entry) return false;

    entry.enabled = false;
    this.logger.info(`Plugin disabled: ${name}`);
    return true;
  }

  /**
   * List all loaded plugins
   */
  listPlugins(): Array<{
    name: string;
    description: string;
    version: string;
    enabled: boolean;
    loadedAt: Date;
  }> {
    return Array.from(this.registry.values()).map((entry) => ({
      name: entry.plugin.name,
      description: entry.plugin.description,
      version: entry.plugin.version,
      enabled: entry.enabled,
      loadedAt: entry.loadedAt,
    }));
  }

  /**
   * List available builtin plugins
   */
  listAvailablePlugins(): string[] {
    return Array.from(this.builtinPlugins.keys());
  }

  /**
   * Check if a plugin is loaded
   */
  isLoaded(name: string): boolean {
    return this.registry.has(name);
  }

  /**
   * Check if a plugin is enabled
   */
  isEnabled(name: string): boolean {
    return this.registry.get(name)?.enabled ?? false;
  }

  /**
   * Register a custom plugin
   */
  registerPlugin(plugin: SkillPlugin, config: PluginConfig = {}): void {
    this.registry.set(plugin.name, {
      plugin,
      config: {
        enabled: config.enabled ?? true,
        options: config.options ?? {},
      },
      loadedAt: new Date(),
      enabled: config.enabled ?? true,
    });

    this.logger.info(`Custom plugin registered: ${plugin.name}`);
  }

  /**
   * Unload all plugins
   */
  async unloadAll(): Promise<void> {
    for (const [name] of this.registry) {
      await this.unloadPlugin(name);
    }
    this.logger.info('All plugins unloaded');
  }
}