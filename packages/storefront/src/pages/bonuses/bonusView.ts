import { formatDate, formatNumber } from '../../i18n/format';

export interface ScaleStep {
    threshold: number;
    ratePercent: number;
}

export interface StepPosition {
    currentStep?: number | null;
    nextStep?: number | null;
}

export type LadderState = 'passed' | 'current' | 'next' | 'ahead' | 'unknown';

export interface LadderStep extends ScaleStep {
    index: number;
    state: LadderState;
}

function stateOf(index: number, position: StepPosition | null): LadderState {
    if (!position) return 'unknown';
    if (index === (position.currentStep ?? null)) return 'current';
    if (position.currentStep != null && index < position.currentStep) return 'passed';
    if (index === (position.nextStep ?? null)) return 'next';
    return 'ahead';
}

export function ladderOf(scale: readonly ScaleStep[], position: StepPosition | null): LadderStep[] {
    return scale.map((step, index) => ({ ...step, index, state: stateOf(index, position) }));
}

export function formatRate(ratePercent: number): string {
    return `${formatNumber(ratePercent, { maximumFractionDigits: 2 })}%`;
}

export function formatDay(iso: string): string {
    return formatDate(iso, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function formatPeriod(from: string, to: string): string {
    return `${formatDay(from)} — ${formatDay(to)}`;
}
