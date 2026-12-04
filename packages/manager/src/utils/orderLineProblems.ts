import { tr } from './lazyLabels';
import { toneOfConsequence, type ProblemTone } from './problemTone';
import type { FindingConsequence } from './findingConsequence';
import type { OrderCheckFinding } from './orderCheckMessages';
import { BELOW_FLOOR_CODE, CONTRACT_CODE, STOCK_CODE, listedFindings } from './orderLineChecks';
import type { OrderLineRow } from './orderLineRows';
import type { LineNotes, Note } from './orderPanelNotes';

export type { ProblemTone } from './problemTone';
export type CellKey = 'qty' | 'available' | 'reserve' | 'price' | 'discount';
export type Stripe = ProblemTone | 'ok';

export interface CellProblem {
    tone: ProblemTone;
    findings: OrderCheckFinding[];
    notes: string[];
}

export interface LineProblems {
    cells: Partial<Record<CellKey, CellProblem>>;
    stripe: Stripe;
}

const RANK: Record<ProblemTone, number> = { danger: 3, orange: 2, warning: 1 };

export function worstTone(tones: ProblemTone[]): ProblemTone | null {
    return tones.reduce<ProblemTone | null>(
        (worst, tone) => (worst === null || RANK[tone] > RANK[worst] ? tone : worst),
        null,
    );
}

// Policy consequence first (branch overrides already applied); without one the check's own severity decides.
export function findingTone(
    finding: OrderCheckFinding,
    consequences: Map<string, FindingConsequence>,
): ProblemTone {
    const consequence = consequences.get(finding.id)?.consequence;
    if (consequence) return toneOfConsequence(consequence);
    return toneOfConsequence(finding.severity === 'error' ? 'block' : 'warn');
}

function cell(
    findings: OrderCheckFinding[],
    consequences: Map<string, FindingConsequence>,
    notes: Array<{ tone: ProblemTone; text: string }>,
): CellProblem | null {
    const tone = worstTone([
        ...findings.map(f => findingTone(f, consequences)),
        ...notes.map(n => n.tone),
    ]);
    return tone ? { tone, findings, notes: notes.map(n => n.text) } : null;
}

export function lineProblems(
    row: OrderLineRow,
    consequences: Map<string, FindingConsequence>,
    panel: LineNotes = { reserve: [], available: [] },
): LineProblems {
    const of = (codes: string[]): OrderCheckFinding[] =>
        row.findings.filter(f => codes.includes(f.checkCode));
    const stockNote =
        row.view.stockShort && !of([STOCK_CODE]).length
            ? [
                  {
                      tone: toneOfConsequence('warn'),
                      text: tr('orderLines.problems.notEnoughStock', {
                          available: row.view.available ?? 0,
                          needed: row.view.needed,
                      }),
                  },
              ]
            : [];
    const cells: LineProblems['cells'] = {};
    const entries: Array<[CellKey, CellProblem | null]> = [
        ['qty', cell(listedFindings(row.findings), consequences, [])],
        [
            'available',
            cell(of([STOCK_CODE, CONTRACT_CODE]), consequences, [...stockNote, ...panel.available]),
        ],
        [
            'reserve',
            cell([], consequences, [
                ...(row.reserveShort
                    ? [
                          {
                              tone: toneOfConsequence('warn'),
                              text: tr('orderLines.problems.reservedPartly', {
                                  reserved: row.reserved,
                                  needed: row.view.needed,
                              }),
                          },
                      ]
                    : []),
                ...panel.reserve,
            ]),
        ],
        ['price', cell(of([BELOW_FLOOR_CODE]), consequences, [])],
    ];
    for (const [key, problem] of entries) if (problem) cells[key] = problem;
    const stripe = worstTone(Object.values(cells).map(c => c.tone)) ?? 'ok';
    return { cells, stripe };
}

// Findings about the order itself (credit, contract, export data), shown by the total.
export function orderLevelProblem(
    findings: OrderCheckFinding[],
    consequences: Map<string, FindingConsequence>,
    notes: Note[] = [],
): CellProblem | null {
    return cell(
        findings.filter(f => !f.lineRef),
        consequences,
        notes,
    );
}
