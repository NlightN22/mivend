import type { TemplateLadder } from './ladder-scale';

export type TemplateStatus = 'draft' | 'published' | 'retired';

export interface FieldRule {
    field: string;
    presence: string;
    default: string | null;
    min: number | null;
    max: number | null;
}

export interface TemplateContent {
    name: string | null;
    purpose: string | null;
    mechanics: string[];
    documentKinds: string[];
    allowedRoles: string[];
    fieldRules: FieldRule[];
    controlLevel: string;
    compatibility: string;
    metrics: string[];
    intervals: string[];
    goalKinds: string[];
    budgetPolicies: string[];
    joiningModes: string[];
    // The default steps of the threshold mechanic.
    ladder?: TemplateLadder | null;
}

export interface TemplateDefinition {
    kind?: string;
    metrics: string[];
    intervals: string[];
    goalKinds?: string[];
    budgetPolicies?: string[];
    joiningModes?: string[];
    maxRatePercent?: number;
    ladder?: TemplateLadder;
}
