import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { localIsoDay } from '../contract-term';
import { ContractFile } from '../entities/contract-file.entity';
import { ContractFileRefusalError } from './contract-file-errors';
import { ContractFileService } from './contract-file.service';
import { AMENDMENT_KIND, SCAN_KIND, VERIFIED_SIGNED_COPY_SQL } from './contract-file-sql';

export const CONTRACT_FILE_ORIGINS = ['own-form', 'client-form'] as const;
export type ContractFileOrigin = (typeof CONTRACT_FILE_ORIGINS)[number];

export interface ContractFileConfirmInput {
    fileUuid: string;
    origin: string;
    signedOn: string;
    acknowledgeMismatch?: boolean | null;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function assertConfirmation(origin: string, signedOn: string, today = localIsoDay()): void {
    if (!(CONTRACT_FILE_ORIGINS as readonly string[]).includes(origin)) {
        throw new ContractFileRefusalError('invalidOrigin');
    }
    const valid =
        ISO_DAY.test(signedOn) &&
        !Number.isNaN(Date.parse(`${signedOn}T00:00:00Z`)) &&
        new Date(`${signedOn}T00:00:00Z`).toISOString().startsWith(signedOn);
    if (!valid || signedOn > today) throw new ContractFileRefusalError('invalidSignedOn');
}

@Injectable()
export class ContractFileConfirmService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly files: ContractFileService,
    ) {}

    // The first confirmation of a stored file; a second one is a correction.
    confirm(ctx: RequestContext, input: ContractFileConfirmInput): Promise<ContractFile> {
        return this.write(ctx, input, false);
    }

    correct(ctx: RequestContext, input: ContractFileConfirmInput): Promise<ContractFile> {
        return this.write(ctx, input, true);
    }

    async hasVerifiedSignedCopy(ctx: RequestContext, contractId: number): Promise<boolean> {
        const rows = await ctxQuery<Array<{ ok: boolean }>>(
            this.connection,
            ctx,
            `SELECT ${VERIFIED_SIGNED_COPY_SQL('$1')} AS ok`,
            [contractId],
        );
        return rows[0]?.ok === true;
    }

    // Same scope as uploading the scan; the journal records the change of the columns.
    private async write(
        ctx: RequestContext,
        input: ContractFileConfirmInput,
        correction: boolean,
    ): Promise<ContractFile> {
        assertConfirmation(input.origin, input.signedOn);
        const found = await this.connection
            .getRepository(ctx, ContractFile)
            .findOne({ where: { uuid: input.fileUuid } });
        if (!found) throw new ContractFileRefusalError('fileNotFound');
        await this.files.findWritableContract(ctx, String(found.contractId));
        const administratorId = await this.files.administratorIdOf(ctx);
        return withAggregateLock(
            this.connection,
            ctx,
            `contract-file:${found.contractId}`,
            async tx => {
                const repo = this.connection.getRepository(tx, ContractFile);
                const file = await repo.findOne({ where: { uuid: input.fileUuid } });
                if (!file) throw new ContractFileRefusalError('fileNotFound');
                if (!file.sha256 || ![SCAN_KIND, AMENDMENT_KIND].includes(file.kind)) {
                    throw new ContractFileRefusalError('notConfirmable');
                }
                if (correction && !file.confirmedAt)
                    throw new ContractFileRefusalError('notConfirmed');
                if (!correction && file.confirmedAt) {
                    throw new ContractFileRefusalError('alreadyConfirmed');
                }
                const mismatch = file.verificationStatus === 'mismatch';
                if (mismatch && !input.acknowledgeMismatch && !file.mismatchAcknowledged) {
                    throw new ContractFileRefusalError('mismatchNeedsAcknowledgement');
                }
                file.mismatchAcknowledged =
                    mismatch && (input.acknowledgeMismatch === true || file.mismatchAcknowledged);
                file.origin = input.origin;
                file.signedOn = input.signedOn;
                file.confirmedAt = new Date();
                file.confirmedByAdministratorId = administratorId;
                return repo.save(file);
            },
        );
    }
}
