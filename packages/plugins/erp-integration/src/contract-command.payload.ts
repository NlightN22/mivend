import type { Contract } from '@mivend/plugin-counterparty';

export interface ContractCommandRefs {
    counterpartyErpId: string;
    currencyId: string | null;
}

const optional = (key: string, value: unknown): Record<string, unknown> =>
    value === null || value === undefined ? {} : { [key]: value };

// Proto-JSON of ContractCommand. Credit fields are ERP-owned and never sent here; once the ERP holds the
// contract (erpId set) the fields it refuses to change after movements are left out too.
export function toContractCommandPayload(
    contract: Contract,
    refs: ContractCommandRefs,
    eventId: string,
    occurredAt: Date,
): Record<string, unknown> {
    const created = contract.erpId === null;
    return {
        eventId,
        occurredAt: occurredAt.toISOString(),
        ...optional('erpId', contract.erpId),
        uuid: contract.uuid,
        version: String(contract.version),
        contractSnapshot: {
            name: contract.name ?? '',
            counterpartyId: refs.counterpartyErpId,
            organizationId: contract.organizationId,
            ...(/^\d+$/.test(contract.number)
                ? { number: BigInt(contract.number).toString() }
                : {}),
            ...optional('priceTypeId', contract.priceTypeId),
            ...optional('paymentKind', contract.paymentKind),
            ...optional('paymentDelayDays', contract.paymentDelayDays),
            ...optional('brandManufacturerId', contract.brandManufacturerId),
            ...optional('contractType', contract.contractType),
            ...optional(
                'contractDate',
                contract.contractDate ? `${contract.contractDate}T00:00:00Z` : null,
            ),
            isActive: contract.isActive,
            ...(created
                ? {
                      ...optional('contractKind', contract.contractKind),
                      ...optional('settlementMode', contract.settlementMode),
                      ...optional('currencyId', refs.currencyId),
                  }
                : {}),
        },
    };
}
