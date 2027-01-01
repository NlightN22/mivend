import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractStreamFileService, MAX_CONTRACT_FILE_BYTES } from '@mivend/plugin-counterparty';
import { isNewerVersion, withAggregateLock } from 'shared';

import { contractFileLockKey, type ContractFileChangedPayload } from '../contract-file-message';
import { ContractFileSyncService } from '../contract-file-sync.service';
import { ContractFileErp } from '../entities/contract-file-erp.entity';
import { MissingReferenceError } from '../types';
import { inboundApplied, inboundNoop } from './inbound-stream-handler';
import type { InboundOutcome, InboundStreamHandler } from './inbound-stream-handler';

const EMPTY_ERP_REF = '00000000-0000-0000-0000-000000000000';
const NO_CONTRACT_REFERENCE = 'no contract reference in the source system';

const date = (value: string | undefined): Date | null => (value ? new Date(value) : null);

// Stores `contract-file` metadata; ContractFileSyncService fetches the binary.
// Consumed: every field but eventId (inbox dedup key), occurredAt and updatedAt (envelope).
@Injectable()
export class ContractFileStreamHandler implements InboundStreamHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly files: ContractStreamFileService,
        private readonly sync: ContractFileSyncService,
    ) {}

    async apply(
        ctx: RequestContext,
        entityId: string,
        payload: Record<string, unknown>,
    ): Promise<InboundOutcome> {
        return withAggregateLock(this.connection, ctx, contractFileLockKey(entityId), tx =>
            this.applyLocked(tx, entityId, payload as ContractFileChangedPayload),
        );
    }

    private async applyLocked(
        ctx: RequestContext,
        entityId: string,
        payload: ContractFileChangedPayload,
    ): Promise<InboundOutcome> {
        const repo = this.connection.getRepository(ctx, ContractFileErp);
        const existing = await repo.findOne({ where: { entityId } });
        const version = payload.version ?? '';
        const isDeleted = payload.isDeleted === true;
        // An equal version is applied again: a reseed carries a fresh link under the same version.
        if (
            existing &&
            (isNewerVersion(existing.version, version) ||
                (existing.isDeleted && !isDeleted && !isNewerVersion(version, existing.version)))
        ) {
            return inboundNoop(`contract-file ${entityId}: version ${version} is not newer`);
        }
        if (isDeleted) return this.applyDeletion(ctx, entityId, version, existing);

        const contractErpId = String(payload.contractId ?? '');
        const contentHash = String(payload.contentHash ?? '');
        const fileName = String(payload.fileName ?? '');
        if (!contractErpId || !contentHash || !fileName) {
            return inboundNoop(`contract-file ${entityId}: incomplete payload, skipping`);
        }
        const noContract = contractErpId === EMPTY_ERP_REF;
        if (!noContract && (await this.files.findContractId(ctx, contractErpId)) === null) {
            throw new MissingReferenceError(
                `contract-file ${entityId}: contract erpId=${contractErpId} not synced yet`,
            );
        }

        const sizeBytes = Number(payload.sizeBytes ?? 0);
        const downloadUrl = String(payload.downloadUrl ?? '') || null;
        const unchanged =
            existing?.status === 'downloaded' &&
            existing.contentHash === contentHash &&
            existing.contractErpId === contractErpId &&
            existing.fileName === fileName &&
            // A portal upload or delete may have removed the scan; the same content then comes back.
            existing.contractFileUuid !== null &&
            (await this.files.exists(ctx, existing.contractFileUuid));
        const refusal = noContract
            ? NO_CONTRACT_REFERENCE
            : sizeBytes > MAX_CONTRACT_FILE_BYTES
              ? 'file exceeds the size limit'
              : downloadUrl
                ? null
                : 'no download reference in the event';
        const status = unchanged ? 'downloaded' : refusal ? 'failed' : 'pending';
        await repo.save(
            repo.create({
                ...(existing ? { id: existing.id } : {}),
                entityId,
                version,
                contractErpId,
                fileName,
                mimeType: String(payload.mimeType ?? '') || null,
                sizeBytes: Math.min(sizeBytes, 2_147_483_647),
                contentHash,
                addedAt: date(payload.addedAt),
                downloadUrl,
                downloadUrlExpiresAt: date(payload.downloadUrlExpiresAt),
                isDeleted: false,
                status,
                contractFileUuid: existing?.contractFileUuid ?? null,
                lastError: status === 'failed' ? refusal : null,
            }),
        );
        if (status === 'failed') return inboundNoop(`contract-file ${entityId}: ${refusal}`);
        return inboundApplied(
            status === 'pending'
                ? [committed => this.sync.enqueue(committed, entityId)]
                : undefined,
        );
    }

    private async applyDeletion(
        ctx: RequestContext,
        entityId: string,
        version: string,
        existing: ContractFileErp | null,
    ): Promise<InboundOutcome> {
        const repo = this.connection.getRepository(ctx, ContractFileErp);
        const uuid = existing?.contractFileUuid ?? null;
        const removed = uuid ? await this.files.remove(ctx, uuid) : false;
        // The tombstone row is kept so an older upsert cannot bring the file back.
        await repo.save(
            repo.create({
                ...(existing ? { id: existing.id } : {}),
                entityId,
                version,
                isDeleted: true,
                status: existing?.status ?? 'failed',
                contractFileUuid: null,
                downloadUrl: null,
                lastError: null,
            }),
        );
        return inboundApplied(uuid && removed ? [() => this.files.discard(uuid)] : undefined);
    }
}
