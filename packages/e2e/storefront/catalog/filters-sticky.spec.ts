import { test, expect } from '@playwright/test';

const SHOTS = process.env.SHOT_DIR;

for (const theme of ['light', 'dark']) {
    test(`desktop filter panel sticks by its bottom on scroll down and by its top on scroll up (${theme})`, async ({
        page,
    }) => {
        await page.addInitScript(t => {
            localStorage.setItem('mivend.locale', 'ru');
            localStorage.setItem('mivend.theme', t);
        }, theme);
        await page.setViewportSize({ width: 1280, height: 500 });
        await page.goto('/catalog');
        const aside = page.getByTestId('catalog-aside');
        await expect(page.locator('.mv-facet-group').first()).toBeVisible();
        const box = async (): Promise<{ top: number; bottom: number }> =>
            aside.evaluate(el => {
                const r = el.getBoundingClientRect();
                return { top: r.top, bottom: r.bottom };
            });
        expect(await aside.evaluate(el => el.clientHeight)).toBeGreaterThan(500);
        const scrollTo = (y: number): Promise<void> => page.evaluate(v => window.scrollTo(0, v), y);
        const height = await aside.evaluate(el => el.clientHeight);
        const shot = async (name: string): Promise<void> => {
            if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${theme}.png` });
        };
        await shot('top');

        // Small steps, as a wheel does: each one moves the sticky offset.
        for (let y = 100; y <= height + 200; y += 100) await scrollTo(y);
        await expect.poll(async () => Math.round((await box()).bottom)).toBeLessThanOrEqual(500);
        await expect.poll(async () => Math.round((await box()).bottom)).toBeGreaterThan(440);
        await shot('stuck-bottom');

        for (let y = height + 100; y >= 300; y -= 100) await scrollTo(y);
        await expect.poll(async () => (await box()).top).toBeGreaterThanOrEqual(0);
        await expect.poll(async () => (await box()).top).toBeLessThan(200);
        await shot('scrolled-back');
    });
}
