import type { OrderConfirmability } from '../api/reservation';
import { tr } from './lazyLabels';

// null while loading; 'unavailable' when the server did not answer.
export type ConfirmAnswer = OrderConfirmability | 'unavailable' | null;

export interface ConfirmControl {
    offered: boolean;
    allowed: boolean;
    reason: string | null;
}

// A reserved order shows release and extend instead; a cancelled one can never be confirmed again.
export function confirmControl(
    permitted: boolean,
    reserved: boolean,
    answer: ConfirmAnswer,
    open = false,
): ConfirmControl {
    const hidden = { offered: false, allowed: false, reason: null };
    // Without the right the button stays, inactive, and says who confirms.
    if (!permitted && open && !reserved) {
        const reason = tr('orderDetail.rights.confirm');
        return { offered: true, allowed: false, reason };
    }
    if (!permitted || reserved || answer === null) return hidden;
    if (answer === 'unavailable') {
        const reason = tr('orderDetail.confirmBlocked.unavailable');
        return { offered: true, allowed: false, reason };
    }
    if (answer.reasons.includes('CANCELLED')) return hidden;
    const reasons = answer.reasons.map(code => tr(`orderDetail.confirmBlocked.reason.${code}`));
    return {
        offered: true,
        allowed: answer.allowed,
        reason: answer.allowed
            ? null
            : tr('orderDetail.confirmBlocked.label', { reasons: reasons.join('; ') }),
    };
}
