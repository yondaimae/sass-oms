export type RoomStatus = 'VACANT' | 'OCCUPIED';

export interface RoomProps {
    id?: string;
    name: string;
    baseRent: number;
    workSpaceId?: string;
    // tenant ของ workspace (denormalize ไว้นับข้าม workspace โดยไม่ join — phase 2 ของ schema-boundary-separation)
    tenantId?: string;
    roomTypeId: number;
    status: RoomStatus;
    createdAt?: Date;
    updatedAt?: Date;
    DeletedAt?: Date | null;
}

export class RoomEntity {
    constructor(private props: RoomProps) {
    }

    get id() {
        return this.props.id;
    }

    get name() {
        return this.props.name;
    }

    get baseRent() {
        return this.props.baseRent;
    }

    get workSpaceId() {
        return this.props.workSpaceId;
    }

    get tenantId() {
        return this.props.tenantId;
    }

    get roomTypeId() {
        return this.props.roomTypeId;
    }

    get status() {
        return this.props.status;
    }

    get createdAt() {
        return this.props.createdAt;
    }

    get updatedAt() {
        return this.props.updatedAt;
    }

    public static create(props: Omit<RoomProps, | 'createdAt' | 'updatedAt'>): RoomEntity {
        return new RoomEntity({...props});
    }

    public toJSON(): RoomProps {
        return {...this.props};
    }
}
