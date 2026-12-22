import { Injectable, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { ForbiddenError, RequestContext, TransactionalConnection } from '@vendure/core';
import { SignedDocumentSubjectRegistry } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

import { RebateVisibilityService } from '../rebate-visibility.service';
import { REBATE_OBJECT_TYPE } from './rebate-covered-contracts';

const SUPPLEMENTARY_AGREEMENT = 'supplementary-agreement';

// The agreement owns its rule row and says where its signed documents may be attached: its own covered contracts.
@Injectable()
export class RebateDocumentSubjectService implements OnModuleInit, OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly registry: SignedDocumentSubjectRegistry,
        private readonly visibility: RebateVisibilityService,
    ) {}

    onModuleInit(): void {
        this.registry.register(REBATE_OBJECT_TYPE, {
            canAttach: (ctx, subjectUuid, contractId) => this.covers(ctx, subjectUuid, contractId),
            canAccessContract: (ctx, subjectUuid, contractId) =>
                this.coversAndSees(ctx, subjectUuid, contractId),
        });
    }

    async onApplicationBootstrap(): Promise<void> {
        await ctxQuery(
            this.connection,
            RequestContext.empty(),
            `INSERT INTO required_signed_document (uuid, "objectType", "fileKind") VALUES (gen_random_uuid(), $1, $2)
             ON CONFLICT ("objectType", "fileKind") DO NOTHING`,
            [REBATE_OBJECT_TYPE, SUPPLEMENTARY_AGREEMENT],
        );
    }

    private async coversAndSees(
        ctx: RequestContext,
        agreementUuid: string,
        contractId: number,
    ): Promise<boolean> {
        if (!(await this.covers(ctx, agreementUuid, contractId))) return false;
        try {
            await this.visibility.assertAgreement(ctx, agreementUuid);
            return true;
        } catch (error) {
            if (error instanceof ForbiddenError) return false;
            throw error;
        }
    }

    private async covers(
        ctx: RequestContext,
        agreementUuid: string,
        contractId: number,
    ): Promise<boolean> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM rebate_agreement_contract WHERE "agreementUuid" = $1 AND "contractId" = $2 LIMIT 1`,
            [agreementUuid, contractId],
        );
        return rows.length > 0;
    }
}
