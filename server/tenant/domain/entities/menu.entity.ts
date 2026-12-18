export interface MenuProps {
    id?: string;
    title: string;
    url: string;
    parentId: string | null;
    number: number;
    icon: string | null;
    newTab?: boolean;
    featureKey: string;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class MenuEntity {
    constructor(private props: MenuProps) {
    }

    get id() {
        return this.props.id;
    }

    get title() {
        return this.props.title;
    }

    get url() {
        return this.props.url;
    }

    get parentId() {
        return this.props.parentId;
    }

    get number() {
        return this.props.number;
    }

    get icon() {
        return this.props.icon;
    }

    get newTab() {
        return this.props.newTab ?? false;
    }

    get featureKey() {
        return this.props.featureKey;
    }

    get createdAt() {
        return this.props.createdAt;
    }

    get updatedAt() {
        return this.props.updatedAt;
    }

    get deletedAt() {
        return this.props.deletedAt;
    }

    public static create(props: MenuProps): MenuEntity {
        return new MenuEntity({...props});
    }

    public toJSON(): MenuProps {
        return {...this.props};
    }
}
