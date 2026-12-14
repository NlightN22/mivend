import { adminApi } from './client';
import {
    CreateMechanismTemplateDocument,
    CreateMechanismTemplateVersionDocument,
    MechanismTemplateByUuidDocument,
    MechanismTemplateOptionsDocument,
    MechanismTemplatesDocument,
    PublishMechanismTemplateDocument,
    RetireMechanismTemplateDocument,
    UpdateMechanismTemplateDraftDocument,
    type MechanismTemplateInput,
    type MechanismTemplateOptionsQuery,
    type MechanismTemplateCardFragment,
    type MechanismTemplateFieldsFragment,
} from './generated/graphql';

export type MechanismTemplateRow = MechanismTemplateFieldsFragment;
export type MechanismTemplate = MechanismTemplateCardFragment;
export type MechanismTemplateOptions = MechanismTemplateOptionsQuery['mechanismTemplateOptions'];
export type { MechanismTemplateInput };

export const fetchMechanismTemplates = async (): Promise<MechanismTemplateRow[]> =>
    (await adminApi(MechanismTemplatesDocument)).mechanismTemplates;

export const fetchMechanismTemplate = async (uuid: string): Promise<MechanismTemplate | null> =>
    (await adminApi(MechanismTemplateByUuidDocument, { uuid })).mechanismTemplate ?? null;

export const fetchMechanismTemplateOptions = async (): Promise<MechanismTemplateOptions> =>
    (await adminApi(MechanismTemplateOptionsDocument)).mechanismTemplateOptions;

export const createMechanismTemplate = async (
    input: MechanismTemplateInput,
): Promise<MechanismTemplate> =>
    (await adminApi(CreateMechanismTemplateDocument, { input })).createMechanismTemplate;

export const updateMechanismTemplateDraft = async (
    uuid: string,
    expectedRevision: number,
    input: MechanismTemplateInput,
): Promise<MechanismTemplate> =>
    (await adminApi(UpdateMechanismTemplateDraftDocument, { uuid, expectedRevision, input }))
        .updateMechanismTemplateDraft;

export const publishMechanismTemplate = async (
    uuid: string,
    expectedRevision: number,
): Promise<MechanismTemplate> =>
    (await adminApi(PublishMechanismTemplateDocument, { uuid, expectedRevision }))
        .publishMechanismTemplate;

export const createMechanismTemplateVersion = async (uuid: string): Promise<MechanismTemplate> =>
    (await adminApi(CreateMechanismTemplateVersionDocument, { uuid }))
        .createMechanismTemplateVersion;

export const retireMechanismTemplate = async (uuid: string): Promise<MechanismTemplate> =>
    (await adminApi(RetireMechanismTemplateDocument, { uuid })).retireMechanismTemplate;
