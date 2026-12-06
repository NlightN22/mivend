import { tr } from './lazyLabels';
import { toneOfConsequence, type ProblemTone } from './problemTone';
import { OFF, policyKey, type FindingConsequence } from './findingConsequence';
import type { OrderCheckFinding } from './orderCheckMessages';
import {
    BELOW_FLOOR_CODE,
    CONTRACT_CODE,
    CONTRACT_UNRESOLVED_CODE,
    STOCK_CODE,
    WAREHOUSE_STOCK_CODE,
    listedFindings,
} from './orderLineChecks';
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

// Stock moves between check runs: once loaded, the live condition decides whether the mark is there.
function liveWarehouse(
    row: OrderLineRow,
    consequences: Map<string, FindingConsequence>,
): { findings: (all: OrderCheckFinding[]) => OrderCheckFinding[]; notes: Note[] } {
    const short = row.view.warehouseShort;
    const policy = consequences.get(policyKey(WAREHOUSE_STOCK_CODE))?.consequence ?? 'warn';
    const stored = row.findings.some(f => f.checkCode === WAREHOUSE_STOCK_CODE);
    const missing = short === true && !stored && policy !== OFF;
    return {
        findings: all =>
            short === false ? all.filter(f => f.checkCode !== WAREHOUSE_STOCK_CODE) : all,
        notes: missing
            ? [
                  {
                      tone: toneOfConsequence(policy),
                      text: tr('orderLines.checkTitles.warehouseStockShort'),
                  },
              ]
            : [],
    };
}

export function lineProblems(
    row: OrderLineRow,
    consequences: Map<string, FindingConsequence>,
    panel: LineNotes = { reserve: [], available: [] },
): LineProblems {
    const of = (codes: string[]): OrderCheckFinding[] =>
        row.findings.filter(f => codes.includes(f.checkCode));
    const live = liveWarehouse(row, consequences);
    const cells: LineProblems['cells'] = {};
    const entries: Array<[CellKey, CellProblem | null]> = [
        ['qty', cell(listedFindings(row.findings), consequences, [])],
        [
            'available',
            cell(
                live.findings(of([STOCK_CODE, WAREHOUSE_STOCK_CODE, CONTRACT_CODE])),
                consequences,
                [...live.notes, ...panel.available],
            ),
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

// The tone of the contract flag by the order header: the worst consequence of its blocking findings.
export function contractBlockedTone(
    findings: OrderCheckFinding[],
    consequences: Map<string, FindingConsequence>,
): ProblemTone {
    const tones = findings
        .filter(f => f.checkCode === CONTRACT_CODE)
        .map(f => findingTone(f, consequences));
    return worstTone(tones) ?? 'warning';
}

// The tone of the "no usable contract" notice: its finding's consequence, a warning while none is stored.
export function contractMissingTone(
    findings: OrderCheckFinding[],
    consequences: Map<string, FindingConsequence>,
): ProblemTone {
    const tones = findings
        .filter(f => f.checkCode === CONTRACT_UNRESOLVED_CODE)
        .map(f => findingTone(f, consequences));
    return worstTone(tones) ?? 'warning';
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
