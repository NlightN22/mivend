import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RequestContext, TransactionalConnection } from '@vendure/core';

import { TradingPointChange } from '../../entities/trading-point-change.entity';
import { TradingPointDecisionService } from '../../trading-point-decision.service';

const payload = {
    name: 'Renamed',
    address: 'Main street 12, office 3',
    latitude: 7,
    longitude: 8,
    workingHours: '9-18',
    contactName: 'Ivan',
    contactPhone: '+79991234566',
};
const repo = { findOne: vi.fn(), save: vi.fn(), query: vi.fn(async () => [{ v: 3 }]) };
const ctx = {} as RequestContext;
const connection = {
    getRepository: () => repo,
    withTransaction: (c: RequestContext, work: (tx: RequestContext) => unknown) => work(c),
};
const applyApprovedChange = vi.fn();

describe('TradingPointDecisionService', () => {
    let service: TradingPointDecisionService;
    let change: TradingPointChange;

    beforeEach(() => {
        vi.clearAllMocks();
        change = {
            id: '5',
            tradingPointId: 'tp1',
            payload: JSON.stringify(payload),
            status: 'pending',
        } as TradingPointChange;
        repo.findOne.mockResolvedValue(change);
        service = new TradingPointDecisionService(
            connection as unknown as TransactionalConnection,
            { applyApprovedChange } as never,
        );
    });

    it('approval applies the proposal and numbers the accepted version', async () => {
        await expect(service.decide(ctx, { changeId: 5, approved: true })).resolves.toBe(true);

        expect(applyApprovedChange).toHaveBeenCalledWith(
            ctx,
            'tp1',
            expect.objectContaining({
                name: 'Renamed',
                contacts: [{ name: 'Ivan', phone: '+79991234566', isPrimary: true }],
            }),
        );
        expect(change).toMatchObject({ status: 'accepted', version: 3 });
    });

    it('leaves the contacts alone when the proposal carried none', async () => {
        change.payload = JSON.stringify({ ...payload, contactName: undefined });

        await service.decide(ctx, { changeId: 5, approved: true });

        expect(applyApprovedChange.mock.calls[0][2].contacts).toBeUndefined();
    });

    it('rejection keeps the record and stores a bounded comment', async () => {
        await service.decide(ctx, { changeId: 5, approved: false, comment: 'x'.repeat(600) });

        expect(applyApprovedChange).not.toHaveBeenCalled();
        expect(change.status).toBe('rejected');
        expect(change.comment).toHaveLength(500);
    });

    it('ignores a result for a change that is no longer pending', async () => {
        change.status = 'rejected';

        await expect(service.decide(ctx, { changeId: 5, approved: true })).resolves.toBe(false);
        expect(repo.save).not.toHaveBeenCalled();
    });
});
