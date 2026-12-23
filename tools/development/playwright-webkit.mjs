// @ts-check
import { devices } from '@playwright/test';

/** @returns {import('@playwright/test').Project[]} */
export function webkitProjects() {
  const executablePath = process.env['PLAYWRIGHT_WEBKIT_EXECUTABLE_PATH'];

  if (!process.env['CI'] && !executablePath) {
    return [];
  }

  return [{ name: 'webkit', use: { ...devices['iPhone 13'], launchOptions: { executablePath } } }];
}
