import type { Injector, OrderProcess, OrderState } from '@vendure/core';
import {
    EntityHydrator,
    OrderLine,
    ProductVariant,
    TransactionalConnection,
    TranslatorService,
} from '@vendure/core';

import { PackagingPolicyService } from './packaging-policy.service';

const MAX_LINES = 2000;

let connection: TransactionalConnection;
let packaging: PackagingPolicyService;
let hydrator: EntityHydrator;
let translator: TranslatorService;

export const packChangedMessage = (name: string, step: number): string =>
    `"${name}": the pack size changed, adjust the quantity to a multiple of ${step}`;

// The cart refuses a wrong quantity when a line is added or changed; a pack that changed since then is caught again
// when the order moves to payment, the same rule through the same service (docs/order-flow.md).
export const multiplicityOrderProcess: OrderProcess<OrderState> = {
    init(injector: Injector) {
        connection = injector.get(TransactionalConnection);
        packaging = injector.get(PackagingPolicyService);
        hydrator = injector.get(EntityHydrator);
        translator = injector.get(TranslatorService);
    },
    async onTransitionStart(fromState, toState, { ctx, order }) {
        const placement = toState === 'ArrangingPayment' && fromState === 'AddingItems';
        const payment =
            fromState === 'ArrangingPayment' &&
            (toState === 'PaymentAuthorized' || toState === 'PaymentSettled');
        // Server-side replays (order sync) drive the same transitions for orders already paid elsewhere.
        if (ctx.apiType !== 'shop' || (!placement && !payment)) return;
        const lines = await connection.getRepository(ctx, OrderLine).find({
            where: { order: { id: order.id } },
            relations: ['productVariant'],
            take: MAX_LINES,
        });
        if (!lines.length) return;
        const variants = lines.map(l => l.productVariant as ProductVariant);
        const steps = await packaging.requiredMultiples(
            ctx,
            variants,
            order.customerId,
            order.customFields?.branchId ?? null,
        );
        const wrong = lines.find(
            l => l.quantity % (steps.get(String(l.productVariantId)) ?? 1) !== 0,
        );
        if (!wrong) return;
        const variant = wrong.productVariant as ProductVariant;
        await hydrator.hydrate(ctx, variant, { relations: ['translations'] });
        return packChangedMessage(
            translator.translate(variant, ctx).name,
            steps.get(String(wrong.productVariantId)) ?? 1,
        );
    },
};
