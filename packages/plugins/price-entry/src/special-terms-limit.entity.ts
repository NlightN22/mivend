import { Check, Column, Entity, PrimaryColumn } from 'typeorm';

// One number of the hard caps on special terms (docs/special-terms-and-marketing.md "Hard caps", #537).
@Check('CHK_special_terms_limit_value', '"value" >= 1')
@Entity('special_terms_limit')
export class SpecialTermsLimitRow {
    @PrimaryColumn({ type: 'varchar', primaryKeyConstraintName: 'PK_special_terms_limit' })
    code!: string;

    @Column({ type: 'int' })
    value!: number;

    @Column({ type: 'timestamptz', default: () => 'now()' })
    updatedAt!: Date;
}
