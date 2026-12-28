import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { withAggregateLock } from 'shared';

import { ContractErp } from './entities/contract-erp.entity';

export type ContractMirrorFields = Partial<
    Omit<ContractErp, 'id' | 'erpId' | 'createdAt' | 'updatedAt'>
>;

// The only writer of contract_erp, called by the stream handler with exactly what the event carried.
@Injectable()
export class ContractErpMirrorService {
    constructor(private readonly connection: TransactionalConnection) {}

    // undefined keeps the mirrored value (a partial event); null stores that the ERP sent it empty.
    async write(ctx: RequestContext, erpId: string, fields: ContractMirrorFields): Promise<void> {
        await withAggregateLock(this.connection, ctx, `contract-erp:${erpId}`, async tx => {
            const repo = this.connection.getRepository(tx, ContractErp);
            const row = (await repo.findOne({ where: { erpId } })) ?? repo.create({ erpId });
            for (const [key, value] of Object.entries(fields)) {
                if (value !== undefined) (row as unknown as Record<string, unknown>)[key] = value;
            }
            await repo.save(row);
        });
    }
}
