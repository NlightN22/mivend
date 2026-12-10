import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// One row per contract of a request; the unique open index allows a single open request per contract.
@Entity()
@Index('IDX_contract_limit_change_target_request', ['requestId'])
@Index('IDX_contract_limit_change_target_open', ['contractId'], {
    unique: true,
    where: '"open"',
})
export class ContractLimitChangeTarget {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: 'int' })
    requestId!: number;

    @Column({ type: 'int' })
    contractId!: number;

    @Column({ type: 'boolean', default: true })
    open!: boolean;
}
