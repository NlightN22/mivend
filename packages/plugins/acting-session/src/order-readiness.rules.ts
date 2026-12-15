export type ReadinessSeverity = 'error' | 'warning';

export interface ReadinessItem {
    code: string;
    severity: ReadinessSeverity;
    subject: string | null;
}

export interface ReadinessFacts {
    isActive: boolean;
    erpId: string | null;
    inn: string | null;
    legalName: string | null;
    legalAddress: string | null;
    hasContract: boolean;
    contractOrganizationId: string | null;
    contractPriceTypeId: string | null;
    priceTypeActive: boolean;
    hasPartner: boolean;
    hasTradingPoint: boolean;
    tradingPointValid: boolean;
}

const blank = (value: string | null): boolean => !value || value.trim() === '';

// Codes are stable and translated by the client; errors stop the start, warnings only inform (price type has core fallbacks).
export function evaluateReadiness(facts: ReadinessFacts): ReadinessItem[] {
    const items: ReadinessItem[] = [];
    const add = (
        code: string,
        severity: ReadinessSeverity,
        subject: string | null = null,
    ): void => {
        items.push({ code, severity, subject });
    };
    if (!facts.isActive) add('counterparty-inactive', 'error');
    if (blank(facts.erpId)) add('counterparty-without-erp-id', 'error');
    if (!facts.hasContract) add('no-usable-contract', 'error');
    else {
        if (blank(facts.contractOrganizationId)) add('contract-without-organization', 'error');
        if (blank(facts.contractPriceTypeId)) add('contract-without-price-type', 'warning');
        else if (!facts.priceTypeActive) {
            add('price-type-inactive', 'warning', facts.contractPriceTypeId);
        }
    }
    if (blank(facts.inn)) add('missing-inn', 'warning');
    if (blank(facts.legalName)) add('missing-legal-name', 'warning');
    if (blank(facts.legalAddress)) add('missing-legal-address', 'warning');
    if (!facts.hasPartner) add('no-partner', 'warning');
    if (!facts.tradingPointValid) add('trading-point-invalid', 'error');
    if (!facts.hasTradingPoint) add('no-trading-point', 'warning');
    return items;
}
