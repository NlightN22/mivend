import {
    Injector,
    Order,
    OrderInterceptor,
    RequestContext,
    WillAddItemToOrderInput,
    WillAdjustOrderLineInput,
} from '@vendure/core';
import { CheckPolicyService } from '@mivend/plugin-checks';

import { ORDER_WAREHOUSE_STOCK } from '../order-warehouse-stock.check';
import { StockLevelService } from '../stock-level.service';

export const OVER_STOCK_REFUSED = 'The ordered quantity is not in stock now; reduce the quantity.';

// Refuses a cart quantity above stock only where the `cart` policy of the check says `block` (default: warn).
export class WarehouseStockCartInterceptor implements OrderInterceptor {
    private policies!: CheckPolicyService;
    private stock!: StockLevelService;

    init(injector: Injector): void {
        this.policies = injector.get(CheckPolicyService);
        this.stock = injector.get(StockLevelService);
    }

    willAddItemToOrder(
        ctx: RequestContext,
        order: Order,
        input: WillAddItemToOrderInput,
    ): Promise<void | string> {
        const variantId = input.productVariant.id;
        const inCart = (order.lines ?? [])
            .filter(l => String(l.productVariantId) === String(variantId))
            .reduce((sum, l) => sum + l.quantity, 0);
        return this.check(ctx, String(variantId), inCart + input.quantity);
    }

    willAdjustOrderLine(
        ctx: RequestContext,
        _order: Order,
        input: WillAdjustOrderLineInput,
    ): Promise<void | string> {
        if (input.quantity <= input.orderLine.quantity) return Promise.resolve();
        return this.check(ctx, String(input.orderLine.productVariantId), input.quantity);
    }

    private async check(
        ctx: RequestContext,
        variantId: string,
        quantity: number,
    ): Promise<void | string> {
        const { branchId, free } = await this.stock.getViewerReservable(ctx, [variantId]);
        const policy = await this.policies.resolve(ctx, ORDER_WAREHOUSE_STOCK, 'cart', branchId);
        if (!policy.enabled || policy.consequence !== 'block') return;
        if ((free.get(variantId) ?? 0) < quantity) return OVER_STOCK_REFUSED;
    }
}
