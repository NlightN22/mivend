import type { RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';

import { EmployeeManagerStreamHandler } from '../../handlers/employee-manager.handler';

const ctx = {} as RequestContext;

function setup(existing: Record<string, unknown> | null): {
    handler: EmployeeManagerStreamHandler;
    save: ReturnType<typeof vi.fn>;
} {
    const save = vi.fn();
    const repo = {
        findOne: vi.fn().mockResolvedValue(existing),
        create: vi.fn((v: unknown) => v),
        save,
    };
    const handler = new EmployeeManagerStreamHandler({ getRepository: () => repo } as never);
    return { handler, save };
}

const base = { version: '2026-11-01T00:00:00Z', isActive: true, departmentId: 'dep-1' };

describe('EmployeeManagerStreamHandler', () => {
    it('stores the managers as sent and no absence reason while there are managers', async () => {
        const { handler, save } = setup(null);
        const outcome = await handler.apply(ctx, 'u-1', {
            ...base,
            managerUserIds: ['m-1', 'm-2'],
            absenceReason: 'ROOT_ROW',
            validFrom: '2026-01-05T00:00:00Z',
        });
        expect(outcome.kind).toBe('applied');
        expect(save).toHaveBeenCalledWith(
            expect.objectContaining({
                erpId: 'u-1',
                managerErpIds: ['m-1', 'm-2'],
                absenceReason: null,
                departmentErpId: 'dep-1',
                sourceVersion: base.version,
                isActive: true,
                isDeleted: false,
            }),
        );
    });

    it('keeps the absence reason when the list is empty', async () => {
        const { handler, save } = setup(null);
        await handler.apply(ctx, 'u-1', { ...base, absenceReason: 'ROOT_ROW' });
        expect(save).toHaveBeenCalledWith(
            expect.objectContaining({ managerErpIds: [], absenceReason: 'ROOT_ROW' }),
        );
    });

    it('refuses an older or equal version and leaves the stored row alone', async () => {
        const stored = { erpId: 'u-1', sourceVersion: base.version, isDeleted: false };
        const { handler, save } = setup(stored);
        const outcome = await handler.apply(ctx, 'u-1', {
            ...base,
            version: '2026-10-01T00:00:00Z',
            managerUserIds: ['m-9'],
        });
        expect(outcome.kind).toBe('noop');
        expect(save).not.toHaveBeenCalled();
    });

    it('a tombstone of the same version wins over the stored state', async () => {
        const stored = { erpId: 'u-1', sourceVersion: base.version, isDeleted: false };
        const { handler, save } = setup(stored);
        await handler.apply(ctx, 'u-1', { ...base, isDeleted: true });
        expect(save).toHaveBeenCalledWith(
            expect.objectContaining({ isDeleted: true, isActive: false }),
        );
    });
});
