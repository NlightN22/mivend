import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { CreditWarningService } from '../../credit-warning';

const ctx = {} as RequestContext;
const service = (stored: number | null) => {
    const settings = {
        getSettings: async () => ({ customFields: { creditWarningPercent: stored } }),
        updateSettings: vi.fn(),
    };
    return { settings, subject: new CreditWarningService(settings as never) };
};

describe('CreditWarningService', () => {
    it('defaults to 80 and returns the stored threshold', async () => {
        expect(await service(null).subject.percent(ctx)).toBe(80);
        expect(await service(65).subject.percent(ctx)).toBe(65);
    });

    it.each([0, 101, 80.5, NaN])('refuses %s', async value => {
        const { settings, subject } = service(80);
        await expect(subject.setPercent(ctx, value)).rejects.toThrow();
        expect(settings.updateSettings).not.toHaveBeenCalled();
    });
});
