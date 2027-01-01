import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import {
    EventBus,
    JobQueue,
    JobQueueService,
    Logger,
    RequestContext,
    RequestContextService,
    TransactionalConnection,
} from '@vendure/core';
import {
    ContractFile,
    ContractFileStorageService,
    ContractFileUploadedEvent,
} from '@mivend/plugin-counterparty';
import { createHash } from 'node:crypto';
import { OBJECT_STORE, subscribeAndLog, type ObjectStore } from 'shared';

import { loggerCtx } from '../constants';
import { ContractDocument } from '../contract-forms/contract-document.entity';
import { evaluateScan, type IssuedRecord, type ScanVerdict } from './scan-match';
import { countPdfPages, readScan, ScanUnreadableError } from './scan-reader';

export const SCAN_VERIFY_QUEUE = 'contract-scan-verify';

interface VerifyJobData {
    fileUuid: string;
}

// Runs in the worker. An advisory read: it never confirms a scan and never judges the signature (#548 B1).
@Injectable()
export class ContractScanVerifyService implements OnModuleInit {
    private queue!: JobQueue<VerifyJobData>;

    constructor(
        private readonly jobQueueService: JobQueueService,
        private readonly requestContextService: RequestContextService,
        private readonly connection: TransactionalConnection,
        private readonly eventBus: EventBus,
        private readonly storage: ContractFileStorageService,
        @Inject(OBJECT_STORE) private readonly store: ObjectStore,
    ) {}

    async onModuleInit(): Promise<void> {
        this.queue = await this.jobQueueService.createQueue({
            name: SCAN_VERIFY_QUEUE,
            process: job => this.verifyNow(job.data.fileUuid),
        });
        subscribeAndLog(
            this.eventBus,
            ContractFileUploadedEvent,
            async event => {
                await this.queue.add({ fileUuid: event.fileUuid }, { retries: 2 });
            },
            loggerCtx,
        );
    }

    async verifyNow(fileUuid: string): Promise<void> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        await this.verify(ctx, fileUuid);
    }

    async verify(ctx: RequestContext, fileUuid: string): Promise<void> {
        const repo = this.connection.getRepository(ctx, ContractFile);
        const file = await repo.findOne({ where: { uuid: fileUuid } });
        if (!file || file.verificationStatus !== 'pending' || !file.sha256) return;
        const verdict = await this.judge(ctx, file);
        // Only the bytes that were read may receive the result: a replaced file has another uuid or hash.
        await repo
            .createQueryBuilder()
            .update()
            .set({
                verificationStatus: verdict.status,
                verifiedAt: new Date(),
                verificationFacts: () => 'CAST(:facts AS jsonb)',
            })
            .setParameter('facts', JSON.stringify(verdict.facts))
            .where('uuid = :uuid AND sha256 = :sha AND "verificationStatus" = \'pending\'', {
                uuid: file.uuid,
                sha: file.sha256,
            })
            .execute();
    }

    private async judge(ctx: RequestContext, file: ContractFile): Promise<ScanVerdict> {
        const unreadable = (reason: string): ScanVerdict => ({
            status: 'unreadable',
            facts: {
                pages: 0,
                pagesWithoutCode: 0,
                documentNumber: null,
                issuedPages: null,
                failed: [reason],
            },
        });
        const data = await this.storage.read(file.uuid);
        if (!data) return unreadable('file-missing');
        if (createHash('sha256').update(data).digest('hex') !== file.sha256) {
            return unreadable('file-changed');
        }
        try {
            const read = await readScan(data, file.mimeType);
            const first = read.pageCodes.flat()[0];
            const record = first ? await this.recordOf(ctx, first.uuid) : null;
            return evaluateScan(read, record, {
                contractId: file.contractId,
                amendmentId: file.amendmentId,
            });
        } catch (e) {
            if (e instanceof ScanUnreadableError) return unreadable(e.reason);
            Logger.warn(`scan ${file.uuid} could not be read: ${String(e)}`, loggerCtx);
            return unreadable('read-failed');
        }
    }

    private async recordOf(ctx: RequestContext, uuid: string): Promise<IssuedRecord | null> {
        const row = await this.connection
            .getRepository(ctx, ContractDocument)
            .findOne({ where: { uuid } });
        if (!row) return null;
        let pdfPages: number | null = null;
        try {
            const pdf = await this.store.get(row.fileKey);
            pdfPages = pdf ? await countPdfPages(pdf) : null;
        } catch {
            pdfPages = null;
        }
        return {
            uuid: row.uuid,
            number: row.number,
            contractId: row.contractId,
            amendmentId: row.amendmentId,
            bodySha256: row.bodySha256,
            pdfPages,
        };
    }
}
