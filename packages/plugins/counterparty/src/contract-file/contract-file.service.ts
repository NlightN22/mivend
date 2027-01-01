import { Injectable } from '@nestjs/common';
import { EventBus, Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { createHash, randomUUID } from 'node:crypto';
import { ctxQuery, withAggregateLock } from 'shared';

import { loggerCtx } from '../types';
import { CounterpartyService } from '../counterparty.service';
import { Contract } from '../entities/contract.entity';
import { ContractFile } from '../entities/contract-file.entity';
import { MAX_CONTRACT_FILE_BYTES } from './contract-file.constants';
import { ContractFileRefusalError } from './contract-file-errors';
import { detectMime } from './contract-file-signature';
import {
    AMENDMENT_KIND,
    CONTRACT_FILE_KINDS,
    SCAN_KIND,
    type ContractFileKind,
} from './contract-file-sql';
import { ContractFileStorageService } from './contract-file-storage.service';
import { ContractFileUploadedEvent } from './contract-file-uploaded.event';
import { SignedDocumentAttachGuard } from '../signed-documents/signed-document-attach.guard';

const VERIFIED_KINDS: string[] = [SCAN_KIND, AMENDMENT_KIND];

export interface UploadedFile {
    filename?: string;
    mimetype?: string;
    createReadStream?: () => AsyncIterable<Buffer | string>;
}

export interface ContractFileUploadInput {
    contractId: string;
    kind: string;
    amendmentId?: string | null;
    subjectType?: string | null;
    subjectUuid?: string | null;
    file: Promise<UploadedFile>;
}

function assertKind(kind: string): asserts kind is ContractFileKind {
    if (!(CONTRACT_FILE_KINDS as readonly string[]).includes(kind)) {
        throw new ContractFileRefusalError('unknownKind', kind);
    }
}

function assertAmendmentKind(kind: string, amendmentId: string | null): void {
    if ((kind === AMENDMENT_KIND) !== (amendmentId !== null)) {
        throw new ContractFileRefusalError('amendmentKindMismatch');
    }
}

async function readBounded(file: UploadedFile): Promise<Buffer> {
    if (!file.createReadStream) throw new ContractFileRefusalError('notReceived');
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of file.createReadStream()) {
        const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += part.length;
        if (size > MAX_CONTRACT_FILE_BYTES) throw new ContractFileRefusalError('tooLarge');
        chunks.push(part);
    }
    if (size === 0) throw new ContractFileRefusalError('empty');
    return Buffer.concat(chunks);
}

@Injectable()
export class ContractFileService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
        private readonly storage: ContractFileStorageService,
        private readonly attachGuard: SignedDocumentAttachGuard,
        private readonly events: EventBus,
    ) {}

    // Not found and not visible answer the same, so a hidden contract is not revealed.
    async findWritableContract(ctx: RequestContext, contractId: string): Promise<Contract> {
        const contract = await this.connection
            .getRepository(ctx, Contract)
            .findOne({ where: { id: Number(contractId) } });
        const visible =
            contract && (await this.counterparties.findOneVisible(ctx, contract.counterpartyId));
        if (!contract || !visible) throw new ContractFileRefusalError('contractNotFound');
        return contract;
    }

    // A signed document of an object the caller sees may go to a covered contract outside the caller's counterparties.
    private async findUploadContract(
        ctx: RequestContext,
        input: ContractFileUploadInput,
    ): Promise<Contract> {
        try {
            return await this.findWritableContract(ctx, input.contractId);
        } catch (error) {
            if (!(error instanceof ContractFileRefusalError)) throw error;
            const contract = await this.connection
                .getRepository(ctx, Contract)
                .findOne({ where: { id: Number(input.contractId) } });
            const granted =
                contract &&
                (await this.attachGuard.grantsContractAccess(ctx, {
                    kind: input.kind,
                    contractId: Number(contract.id),
                    subjectType: input.subjectType,
                    subjectUuid: input.subjectUuid,
                }));
            if (!contract || !granted) throw error;
            return contract;
        }
    }

    // The file is written first under its new uuid, nothing refers to it until the row commits;
    // a failed commit removes it, and the replaced scan's file is removed only after the commit.
    async upload(ctx: RequestContext, input: ContractFileUploadInput): Promise<ContractFile> {
        assertKind(input.kind);
        const amendmentId = input.amendmentId ? String(input.amendmentId) : null;
        assertAmendmentKind(input.kind, amendmentId);
        const contract = await this.findUploadContract(ctx, input);
        if (amendmentId !== null) await this.assertAmendmentOf(ctx, contract.id, amendmentId);
        const subject = await this.attachGuard.assert(ctx, {
            kind: input.kind,
            contractId: Number(contract.id),
            subjectType: input.subjectType,
            subjectUuid: input.subjectUuid,
        });
        const upload = await input.file;
        const data = await readBounded(upload);
        const mimeType = detectMime(data);
        if (!mimeType) throw new ContractFileRefusalError('typeNotAllowed');
        const uuid = randomUUID();
        await this.storage.write(uuid, data);
        let replaced: ContractFile[] = [];
        let saved: ContractFile;
        const sha256 = createHash('sha256').update(data).digest('hex');
        let duplicate = false;
        try {
            const administratorId = await this.administratorIdOf(ctx);
            ({ saved, replaced } = await withAggregateLock(
                this.connection,
                ctx,
                `contract-file:${contract.id}`,
                async tx => {
                    const repo = this.connection.getRepository(tx, ContractFile);
                    const replaces = subject
                        ? { kind: input.kind, ...subject }
                        : input.kind === SCAN_KIND
                          ? { kind: SCAN_KIND }
                          : null;
                    const old = replaces
                        ? await repo.find({
                              where: { contractId: Number(contract.id), ...replaces },
                              take: 50,
                          })
                        : [];
                    const same = old.find(o => o.sha256 === sha256);
                    if (same) {
                        duplicate = true;
                        return { saved: same, replaced: [] as ContractFile[] };
                    }
                    const row = await repo.save(
                        repo.create({
                            uuid,
                            contractId: Number(contract.id),
                            amendmentId: amendmentId === null ? null : Number(amendmentId),
                            kind: input.kind,
                            subjectType: subject?.subjectType ?? null,
                            subjectUuid: subject?.subjectUuid ?? null,
                            fileName: upload.filename || uuid,
                            mimeType,
                            sizeBytes: data.length,
                            sha256,
                            uploadedByAdministratorId: administratorId,
                            verificationStatus: VERIFIED_KINDS.includes(input.kind)
                                ? 'pending'
                                : null,
                        }),
                    );
                    if (old.length) await repo.remove(old);
                    return { saved: row, replaced: old };
                },
            ));
        } catch (e) {
            await this.removeFile(uuid);
            throw e;
        }
        if (duplicate) await this.removeFile(uuid);
        for (const old of replaced) await this.removeFile(old.uuid);
        if (!duplicate && saved.verificationStatus === 'pending') {
            await this.events.publish(new ContractFileUploadedEvent(ctx, saved.uuid));
        }
        return saved;
    }

    async remove(ctx: RequestContext, uuid: string): Promise<boolean> {
        const file = await this.connection
            .getRepository(ctx, ContractFile)
            .findOne({ where: { uuid } });
        if (!file) return false;
        await this.findWritableContract(ctx, String(file.contractId));
        const removed = await withAggregateLock(
            this.connection,
            ctx,
            `contract-file:${file.contractId}`,
            async tx => {
                const repo = this.connection.getRepository(tx, ContractFile);
                const current = await repo.findOne({ where: { uuid } });
                if (!current) return false;
                await repo.remove(current);
                return true;
            },
        );
        if (removed) await this.removeFile(uuid);
        return removed;
    }

    // Amendments are append-only, so the check before the write cannot go stale.
    private async assertAmendmentOf(
        ctx: RequestContext,
        contractId: number | string,
        amendmentId: string,
    ): Promise<void> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            'SELECT 1 FROM contract_amendment WHERE id = $1 AND "contractId" = $2',
            [Number(amendmentId), Number(contractId)],
        );
        if (!rows.length) throw new ContractFileRefusalError('amendmentNotFound');
    }

    // A file left behind is only disk garbage, so a failed removal is logged, not raised.
    private async removeFile(uuid: string): Promise<void> {
        try {
            await this.storage.remove(uuid);
        } catch (e) {
            Logger.error(`Could not remove contract file ${uuid}: ${String(e)}`, loggerCtx);
        }
    }

    async administratorIdOf(ctx: RequestContext): Promise<string | null> {
        if (!ctx.activeUserId) return null;
        const rows = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            'SELECT id FROM administrator WHERE "userId" = $1 LIMIT 1',
            [ctx.activeUserId],
        );
        return rows[0] ? String(rows[0].id) : null;
    }
}
