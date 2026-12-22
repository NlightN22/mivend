import { ForbiddenError } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';

import { RebatePartiesResolver } from '../../rebate-parties.resolver';
import { RebateSignedDocumentsResolver } from '../../signed-documents/rebate-signed-documents.resolver';
import { RebateAgreementDocumentResolver } from '../../documents/rebate-agreement-document.resolver';
import { RebateResolver } from '../../rebate.resolver';

// A writer of agreements reaches only the partners of the caller's own hierarchy.
vi.mock('../../rebate-identity', () => ({ assertSeesPartners: () => undefined }));

const forbidden = (): { assertPartner: unknown; assertAgreement: unknown } => ({
    assertPartner: vi.fn().mockRejectedValue(new ForbiddenError()),
    assertAgreement: vi.fn().mockRejectedValue(new ForbiddenError()),
});

describe('agreement writes outside the hierarchy', () => {
    it('are refused before anything is saved or moved', async () => {
        const agreements = {
            saveDraft: vi.fn(),
            transition: vi.fn(),
            setPublished: vi.fn(),
        };
        const approvals = { submit: vi.fn() };
        const resolver = Object.assign(Object.create(RebateResolver.prototype), {
            agreements,
            approvals,
            reads: { agreement: vi.fn() },
            visibility: forbidden(),
        }) as RebateResolver;
        const ctx = {} as never;
        const uuid = { uuid: 'a' };

        await expect(
            resolver.saveRebateAgreementDraft(ctx, { input: { partnerUuid: 'x' } as never }),
        ).rejects.toThrow(ForbiddenError);
        await expect(resolver.submitRebateAgreement(ctx, uuid)).rejects.toThrow(ForbiddenError);
        await expect(resolver.suspendRebateAgreement(ctx, uuid)).rejects.toThrow(ForbiddenError);
        await expect(resolver.endRebateAgreement(ctx, uuid)).rejects.toThrow(ForbiddenError);
        await expect(
            resolver.publishRebateAgreement(ctx, { uuid: 'a', published: true }),
        ).rejects.toThrow(ForbiddenError);
        expect(agreements.saveDraft).not.toHaveBeenCalled();
        expect(agreements.transition).not.toHaveBeenCalled();
        expect(agreements.setPublished).not.toHaveBeenCalled();
        expect(approvals.submit).not.toHaveBeenCalled();
    });

    it('cannot print or list the documents of a hidden agreement', async () => {
        const documents = {
            list: vi.fn(),
            printSupplement: vi.fn(),
            printAnnex: vi.fn(),
            printAccrualReport: vi.fn(),
        };
        const resolver = Object.assign(Object.create(RebateAgreementDocumentResolver.prototype), {
            documents,
            visibility: forbidden(),
        }) as RebateAgreementDocumentResolver;
        const ctx = {} as never;

        await expect(resolver.rebateAgreementDocuments(ctx, { uuid: 'a' })).rejects.toThrow(
            ForbiddenError,
        );
        await expect(resolver.printRebateAgreementSupplement(ctx, { uuid: 'a' })).rejects.toThrow(
            ForbiddenError,
        );
        await expect(resolver.printRebateAgreementAnnex(ctx, { uuid: 'a' })).rejects.toThrow(
            ForbiddenError,
        );
        await expect(
            resolver.printRebateAccrualReport(ctx, { uuid: 'a', month: '2026-12' }),
        ).rejects.toThrow(ForbiddenError);
        for (const fn of Object.values(documents)) expect(fn).not.toHaveBeenCalled();
    });

    it('cannot change the recipient or the covered contracts of a hidden agreement', async () => {
        const recipients = { setForAgreement: vi.fn() };
        const covered = { set: vi.fn() };
        const ctx = {} as never;
        const parties = Object.assign(Object.create(RebatePartiesResolver.prototype), {
            recipients,
            visibility: forbidden(),
        }) as RebatePartiesResolver;
        const signed = Object.assign(Object.create(RebateSignedDocumentsResolver.prototype), {
            covered,
            visibility: forbidden(),
        }) as RebateSignedDocumentsResolver;

        await expect(
            parties.setRebateAgreementRecipient(ctx, { uuid: 'a', counterpartyId: 1 }),
        ).rejects.toThrow(ForbiddenError);
        await expect(
            signed.setRebateAgreementCoveredContracts(ctx, { uuid: 'a', contractIds: [1] }),
        ).rejects.toThrow(ForbiddenError);
        expect(recipients.setForAgreement).not.toHaveBeenCalled();
        expect(covered.set).not.toHaveBeenCalled();
    });
});
