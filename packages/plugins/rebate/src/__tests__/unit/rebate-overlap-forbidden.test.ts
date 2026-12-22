import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { RebateOverlapService } from '../../overlap/rebate-overlap.service';

describe('RebateOverlapService.request', () => {
    it('refuses every filing: an overlap is forbidden and no approval lifts it', async () => {
        const service = new RebateOverlapService(
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
        );
        await expect(
            service.request({} as RequestContext, { partnerUuid: 'partner-1' } as never, 1),
        ).rejects.toThrow('OVERLAP_FORBIDDEN');
    });
});
