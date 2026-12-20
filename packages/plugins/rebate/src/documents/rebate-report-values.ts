import { RebateDocumentError } from './rebate-document-error';
import type { RebateDocumentValue } from './rebate-document-render.port';
import { thresholdText } from './rebate-supplement-values';

export interface ReportSlice {
    sliceFrom: string;
    sliceTo: string;
    factBase: number;
    volumeKg: number | null;
    ratePercent: number;
    amountAccrued: number;
    factDataDate: Date;
}

export interface MonthRange {
    from: string;
    to: string;
}

// Only an ended calendar month that touches the agreement period can be reported.
export function reportMonthRange(
    month: string,
    periodFrom: string,
    periodTo: string,
    today: string,
): MonthRange {
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
    if (!match) throw new RebateDocumentError('reportMonth');
    const from = `${month}-01`;
    const to = new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).toISOString().slice(0, 10);
    if (to >= today || to < periodFrom || from > periodTo) {
        throw new RebateDocumentError('reportMonth');
    }
    return { from, to };
}

const money = (amount: number): string => thresholdText('turnover', amount);

// Shows booked accrual rows as they are; a month without rows is refused, never printed as zero.
export function reportValues(
    month: string,
    slices: ReportSlice[],
    accruedToDate: number,
): Record<string, RebateDocumentValue> {
    if (slices.length === 0) throw new RebateDocumentError('reportEmpty');
    const dataDate = new Date(Math.max(...slices.map(s => s.factDataDate.getTime())));
    return {
        reportMonth: month,
        dataDate: dataDate.toISOString().slice(0, 10),
        accrualRows: {
            rows: slices.map(s => [
                `${s.sliceFrom} - ${s.sliceTo}`,
                money(s.factBase),
                s.volumeKg === null ? '-' : String(s.volumeKg),
                String(s.ratePercent),
                money(s.amountAccrued),
            ]),
        },
        accruedInMonth: money(slices.reduce((sum, s) => sum + s.amountAccrued, 0)),
        accruedToDate: money(accruedToDate),
    };
}
