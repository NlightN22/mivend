import { Injectable, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { ChecksService, MANAGER_STAGES, MANAGER_SUBJECT_TYPE } from '@mivend/plugin-checks';
import type { ManagerActionSubject } from '@mivend/plugin-checks';
import { SignedDocumentService, SignedDocumentSubjectRegistry } from '@mivend/plugin-counterparty';
import type { SignedDocumentParams, TargetDocuments } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

export const SPECIAL_TERMS_OBJECT_TYPE = 'special-terms';
export const SIGNED_COMMITMENT_KIND = 'signed-commitment';

const REFUSAL =
    'The commitment is signed by the customer: attach the signed paper to the draft before sending it';

// The draft owns its rule row and says where its signed paper may go: the contract of its linked commitment.
@Injectable()
export class SpecialTermsSignedPaperService implements OnModuleInit, OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly registry: SignedDocumentSubjectRegistry,
        private readonly documents: SignedDocumentService,
        private readonly checks: ChecksService,
    ) {}

    onModuleInit(): void {
        this.registry.register(SPECIAL_TERMS_OBJECT_TYPE, {
            canAttach: async (ctx, subjectUuid, contractId) =>
                (await this.contractOfDraft(ctx, subjectUuid)) === contractId,
        });
    }

    async onApplicationBootstrap(): Promise<void> {
        await ctxQuery(
            this.connection,
            RequestContext.empty(),
            `INSERT INTO required_signed_document (uuid, "objectType", "fileKind") VALUES (gen_random_uuid(), $1, $2)
             ON CONFLICT ("objectType", "fileKind") DO NOTHING`,
            [SPECIAL_TERMS_OBJECT_TYPE, SIGNED_COMMITMENT_KIND],
        );
    }

    // The attached and missing papers of the draft on the contract of its commitment; null without a linked commitment.
    async view(ctx: RequestContext, requestUuid: string): Promise<TargetDocuments | null> {
        const contractId = await this.contractOfRequest(ctx, requestUuid);
        if (!contractId) return null;
        const [documents] = await this.documents.documentsFor(ctx, {
            objectType: SPECIAL_TERMS_OBJECT_TYPE,
            subjectUuid: requestUuid,
            contractIds: [contractId],
        });
        return documents ?? null;
    }

    // Filing of a customer-signed commitment: the control decides whether a missing paper refuses it.
    async assertCanFile(
        ctx: RequestContext,
        requestUuid: string,
        actor: { roleCodes: string[]; branchId: string | null },
    ): Promise<void> {
        const documents = await this.view(ctx, requestUuid);
        if (!documents) throw new UserInputError(REFUSAL);
        if (documents.missing.length === 0) return;
        const subject: ManagerActionSubject<SignedDocumentParams> = {
            ...actor,
            params: { objectType: SPECIAL_TERMS_OBJECT_TYPE, documents: [documents] },
        };
        const { strongestConsequence } = await this.checks.evaluate(
            ctx,
            MANAGER_SUBJECT_TYPE,
            subject,
            MANAGER_STAGES.fileSignedCommitment,
        );
        if (strongestConsequence === 'block') throw new UserInputError(REFUSAL);
    }

    private async contractOfDraft(ctx: RequestContext, uuid: string): Promise<number | null> {
        return this.contractOf(ctx, uuid, `r.status = 'draft'`);
    }

    private contractOfRequest(ctx: RequestContext, uuid: string): Promise<number | null> {
        return this.contractOf(ctx, uuid, 'true');
    }

    private async contractOf(
        ctx: RequestContext,
        uuid: string,
        condition: string,
    ): Promise<number | null> {
        const [row] = await ctxQuery<Array<{ contractId: number }>>(
            this.connection,
            ctx,
            `SELECT c."contractId" FROM discount_grant_request r
               JOIN contract_commitment c ON c.id = r."contractCommitmentId"
              WHERE r.uuid = $1 AND ${condition} LIMIT 1`,
            [uuid],
        );
        return row?.contractId ?? null;
    }
}
