export interface GrantFundingFacts {
    fundingOwnPercent?: number | null;
    fundingSupplierPercent?: number | null;
}

// The pinned contract has no funding field on a grant, so the approver reads who pays in the justification text.
export function grantFundingNote(facts: GrantFundingFacts): string {
    const own = facts.fundingOwnPercent ?? null;
    const supplier = facts.fundingSupplierPercent ?? null;
    if (own === null && supplier === null) return '';
    const parts = [
        own !== null && { ru: `за наш счет ${own}%`, en: `own ${own}%` },
        supplier !== null && { ru: `за счет поставщика ${supplier}%`, en: `supplier ${supplier}%` },
    ].filter(Boolean) as Array<{ ru: string; en: string }>;
    return `ФИНАНСИРОВАНИЕ: ${parts.map(p => p.ru).join(', ')} / FUNDING: ${parts.map(p => p.en).join(', ')}`;
}
