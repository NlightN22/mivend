import type { NumberingService } from '@mivend/plugin-numbering';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ForbiddenError, UserInputError } from '@vendure/core';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

import type { CreditTermRequestPort } from '../../credit-term-request.port';
import { CreditTermService } from '../../credit-term.service';
import type { AccessScopeService } from '@mivend/plugin-access-control';
import { CounterpartyService } from '../../counterparty.service';

function mockCtx(permissions: string[]): RequestContext {
    return {
        userHasPermissions: (p: string[]) => p.some(x => permissions.includes(x)),
    } as unknown as RequestContext;
}

const validInput = {
    counterpartyErpId: 'cnt-001',
    requestedExtraDays: 10,
    justification: 'client requested extended terms for a large order',
};

describe('CreditTermService', () => {
    let counterpartyRepo: {
        findOneOrFail: ReturnType<typeof vi.fn>;
        save: ReturnType<typeof vi.fn>;
    };
    let counterpartyService: {
        findByErpId: ReturnType<typeof vi.fn>;
        findOneVisible: ReturnType<typeof vi.fn>;
    };
    let port: { enqueue: ReturnType<typeof vi.fn> };
    let actorErpId: string | null;
    let service: CreditTermService;

    beforeEach(() => {
        actorErpId = 'staff-1';
        counterpartyRepo = {
            findOneOrFail: vi.fn(async () => ({ id: '1', erpId: 'cnt-001' })),
            save: vi.fn(async (row: Record<string, unknown>) => ({ ...row, id: 7 })),
        };
        const connection = { getRepository: () => counterpartyRepo };
        const found = { id: '1', erpId: 'cnt-001', paymentDelayDays: 14 };
        counterpartyService = {
            findByErpId: vi.fn(async () => found),
            findOneVisible: vi.fn(async () => found),
        };
        port = { enqueue: vi.fn(async () => undefined) };
        service = new CreditTermService(
            connection as unknown as TransactionalConnection,
            counterpartyService as unknown as CounterpartyService,
            { getActorErpId: async () => actorErpId } as unknown as AccessScopeService,
            port as unknown as CreditTermRequestPort,
            { next: async () => '0000007' } as unknown as NumberingService,
        );
    });

    describe('requestExtension', () => {
        const ctx = mockCtx(['RequestCreditTermApproval']);

        it('files a submitted request with the current term and sends it for approval', async () => {
            const result = await service.requestExtension(ctx, validInput);

            expect(counterpartyRepo.save).toHaveBeenCalledWith(
                expect.objectContaining({
                    number: '0000007',
                    version: 1,
                    status: 'submitted',
                    counterpartyErpId: 'cnt-001',
                    initiatorErpId: 'staff-1',
                    payload: expect.objectContaining({
                        requestedExtraDays: 10,
                        currentTermDays: 14,
                        requestedAmount: null,
                    }),
                }),
            );
            expect(port.enqueue).toHaveBeenCalledWith(ctx, 7);
            expect(result.status).toBe('submitted');
            expect(result.number).toBe('0000007');
        });

        it('refuses a filing without an ERP id of the staff member and files nothing', async () => {
            actorErpId = null;
            await expect(service.requestExtension(ctx, validInput)).rejects.toThrow(UserInputError);
            expect(counterpartyRepo.save).not.toHaveBeenCalled();
            expect(port.enqueue).not.toHaveBeenCalled();
        });

        it('rejects a caller without RequestCreditTermApproval', async () => {
            await expect(service.requestExtension(mockCtx([]), validInput)).rejects.toThrow(
                ForbiddenError,
            );
            expect(port.enqueue).not.toHaveBeenCalled();
        });

        it('rejects an empty justification', async () => {
            await expect(
                service.requestExtension(ctx, { ...validInput, justification: '  ' }),
            ).rejects.toThrow(UserInputError);
        });

        it('rejects a non-positive requestedExtraDays', async () => {
            await expect(
                service.requestExtension(ctx, { ...validInput, requestedExtraDays: 0 }),
            ).rejects.toThrow(UserInputError);
        });

        it('rejects when the counterparty does not exist', async () => {
            counterpartyService.findByErpId.mockResolvedValue(null);
            await expect(service.requestExtension(ctx, validInput)).rejects.toThrow(UserInputError);
        });

        it('answers a counterparty outside the scope like a missing one, filing nothing (#263)', async () => {
            counterpartyService.findOneVisible.mockResolvedValue(null);
            await expect(service.requestExtension(ctx, validInput)).rejects.toThrow(
                'Counterparty not found',
            );
            expect(counterpartyRepo.save).not.toHaveBeenCalled();
        });
    });
});
