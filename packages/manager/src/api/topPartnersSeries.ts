import type { TopPartnersCurrency } from './topPartners';

export interface TopPartnersChartSeries {
    key: string;
    label: string;
    values: number[];
}

// One line per ranked partner, in the order of the ranking, in major units.
export function buildTopPartnersSeries(currency: TopPartnersCurrency): TopPartnersChartSeries[] {
    return currency.rows.map(row => ({
        key: row.partnerId,
        label: row.partnerName,
        values: row.monthly.map(Number),
    }));
}

// A partner's share of the ranked net sales of its currency, in percent.
export const shareOf = (amount: string, total: string): number =>
    Number(total) > 0 ? (Number(amount) / Number(total)) * 100 : 0;
