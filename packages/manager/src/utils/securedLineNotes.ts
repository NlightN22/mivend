import { tr } from './lazyLabels';
import { toneOfConsequence } from './problemTone';
import type { OrderBenefits } from '../api/orderBenefits';
import type { LineNotes } from './orderPanelNotes';
import type { OrderLineRow } from './orderLineRows';

// A line with less secured than ordered is marked in its Reserve cell once reserved, else in Available.
export function withSecuredNote(
    notes: LineNotes,
    row: OrderLineRow,
    secured: OrderBenefits['lines'],
): LineNotes {
    const found = secured.find(l => l.orderLineId === row.line.id);
    // A partly reserved line already says so.
    if (!found || found.securedQuantity >= found.orderedQuantity || row.reserveShort) return notes;
    const key = row.reserved > 0 ? 'reserve' : 'available';
    const text = tr(`orderBenefits.short.${key}`, {
        secured: found.securedQuantity,
        ordered: found.orderedQuantity,
    });
    return { ...notes, [key]: [...notes[key], { tone: toneOfConsequence('warn'), text }] };
}
