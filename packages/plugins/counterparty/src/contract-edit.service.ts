import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import {
    EventBus,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { AccessScopeService, PriceTypeAccessService } from '@mivend/plugin-access-control';
import { NumberingService } from '@mivend/plugin-numbering';
import { findBounded, withAggregateLock } from 'shared';

import { CounterpartyService } from './counterparty.service';
import { ContractMovementsPort } from './contract-movements.port';
import {
    assertValidForCreate,
    assertValidRenewal,
    assertValidValues,
    type ContractCreateInput,
    type ContractUpdateInput,
} from './contract-edit-validation';
import { buildAmendmentDiff } from './contract-amendment';
import { noAutoRenewalContractTypes, nonCreditContractTypes } from './contract-credit-types';
import {
    EQUIPMENT_FIELDS,
    assertValidEquipment,
    hasEquipment,
    normalizeEquipment,
} from './contract-equipment-fields';
import {
    LEGAL_FIELDS,
    assertValidLegal,
    normalizeLegal,
    type ContractLegalInput,
} from './contract-legal-fields';
import { ContractAmendmentService } from './contract-amendment.service';
import { assertValidTerm, localIsoDay } from './contract-term';
import { defaultPriceTypeExternalId } from './contract-default-price-type';
import { ContractVersionedEvent } from './contract-versioned.event';
import { ContractReferenceService } from './contract-reference.service';
import { ContractSettingsService } from './contract-settings.service';
import { Contract } from './entities/contract.entity';
import { Counterparty } from './entities/counterparty.entity';

function changed(next: string | null | undefined, current: string | null): string | null {
    return next != null && next !== current ? next : null;
}

const NOT_FOUND = 'Contract not found';
const IMMUTABLE_WITH_MOVEMENTS = [
    'counterpartyId',
    'organizationId',
    'settlementMode',
    'currency',
    'contractKind',
] as const;
const PLAIN_FIELDS = [
    'name',
    'contractDate',
    'validFrom',
    'validTo',
    'priceTypeId',
    'paymentKind',
    'paymentDelayDays',
    'brandManufacturerId',
    'isActive',
    'autoRenewal',
    'renewalNoticeDays',
] as const;

// The only place a contract's version moves; credit fields are never touched here (ERP-owned).
@Injectable()
export class ContractEditService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
        private readonly accessScope: AccessScopeService,
        private readonly numbering: NumberingService,
        private readonly movements: ContractMovementsPort,
        private readonly settings: ContractSettingsService,
        private readonly references: ContractReferenceService,
        private readonly priceTypes: PriceTypeAccessService,
        private readonly amendments: ContractAmendmentService,
        private readonly eventBus: EventBus,
    ) {}

    async listForCounterparty(ctx: RequestContext, counterpartyId: ID): Promise<Contract[]> {
        await this.visibleCounterparty(ctx, counterpartyId, true);
        return findBounded(this.connection.getRepository(ctx, Contract), {
            where: { counterpartyId: String(counterpartyId) },
            order: { name: 'ASC', id: 'ASC' },
        });
    }

    async findVisible(ctx: RequestContext, id: ID, withTeam = false): Promise<Contract | null> {
        const contract = await this.connection
            .getRepository(ctx, Contract)
            .findOne({ where: { id } });
        if (!contract) return null;
        return (await this.counterparties.findOneVisible(ctx, contract.counterpartyId, withTeam))
            ? contract
            : null;
    }

    async create(ctx: RequestContext, input: ContractCreateInput): Promise<Contract> {
        assertValidForCreate(input);
        assertValidTerm(input.validFrom, input.validTo, await this.settings.maxTermMonths(ctx));
        const counterparty = await this.writableCounterparty(ctx, input.counterpartyId);
        await this.references.assertKnown(ctx, input);
        await this.assertPriceTypeAllowed(ctx, input.priceTypeId);
        return this.connection.withTransaction(ctx, async tx => {
            const repo = this.connection.getRepository(tx, Contract);
            const created = await repo.save(
                repo.create({
                    number: await this.numbering.next(tx, 'contract'),
                    version: 1,
                    erpId: null,
                    counterpartyId: String(counterparty.id),
                    name: input.name.trim(),
                    organizationId: input.organizationId,
                    contractDate: input.contractDate,
                    validFrom: input.validFrom,
                    validTo: input.validTo,
                    priceTypeId: input.priceTypeId,
                    paymentKind: input.paymentKind,
                    contractType: input.contractType,
                    contractKind: input.contractKind,
                    settlementMode: input.settlementMode,
                    currency: input.currency,
                    paymentDelayDays: input.paymentDelayDays ?? null,
                    brandManufacturerId: input.brandManufacturerId ?? null,
                    isActive: input.isActive ?? true,
                    autoRenewal: false,
                    renewalNoticeDays: null,
                    equipmentValueMinor: null,
                    equipmentWriteOffPercent: null,
                    creditLimit: null,
                    effectiveCreditLimit: null,
                    controlledIndividually: null,
                    debtDaysLimit: null,
                    isCustomerContract: null,
                    finishedOn: null,
                    closeBlockers: null,
                }),
            );
            this.eventBus.publish(new ContractVersionedEvent(tx, created.uuid, created.version));
            return created;
        });
    }

    async update(ctx: RequestContext, input: ContractUpdateInput): Promise<Contract> {
        const visible = await this.findVisible(ctx, input.id);
        if (!visible) throw new UserInputError(NOT_FOUND);
        assertValidValues(input);
        return withAggregateLock(this.connection, ctx, `contract:${visible.id}`, async tx => {
            const repo = this.connection.getRepository(tx, Contract);
            const contract = await repo.findOne({ where: { id: visible.id } });
            if (!contract) throw new UserInputError(NOT_FOUND);
            await this.writableCounterparty(tx, contract.counterpartyId);
            if (contract.finishedOn) throw new UserInputError('The contract is finished');
            if (input.expectedVersion != null && input.expectedVersion !== contract.version) {
                throw new UserInputError('The contract was changed by someone else, reload it');
            }
            await this.references.assertKnown(tx, {
                organizationId: changed(input.organizationId, contract.organizationId),
                priceTypeId: changed(input.priceTypeId, contract.priceTypeId),
                currency: changed(input.currency, contract.currency),
            });
            await this.assertPriceTypeAllowed(tx, changed(input.priceTypeId, contract.priceTypeId));
            await this.assertImmutableUnchanged(tx, contract, input);
            const before = { ...contract } as unknown as Record<string, unknown>;
            const legal = normalizeLegal(input);
            assertValidLegal({ ...contract, ...legal } as ContractLegalInput);
            Object.assign(contract, legal, normalizeEquipment(input));
            for (const key of [...PLAIN_FIELDS, ...IMMUTABLE_WITH_MOVEMENTS]) {
                const value = input[key];
                if (value !== undefined && value !== null) {
                    (contract as unknown as Record<string, unknown>)[key] =
                        key === 'counterpartyId' ? String(value) : value;
                }
            }
            if (input.paymentDelayDays === null) contract.paymentDelayDays = null;
            if (input.brandManufacturerId === null) contract.brandManufacturerId = null;
            if (input.autoRenewal === false) contract.renewalNoticeDays = null;
            if (input.renewalNoticeDays === null) contract.renewalNoticeDays = null;
            assertValidRenewal(contract.autoRenewal, contract.renewalNoticeDays);
            if (
                input.autoRenewal === true &&
                (await noAutoRenewalContractTypes(this.connection, tx)).has(contract.contractType)
            ) {
                throw new UserInputError('Auto-renewal is not provided for this contract type');
            }
            if (hasEquipment(contract)) {
                assertValidEquipment(contract, await nonCreditContractTypes(this.connection, tx));
            }
            if (input.validFrom != null || input.validTo != null) {
                assertValidTerm(
                    contract.validFrom,
                    contract.validTo,
                    await this.settings.maxTermMonths(tx),
                );
            }
            const diff = buildAmendmentDiff(
                before,
                contract as unknown as Record<string, unknown>,
                [
                    ...PLAIN_FIELDS,
                    ...IMMUTABLE_WITH_MOVEMENTS,
                    ...LEGAL_FIELDS,
                    ...EQUIPMENT_FIELDS,
                ],
            );
            contract.version += 1;
            const saved = await repo.save(contract);
            this.eventBus.publish(new ContractVersionedEvent(tx, saved.uuid, saved.version));
            if (diff) {
                await this.amendments.append(tx, {
                    ...diff,
                    contractId: Number(contract.id),
                    type: 'terms-change',
                    effectiveFrom: localIsoDay(),
                    reason: input.reason,
                });
            }
            return saved;
        });
    }

    private async assertImmutableUnchanged(
        ctx: RequestContext,
        contract: Contract,
        input: ContractUpdateInput,
    ): Promise<void> {
        const changed = IMMUTABLE_WITH_MOVEMENTS.filter(key => {
            const value = input[key];
            return value != null && String(value) !== String(contract[key]);
        });
        if (changed.length === 0) return;
        if (changed.includes('counterpartyId') && input.counterpartyId) {
            await this.writableCounterparty(ctx, input.counterpartyId);
        }
        if (await this.movements.hasMovements(ctx, contract)) {
            throw new UserInputError(
                `The contract has documents or settlements, these fields cannot change: ${changed.join(', ')}`,
            );
        }
    }

    async defaultPriceType(ctx: RequestContext, counterpartyId: ID): Promise<string | null> {
        const counterparty = await this.visibleCounterparty(ctx, counterpartyId);
        const id = await defaultPriceTypeExternalId(this.connection, ctx, Number(counterparty.id));
        return id && (await this.priceTypes.isExternalIdAllowed(ctx, id)) ? id : null;
    }

    private async assertPriceTypeAllowed(
        ctx: RequestContext,
        externalId: string | null,
    ): Promise<void> {
        if (externalId && !(await this.priceTypes.isExternalIdAllowed(ctx, externalId))) {
            throw new ForbiddenError();
        }
    }

    private async visibleCounterparty(
        ctx: RequestContext,
        id: ID,
        withTeam = false,
    ): Promise<Counterparty> {
        const counterparty = await this.counterparties.findOneVisible(ctx, id, withTeam);
        if (!counterparty) throw new UserInputError('Counterparty not found');
        return counterparty;
    }

    async setEdoId(ctx: RequestContext, id: ID, edoId: string | null): Promise<Counterparty> {
        const counterparty = await this.writableCounterparty(ctx, id);
        const value = edoId?.trim() ?? '';
        if (value.length > 200) throw new UserInputError('The EDO id is too long');
        counterparty.edoId = value === '' ? null : value;
        return this.connection.getRepository(ctx, Counterparty).save(counterparty);
    }

    async writableCounterparty(ctx: RequestContext, id: ID): Promise<Counterparty> {
        const counterparty = await this.visibleCounterparty(ctx, id);
        await this.accessScope.assertCounterpartyWritable(ctx, counterparty);
        return counterparty;
    }
}
