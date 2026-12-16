import { afterEach, describe, expect, it, vi } from 'vitest';
import * as shared from 'shared';

import { ProductSizeService } from '../../product/product-size.service';

vi.mock('shared', async load => ({ ...(await load<typeof shared>()), ctxQuery: vi.fn() }));

describe('the product size pass', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllEnvs();
    });

    it('counts pairs against the UTC day of the pass, not the day the process started', async () => {
        vi.stubEnv('TZ', 'Etc/GMT-7');
        const service = new ProductSizeService({} as never, {} as never);
        for (const [now, day] of [
            ['2031-03-10T20:00:00Z', '2031-03-10'],
            ['2031-04-01T08:00:00Z', '2031-04-01'],
        ]) {
            vi.useFakeTimers({ now: new Date(now) });
            await service.measure({} as never);
            expect(vi.mocked(shared.ctxQuery).mock.lastCall?.[2]).toContain(`> '${day}'::date`);
        }
    });
});
