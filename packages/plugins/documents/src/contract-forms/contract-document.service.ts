import { Inject, Injectable, Logger } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import {
    ContractAmendment,
    ContractAmendmentService,
    ContractCommitment,
    ContractEditService,
} from '@mivend/plugin-counterparty';
import { NumberingService } from '@mivend/plugin-numbering';
import type { IssuedPdf } from '@mivend/plugin-rebate';
import { randomUUID } from 'node:crypto';
import { administratorName, findBounded, OBJECT_STORE, type ObjectStore } from 'shared';

import { DocumentTemplatePdfService } from '../templates/document-template-pdf.service';
import type { TemplateLanguage } from '../templates/template-language';
import {
    CONTRACT_COMMITMENT_ANNEX_KIND,
    CONTRACT_SUPPLEMENTARY_KIND,
    isContractFormKind,
} from './contract-form-kinds';
import {
    loadCounterparty,
    loadOrganization,
    loadPriceTypeName,
    withScopeNames,
} from './contract-form-source';
import { changeRows, contractFormValues } from './contract-form-values';
import { ContractDocument } from './contract-document.entity';
import { ContractFormError } from './contract-form-error';

export const CONTRACT_DOCUMENT_PATH = '/contract-document';
const KEY_PREFIX = 'contract-documents/';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST_LIMIT = 200;
const loggerCtx = 'ContractDocument';

@Injectable()
export class ContractDocumentService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly edits: ContractEditService,
        private readonly amendments: ContractAmendmentService,
        private readonly renderer: DocumentTemplatePdfService,
        private readonly numbering: NumberingService,
        @Inject(OBJECT_STORE) private readonly store: ObjectStore,
    ) {}

    // Renders the approved template, keeps the PDF and records it; every print is a new row and a stored file is never re-rendered.
    async print(
        ctx: RequestContext,
        contractId: string,
        kind: string,
        amendmentId: string | null,
        requestedLanguage: TemplateLanguage = 'ru',
    ): Promise<ContractDocument> {
        if (!isContractFormKind(kind)) throw new ContractFormError('unknownKind');
        const contract = await this.edits.findVisible(ctx, contractId);
        if (!contract) throw new ContractFormError('contractNotFound');
        const amendment =
            kind === CONTRACT_SUPPLEMENTARY_KIND
                ? await this.amendmentOf(ctx, contract.id, amendmentId)
                : null;
        const commitments =
            kind === CONTRACT_COMMITMENT_ANNEX_KIND
                ? await withScopeNames(
                      this.connection,
                      ctx,
                      await this.activeCommitments(ctx, contract.id),
                  )
                : [];
        if (kind === CONTRACT_COMMITMENT_ANNEX_KIND && commitments.length === 0) {
            throw new ContractFormError('noCommitments');
        }
        if (amendment && changeRows(amendment).length === 0) {
            throw new ContractFormError('noChange');
        }
        const language = await this.renderer.printLanguage(ctx, kind, requestedLanguage);
        const uuid = randomUUID();
        const number = await this.numbering.next(ctx, 'contract-document');
        const values = contractFormValues(
            kind,
            {
                contract,
                counterparty: await loadCounterparty(this.connection, ctx, contract),
                organization: await loadOrganization(this.connection, ctx, contract),
                commitments,
                amendment,
                priceTypeName: await loadPriceTypeName(this.connection, ctx, contract),
                number,
                issueDate: new Date().toISOString().slice(0, 10),
            },
            language,
        );
        const issued = await this.renderer.renderIssued(ctx, kind, values, language, {
            uuid,
            number,
        });
        return this.keep(
            ctx,
            {
                uuid,
                contractId: Number(contract.id),
                kind,
                number,
                amendmentId: amendment ? Number(amendment.id) : null,
            },
            issued,
        );
    }

    async list(ctx: RequestContext, contractId: string): Promise<ContractDocument[]> {
        const contract = await this.edits.findVisible(ctx, contractId);
        if (!contract) return [];
        return this.connection.getRepository(ctx, ContractDocument).find({
            where: { contractId: Number(contract.id) },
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
        if (!ctx.userHasPermissions([CustomPermission.ReadCounterparty.Permission])) return null;
        const row = await this.connection
            .getRepository(ctx, ContractDocument)
            .findOne({ where: { uuid: uuid.toLowerCase() } });
        if (!row || !(await this.edits.findVisible(ctx, row.contractId))) return null;
        const data = await this.store.get(row.fileKey);
        return data ? { fileName: `${row.uuid}.pdf`, data } : null;
    }

    private async amendmentOf(
        ctx: RequestContext,
        contractId: number | string,
        amendmentId: string | null,
    ): Promise<ContractAmendment> {
        if (!amendmentId) throw new ContractFormError('amendmentRequired');
        const found = (await this.amendments.listForContract(ctx, contractId)).find(
            a => String(a.id) === String(amendmentId),
        );
        if (!found) throw new ContractFormError('amendmentNotFound');
        return found;
    }

    private activeCommitments(
        ctx: RequestContext,
        contractId: number | string,
    ): Promise<ContractCommitment[]> {
        return findBounded(this.connection.getRepository(ctx, ContractCommitment), {
            where: { contractId: Number(contractId), isActive: true },
            order: { id: 'ASC' },
        });
    }

    private async keep(
        ctx: RequestContext,
        meta: {
            uuid: string;
            contractId: number;
            kind: string;
            number: string;
            amendmentId: number | null;
        },
        issued: IssuedPdf,
    ): Promise<ContractDocument> {
        const { uuid } = meta;
        const fileKey = `${KEY_PREFIX}${uuid}.pdf`;
        await this.store.put(fileKey, issued.pdf, 'application/pdf');
        try {
            const repo = this.connection.getRepository(ctx, ContractDocument);
            return await repo.save(
                repo.create({
                    uuid,
                    contractId: meta.contractId,
                    templateKind: meta.kind,
                    number: meta.number,
                    amendmentId: meta.amendmentId,
                    fileKey,
                    language: issued.language,
                    bodySha256: issued.bodySha256,
                    contentSha256: issued.contentSha256,
                    issuedAt: new Date(),
                    issuedByName: await administratorName(this.connection, ctx),
                }),
            );
        } catch (e) {
            await this.store.delete(fileKey).catch(err => {
                Logger.error(`Could not remove file ${fileKey}: ${String(err)}`, loggerCtx);
            });
            throw e;
        }
    }
}
