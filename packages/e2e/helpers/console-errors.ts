import type { Page } from '@playwright/test';

// Collects from the call on; read it after the last assertion of the page.
export function collectConsoleErrors(page: Page): string[] {
    const errors: string[] = [];
    page.on('console', message => {
        if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', error => errors.push(error.message));
    return errors;
}
