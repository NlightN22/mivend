import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { ChecksService, MANAGER_STAGES, MANAGER_SUBJECT_TYPE } from '@mivend/plugin-checks';
import type { ManagerActionSubject } from '@mivend/plugin-checks';
import { SignedDocumentService } from '@mivend/plugin-counterparty';
import type { SignedDocumentParams, TargetDocuments } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

import { RebateAgreementError } from '../rebate-agreement.service';
import {
    type CoveredContract,
    REBATE_OBJECT_TYPE,
    coveredContracts,
    defaultContracts,
    saveDefaultsIfEmpty,
} from './rebate-covered-contracts';

export interface RebateSignedDocumentsView {
    defaulted: boolean;
    documents: TargetDocuments[];
    // True when the policy of the control refuses the activation for the missing documents.
    blocking: boolean;
}

interface Actor {
    roleCodes: string[];
    branchId: string | null;
}

const NO_ACTOR: Actor = { roleCodes: [], branchId: null };

@Injectable()
export class RebateSignedDocumentsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly documents: SignedDocumentService,
        private readonly checks: ChecksService,
        private readonly accessScope: AccessScopeService,
    ) {}

    async covered(
        ctx: RequestContext,
        agreementUuid: string,
    ): Promise<Array<CoveredContract & { isDefault: boolean }>> {
        const saved = await coveredContracts(this.connection, ctx, agreementUuid);
        if (saved.length > 0) return saved.map(c => ({ ...c, isDefault: false }));
        const partnerUuid = await this.partnerOf(ctx, agreementUuid);
        const defaults = await defaultContracts(this.connection, ctx, partnerUuid);
        return defaults.map(c => ({ ...c, isDefault: true }));
    }

    // A draft without a saved list is shown with the contracts it would cover on filing.
    async view(
        ctx: RequestContext,
        agreementUuid: string,
    ): Promise<RebateSignedDocumentsView | null> {
        const partnerUuid = await this.findPartner(ctx, agreementUuid);
        if (!partnerUuid) return null;
        const saved = await coveredContracts(this.connection, ctx, agreementUuid);
        const defaulted = saved.length === 0;
        const covered = defaulted
            ? await defaultContracts(this.connection, ctx, partnerUuid)
            : saved;
        const documents = await this.documents.documentsFor(ctx, {
            objectType: REBATE_OBJECT_TYPE,
            subjectUuid: agreementUuid,
            contractIds: covered.map(c => c.contractId),
        });
        const actor = await this.accessScope.getActorIdentity(ctx);
        return { defaulted, documents, blocking: await this.blocks(ctx, documents, actor) };
    }

    // Filing: the default list is saved first so the filed version names its contracts. Call under the agreement lock.
    async assertCanFile(
        ctx: RequestContext,
        agreementUuid: string,
        partnerUuid: string,
    ): Promise<void> {
        await saveDefaultsIfEmpty(this.connection, ctx, agreementUuid, partnerUuid);
        const covered = await coveredContracts(this.connection, ctx, agreementUuid);
        if (covered.length === 0) throw new RebateAgreementError('COVERED_CONTRACTS_REQUIRED');
        const actor = await this.accessScope.getActorIdentity(ctx);
        const documents = await this.documentsOf(
            ctx,
            agreementUuid,
            covered.map(c => c.contractId),
        );
        if (await this.blocks(ctx, documents, actor)) {
            throw new RebateAgreementError('SIGNED_DOCUMENT_REQUIRED', missingIds(documents));
        }
    }

    // Activation after the approval: a document removed since filing sends the agreement back to the draft.
    async blocksActivation(ctx: RequestContext, agreementUuid: string): Promise<boolean> {
        const covered = await coveredContracts(this.connection, ctx, agreementUuid);
        const documents = await this.documentsOf(
            ctx,
            agreementUuid,
            covered.map(c => c.contractId),
        );
        return this.blocks(ctx, documents, NO_ACTOR);
    }

    private documentsOf(
        ctx: RequestContext,
        agreementUuid: string,
        contractIds: number[],
    ): Promise<TargetDocuments[]> {
        return this.documents.documentsFor(ctx, {
            objectType: REBATE_OBJECT_TYPE,
            subjectUuid: agreementUuid,
            contractIds,
        });
    }

    private async blocks(
        ctx: RequestContext,
        documents: TargetDocuments[],
        actor: Actor,
    ): Promise<boolean> {
        if (documents.every(d => d.missing.length === 0)) return false;
        const subject: ManagerActionSubject<SignedDocumentParams> = {
            ...actor,
            params: { objectType: REBATE_OBJECT_TYPE, documents },
        };
        const { strongestConsequence } = await this.checks.evaluate(
            ctx,
            MANAGER_SUBJECT_TYPE,
            subject,
            MANAGER_STAGES.activateRebateAgreement,
        );
        return strongestConsequence === 'block';
    }

    private async partnerOf(ctx: RequestContext, agreementUuid: string): Promise<string> {
        const partnerUuid = await this.findPartner(ctx, agreementUuid);
        if (!partnerUuid) throw new RebateAgreementError('NOT_FOUND');
        return partnerUuid;
    }

    private async findPartner(ctx: RequestContext, agreementUuid: string): Promise<string | null> {
        const [row] = await ctxQuery<Array<{ partnerUuid: string }>>(
            this.connection,
            ctx,
            `SELECT "partnerUuid" FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
            [agreementUuid],
        );
        return row?.partnerUuid ?? null;
    }
}

function missingIds(documents: TargetDocuments[]): string[] {
    return documents.filter(d => d.missing.length > 0).map(d => String(d.contractId));
}
