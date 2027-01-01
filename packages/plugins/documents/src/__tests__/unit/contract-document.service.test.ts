import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import type { ContractAmendmentService, ContractEditService } from '@mivend/plugin-counterparty';

import { ContractDocumentService } from '../../contract-forms/contract-document.service';
import {
    CONTRACT_FRAMEWORK_KIND,
    CONTRACT_SUPPLEMENTARY_KIND,
} from '../../contract-forms/contract-form-kinds';

const ctx = { activeUserId: 7, userHasPermissions: () => true } as unknown as RequestContext;

function build(opts: { visible: boolean; amendments?: unknown[] }): {
    service: ContractDocumentService;
    numbering: { next: ReturnType<typeof vi.fn> };
    renderer: { renderIssued: ReturnType<typeof vi.fn>; printLanguage: ReturnType<typeof vi.fn> };
} {
    const edits = {
        findVisible: vi.fn(async () => (opts.visible ? { id: 5, number: '1' } : null)),
    };
    const amendments = { listForContract: vi.fn(async () => opts.amendments ?? []) };
    const numbering = { next: vi.fn(async () => '1000000001') };
    const renderer = {
        renderIssued: vi.fn(async (..._args: unknown[]) => ({
            pdf: Buffer.from('pdf'),
            language: 'ru',
            bodySha256: 'a'.repeat(64),
            contentSha256: 'b'.repeat(64),
        })),
        printLanguage: vi.fn(async (_ctx: unknown, _kind: string, language: string) => language),
    };
    const service = new ContractDocumentService(
        {
            getRepository: () => ({
                findOne: async () => ({ contractId: 5, uuid: 'x', fileKey: 'k' }),
            }),
        } as never,
        edits as unknown as ContractEditService,
        amendments as unknown as ContractAmendmentService,
        renderer as never,
        numbering as never,
        { findByUuid: vi.fn(async () => null) } as never,
        {} as never,
        { put: vi.fn(), get: vi.fn(), delete: vi.fn() } as never,
    );
    return { service, numbering, renderer };
}

describe('ContractDocumentService.print refusals', () => {
    it('refuses an unknown form before anything is numbered', async () => {
        const { service, numbering } = build({ visible: true });
        await expect(service.print(ctx, '5', 'rebate-agreement-annex', null)).rejects.toThrow(
            /Unknown contract form/,
        );
        expect(numbering.next).not.toHaveBeenCalled();
    });

    it('treats a contract the caller does not see as missing', async () => {
        const { service, numbering } = build({ visible: false });
        await expect(service.print(ctx, '5', CONTRACT_FRAMEWORK_KIND, null)).rejects.toThrow(
            /Contract not found/,
        );
        expect(numbering.next).not.toHaveBeenCalled();
    });

    it('needs a contract change of this contract for a supplementary agreement', async () => {
        const { service } = build({ visible: true, amendments: [{ id: 9 }] });
        await expect(service.print(ctx, '5', CONTRACT_SUPPLEMENTARY_KIND, null)).rejects.toThrow(
            /needs the contract change/,
        );
        await expect(service.print(ctx, '5', CONTRACT_SUPPLEMENTARY_KIND, '10')).rejects.toThrow(
            /Contract change not found/,
        );
    });

    it('refuses a change that moved no term', async () => {
        const same = { id: 9, beforeValues: { a: 1 }, afterValues: { a: 1 } };
        const { service, numbering } = build({ visible: true, amendments: [same] });
        await expect(service.print(ctx, '5', CONTRACT_SUPPLEMENTARY_KIND, '9')).rejects.toThrow(
            /changed no term/,
        );
        expect(numbering.next).not.toHaveBeenCalled();
    });
});

describe('ContractDocumentService.readForDownload', () => {
    it('answers null for a guest, a malformed id and a hidden contract', async () => {
        const { service } = build({ visible: false });
        const guest = {
            activeUserId: null,
            userHasPermissions: () => true,
        } as unknown as RequestContext;
        expect(
            await service.readForDownload(guest, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
        ).toBeNull();
        expect(await service.readForDownload(ctx, 'not-a-uuid')).toBeNull();
        expect(
            await service.readForDownload(ctx, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
        ).toBeNull();
    });
});
