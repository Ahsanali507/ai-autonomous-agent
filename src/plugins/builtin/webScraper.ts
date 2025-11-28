import type { Task, TaskResult, AgentContext } from '../../core/types.js';
import { BasePlugin } from '../types.js';

/**
 * WebScraperPlugin - Web scraping and browser automation
 */
export class WebScraperPlugin extends BasePlugin {
  name = 'webScraper';
  description = 'Web scraping and browser automation using Puppeteer';
  version = '1.0.0';
  keywords = ['scrape', 'web', 'browse', 'fetch', 'url', 'website', 'page', 'html', 'crawl'];

  private browser: unknown = null;

  async initialize(): Promise<void> {
    // Browser will be launched on first use
  }

  async execute(task: Task, context: AgentContext): Promise<TaskResult> {
    const startTime = Date.now();

    try {
      // Extract URL from task description
      const urlMatch = task.description.match(
        /https?:\/\/[^\s]+|www\.[^\s]+/i
      );

      if (!urlMatch) {
        // Ask LLM to extract URL or determine action
        const response = await context.llm.complete(`
          Extract the URL or web action from this task:
          "${task.description}"

          Respond with JSON:
          {
            "url": "the URL if found",
            "action": "scrape" | "screenshot" | "click" | "fill",
            "selector": "CSS selector if needed",
            "data": "data to fill if action is fill"
          }
        `);

        const parsed = JSON.parse(response);
        return await this.executeAction(parsed, context, startTime);
      }

      // Default: scrape the URL
      const result = await this.scrapeUrl(urlMatch[0], context);
      return this.success(result, Date.now() - startTime);
    } catch (error) {
      return this.failure(
        error instanceof Error ? error.message : String(error),
        Date.now() - startTime
      );
    }
  }

  private async executeAction(
    action: {
      url?: string;
      action: string;
      selector?: string;
      data?: string;
    },
    context: AgentContext,
    startTime: number
  ): Promise<TaskResult> {
    try {
      switch (action.action) {
        case 'scrape':
          if (!action.url) {
            return this.failure('No URL provided for scraping', Date.now() - startTime);
          }
          const content = await this.scrapeUrl(action.url, context);
          return this.success(content, Date.now() - startTime);

        case 'screenshot':
          if (!action.url) {
            return this.failure('No URL provided for screenshot', Date.now() - startTime);
          }
          const screenshot = await this.takeScreenshot(action.url);
          return this.success({ screenshot }, Date.now() - startTime);

        default:
          return this.failure(`Unknown action: ${action.action}`, Date.now() - startTime);
      }
    } catch (error) {
      return this.failure(
        error instanceof Error ? error.message : String(error),
        Date.now() - startTime
      );
    }
  }

  private async scrapeUrl(
    url: string,
    context: AgentContext
  ): Promise<{ url: string; title: string; content: string; links: string[] }> {
    // Dynamic import puppeteer
    const puppeteer = await import('puppeteer');

    const browser = await puppeteer.default.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    try {
      const page = await browser.newPage();
      await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });

      const title = await page.title();
      // Using string evaluation to avoid TypeScript DOM type issues
      // eslint-disable-next-line @typescript-eslint/no-implied-eval
      const content = await page.evaluate(`
        (function() {
          var scripts = document.querySelectorAll('script, style');
          scripts.forEach(function(s) { s.remove(); });
          return document.body ? document.body.innerText : '';
        })()
      `) as string;

      // eslint-disable-next-line @typescript-eslint/no-implied-eval
      const links = await page.evaluate(`
        (function() {
          var anchors = document.querySelectorAll('a[href]');
          return Array.from(anchors)
            .map(function(a) { return a.href; })
            .filter(function(href) { return href.startsWith('http'); });
        })()
      `) as string[];

      context.logger.info(`Scraped ${url}: ${content.length} chars, ${links.length} links`);

      return { url, title, content: content.slice(0, 10000), links: links.slice(0, 50) };
    } finally {
      await browser.close();
    }
  }

  private async takeScreenshot(url: string): Promise<string> {
    const puppeteer = await import('puppeteer');

    const browser = await puppeteer.default.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    try {
      const page = await browser.newPage();
      await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });

      const screenshot = await page.screenshot({ encoding: 'base64' });
      return screenshot as string;
    } finally {
      await browser.close();
    }
  }

  async cleanup(): Promise<void> {
    if (this.browser) {
      // Close browser if it was cached
      this.browser = null;
    }
  }
}
