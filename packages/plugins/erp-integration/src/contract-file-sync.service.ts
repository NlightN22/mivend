import { Injectable, OnModuleInit } from '@nestjs/common';
import {
    JobQueue,
    JobQueueService,
    Logger,
    RequestContext,
    RequestContextService,
    TransactionalConnection,
} from '@vendure/core';
import { ContractStreamFileService, detectErpFileMime } from '@mivend/plugin-counterparty';
import { randomUUID } from 'node:crypto';
import { IsNull, LessThan } from 'typeorm';
import { withAggregateLock } from 'shared';

import { downloadContractFile, PermanentFileError } from './contract-file-download';
import { contractFileLockKey } from './contract-file-message';
import { ContractFileErp } from './entities/contract-file-erp.entity';
import { loggerCtx, MissingReferenceError } from './types';

export const CONTRACT_FILE_SYNC_QUEUE = 'contract-file-sync';
export const CONTRACT_FILE_PENDING_STALE_MS = 60 * 60_000;
const BATCH = 100;

// Downloads pending scans with no transaction open, then stores them under the file's lock.
@Injectable()
export class ContractFileSyncService implements OnModuleInit {
    private queue!: JobQueue<{ entityId: string }>;

    constructor(
        private readonly jobQueueService: JobQueueService,
        private readonly requestContextService: RequestContextService,
        private readonly connection: TransactionalConnection,
        private readonly files: ContractStreamFileService,
    ) {}

    async onModuleInit(): Promise<void> {
        this.queue = await this.jobQueueService.createQueue({
            name: CONTRACT_FILE_SYNC_QUEUE,
            process: async job => {
                const ctx = await this.requestContextService.create({ apiType: 'admin' });
                await this.syncFile(ctx, job.data.entityId);
            },
        });
    }

    async enqueue(ctx: RequestContext, entityId: string): Promise<void> {
        await this.connection
            .getRepository(ctx, ContractFileErp)
            .update({ entityId }, { syncQueuedAt: new Date() });
        await this.queue.add({ entityId }, { retries: 3 });
    }

    // Re-queues rows whose job ran out of retries or was lost.
    async requeueStale(ctx: RequestContext): Promise<number> {
        const cutoff = LessThan(new Date(Date.now() - CONTRACT_FILE_PENDING_STALE_MS));
        const stale = await this.connection.getRepository(ctx, ContractFileErp).find({
            where: [
                { status: 'pending', isDeleted: false, syncQueuedAt: cutoff },
                { status: 'pending', isDeleted: false, syncQueuedAt: IsNull() },
            ],
            take: BATCH,
        });
        for (const row of stale) await this.enqueue(ctx, row.entityId);
        return stale.length;
    }

    async syncFile(ctx: RequestContext, entityId: string): Promise<void> {
        const row = await this.connection
            .getRepository(ctx, ContractFileErp)
            .findOne({ where: { entityId } });
        if (!row || row.isDeleted || row.status !== 'pending') return;
        try {
            await this.fetchAndStore(ctx, row);
        } catch (err) {
            if (!(err instanceof PermanentFileError)) throw err;
            await this.fail(ctx, row, err.message);
        }
    }

    private async fetchAndStore(ctx: RequestContext, row: ContractFileErp): Promise<void> {
        const { downloadUrl, contentHash, fileName, contractErpId } = row;
        if (!downloadUrl || !contentHash || !fileName || !contractErpId) {
            throw new PermanentFileError('file event has no download reference');
        }
        if (row.downloadUrlExpiresAt && row.downloadUrlExpiresAt.getTime() < Date.now()) {
            throw new PermanentFileError('download link expired, reseed the file');
        }
        const data = await downloadContractFile(downloadUrl, contentHash);
        const mimeType = detectErpFileMime(data);
        if (!mimeType) throw new PermanentFileError('file type is not allowed');

        const uuid = randomUUID();
        await this.files.writeBytes(uuid, data);
        let outcome: { used: boolean; replaced: string | null };
        try {
            outcome = await withAggregateLock(
                this.connection,
                ctx,
                contractFileLockKey(row.entityId),
                async tx => {
                    const repo = this.connection.getRepository(tx, ContractFileErp);
                    const current = await repo.findOne({ where: { entityId: row.entityId } });
                    if (!current || !this.isSame(current, row)) {
                        return { used: false, replaced: null };
                    }
                    const contractId = await this.files.findContractId(tx, contractErpId);
                    if (contractId === null) {
                        throw new MissingReferenceError(`contract ${contractErpId} not found`);
                    }
                    const replaced = await this.files.attach(tx, {
                        uuid,
                        contractId,
                        fileName,
                        mimeType,
                        sizeBytes: data.length,
                        replacesUuid: current.contractFileUuid,
                    });
                    await repo.update(current.id, {
                        status: 'downloaded',
                        contractFileUuid: uuid,
                        lastError: null,
                    });
                    return { used: true, replaced };
                },
            );
        } catch (err) {
            await this.files.discard(uuid);
            throw err;
        }
        if (!outcome.used) await this.files.discard(uuid);
        if (outcome.replaced) await this.files.discard(outcome.replaced);
    }

    // True while no newer event, deletion or parallel job has touched the row.
    private isSame(current: ContractFileErp, seen: ContractFileErp): boolean {
        return (
            !current.isDeleted &&
            current.status === 'pending' &&
            current.version === seen.version &&
            current.downloadUrl === seen.downloadUrl
        );
    }

    private async fail(ctx: RequestContext, row: ContractFileErp, reason: string): Promise<void> {
        await withAggregateLock(
            this.connection,
            ctx,
            contractFileLockKey(row.entityId),
            async tx => {
                const repo = this.connection.getRepository(tx, ContractFileErp);
                const current = await repo.findOne({ where: { entityId: row.entityId } });
                if (!current || !this.isSame(current, row)) return;
                await repo.update(current.id, { status: 'failed', lastError: reason });
                Logger.warn(`contract file ${row.entityId}: ${reason}`, loggerCtx);
            },
        );
    }
}
