import { Injectable, Logger } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import {
    ContractService,
    CounterpartyService,
    canonicalUuid,
    PowerOfAttorneyErpService,
} from '@mivend/plugin-counterparty';
import { localIsoDay } from 'shared';
import { OrderCheckStaleService } from '@mivend/plugin-reservation';
import { SettlementPendingService } from '@mivend/plugin-settlement';

import { CurrencyResolver } from '../currency-resolver.service';
import { MissingReferenceError } from '../types';
import { powerOfAttorneyItems } from './contract-power-of-attorney';
import { str, time } from './erp-document-payload';
import { inboundApplied, inboundNoop } from './inbound-stream-handler';
import type { InboundOutcome, InboundStreamHandler } from './inbound-stream-handler';

const loggerCtx = 'IntegrationContractHandler';

const day = (value: unknown): string | null => {
    const at = time(value);
    // ERP typos such as year 0019 are not a date: Postgres rejects the unpadded year.
    return at && at.getFullYear() >= 1900 ? localIsoDay(at) : null;
};

// Applies Integration Service's `contract` stream (ContractChanged, issue #105). Field-by-field
// accounting: docs/ai/erp-streams-map.md's `contract` row.
@Injectable()
export class ContractStreamHandler implements InboundStreamHandler {
    constructor(
        private readonly contractService: ContractService,
        private readonly counterpartyService: CounterpartyService,
        private readonly settlementPending: SettlementPendingService,
        private readonly orderCheckStale: OrderCheckStaleService,
        private readonly powersOfAttorney: PowerOfAttorneyErpService,
        private readonly currencies: CurrencyResolver,
    ) {}

    async apply(
        ctx: RequestContext,
        entityId: string,
        payload: Record<string, unknown>,
    ): Promise<InboundOutcome> {
        const name = payload.name ? String(payload.name) : null;

        // Tombstone: no name, no reliable counterpartyId — deactivate-only, no lookup or field
        // write (docs/ai/erp-streams-map.md's `contract` field accounting).
        if (!name) {
            await this.powersOfAttorney.markContractDeleted(ctx, entityId);
            const matched = await this.contractService.deactivateTombstone(ctx, entityId);
            if (matched) {
                await this.orderCheckStale.requestForContract(ctx, entityId);
                this.orderCheckStale.drainSoon();
            }
            Logger.verbose(
                `contract ${entityId}: tombstone — deactivated if a row existed`,
                loggerCtx,
            );
            return matched
                ? inboundApplied()
                : inboundNoop(`contract ${entityId}: tombstone for an unknown contract`);
        }

        const isActive = payload.isActive === true && payload.isDeleted !== true;
        // Proto3 zero-value omission (docs/ai/erp-streams-map.md) — absent means false/null.
        const controlledIndividually = payload.controlledIndividually === true;
        const debtDaysLimit =
            typeof payload.debtDaysLimit === 'number' ? payload.debtDaysLimit : null;
        const paymentDelayDays =
            typeof payload.paymentDelayDays === 'number' ? payload.paymentDelayDays : null;

        const counterpartyErpId = String(payload.counterpartyId ?? '');
        const counterparty = await this.counterpartyService.findByErpId(ctx, counterpartyErpId);
        if (!counterparty) {
            // Ordinary eventual-consistency race (Kafka gives no cross-topic ordering guarantee)
            // — retryable, same as every other sibling handler's cross-entity dependency.
            throw new MissingReferenceError(
                `contract ${entityId}: counterparty erpId=${counterpartyErpId} not synced yet`,
            );
        }

        await this.contractService.upsertActiveState(ctx, entityId, {
            contractDate: day(payload.contractDate),
            validTo: day(payload.validUntil),
            name,
            counterpartyId: String(counterparty.id),
            organizationId: String(payload.organizationId ?? ''),
            priceTypeId: String(payload.priceTypeId ?? ''),
            isActive,
            contractKind: String(payload.contractKind ?? ''),
            contractType: String(payload.contractType ?? ''),
            isCustomerContract: payload.isCustomerContract === true,
            creditLimit:
                'creditLimit' in payload
                    ? ((payload.creditLimit as string | null) ?? null)
                    : undefined,
            currency:
                'currencyId' in payload
                    ? await this.currencies.codeOf(ctx, `contract ${entityId}`, payload.currencyId)
                    : undefined,
            controlledIndividually,
            externalUuid: canonicalUuid(payload.externalUuid),
            debtDaysLimit,
            paymentKind:
                'paymentKind' in payload
                    ? ((payload.paymentKind as string | null) ?? null)
                    : undefined,
            paymentDelayDays,
            brandManufacturerId:
                'brandManufacturerId' in payload
                    ? ((payload.brandManufacturerId as string | null) ?? null)
                    : undefined,
        });
        await this.powersOfAttorney.replaceForContract(ctx, {
            contractId: entityId,
            counterpartyId: counterpartyErpId,
            organizationId: str(payload.organizationId),
            isDeleted: payload.isDeleted === true,
            items: powerOfAttorneyItems(payload),
        });
        const stored = await this.contractService.findByErpId(ctx, entityId);
        if (stored) await this.settlementPending.attachContract(ctx, entityId, String(stored.id));
        await this.orderCheckStale.requestForContract(ctx, entityId);
        this.orderCheckStale.drainSoon();
        Logger.verbose(`Upserted contract erpId=${entityId}`, loggerCtx);
        return inboundApplied();
    }
}
