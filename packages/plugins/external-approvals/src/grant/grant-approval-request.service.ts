import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { TransactionalConnection } from '@vendure/core';
import { GrantRequestPort } from '@mivend/plugin-price-entry';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { quantityFacts } from './grant-quantity-facts';
import type { QuantityPayload } from './grant-quantity-facts';
import { ExternalGrantApprovalRequest } from '../entities/external-grant-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildGrantFloorBody, floorDocumentKey } from './grant-floor-request-body';
import type { RebateRefFact } from '../floor-breakdown';
import type { GrantFloorLineFacts } from './grant-floor-request-body';
import type { GrantBenefitFacts } from './grant-benefit-note';
import { GrantFactsService } from './grant-facts.service';
import { buildGrantRequestBody } from './grant-request-body';
import { contractUrlFor } from '../request-links';

interface FactsRow {
    uuid: string;
    version: number;
    number: string;
    status: string;
    contractCommitmentId: number | null;
    ruleErpId: string;
    initiatorErpId: string;
    payload: {
        percent: number;
        approvalPercent?: number;
        validFrom: string;
        facetCode?: string | null;
        benefitType?: string;
        priceTypeCode: string;
        fixedPrice?: number | null;
        currencyCode?: string | null;
        productIds?: string[] | null;
        facetValueCode?: string | null;
        validTo: string;
        justification: string;
        commitmentMissAction?: string | null;
        commitmentLevel?: string | null;
        ladder?: GrantBenefitFacts['ladder'];
        gift?: QuantityPayload['gift'];
        bundle?: QuantityPayload['bundle'];
        counterpartyIds: string[] | null;
        supersedesDiscountRuleId: string | null;
        floorLines?: FloorLine[];
    };
}

interface FloorLine {
    variantId: string;
    referencePrice: number;
    unitPrice: number;
    floorPrice: number | null;
    purchasePrice: number | null;
    rebateReserve?: number;
    rebateRefs?: RebateRefFact[];
    reason: 'below-floor' | 'no-floor';
}

// Writes the outbox row inside the filing transaction; the sender task does the HTTP call later.
@Injectable()
export class GrantApprovalRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: GrantRequestPort,
        private readonly grantFacts: GrantFactsService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register({ enqueue: (ctx, id) => this.enqueue(ctx, id) });
    }

    // One row per grant request version: a repeat of the same filing is a no-op.
    async enqueue(ctx: RequestContext, grantRequestId: number): Promise<void> {
        const [row] = await ctxQuery<FactsRow[]>(
            this.connection,
            ctx,
            `SELECT uuid, version, number, status, "contractCommitmentId", "ruleErpId", "initiatorErpId", payload
               FROM discount_grant_request WHERE id = $1`,
            [grantRequestId],
        );
        if (!row || row.status !== 'submitted') {
            throw new UserInputError('The discount grant request is not submitted');
        }
        const ids = row.payload.counterpartyIds ?? [];
        const counterparties = await ctxQuery<Array<{ id: number; erpId: string; name: string }>>(
            this.connection,
            ctx,
            `SELECT id, "erpId", COALESCE(NULLIF("shortName", ''), "legalName") AS name
               FROM counterparty WHERE id = ANY($1::int[]) ORDER BY id`,
            [ids.map(Number)],
        );
        if (counterparties.length !== ids.length) {
            throw new UserInputError('The counterparties of the discount grant are not all known');
        }
        const documentPath = await this.documentPathOf(ctx, grantRequestId);
        const body = buildGrantRequestBody(
            {
                documentPath,
                grantRequestUuid: row.uuid,
                version: row.version,
                number: row.number,
                ruleErpId: row.ruleErpId,
                percent: row.payload.approvalPercent ?? row.payload.percent,
                benefit: await this.benefitOf(ctx, row.payload),
                validTo: new Date(row.payload.validTo).toISOString().slice(0, 10),
                counterparties,
                justification: row.payload.justification,
                commitmentMissAction: row.payload.commitmentMissAction,
                supersedesDiscountRuleId: row.payload.supersedesDiscountRuleId,
                initiatorErpId: row.initiatorErpId,
                signedCommitmentUrl: await this.signedCommitmentUrl(ctx, row),
                approverFacts: {
                    ...(await this.grantFacts.load(ctx, {
                        counterpartyIds: ids,
                        percent: row.payload.approvalPercent ?? row.payload.percent,
                        validFrom: new Date(row.payload.validFrom),
                        validTo: new Date(row.payload.validTo),
                        facetCode: row.payload.facetCode ?? null,
                        facetValueCode: row.payload.facetValueCode ?? null,
                    })),
                    commitmentLevel: row.payload.commitmentLevel ?? null,
                },
            },
            {
                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                managerPublicUrl: this.options.managerPublicUrl,
            },
        );
        await this.connection
            .getRepository(ctx, ExternalGrantApprovalRequest)
            .createQueryBuilder()
            .insert()
            .values({
                uuid: randomUUID(),
                grantRequestId,
                documentUuid: row.uuid,
                documentVersion: row.version,
                requestBody: body as never,
                idempotencyKey: randomUUID(),
                status: 'queued',
                nextRetryAt: new Date(),
            })
            .orIgnore()
            .execute();
        const floorLines = row.payload.floorLines ?? [];
        if (floorLines.length > 0) {
            await this.enqueueFloor(
                ctx,
                grantRequestId,
                row,
                counterparties,
                floorLines,
                documentPath,
            );
        }
    }

    // The contract page of the commitment, which holds its signed paper; sent only for the customer-signed level.
    private async signedCommitmentUrl(
        ctx: RequestContext,
        row: FactsRow,
    ): Promise<string | undefined> {
        if (row.payload.commitmentLevel !== 'customer-signed' || !row.contractCommitmentId) {
            return undefined;
        }
        const [contract] = await ctxQuery<Array<{ contractId: number }>>(
            this.connection,
            ctx,
            `SELECT "contractId" FROM contract_commitment WHERE id = $1`,
            [row.contractCommitmentId],
        );
        return contract && contractUrlFor(this.options.managerPublicUrl, contract.contractId);
    }

    // One price.below-floor approval for the whole document, filed in the same transaction as the grant's own request.
    private async enqueueFloor(
        ctx: RequestContext,
        grantRequestId: number,
        row: FactsRow,
        counterparties: Array<{ id: number; erpId: string; name: string }>,
        floorLines: FloorLine[],
        documentPath: string | undefined,
    ): Promise<void> {
        const products = await this.productsOf(ctx, floorLines);
        const lines: GrantFloorLineFacts[] = floorLines.map(l => {
            const product = products.get(l.variantId);
            if (!product?.externalId) {
                throw new UserInputError(
                    `The product ${product?.name ?? l.variantId} has no ERP id, so the floor approval cannot be sent`,
                );
            }
            return {
                productId: product.externalId,
                productName: product.name,
                referencePrice: l.referencePrice,
                unitPrice: l.unitPrice,
                floorPrice: l.floorPrice,
                purchasePrice: l.purchasePrice,
                rebateReserve: l.rebateReserve,
                rebateRefs: l.rebateRefs,
                reason: l.reason,
            };
        });
        const options = {
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            managerPublicUrl: this.options.managerPublicUrl,
        };
        const body = buildGrantFloorBody(
            {
                documentPath,
                grantRequestUuid: row.uuid,
                version: row.version,
                number: row.number,
                initiatorErpId: row.initiatorErpId,
                currency: ctx.channel.defaultCurrencyCode,
                counterparties,
                lines,
            },
            options,
        );
        await this.connection
            .getRepository(ctx, ExternalGrantApprovalRequest)
            .createQueryBuilder()
            .insert()
            .values({
                uuid: randomUUID(),
                grantRequestId,
                documentUuid: row.uuid,
                documentVersion: row.version,
                component: 'floor',
                counterpartyId: 0,
                documentKey: floorDocumentKey(row.uuid),
                requestBody: body as never,
                idempotencyKey: randomUUID(),
                status: 'queued',
                nextRetryAt: new Date(),
            })
            .orIgnore()
            .execute();
    }

    private async benefitOf(
        ctx: RequestContext,
        payload: FactsRow['payload'],
    ): Promise<GrantBenefitFacts | undefined> {
        const type = payload.benefitType;
        if (!payload.ladder && (!type || type === 'additional-discount')) return undefined;
        if (payload.gift || payload.bundle) {
            return {
                type: type as string,
                priceTypeCode: payload.priceTypeCode,
                percent: payload.percent,
                productNames: [],
                productGroup: null,
                ...(await quantityFacts(this.connection, ctx, payload)),
            };
        }
        const ids = payload.productIds ?? [];
        const products = ids.length
            ? await ctxQuery<Array<{ name: string }>>(
                  this.connection,
                  ctx,
                  `SELECT COALESCE((SELECT pt.name FROM product_translation pt WHERE pt."baseId" = p.id
                                     ORDER BY (pt."languageCode" = $2) DESC, pt.id LIMIT 1), p.id::text) AS name
                     FROM product p WHERE p.id = ANY($1::int[]) ORDER BY p.id`,
                  [ids.map(Number), ctx.languageCode],
              )
            : [];
        return {
            type: type ?? 'additional-discount',
            ladder: payload.ladder,
            currencyCode: payload.currencyCode,
            priceTypeCode: payload.priceTypeCode,
            percent: payload.percent,
            fixedPrice: payload.fixedPrice,
            productNames: products.map(p => p.name),
            productGroup: payload.facetValueCode ?? null,
        };
    }

    // The registry row is created with the request, so it exists here.
    private async documentPathOf(
        ctx: RequestContext,
        grantRequestId: number,
    ): Promise<string | undefined> {
        const [entry] = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT id FROM discount_registry_entry WHERE "grantRequestId" = $1 LIMIT 1`,
            [String(grantRequestId)],
        );
        return entry ? `/commercial-terms/special-terms/${entry.id}` : undefined;
    }

    private async productsOf(
        ctx: RequestContext,
        lines: FloorLine[],
    ): Promise<Map<string, { externalId: string | null; name: string }>> {
        const rows = await ctxQuery<
            Array<{ variantId: string; externalId: string | null; name: string }>
        >(
            this.connection,
            ctx,
            `SELECT pv.id::text AS "variantId", p."customFieldsExternalid" AS "externalId",
                    COALESCE((SELECT pt.name FROM product_translation pt WHERE pt."baseId" = p.id
                               ORDER BY (pt."languageCode" = $2) DESC, pt.id LIMIT 1), pv.sku) AS name
               FROM product_variant pv INNER JOIN product p ON p.id = pv."productId"
              WHERE pv.id = ANY($1::int[])`,
            [lines.map(l => Number(l.variantId)), ctx.languageCode],
        );
        return new Map(rows.map(r => [r.variantId, r]));
    }
}
