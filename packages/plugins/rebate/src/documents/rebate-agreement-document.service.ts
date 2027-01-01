import { Injectable } from '@nestjs/common';
import { ForbiddenError, Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { NumberingService } from '@mivend/plugin-numbering';
import { randomUUID } from 'node:crypto';
import { administratorName, ctxQuery } from 'shared';

import { RebateAgreement } from '../entities/rebate-agreement.entity';
import { RebateAgreementDocument } from '../entities/rebate-agreement-document.entity';
import { RebateFactPort } from '../rebate-fact-source';
import { assertSeesPartners } from '../rebate-identity';
import { RebateVisibilityService } from '../rebate-visibility.service';
import { annexValues } from './rebate-annex-values';
import { RebateDocumentError } from './rebate-document-error';
import {
    REBATE_ACCRUAL_REPORT_KIND,
    REBATE_AGREEMENT_ANNEX_KIND,
    REBATE_AGREEMENT_SUPPLEMENT_KIND,
    RebateDocumentRenderPort,
    type RebateDocumentValue,
} from './rebate-document-render.port';
import { annexScope, monthSlices } from './rebate-document-sources';
import { reportMonthRange, reportValues } from './rebate-report-values';
import {
    REBATE_DOCUMENT_KEY_PREFIX,
    RebateDocumentStorageService,
} from './rebate-document-storage.service';
import { supplementValues, type SupplementOrganization } from './rebate-supplement-values';

const loggerCtx = 'RebateAgreementDocument';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST_LIMIT = 200;

@Injectable()
export class RebateAgreementDocumentService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly visibility: RebateVisibilityService,
        private readonly renderer: RebateDocumentRenderPort,
        private readonly storage: RebateDocumentStorageService,
        private readonly numbering: NumberingService,
        private readonly facts: RebateFactPort,
    ) {}

    // Renders the approved template, keeps the PDF and records it; every print is a new row and the stored file is never re-rendered.
    async printSupplement(
        ctx: RequestContext,
        agreementUuid: string,
    ): Promise<RebateAgreementDocument> {
        const agreement = await this.visibleAgreement(ctx, agreementUuid);
        return this.issue(ctx, agreement, REBATE_AGREEMENT_SUPPLEMENT_KIND, {});
    }

    async printAnnex(ctx: RequestContext, agreementUuid: string): Promise<RebateAgreementDocument> {
        const agreement = await this.visibleAgreement(ctx, agreementUuid);
        const scope = await annexScope(this.connection, ctx, this.facts, agreement);
        return this.issue(ctx, agreement, REBATE_AGREEMENT_ANNEX_KIND, {
            ...annexValues(agreement, scope),
            agreementVersion: String(agreement.version),
        });
    }

    async printAccrualReport(
        ctx: RequestContext,
        agreementUuid: string,
        month: string,
    ): Promise<RebateAgreementDocument> {
        const agreement = await this.visibleAgreement(ctx, agreementUuid);
        if (!['active', 'suspended', 'ended'].includes(agreement.status)) {
            throw new RebateDocumentError('reportStatus');
        }
        const today = new Date().toISOString().slice(0, 10);
        const range = reportMonthRange(month, agreement.periodFrom, agreement.periodTo, today);
        const { slices, accruedToDate } = await monthSlices(this.connection, ctx, agreement, range);
        const values = reportValues(month, slices, accruedToDate);
        return this.issue(ctx, agreement, REBATE_ACCRUAL_REPORT_KIND, values, month);
    }

    private async issue(
        ctx: RequestContext,
        agreement: RebateAgreement,
        kind: string,
        extra: Record<string, RebateDocumentValue>,
        reportMonth: string | null = null,
    ): Promise<RebateAgreementDocument> {
        const organization = await this.organization(ctx);
        const number = await this.numbering.next(ctx, 'rebate-document');
        const uuid = randomUUID();
        const values = {
            ...supplementValues({
                agreement,
                partnerName: await this.partnerName(ctx, agreement.partnerUuid),
                partnerTaxId: await this.partnerTaxId(ctx, agreement),
                organization,
            }),
            ...extra,
            documentNumber: number,
        };
        const issued = await this.renderer.renderIssued(ctx, kind, values, { uuid, number });
        const fileKey = `${REBATE_DOCUMENT_KEY_PREFIX}${uuid}.pdf`;
        await this.storage.write(fileKey, issued.pdf);
        try {
            const repo = this.connection.getRepository(ctx, RebateAgreementDocument);
            return await repo.save(
                repo.create({
                    uuid,
                    agreementUuid: agreement.uuid,
                    templateKind: kind,
                    number,
                    reportMonth,
                    fileKey,
                    language: issued.language,
                    bodySha256: issued.bodySha256,
                    bodySource: issued.bodySource,
                    contentSha256: issued.contentSha256,
                    issuedAt: new Date(),
                    issuedByName: await administratorName(this.connection, ctx),
                    organizationName: organization?.legalName ?? null,
                }),
            );
        } catch (e) {
            await this.removeFile(fileKey);
            throw e;
        }
    }

    async list(ctx: RequestContext, agreementUuid: string): Promise<RebateAgreementDocument[]> {
        assertSeesPartners(ctx);
        await this.visibility.assertAgreement(ctx, agreementUuid);
        return this.connection.getRepository(ctx, RebateAgreementDocument).find({
            where: { agreementUuid },
            order: { issuedAt: 'DESC', id: 'DESC' },
            take: LIST_LIMIT,
        });
    }

    // A hidden, missing or malformed id all answer null.
    async readForDownload(
        ctx: RequestContext,
        uuid: string,
    ): Promise<{ fileName: string; data: Buffer } | null> {
        if (!ctx.activeUserId || !UUID_RE.test(uuid)) return null;
        if (!ctx.userHasPermissions([CustomPermission.ReadRebate.Permission])) return null;
        const row = await this.connection
            .getRepository(ctx, RebateAgreementDocument)
            .findOne({ where: { uuid: uuid.toLowerCase() } });
        if (!row) return null;
        try {
            await this.list(ctx, row.agreementUuid);
        } catch (e) {
            if (e instanceof ForbiddenError) return null;
            throw e;
        }
        const data = await this.storage.read(row.fileKey);
        return data ? { fileName: `${row.uuid}.pdf`, data } : null;
    }

    private async visibleAgreement(ctx: RequestContext, uuid: string): Promise<RebateAgreement> {
        assertSeesPartners(ctx);
        await this.visibility.assertAgreement(ctx, uuid);
        const agreement = await this.connection
            .getRepository(ctx, RebateAgreement)
            .findOne({ where: { uuid } });
        if (!agreement) throw new ForbiddenError();
        return agreement;
    }

    // The first active organization: an agreement names no organization of its own.
    private async organization(ctx: RequestContext): Promise<SupplementOrganization | null> {
        const [row] = await ctxQuery<SupplementOrganization[]>(
            this.connection,
            ctx,
            `SELECT "legalName", inn, "legalAddress", "bankName", "bankAccount", "bankBik", "correspondentAccount"
               FROM organization_requisites WHERE "isActive" ORDER BY id LIMIT 1`,
        );
        return row ?? null;
    }

    private async partnerName(ctx: RequestContext, partnerUuid: string): Promise<string | null> {
        const [row] = await ctxQuery<Array<{ name: string }>>(
            this.connection,
            ctx,
            `SELECT name FROM partner WHERE uuid = $1 LIMIT 1`,
            [partnerUuid],
        );
        return row?.name ?? null;
    }

    // The bonus recipient when the agreement names one, else the first counterparty linked to the partner today.
    private async partnerTaxId(
        ctx: RequestContext,
        agreement: RebateAgreement,
    ): Promise<string | null> {
        const [row] = await ctxQuery<Array<{ inn: string | null }>>(
            this.connection,
            ctx,
            `SELECT c.inn FROM counterparty c
              WHERE c.id = $2
                 OR c.id IN (SELECT pc."counterpartyId" FROM partner_counterparty pc JOIN partner p ON p.id = pc."partnerId"
                              WHERE p.uuid = $1 AND pc."validFrom" <= current_date
                                AND (pc."validTo" IS NULL OR pc."validTo" > current_date))
              ORDER BY (c.id = $2) DESC, c.id LIMIT 1`,
            [agreement.partnerUuid, agreement.recipientCounterpartyId],
        );
        return row?.inn ?? null;
    }

    private async removeFile(key: string): Promise<void> {
        try {
            await this.storage.remove(key);
        } catch (e) {
            Logger.error(`Could not remove rebate document file ${key}: ${String(e)}`, loggerCtx);
        }
    }
}
