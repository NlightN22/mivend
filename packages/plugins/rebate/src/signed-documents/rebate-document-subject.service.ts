import { Injectable, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { SignedDocumentSubjectRegistry } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

import { REBATE_OBJECT_TYPE } from './rebate-covered-contracts';

const SUPPLEMENTARY_AGREEMENT = 'supplementary-agreement';

// The agreement owns its rule row and says where its signed documents may be attached: its own covered contracts.
@Injectable()
export class RebateDocumentSubjectService implements OnModuleInit, OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly registry: SignedDocumentSubjectRegistry,
    ) {}

    onModuleInit(): void {
        this.registry.register(REBATE_OBJECT_TYPE, {
            canAttach: (ctx, subjectUuid, contractId) => this.covers(ctx, subjectUuid, contractId),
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
