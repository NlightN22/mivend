import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';

import { TerritoryReadService } from '../territory-read.service';
import type { ProductConflictDto } from './product-rule-types';
import { ProductSliceService } from './product-slice.service';

@Injectable()
export class ProductConflictsService {
    constructor(
        private readonly read: TerritoryReadService,
        private readonly slices: ProductSliceService,
    ) {}

    async list(
        ctx: RequestContext,
        territoryId: number,
    ): Promise<{ items: ProductConflictDto[]; totalItems: number }> {
        if (!(await this.read.get(ctx, territoryId))) return { items: [], totalItems: 0 };
        const found = await this.slices.currentConflicts(ctx, territoryId);
        return { items: found.items, totalItems: found.total };
    }
}
