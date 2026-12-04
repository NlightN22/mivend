import type { DocTone } from '@mivend/ui-kit';

export type ProblemTone = DocTone;

// The one place a problem colour comes from: the consequence (docs/ui-standards.md "Problem tones").
const BY_CONSEQUENCE: Record<string, ProblemTone> = {
    block: 'danger',
    hold: 'danger',
    'require-approval': 'orange',
    warn: 'warning',
    info: 'warning',
};

export function toneOfConsequence(consequence: string): ProblemTone {
    return BY_CONSEQUENCE[consequence] ?? 'warning';
}
