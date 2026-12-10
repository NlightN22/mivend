import { fromJson, toBinary } from '@bufbuild/protobuf';
import { ContractCommandSchema } from '@nlightn22/event-contracts';

// Topic named by the contract (key = ERP id, the mivend uuid until the ERP issues one); the package exports no constant for it.
export const CONTRACT_COMMANDS_TOPIC = 'mivend.contract.commands.v1';

// Plain protobuf like the other commands; a field outside the contract throws, so a bad row fails
// into the outbox retry policy instead of being sent half-valid.
export function encodeContractCommand(payload: Record<string, unknown>): Uint8Array {
    return toBinary(ContractCommandSchema, fromJson(ContractCommandSchema, payload as never));
}

export function contractMessageKey(payload: Record<string, unknown>): string {
    return String(payload.erpId ?? payload.uuid);
}
