import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';

import { NumberingService } from '@mivend/plugin-numbering';
import { nonCreditContractTypes } from './contract-credit-types';
import { ContractErpMirrorService } from './contract-erp-mirror.service';
import { Contract } from './entities/contract.entity';
import { reopenIfExtended } from './contract-reopen';
import { localIsoDay } from './contract-term';
import { chooseOrderContract } from './order-contract-rule';
import { loggerCtx } from './types';
import { findBounded, withAggregateLock } from 'shared';
import { IsNull, Not } from 'typeorm';

// Fields from the `contract` Kafka stream (ContractChanged, issue #105) — `undefined` means "not
// sent, leave unchanged" on update, mirroring CounterpartyService.upsertActiveState.
const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// The ERP fills the echoed uuid freely for contracts it created itself: only a canonical uuid may reach the uuid column.
export function canonicalUuid(value: unknown): string | null {
    const lower = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return CANONICAL_UUID.test(lower) ? lower : null;
}

export interface ContractStreamFields {
    name: string | null;
    counterpartyId: string;
    organizationId: string;
    priceTypeId: string;
    isActive: boolean;
    creditLimit?: string | null;
    currency?: string | null;
    // Always resolved by the caller (proto3 zero-value omission — absent means false/null, never
    // "leave unchanged"), same treatment as isActive above.
    controlledIndividually: boolean;
    debtDaysLimit: number | null;
    contractKind: string;
    paymentKind?: string | null;
    paymentDelayDays: number | null;
    contractType: string;
    isCustomerContract?: boolean;
    brandManufacturerId?: string | null;
    // Calendar days; null when the ERP has none. There is no term start in the stream.
    contractDate?: string | null;
    validTo?: string | null;
    externalUuid?: string | null;
}

@Injectable()
export class ContractService {
    constructor(
        private connection: TransactionalConnection,
        private mirror: ContractErpMirrorService,
        private numbering: NumberingService,
    ) {}

    // Mirrors CounterpartyService.upsertActiveState — a new erpId with no name is deferred, not
    // created; an already-known row still gets updated.
    async upsertActiveState(
        ctx: RequestContext,
        erpId: string,
        fields: ContractStreamFields,
    ): Promise<void> {
        await this.mirror.write(ctx, erpId, {
            name: fields.name,
            organizationId: fields.organizationId,
            priceTypeId: fields.priceTypeId,
            isActive: fields.isActive,
            contractKind: fields.contractKind,
            paymentKind: fields.paymentKind,
            paymentDelayDays: fields.paymentDelayDays,
            currency: fields.currency,
            brandManufacturerId: fields.brandManufacturerId,
        });
        // One writer per erpId decides find, claim and insert, so a second echo sees the first one's row.
        await withAggregateLock(this.connection, ctx, `contract-erp:${erpId}`, async tx => {
            const repo = this.connection.getRepository(tx, Contract);
            const known =
                (await repo.findOne({ where: { erpId }, select: { id: true } })) ??
                (canonicalUuid(fields.externalUuid)
                    ? await this.claimPortalRow(tx, erpId, fields)
                    : null);
            if (known) {
                await withAggregateLock(this.connection, tx, `contract:${known.id}`, inner =>
                    this.applyToKnown(inner, known.id, fields),
                );
                return;
            }
            if (!fields.name) return;
            await repo.save(
                repo.create({
                    erpId,
                    number: await this.numbering.next(tx, 'contract'),
                    name: fields.name,
                    counterpartyId: fields.counterpartyId,
                    organizationId: fields.organizationId,
                    priceTypeId: fields.priceTypeId,
                    isActive: fields.isActive,
                    contractKind: fields.contractKind,
                    contractType: fields.contractType,
                    isCustomerContract: fields.isCustomerContract ?? null,
                    creditLimit: fields.creditLimit ?? null,
                    currency: fields.currency ?? null,
                    controlledIndividually: fields.controlledIndividually,
                    debtDaysLimit: fields.debtDaysLimit,
                    paymentKind: fields.paymentKind ?? null,
                    paymentDelayDays: fields.paymentDelayDays,
                    brandManufacturerId: fields.brandManufacturerId ?? null,
                    contractDate: fields.contractDate ?? null,
                    validTo: fields.validTo ?? null,
                }),
            );
            Logger.verbose(`Created contract erpId=${erpId} from Kafka stream`, loggerCtx);
        });
    }

    // The ERP echoes the uuid of a contract mivend created: that row, still without an erpId, becomes the ERP's contract
    // instead of getting a second row. Another counterparty's contract is never claimed.
    private async claimPortalRow(
        ctx: RequestContext,
        erpId: string,
        fields: ContractStreamFields,
    ): Promise<{ id: ID } | null> {
        const repo = this.connection.getRepository(ctx, Contract);
        const candidate = await repo.findOne({
            where: { uuid: canonicalUuid(fields.externalUuid) as string, erpId: IsNull() },
            select: { id: true },
        });
        if (!candidate) return null;
        return withAggregateLock(this.connection, ctx, `contract:${candidate.id}`, async tx => {
            const row = await this.connection
                .getRepository(tx, Contract)
                .findOne({ where: { id: candidate.id } });
            if (row?.erpId === erpId) return { id: row.id };
            if (!row || row.erpId !== null || row.counterpartyId !== fields.counterpartyId) {
                Logger.verbose(
                    `Echoed uuid of contract ${candidate.id} not matched to erpId=${erpId}: the row belongs elsewhere`,
                    loggerCtx,
                );
                return null;
            }
            row.erpId = erpId;
            await this.connection.getRepository(tx, Contract).save(row);
            Logger.verbose(
                `Contract ${row.uuid} matched to erpId=${erpId} by the echoed uuid`,
                loggerCtx,
            );
            return { id: row.id };
        });
    }

    // Under the contract lock, so a portal edit that committed meanwhile is seen as version > 0.
    private async applyToKnown(
        ctx: RequestContext,
        id: ID,
        fields: ContractStreamFields,
    ): Promise<void> {
        const repo = this.connection.getRepository(ctx, Contract);
        const entity = await repo.findOneOrFail({ where: { id } });
        // A contract edited in mivend (version > 0) keeps its portal-owned fields; the ERP writes its own.
        if (entity.version === 0) this.applyPortalOwned(entity, fields);
        // An ERP deletion mark always lands; an ERP active flag never re-activates an edited contract.
        else if (!fields.isActive) entity.isActive = false;
        if (fields.isCustomerContract !== undefined) {
            entity.isCustomerContract = fields.isCustomerContract;
        }
        if (fields.creditLimit !== undefined) entity.creditLimit = fields.creditLimit;
        entity.controlledIndividually = fields.controlledIndividually;
        entity.debtDaysLimit = fields.debtDaysLimit;
        // Never edited in mivend, so the ERP value lands even on an edited contract.
        if (fields.contractType) entity.contractType = fields.contractType;
        entity.creditChangeVersion = null;
        await repo.save(entity);
        await reopenIfExtended(this.connection, ctx, entity, localIsoDay());
    }

    private applyPortalOwned(entity: Contract, fields: ContractStreamFields): void {
        entity.counterpartyId = fields.counterpartyId;
        if (fields.name) entity.name = fields.name;
        entity.organizationId = fields.organizationId;
        entity.priceTypeId = fields.priceTypeId;
        entity.isActive = fields.isActive;
        entity.contractKind = fields.contractKind;
        if (fields.currency !== undefined) entity.currency = fields.currency;
        if (fields.paymentKind !== undefined) entity.paymentKind = fields.paymentKind;
        entity.paymentDelayDays = fields.paymentDelayDays;
        if (fields.brandManufacturerId !== undefined) {
            entity.brandManufacturerId = fields.brandManufacturerId;
        }
        if (fields.contractDate !== undefined) entity.contractDate = fields.contractDate;
        if (fields.validTo !== undefined) entity.validTo = fields.validTo;
    }

    async findByErpId(ctx: RequestContext, erpId: string): Promise<Contract | null> {
        return this.connection.getRepository(ctx, Contract).findOne({ where: { erpId } });
    }

    // Issue #102: resolves a Contract by its mivend internal id for a GraphQL ID input arg.
    // No visibility filter — callers must constrain results by an already-visible Counterparty.
    async findById(ctx: RequestContext, id: ID): Promise<Contract | null> {
        return this.connection.getRepository(ctx, Contract).findOne({ where: { id } });
    }

    async findActiveForCounterparty(
        ctx: RequestContext,
        counterpartyId: ID,
    ): Promise<Array<Contract & { erpId: string }>> {
        const rows = await findBounded(this.connection.getRepository(ctx, Contract), {
            where: { counterpartyId: String(counterpartyId), isActive: true, erpId: Not(IsNull()) },
            order: { name: 'ASC', erpId: 'ASC' },
        });
        const nonCredit = await nonCreditContractTypes(this.connection, ctx);
        return rows.filter(c => !c.finishedOn && !nonCredit.has(c.contractType)) as Array<
            Contract & { erpId: string }
        >;
    }

    // A non-credit contract takes no orders: its orders would sit outside the credit figures.
    async takesOrders(ctx: RequestContext, contract: Contract): Promise<boolean> {
        if (contract.finishedOn) return false;
        return !(await nonCreditContractTypes(this.connection, ctx)).has(contract.contractType);
    }

    // Settlement shows only isCustomerContract IS TRUE contracts; null is never a customer contract.
    async findActiveCustomerContracts(
        ctx: RequestContext,
        counterpartyId: ID,
    ): Promise<Array<Contract & { erpId: string }>> {
        return findBounded(this.connection.getRepository(ctx, Contract), {
            where: {
                counterpartyId: String(counterpartyId),
                isActive: true,
                isCustomerContract: true,
                erpId: Not(IsNull()),
            },
            order: { name: 'ASC', erpId: 'ASC' },
        }) as Promise<Array<Contract & { erpId: string }>>;
    }

    async resolveOrderContract(
        ctx: RequestContext,
        counterparty: { id: ID; mainContractId: string | null },
        selectedErpId: string | null | undefined,
    ): Promise<(Contract & { erpId: string }) | null> {
        const [selected, main] = await Promise.all([
            selectedErpId ? this.findByErpId(ctx, selectedErpId) : null,
            counterparty.mainContractId ? this.findByErpId(ctx, counterparty.mainContractId) : null,
        ]);
        const counterpartyId = String(counterparty.id);
        const nonCredit = await nonCreditContractTypes(this.connection, ctx);
        const usable = (c: Contract | null): Contract | null =>
            c && !c.finishedOn && !nonCredit.has(c.contractType) ? c : null;
        const settled = chooseOrderContract(counterpartyId, usable(selected), usable(main));
        if (settled) return settled;
        const candidates = await this.findActiveForCounterparty(ctx, counterparty.id);
        return chooseOrderContract(counterpartyId, null, null, candidates);
    }

    // A tombstone never carries a counterpartyId either — deactivate by erpId only, never look up
    // or overwrite other fields (same class of bug as the point-of-sale #100 tombstone fix).
    async deactivateTombstone(ctx: RequestContext, erpId: string): Promise<boolean> {
        const repo = this.connection.getRepository(ctx, Contract);
        const entity = await repo.findOne({ where: { erpId } });
        if (!entity) return false;
        entity.isActive = false;
        await repo.save(entity);
        return true;
    }
}
