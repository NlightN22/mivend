export const RISK_LEVELS = ['low', 'medium', 'high'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export const isRiskLevel = (value: unknown): value is RiskLevel =>
    typeof value === 'string' && (RISK_LEVELS as readonly string[]).includes(value);

export const riskRank = (level: RiskLevel): number => RISK_LEVELS.indexOf(level);

export function worseOf(...levels: Array<RiskLevel | null>): RiskLevel {
    return levels.reduce<RiskLevel>(
        (worst, level) => (level && riskRank(level) > riskRank(worst) ? level : worst),
        'low',
    );
}
