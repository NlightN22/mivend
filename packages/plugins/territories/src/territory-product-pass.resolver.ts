import { Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    ControlRefreshService,
    type ControlRefreshStateDto,
} from './product/control-refresh.service';
import { ProductSizeService, type ProductSizeDto } from './product/product-size.service';

const READ = CustomPermission.ReadTerritories.Permission;

// What the background pass of product coverage last did.
@Resolver()
export class TerritoryProductPassResolver {
    constructor(
        private readonly controls: ControlRefreshService,
        private readonly size: ProductSizeService,
    ) {}

    @Query()
    @Allow(READ)
    productControlRefreshStates(@Ctx() ctx: RequestContext): Promise<ControlRefreshStateDto[]> {
        return this.controls.states(ctx);
    }

    @Query()
    @Allow(READ)
    territoryProductSize(@Ctx() ctx: RequestContext): Promise<ProductSizeDto | null> {
        return this.size.read(ctx);
    }
}
