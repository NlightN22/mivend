import type {
    FieldRule,
    TemplateContent,
    TemplateDefinition,
    TemplateStatus,
} from './mechanism-template.types';

export interface TemplateRow {
    uuid: string;
    key: string;
    version: number;
    number: string | null;
    nameKey: string | null;
    name: string | null;
    purpose: string | null;
    mechanics: string[];
    documentKinds: string[];
    allowedRoles: string[];
    fieldRules: FieldRule[];
    controlLevel: string;
    compatibility: string;
    definition: TemplateDefinition;
    status: TemplateStatus;
    revision: number;
    publishedAt: Date | null;
    retiredAt: Date | null;
    updatedAt: Date;
}

export const TEMPLATE_COLUMNS = `uuid, key, version, number, "nameKey", name, purpose, mechanics, "documentKinds", "allowedRoles",
    "fieldRules", "controlLevel", compatibility, definition, status, revision, "publishedAt", "retiredAt", "updatedAt"`;

export function rowContent(row: TemplateRow): TemplateContent {
    const d = row.definition;
    return {
        name: row.name,
        purpose: row.purpose,
        mechanics: row.mechanics,
        documentKinds: row.documentKinds,
        allowedRoles: row.allowedRoles,
        fieldRules: row.fieldRules,
        controlLevel: row.controlLevel,
        compatibility: row.compatibility,
        metrics: d.metrics ?? [],
        intervals: d.intervals ?? [],
        goalKinds: d.goalKinds ?? [],
        budgetPolicies: d.budgetPolicies ?? [],
        joiningModes: d.joiningModes ?? [],
        ladder: d.ladder ?? null,
        ...(d.scaleMethod && { scaleMethod: d.scaleMethod }),
    };
}
