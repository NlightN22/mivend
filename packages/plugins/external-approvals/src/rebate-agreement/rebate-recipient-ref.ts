// The counterparty that receives the money; `id` is its ERP id, the card shows the name only.
export interface RebateRecipientRef {
    id: string;
    name: string;
}

export const recipientRef = (id: string | null, name: string | null): RebateRecipientRef | null =>
    id ? { id, name: name ?? '' } : null;

export const recipientBlock = (
    recipient: RebateRecipientRef | null,
): { recipient?: RebateRecipientRef } =>
    recipient
        ? {
              recipient: {
                  id: recipient.id.slice(0, 128),
                  name: recipient.name.slice(0, 200) || 'Контрагент без названия',
              },
          }
        : {};
