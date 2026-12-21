import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { IsNull } from 'typeorm';
import { withAggregateLock } from 'shared';

import { loggerCtx } from '../types';
import { Contract } from '../entities/contract.entity';
import { ContractFile } from '../entities/contract-file.entity';
import { SCAN_KIND } from './contract-file-sql';
import { ContractFileStorageService } from './contract-file-storage.service';

export interface ErpContractFileInput {
    uuid: string;
    contractId: number;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    replacesUuid: string | null;
}

// Scans delivered by the ERP: no staff scope, and only rows without an uploader are ever removed.
@Injectable()
export class ContractStreamFileService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly storage: ContractFileStorageService,
    ) {}

    async findContractId(ctx: RequestContext, erpId: string): Promise<number | null> {
        const contract = await this.connection
            .getRepository(ctx, Contract)
            .findOne({ where: { erpId } });
        return contract ? Number(contract.id) : null;
    }

    async exists(ctx: RequestContext, uuid: string): Promise<boolean> {
        const file = await this.connection
            .getRepository(ctx, ContractFile)
            .findOne({ where: { uuid } });
        return file !== null;
    }

    // The bytes go in before any row refers to them; an unused uuid is dropped with discard().
    async writeBytes(uuid: string, data: Buffer): Promise<void> {
        await this.storage.write(uuid, data);
    }

    // Returns the replaced uuid; the caller discards its bytes after the commit.
    async attach(ctx: RequestContext, input: ErpContractFileInput): Promise<string | null> {
        const { replacesUuid, ...file } = input;
        return withAggregateLock(
            this.connection,
            ctx,
            `contract-file:${file.contractId}`,
            async tx => {
                const removed = replacesUuid ? await this.remove(tx, replacesUuid) : false;
                const repo = this.connection.getRepository(tx, ContractFile);
                await repo.save(
                    repo.create({
                        ...file,
                        kind: SCAN_KIND,
                        amendmentId: null,
                        subjectType: null,
                        subjectUuid: null,
                        uploadedByAdministratorId: null,
                    }),
                );
                return removed ? replacesUuid : null;
            },
        );
    }

    async remove(ctx: RequestContext, uuid: string): Promise<boolean> {
        const result = await this.connection
            .getRepository(ctx, ContractFile)
            .delete({ uuid, uploadedByAdministratorId: IsNull() });
        return (result.affected ?? 0) > 0;
    }

    // A file left behind is only storage garbage, so a failed removal is logged, not raised.
    async discard(uuid: string): Promise<void> {
        try {
            await this.storage.remove(uuid);
        } catch (e) {
            Logger.error(`Could not remove contract file ${uuid}: ${String(e)}`, loggerCtx);
        }
    }
}
