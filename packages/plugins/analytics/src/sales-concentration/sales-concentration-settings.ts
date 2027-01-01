import { LanguageCode } from '@vendure/common/lib/generated-types';
import type { IntCustomFieldConfig, RuntimeVendureConfig } from '@vendure/core';

export const DEFAULT_CLASS_A_PERCENT = 80;
export const DEFAULT_CLASS_B_PERCENT = 15;

export interface ConcentrationThresholds {
    classAPercent: number;
    classBPercent: number;
}

const field = (config: { name: string; value: number; label: string }): IntCustomFieldConfig => ({
    name: config.name,
    type: 'int',
    nullable: true,
    public: false,
    min: 1,
    max: 99,
    defaultValue: config.value,
    label: [{ languageCode: LanguageCode.en, value: config.label }],
});

export function addConcentrationSettings(config: RuntimeVendureConfig): RuntimeVendureConfig {
    config.customFields.GlobalSettings = [
        ...(config.customFields.GlobalSettings ?? []),
        field({
            name: 'concentrationClassAPercent',
            value: DEFAULT_CLASS_A_PERCENT,
            label: 'Concentration: class A share (%)',
        }),
        field({
            name: 'concentrationClassBPercent',
            value: DEFAULT_CLASS_B_PERCENT,
            label: 'Concentration: class B share (%)',
        }),
    ];
    return config;
}

// Unset or inconsistent values fall back to the defaults; the tile shows the thresholds it used.
export function resolveThresholds(fields?: {
    concentrationClassAPercent?: number | null;
    concentrationClassBPercent?: number | null;
}): ConcentrationThresholds {
    const a = fields?.concentrationClassAPercent ?? DEFAULT_CLASS_A_PERCENT;
    const b = fields?.concentrationClassBPercent ?? DEFAULT_CLASS_B_PERCENT;
    const valid = Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b >= 1 && a + b <= 100;
    return valid
        ? { classAPercent: a, classBPercent: b }
        : { classAPercent: DEFAULT_CLASS_A_PERCENT, classBPercent: DEFAULT_CLASS_B_PERCENT };
}
