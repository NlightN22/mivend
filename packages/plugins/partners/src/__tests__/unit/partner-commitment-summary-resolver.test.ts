import { ForbiddenError, UserInputError, type RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';

import { PartnerCommitmentSummaryResolver } from '../../partner-commitment-summary.resolver';

const ctxWith = (granted: boolean): RequestContext =>
    ({ userHasPermissions: () => granted }) as unknown as RequestContext;

describe('partnerCommitmentSummaries permission and ids', () => {
    it('refuses a caller without the counterparty right before reading', () => {
        const summarize = vi.fn();
        const resolver = new PartnerCommitmentSummaryResolver({ summarize } as never);
        expect(() =>
            resolver.partnerCommitmentSummaries(ctxWith(false), { partnerIds: ['1'] }),
        ).toThrow(ForbiddenError);
        expect(summarize).not.toHaveBeenCalled();
    });

    it('passes validated numeric ids and refuses a malformed one', async () => {
        const summarize = vi.fn().mockResolvedValue([]);
        const resolver = new PartnerCommitmentSummaryResolver({ summarize } as never);
        await resolver.partnerCommitmentSummaries(ctxWith(true), { partnerIds: ['3', '7'] });
        expect(summarize).toHaveBeenCalledWith(expect.anything(), [3, 7]);
        expect(() =>
            resolver.partnerCommitmentSummaries(ctxWith(true), { partnerIds: ['x'] }),
        ).toThrow(UserInputError);
    });
});
