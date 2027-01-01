import { Inject, Injectable, Logger } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import {
    ContractAmendment,
    ContractAmendmentService,
    Contract,
    ContractCommitment,
    ContractEditService,
    ContractFileReadService,
    ContractFileService,
} from '@mivend/plugin-counterparty';
import { NumberingService } from '@mivend/plugin-numbering';
import type { IssuedPdf } from '@mivend/plugin-rebate';
import { randomUUID } from 'node:crypto';
import {
    administratorName,
    findBounded,
    OBJECT_STORE,
    withAggregateLock,
    type ObjectStore,
} from 'shared';

import { DocumentTemplatePdfService } from '../templates/document-template-pdf.service';
import type { TemplateLanguage } from '../templates/template-language';
import {
    CONTRACT_COMMITMENT_ANNEX_KIND,
    CONTRACT_EQUIPMENT_ANNEX_KIND,
    CONTRACT_EQUIPMENT_SETTLEMENT_KIND,
    CONTRACT_REGISTRATION_SHEET_KIND,
    CONTRACT_SUPPLEMENTARY_KIND,
    isContractFormKind,
    type ContractFormKind,
} from './contract-form-kinds';
import {
    loadCounterparty,
    loadOrganization,
    loadPriceTypeName,
    withScopeNames,
} from './contract-form-source';
import { changeRows, contractFormValues, type ContractFormSource } from './contract-form-values';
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
        private readonly files: ContractFileReadService,
        private readonly fileWrites: ContractFileService,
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
        if (kind === CONTRACT_REGISTRATION_SHEET_KIND)
            throw new ContractFormError('useSheetAction');
        if (kind === CONTRACT_EQUIPMENT_ANNEX_KIND || kind === CONTRACT_EQUIPMENT_SETTLEMENT_KIND)
            throw new ContractFormError('useAnnexAction');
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
        return this.issueForm(ctx, contract, kind, { commitments, amendment }, requestedLanguage, {
            amendmentId: amendment ? Number(amendment.id) : null,
        });
    }

    // The one render-and-keep path of a contract form: a new uuid and number, the QR, the PDF in the store and the row.
    async issueForm(
        ctx: RequestContext,
        contract: Contract,
        kind: ContractFormKind,
        parts: Partial<
            Pick<ContractFormSource, 'commitments' | 'amendment' | 'equipment' | 'settlement'>
        >,
        requestedLanguage: TemplateLanguage,
        extra: Partial<ContractDocument> = {},
    ): Promise<ContractDocument> {
        const language = await this.renderer.printLanguage(ctx, kind, requestedLanguage);
        const uuid = extra.uuid ?? randomUUID();
        const number = extra.number ?? (await this.numbering.next(ctx, 'contract-document'));
        const values = contractFormValues(
            kind,
            {
                commitments: [],
                amendment: null,
                ...parts,
                contract,
                counterparty: await loadCounterparty(this.connection, ctx, contract),
                organization: await loadOrganization(this.connection, ctx, contract),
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
            { uuid, contractId: Number(contract.id), kind, number, ...extra },
            issued,
        );
    }

    async discard(row: ContractDocument): Promise<void> {
        await this.store.delete(row.fileKey).catch(err => {
            Logger.error(`Could not remove file ${row.fileKey}: ${String(err)}`, loggerCtx);
        });
    }

    // One sheet per confirmed file: a second call returns the first; runs under the file lock of the contract.
    async printRegistrationSheet(
        ctx: RequestContext,
        fileUuid: string,
        requestedLanguage: TemplateLanguage = 'ru',
    ): Promise<ContractDocument> {
        if (!UUID_RE.test(fileUuid)) throw new ContractFormError('fileNotFound');
        const known = await this.files.findByUuid(ctx, fileUuid.toLowerCase());
        const visible = known ? await this.edits.findVisible(ctx, known.contractId) : null;
        if (!known || !visible) throw new ContractFormError('fileNotFound');
        await this.fileWrites.findWritableContract(ctx, known.contractId).catch(() => {
            throw new ContractFormError('fileNotFound');
        });
        return withAggregateLock(this.connection, ctx, `contract-file:${visible.id}`, async tx => {
            const file = await this.files.findByUuid(tx, known.uuid);
            if (!file?.confirmedAt || file.sha256 === null) {
                throw new ContractFormError('fileNotConfirmed');
            }
            const repo = this.connection.getRepository(tx, ContractDocument);
            const existing = await repo.findOne({ where: { sourceFileUuid: file.uuid } });
            if (existing) return existing;
            const kind = CONTRACT_REGISTRATION_SHEET_KIND;
            const language = await this.renderer.printLanguage(tx, kind, requestedLanguage);
            const uuid = randomUUID();
            const number = await this.numbering.next(tx, 'contract-document');
            const values = contractFormValues(
                kind,
                {
                    contract: visible,
                    counterparty: await loadCounterparty(this.connection, tx, visible),
                    organization: await loadOrganization(this.connection, tx, visible),
                    commitments: [],
                    amendment: null,
                    file: {
                        fileName: file.fileName,
                        sha256: file.sha256,
                        origin: file.origin,
                        signedOn: file.signedOn,
                        confirmedBy: file.confirmedBy,
                        confirmedAt: file.confirmedAt,
                    },
                    priceTypeName: await loadPriceTypeName(this.connection, tx, visible),
                    number,
                    issueDate: new Date().toISOString().slice(0, 10),
                },
                language,
            );
            const issued = await this.renderer.renderIssued(tx, kind, values, language, {
                uuid,
                number,
            });
            return this.keep(
                tx,
                {
                    uuid,
                    contractId: Number(visible.id),
                    kind,
                    number,
                    amendmentId: file.amendmentId ? Number(file.amendmentId) : null,
                    sourceFileUuid: file.uuid,
                },
                issued,
            );
        });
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
        meta: { uuid: string; contractId: number; kind: string; number: string } & Partial<
            Omit<ContractDocument, 'uuid' | 'contractId' | 'number'>
        >,
        issued: IssuedPdf,
    ): Promise<ContractDocument> {
        const { uuid, contractId, kind, number, ...rest } = meta;
        const fileKey = `${KEY_PREFIX}${uuid}.pdf`;
        await this.store.put(fileKey, issued.pdf, 'application/pdf');
        try {
            const repo = this.connection.getRepository(ctx, ContractDocument);
            return await repo.save(
                repo.create({
                    amendmentId: null,
                    sourceFileUuid: null,
                    ...rest,
                    uuid,
                    contractId,
                    templateKind: kind,
                    number,
                    fileKey,
                    language: issued.language,
                    bodySha256: issued.bodySha256,
                    bodySource: issued.bodySource,
                    contentSha256: issued.contentSha256,
                    issuedAt: new Date(),
                    issuedByName:
                        rest.issuedByName ?? (await administratorName(this.connection, ctx)),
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
