import type { ContractFileChanged } from '@nlightn22/event-contracts';

// ContractFileChanged as protobuf-es toJson yields it: int64 and timestamps are strings, unset keys absent.
export type ContractFileChangedPayload = {
    [K in Exclude<keyof ContractFileChanged, '$typeName' | '$unknown'>]?: K extends 'isDeleted'
        ? boolean
        : string;
};

export const contractFileLockKey = (entityId: string): string => `contract-erp-file:${entityId}`;
