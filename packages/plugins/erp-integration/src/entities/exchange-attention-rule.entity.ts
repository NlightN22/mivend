import { Check, Column, Entity, PrimaryColumn } from 'typeorm';

// One threshold of the rule that makes a stuck exchange row visible (docs/integration-health.md, #525).
@Check('CHK_exchange_attention_rule_value', '"value" >= 1')
@Entity('exchange_attention_rule')
export class ExchangeAttentionRuleRow {
    @PrimaryColumn({ type: 'varchar', primaryKeyConstraintName: 'PK_exchange_attention_rule' })
    code!: string;

    @Column({ type: 'int' })
    value!: number;

    @Column({ type: 'timestamptz', default: () => 'now()' })
    updatedAt!: Date;
}
