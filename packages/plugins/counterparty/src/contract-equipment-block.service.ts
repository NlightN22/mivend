import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { In, IsNull, Not } from 'typeorm';
import { findBounded } from 'shared';

import { consumedOf } from './commitment-consumed';
import { localIsoDay } from './contract-term';
import {
    ContractConsumptionPort,
    ContractConsumptionUnavailableError,
} from './contract-consumption.port';
import { equipmentWriteOff } from './equipment-writeoff';
import { Contract } from './entities/contract.entity';
import { Counterparty } from './entities/counterparty.entity';

export interface EquipmentBlock {
    contractId: string;
    contractNumber: string;
    counterpartyId: string;
    currency: string | null;
    brandManufacturerId: string | null;
    valueMinor: string;
    writeOffPercent: string;
    validFrom: string | null;
    validTo: string | null;
    state: 'OK' | 'UNAVAILABLE';
    turnoverMinor: string | null;
    writtenOffMinor: string | null;
    remainingMinor: string | null;
    termEnded: boolean;
    shortfallMinor: string | null;
}

const asText = (value: number | null): string | null => (value === null ? null : String(value));

function blockOf(c: Contract, today: string, turnoverMinor: number | null): EquipmentBlock {
    const base = {
        contractId: String(c.id),
        contractNumber: c.number,
        counterpartyId: c.counterpartyId,
        currency: c.currency,
        brandManufacturerId: c.brandManufacturerId,
        valueMinor: c.equipmentValueMinor as string,
        writeOffPercent: c.equipmentWriteOffPercent as string,
        validFrom: c.validFrom,
        validTo: c.validTo,
    };
    if (turnoverMinor === null || !c.validTo) {
        return {
            ...base,
            state: 'UNAVAILABLE',
            turnoverMinor: null,
            writtenOffMinor: null,
            remainingMinor: null,
            termEnded: Boolean(c.validTo && c.validTo < today),
            shortfallMinor: null,
        };
    }
    const off = equipmentWriteOff({
        valueMinor: Number(c.equipmentValueMinor),
        percent: c.equipmentWriteOffPercent as string,
        turnoverMinor,
        validTo: c.validTo,
        today,
    });
    return {
        ...base,
        state: 'OK',
        turnoverMinor: String(turnoverMinor),
        writtenOffMinor: String(off.writtenOffMinor),
        remainingMinor: String(off.remainingMinor),
        termEnded: off.termEnded,
        shortfallMinor: asText(off.shortfallMinor),
    };
}

// Computed on read from the brand turnover of the counterparty; a source that cannot answer gives UNAVAILABLE, never zeros.
@Injectable()
export class ContractEquipmentBlockService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: ContractConsumptionPort,
    ) {}

    async forCounterparties(
        ctx: RequestContext,
        counterpartyIds: readonly string[],
    ): Promise<EquipmentBlock[]> {
        if (counterpartyIds.length === 0) return [];
        const contracts = await findBounded(this.connection.getRepository(ctx, Contract), {
            where: { counterpartyId: In([...counterpartyIds]), equipmentValueMinor: Not(IsNull()) },
            order: { counterpartyId: 'ASC', id: 'ASC' },
        });
        return this.forContracts(ctx, contracts);
    }

    async forContracts(
        ctx: RequestContext,
        contracts: readonly Contract[],
    ): Promise<EquipmentBlock[]> {
        const held = contracts.filter(c => c.equipmentValueMinor && c.equipmentWriteOffPercent);
        if (held.length === 0) return [];
        const today = localIsoDay();
        const erpIds = await this.counterpartyErpIds(ctx, held);
        const turnover = new Map<string, number>();
        const asked = held.filter(c => {
            const to = c.validTo && c.validTo < today ? c.validTo : today;
            if (!c.validFrom || c.validFrom > to) {
                turnover.set(c.uuid, 0);
                return false;
            }
            return erpIds.has(c.counterpartyId);
        });
        const failed = await this.read(ctx, asked, erpIds, today, turnover);
        return held.map(c => blockOf(c, today, failed ? null : (turnover.get(c.uuid) ?? null)));
    }

    // True when the source could not answer.
    private async read(
        ctx: RequestContext,
        asked: readonly Contract[],
        erpIds: ReadonlyMap<string, string>,
        today: string,
        into: Map<string, number>,
    ): Promise<boolean> {
        if (asked.length === 0) return false;
        try {
            const figures = await this.port.fetch(
                ctx,
                asked.map(c => ({
                    key: c.uuid,
                    counterpartyErpId: erpIds.get(c.counterpartyId) as string,
                    contractErpId: null,
                    organizationId: c.organizationId,
                    from: c.validFrom as string,
                    to: c.validTo && c.validTo < today ? c.validTo : today,
                    manufacturerId: c.brandManufacturerId,
                    productCategoryId: null,
                })),
            );
            for (const c of asked) {
                const amount = consumedOf('amount', c.currency, figures.get(c.uuid) ?? []);
                into.set(c.uuid, Math.round(Number(amount) * 100));
            }
            return false;
        } catch (error) {
            if (error instanceof ContractConsumptionUnavailableError) return true;
            throw error;
        }
    }

    private async counterpartyErpIds(
        ctx: RequestContext,
        contracts: readonly Contract[],
    ): Promise<Map<string, string>> {
        const ids = [...new Set(contracts.map(c => Number(c.counterpartyId)))];
        const rows = await findBounded(this.connection.getRepository(ctx, Counterparty), {
            where: { id: In(ids) },
            select: { id: true, erpId: true },
        });
        return new Map(rows.flatMap(r => (r.erpId ? [[String(r.id), r.erpId] as const] : [])));
    }
}
