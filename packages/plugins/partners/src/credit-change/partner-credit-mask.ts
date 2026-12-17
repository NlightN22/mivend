import type { PartnerCreditChangeView } from './partner-credit-change-list.service';

// A caller without ReadCounterpartyCredit gets no figures and no text that carries them.
export function maskPartnerCreditView(view: PartnerCreditChangeView): PartnerCreditChangeView {
    const hidden =
        view.statusReasonCode === 'CAP_EXCEEDED' || view.statusReasonCode === 'BASELINE_CHANGED';
    return {
        ...view,
        currentAmount: null,
        requestedAmount: null,
        currentTermDays: null,
        requestedTermDays: null,
        lines: [],
        statusReason: hidden ? null : view.statusReason,
        statusReasonFacts:
            view.statusReasonFacts?.map(f => ({ ...f, exceededBy: undefined })) ?? null,
    };
}
