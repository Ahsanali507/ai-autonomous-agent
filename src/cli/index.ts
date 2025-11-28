#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { getAgentManager } from '../core/AgentManager.js';
import { AgentConfigSchema } from '../core/types.js';
import { createLogger, Logger } from '../utils/logger.js';
import 'dotenv/config';

const program = new Command();
const logger = createLogger('CLI');

// ASCII Art Banner
const banner = `
╔═══════════════════════════════════════════════════════════╗
║     _    ___      _                    _                  ║
║    / \\  |_ _|    / \\   __ _  ___ _ __ | |_               ║
║   / _ \\  | |    / _ \\ / _\` |/ _ \\ '_ \\| __|              ║
║  / ___ \\ | |   / ___ \\ (_| |  __/ | | | |_               ║
║ /_/   \\_\\___|_/_/   \\_\\__, |\\___|_| |_|\\__|              ║
║              |_____|  |___/                               ║
║                                                           ║
║       Autonomous AI Agent Framework                       ║
╚═══════════════════════════════════════════════════════════╝
`;

program
  .name('ai-agent')
  .description('AI Autonomous Agent - A framework for building autonomous AI agents')
  .version('0.1.0')
  .hook('preAction', () => {
    console.log(chalk.cyan(banner));
  });

// Create command
program
  .command('create')
  .description('Create a new agent with specified goals')
  .argument('<goal>', 'The primary goal for the agent')
  .option('-n, --name <name>', 'Agent name', 'Agent')
  .option('-p, --plugins <plugins...>', 'Plugins to load', [])
  .option('--provider <provider>', 'LLM provider (openai or claude)', 'openai')
  .option('--concurrent <number>', 'Max concurrent tasks', '3')
  .option('--approval', 'Require human approval for tasks', false)
  .option('-r, --run', 'Run the agent immediately after creation', false)
  .action(async (goal, options) => {
    const spinner = ora('Creating agent...').start();

    try {
      const manager = getAgentManager();
      const config = AgentConfigSchema.parse({
        name: options.name,
        goals: [goal],
        plugins: options.plugins,
        llmProvider: options.provider,
        maxConcurrentTasks: parseInt(options.concurrent, 10),
        requireApproval: options.approval,
      });

      const agent = await manager.create(config);
      spinner.succeed(chalk.green(`Agent created: ${agent.name} (${agent.id})`));

      console.log('\n' + chalk.white('Agent Details:'));
      console.log(chalk.gray('─'.repeat(40)));
      console.log(`  ${chalk.cyan('ID:')} ${agent.id}`);
      console.log(`  ${chalk.cyan('Name:')} ${agent.name}`);
      console.log(`  ${chalk.cyan('Goals:')} ${agent.goals.join(', ')}`);
      console.log(`  ${chalk.cyan('Plugins:')} ${agent.plugins.join(', ') || 'none'}`);
      console.log(`  ${chalk.cyan('Status:')} ${agent.status}`);

      // Run immediately if --run flag is set
      if (options.run) {
        console.log('\n' + chalk.yellow('Starting agent...'));
        const runSpinner = ora(`Running agent: ${agent.name}`).start();

        // Subscribe to events
        agent.on('task:started', (event) => {
          if (event.type === 'task:started') {
            console.log(chalk.blue(`  → Task started: ${event.taskId}`));
          }
        });

        agent.on('task:completed', (event) => {
          if (event.type === 'task:completed') {
            console.log(chalk.green(`  ✓ Task completed: ${event.taskId}`));
          }
        });

        agent.on('task:failed', (event) => {
          if (event.type === 'task:failed') {
            console.log(chalk.red(`  ✗ Task failed: ${event.taskId} - ${event.error}`));
          }
        });

        try {
          await agent.run();
          runSpinner.succeed(chalk.green(`Agent completed: ${agent.name}`));
        } catch (runError) {
          runSpinner.fail(chalk.red('Agent execution failed'));
          logger.error('Run failed', { error: runError instanceof Error ? runError.message : String(runError) });
        }
      } else {
        console.log('\n' + chalk.yellow(`Run with: ai-agent create "${goal}" --name ${options.name} --run`));
      }
    } catch (error) {
      spinner.fail(chalk.red('Failed to create agent'));
      logger.error('Create failed', { error: error instanceof Error ? error.message : String(error) });
      process.exit(1);
    }
  });

// Run command
program
  .command('run')
  .description('Run an agent by ID')
  .argument('<agentId>', 'The agent ID to run')
  .action(async (agentId) => {
    const spinner = ora('Starting agent...').start();

    try {
      const manager = getAgentManager();
      const agent = manager.get(agentId);

      if (!agent) {
        spinner.fail(chalk.red(`Agent not found: ${agentId}`));
        process.exit(1);
      }

      spinner.text = `Running agent: ${agent.name}`;

      // Subscribe to events
      agent.on('task:started', (event) => {
        if (event.type === 'task:started') {
          console.log(chalk.blue(`  → Task started: ${event.taskId}`));
        }
      });

      agent.on('task:completed', (event) => {
        if (event.type === 'task:completed') {
          console.log(chalk.green(`  ✓ Task completed: ${event.taskId}`));
        }
      });

      agent.on('task:failed', (event) => {
        if (event.type === 'task:failed') {
          console.log(chalk.red(`  ✗ Task failed: ${event.taskId} - ${event.error}`));
        }
      });

      await manager.run(agentId);
      spinner.succeed(chalk.green(`Agent completed: ${agent.name}`));
    } catch (error) {
      spinner.fail(chalk.red('Failed to run agent'));
      logger.error('Run failed', { error: error instanceof Error ? error.message : String(error) });
      process.exit(1);
    }
  });

// Pause command
program
  .command('pause')
  .description('Pause a running agent')
  .argument('<agentId>', 'The agent ID to pause')
  .action(async (agentId) => {
    const spinner = ora('Pausing agent...').start();

    try {
      const manager = getAgentManager();
      await manager.pause(agentId);
      spinner.succeed(chalk.yellow(`Agent paused: ${agentId}`));
    } catch (error) {
      spinner.fail(chalk.red('Failed to pause agent'));
      logger.error('Pause failed', { error: error instanceof Error ? error.message : String(error) });
      process.exit(1);
    }
  });

// Resume command
program
  .command('resume')
  .description('Resume a paused agent')
  .argument('<agentId>', 'The agent ID to resume')
  .action(async (agentId) => {
    const spinner = ora('Resuming agent...').start();

    try {
      const manager = getAgentManager();
      await manager.resume(agentId);
      spinner.succeed(chalk.green(`Agent resumed: ${agentId}`));
    } catch (error) {
      spinner.fail(chalk.red('Failed to resume agent'));
      logger.error('Resume failed', { error: error instanceof Error ? error.message : String(error) });
      process.exit(1);
    }
  });

// List command
program
  .command('list')
  .description('List all agents')
  .option('-s, --status <status>', 'Filter by status')
  .action((options) => {
    const manager = getAgentManager();
    let agents = manager.list();

    if (options.status) {
      agents = agents.filter((a) => a.status === options.status);
    }

    if (agents.length === 0) {
      console.log(chalk.yellow('No agents found'));
      return;
    }

    console.log(chalk.white('\nAgents:'));
    console.log(chalk.gray('─'.repeat(80)));

    for (const agent of agents) {
      const statusColor =
        agent.status === 'running'
          ? chalk.green
          : agent.status === 'paused'
            ? chalk.yellow
            : agent.status === 'failed'
              ? chalk.red
              : chalk.gray;

      console.log(
        `  ${chalk.cyan(agent.id.slice(0, 8))}  ${agent.name.padEnd(20)} ${statusColor(agent.status.padEnd(10))} ${chalk.gray(agent.goals[0]?.slice(0, 30) || '')}`
      );
    }

    console.log(chalk.gray('─'.repeat(80)));
    console.log(chalk.gray(`Total: ${agents.length} agents\n`));
  });

// Status command
program
  .command('status')
  .description('Get detailed status of an agent')
  .argument('<agentId>', 'The agent ID')
  .action((agentId) => {
    const manager = getAgentManager();
    const status = manager.status(agentId);

    if (!status) {
      console.log(chalk.red(`Agent not found: ${agentId}`));
      process.exit(1);
    }

    console.log('\n' + chalk.white('Agent Status:'));
    console.log(chalk.gray('─'.repeat(40)));
    console.log(`  ${chalk.cyan('ID:')} ${status.id}`);
    console.log(`  ${chalk.cyan('Name:')} ${status.name}`);
    console.log(`  ${chalk.cyan('Status:')} ${status.status}`);
    console.log(`  ${chalk.cyan('Goals:')} ${status.goals.join(', ')}`);
    console.log(`  ${chalk.cyan('Completed Tasks:')} ${status.completedTasks}`);
    console.log(`  ${chalk.cyan('Pending Tasks:')} ${status.pendingTasks}`);
    console.log(`  ${chalk.cyan('Current Tasks:')} ${status.currentTasks}`);
    console.log();
  });

// Plugin command
program
  .command('plugin')
  .description('Manage plugins')
  .argument('<action>', 'Action: add, remove, list')
  .argument('[plugin]', 'Plugin name (for add/remove)')
  .action((action, plugin) => {
    switch (action) {
      case 'list':
        console.log(chalk.white('\nAvailable Plugins:'));
        console.log(chalk.gray('─'.repeat(40)));
        console.log('  • webScraper - Web scraping and browser automation');
        console.log('  • fileHandler - File system operations');
        console.log('  • apiCaller - HTTP API calls');
        console.log('  • notifier - Send notifications (email, Slack, webhooks)');
        console.log();
        break;

      case 'add':
        if (!plugin) {
          console.log(chalk.red('Plugin name required'));
          process.exit(1);
        }
        console.log(chalk.green(`Plugin ${plugin} will be loaded when agent is created`));
        console.log(chalk.gray(`Usage: ai-agent create "Goal" --plugins ${plugin}`));
        break;

      case 'remove':
        console.log(chalk.yellow('Plugins can be configured when creating agents'));
        break;

      default:
        console.log(chalk.red(`Unknown action: ${action}`));
        process.exit(1);
    }
  });

// Delete command
program
  .command('delete')
  .description('Delete an agent')
  .argument('<agentId>', 'The agent ID to delete')
  .action(async (agentId) => {
    const spinner = ora('Deleting agent...').start();

    try {
      const manager = getAgentManager();
      const deleted = await manager.delete(agentId);

      if (deleted) {
        spinner.succeed(chalk.green(`Agent deleted: ${agentId}`));
      } else {
        spinner.fail(chalk.red(`Agent not found: ${agentId}`));
      }
    } catch (error) {
      spinner.fail(chalk.red('Failed to delete agent'));
      logger.error('Delete failed', { error: error instanceof Error ? error.message : String(error) });
      process.exit(1);
    }
  });

// Logs command
program
  .command('logs')
  .description('View recent logs')
  .option('-n, --lines <number>', 'Number of lines to show', '50')
  .option('-l, --level <level>', 'Filter by log level')
  .action((options) => {
    const count = parseInt(options.lines, 10);
    let logs = Logger.getRecentLogs(count);

    if (options.level) {
      logs = logs.filter((l) => l.level === options.level);
    }

    if (logs.length === 0) {
      console.log(chalk.yellow('No logs found'));
      return;
    }

    console.log(chalk.white('\nRecent Logs:'));
    console.log(chalk.gray('─'.repeat(80)));

    for (const log of logs) {
      const levelColor =
        log.level === 'error'
          ? chalk.red
          : log.level === 'warn'
            ? chalk.yellow
            : log.level === 'info'
              ? chalk.green
              : chalk.blue;

      console.log(
        `${chalk.gray(log.timestamp.toISOString())} ${levelColor(log.level.padEnd(5))} [${chalk.cyan(log.context)}] ${log.message}`
      );
    }
  });

// Parse and execute
program.parse();
