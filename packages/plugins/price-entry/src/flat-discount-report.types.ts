import type { ListFilter } from 'shared';

export interface FlatDiscountReportOptions {
    skip?: number | null;
    take?: number | null;
    search?: string | null;
    filter?: ListFilter | null;
}

export interface FlatDiscountLine {
    setupId: string;
    documentNumber: string;
    source: 'erp-setup';
    counterpartyId: string;
    counterpartyName: string;
    percent: number;
    validFrom: Date;
    allProducts: boolean;
    lastOrderAt: Date | null;
}

export interface FlatDiscountPartnerRow {
    partnerId: string | null;
    partnerNumber: string | null;
    partnerName: string | null;
    counterpartyCount: number;
    discountCount: number;
    maxPercent: number;
    lastOrderAt: Date | null;
    lines: FlatDiscountLine[];
}
