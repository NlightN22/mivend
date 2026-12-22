import { describe, expect, it, vi } from 'vitest';

import { PartnerRefusalError } from '../../partner-errors';
import { PartnerWriteService } from '../../partner-write.service';

function service(): { svc: PartnerWriteService; create: ReturnType<typeof vi.fn> } {
    const create = vi.fn().mockResolvedValue({ id: 1 });
    const svc = Object.assign(Object.create(PartnerWriteService.prototype), {
        create,
        scopes: { currentAdministratorId: vi.fn().mockResolvedValue('77') },
    }) as PartnerWriteService;
    return { svc, create };
}
const caller = (canEdit: boolean): never => ({ userHasPermissions: () => canEdit }) as never;

describe('manual partner creation by the right held', () => {
    it('makes a holder of the narrow create right the responsible manager, whatever was sent', async () => {
        const { svc, create } = service();
        await svc.createManual(caller(false), {
            counterpartyId: '5',
            responsibleAdministratorId: '9',
        });
        await svc.createManual(caller(false), { counterpartyId: '5' });
        for (const call of create.mock.calls) expect(call[1].responsibleAdministratorId).toBe('77');
    });

    it('keeps the choice and the mandatory responsible manager for an editor of partners', async () => {
        const { svc, create } = service();
        await svc.createManual(caller(true), {
            counterpartyId: '5',
            responsibleAdministratorId: '9',
        });
        expect(create.mock.calls[0][1].responsibleAdministratorId).toBe('9');
        await expect(svc.createManual(caller(true), { counterpartyId: '5' })).rejects.toThrow(
            PartnerRefusalError,
        );
        expect(create).toHaveBeenCalledTimes(1);
    });
});
