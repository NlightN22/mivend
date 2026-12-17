import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import {
    evaluateRequiredDocuments,
    type AttachedDocument,
    type RequiredDocumentRule,
    type TargetDocuments,
} from './required-documents';

const MAX_CONTRACTS = 500;

@Injectable()
export class SignedDocumentService {
    constructor(private readonly connection: TransactionalConnection) {}

    rulesFor(ctx: RequestContext, objectType: string): Promise<RequiredDocumentRule[]> {
        return ctxQueryBounded<RequiredDocumentRule>(
            this.connection,
            ctx,
            `SELECT "fileKind" FROM required_signed_document WHERE "objectType" = $1 ORDER BY "fileKind"`,
            [objectType],
            100,
        );
    }

    // Object types that require this file kind; an attachment of such a kind must name one of them.
    async objectTypesFor(ctx: RequestContext, fileKind: string): Promise<string[]> {
        const rows = await ctxQueryBounded<{ objectType: string }>(
            this.connection,
            ctx,
            `SELECT "objectType" FROM required_signed_document WHERE "fileKind" = $1 ORDER BY "objectType"`,
            [fileKind],
            100,
        );
        return rows.map(r => r.objectType);
    }

    // Required, attached and missing documents of one object on each contract it covers (contracts in the given order).
    async documentsFor(
        ctx: RequestContext,
        input: { objectType: string; subjectUuid: string; contractIds: number[] },
    ): Promise<TargetDocuments[]> {
        if (input.contractIds.length === 0) return [];
        const rules = await this.rulesFor(ctx, input.objectType);
        const contracts = await ctxQueryBounded<{
            id: number;
            number: string;
            name: string | null;
        }>(
            this.connection,
            ctx,
            `SELECT id, number, name FROM contract WHERE id = ANY($1::int[]) ORDER BY id`,
            [input.contractIds],
            MAX_CONTRACTS,
        );
        const byId = new Map(contracts.map(c => [c.id, c]));
        const attachments = await ctxQueryBounded<AttachedDocument>(
            this.connection,
            ctx,
            `SELECT "contractId", kind, uuid::text AS "fileUuid", "fileName" FROM contract_file
              WHERE "contractId" = ANY($1::int[]) AND "subjectType" = $2 AND "subjectUuid" = $3 ORDER BY id`,
            [input.contractIds, input.objectType, input.subjectUuid],
            MAX_CONTRACTS * 10,
        );
        const targets = input.contractIds.map(id => ({
            contractId: id,
            contractNumber: byId.get(id)?.number ?? '',
            contractName: byId.get(id)?.name ?? null,
        }));
        return evaluateRequiredDocuments({ rules, targets, attachments });
    }
}
