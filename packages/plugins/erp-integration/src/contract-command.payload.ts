import type { Contract } from '@mivend/plugin-counterparty';

export interface ContractCommandRefs {
    counterpartyErpId: string;
    currencyId: string | null;
}

const optional = (key: string, value: unknown): Record<string, unknown> =>
    value === null || value === undefined ? {} : { [key]: value };

// Proto-JSON of ContractCommand. Credit fields go out only while an approved limit change is unconfirmed by the ERP;
// once the ERP holds the contract the fields it refuses to change after movements are left out.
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
            ...(contract.creditChangeVersion !== null
                ? {
                      ...optional('creditLimit', contract.creditLimit),
                      ...optional('debtDaysLimit', contract.debtDaysLimit),
                  }
                : {}),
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
