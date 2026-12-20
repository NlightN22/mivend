import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

import type { ContractCloseReason } from './contract-close-rules';
import type { Contract } from './entities/contract.entity';

// Another plugin's open state on a contract; while `isOpen` answers true the contract is not finished.
export interface ContractDependent {
    reason: ContractCloseReason;
    isOpen(ctx: RequestContext, contract: Contract): Promise<boolean>;
}

@Injectable()
export class ContractDependentRegistry {
    private readonly dependents = new Map<ContractCloseReason, ContractDependent>();

    register(dependent: ContractDependent): void {
        if (this.dependents.has(dependent.reason))
            throw new Error(`Duplicate contract dependent ${dependent.reason}`);
        this.dependents.set(dependent.reason, dependent);
    }

    async openReasons(ctx: RequestContext, contract: Contract): Promise<ContractCloseReason[]> {
        const found: ContractCloseReason[] = [];
        for (const dependent of this.dependents.values()) {
            if (await dependent.isOpen(ctx, contract)) found.push(dependent.reason);
        }
        return found;
    }
}
