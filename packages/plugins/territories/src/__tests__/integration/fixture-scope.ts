import type { TransactionalConnection } from '@vendure/core';

import { ProductRuleRowsService } from '../../product/product-rule-rows.service';
import { ProductScopeReadService } from '../../product-scope/product-scope-read.service';
import { ProductScopeService } from '../../product-scope/product-scope.service';
import { ScopePinService } from '../../product-scope/scope-pin.service';

export interface ScopeServices {
    ruleRows: ProductRuleRowsService;
    ruleTail: [ScopePinService, ProductRuleRowsService];
    exposed: { scopes: ProductScopeService; scopeRead: ProductScopeReadService };
}

export const sequenceNumbering = (prefix: string): never => {
    let n = 0;
    return { next: async () => `${prefix}${String(++n).padStart(7, '0')}` } as never;
};

export function scopeServices(connection: TransactionalConnection): ScopeServices {
    const read = new ProductScopeReadService(connection);
    const ruleRows = new ProductRuleRowsService(read);
    return {
        ruleRows,
        ruleTail: [new ScopePinService(connection), ruleRows],
        exposed: {
            scopes: new ProductScopeService(connection, sequenceNumbering('002')),
            scopeRead: read,
        },
    };
}
