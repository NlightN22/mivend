import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ vars: [] as unknown[] }));
vi.mock('../../api/client', () => ({
    adminApi: vi.fn(async (_doc: unknown, vars: unknown) => {
        calls.vars.push(vars);
        return {
            createTerritoryTransferRequest: { id: '7' },
            submitTerritoryTransferRequest: { status: 'submitted' },
            territoryTransferPreview: { requiresApproval: true, receivingHeadAdministratorId: '2' },
        };
    }),
}));

import {
    canCancelTransfer,
    requestTerritoryTransfer,
    transferStatusVariant,
} from '../../api/territoryTransfers';
import { useTerritoryTransferDialog } from '../../composables/useTerritoryTransferDialog';

beforeEach(() => {
    calls.vars.length = 0;
});

describe('transfer status helpers', () => {
    it('lets the author withdraw only a request that is not decided', () => {
        expect(canCancelTransfer('draft')).toBe(true);
        expect(canCancelTransfer('submitted')).toBe(true);
        for (const status of ['approved', 'rejected', 'returned', 'cancelled', 'failed']) {
            expect(canCancelTransfer(status)).toBe(false);
        }
    });

    it('falls back to neutral for a status it does not know', () => {
        expect(transferStatusVariant('approved')).toBe('success');
        expect(transferStatusVariant('something-new')).toBe('neutral');
    });
});

describe('requestTerritoryTransfer', () => {
    it('creates the request and then submits it by its id', async () => {
        const status = await requestTerritoryTransfer({
            fromTerritoryId: '1',
            toTerritoryId: '2',
            counterpartyIds: ['10'],
            reason: 'Rebalance',
            effectiveDate: '2026-12-10',
        });
        expect(status).toBe('submitted');
        expect(calls.vars[1]).toEqual({ id: '7' });
    });
});

describe('transfer dialog state', () => {
    it('can be submitted only with a target, a valid date and a reason', () => {
        const form = useTerritoryTransferDialog({ id: '1', channelId: '3' }, ['10']);
        expect(form.canSubmit.value).toBe(false);
        form.targetId.value = '2';
        form.effectiveDate.value = '2026-12-10';
        expect(form.canSubmit.value).toBe(false);
        form.reason.value = ' Rebalance ';
        expect(form.canSubmit.value).toBe(true);
        form.effectiveDate.value = '10.12.2026';
        expect(form.canSubmit.value).toBe(false);
    });

    it('does not submit without counterparties', () => {
        const form = useTerritoryTransferDialog({ id: '1', channelId: '3' }, []);
        form.targetId.value = '2';
        form.effectiveDate.value = '2026-12-10';
        form.reason.value = 'x';
        expect(form.canSubmit.value).toBe(false);
    });
});
