import { activeTag } from '../i18n/format';
import { tr } from './lazyLabels';
import type { PeriodKind } from './totalPeriod';

const monthFormat = (): Intl.DateTimeFormat =>
    new Intl.DateTimeFormat(activeTag(), { month: 'long', year: 'numeric', timeZone: 'UTC' });

export const monthLabel = (value: string): string =>
    monthFormat().format(new Date(`${value}-01T00:00:00Z`));

export function periodLabel(kind: PeriodKind, value: string): string {
    if (kind === 'month') return monthLabel(value);
    if (kind === 'year') return value;
    const [year, quarter] = value.split('-Q');
    return `${tr('planTotals.quarterShort')}${quarter} ${year}`;
}
