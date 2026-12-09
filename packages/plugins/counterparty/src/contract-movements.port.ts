import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

import type { Contract } from './entities/contract.entity';

export type ContractMovementsCheck = (ctx: RequestContext, contract: Contract) => Promise<boolean>;

// Another plugin registers whether a contract already has documents or settlements; until then none are known.
@Injectable()
export class ContractMovementsPort {
    private check: ContractMovementsCheck | null = null;

    register(check: ContractMovementsCheck): void {
        this.check = check;
    }

    hasMovements(ctx: RequestContext, contract: Contract): Promise<boolean> {
        return this.check ? this.check(ctx, contract) : Promise.resolve(false);
    }
}
