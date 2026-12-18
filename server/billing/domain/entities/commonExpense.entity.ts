export type CommonExpenseMethod = 'FIXED' | 'PER_ROOM' | 'PER_PERSON';

export interface CoreExpenseProps {
    id?: string;
    workSpaceId?: string;
    name: string;
    amount: number;
    method: CommonExpenseMethod;
    isActive: boolean;
    reason?: string;
    referenceId?: string | null;
    createdAt?: Date;
    updatedAt?: Date;
    DeletedAt?: Date | null;
}

export class CommonExpenseEntity {

    constructor(private props: CoreExpenseProps) {
        this.props = props;
    }

    get id() {
        return this.props.id;
    }

    get workSpaceId() {
        return this.props.workSpaceId;
    }

    get name() {
        return this.props.name;
    }

    get amount() {
        return this.props.amount;
    }

    get method() {
        return this.props.method;
    }

    get isActive() {
        return this.props.isActive;
    }

    get reason() {
        return this.props.reason;
    }

    get referenceId() {
        return this.props.referenceId;
    }

    get createdAt() {
        return this.props.createdAt;
    }

    get updatedAt() {
        return this.props.updatedAt;
    }

    get deletedAt() {
        return this.props.DeletedAt;
    }

    public static create(props: Omit<CoreExpenseProps, 'createdAt' | 'updatedAt'>): CommonExpenseEntity {
        return new CommonExpenseEntity({...props});
    }

    public toJSON(): CoreExpenseProps {
        return {...this.props};
    }
}
