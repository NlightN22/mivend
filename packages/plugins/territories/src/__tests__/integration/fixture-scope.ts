import type { TransactionalConnection } from '@vendure/core';

import { ProductRuleRowsService } from '../../product/product-rule-rows.service';
import { ProductScopeReadService } from '../../product-scope/product-scope-read.service';
import { ProductScopeService } from '../../product-scope/product-scope.service';
import { ScopePinService } from '../../product-scope/scope-pin.service';

export interface ScopeServices {
    scopes: ProductScopeService;
    scopeRead: ProductScopeReadService;
    pins: ScopePinService;
    ruleRows: ProductRuleRowsService;
}

export function scopeServices(connection: TransactionalConnection): ScopeServices {
    let n = 0;
    const numbering = { next: async () => `002${String(++n).padStart(7, '0')}` } as never;
    const read = new ProductScopeReadService(connection);
    return {
        scopes: new ProductScopeService(connection, numbering),
        scopeRead: read,
        pins: new ScopePinService(connection),
        ruleRows: new ProductRuleRowsService(read),
    };
}
