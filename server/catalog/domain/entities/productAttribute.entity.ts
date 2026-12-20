// B2 — ตัวเลือกของแป้ง (ไส้) — docs/feature/bakery/B2-products-attributes.md
export const DEFAULT_ATTRIBUTE_GROUP = 'ไส้';

export interface ProductAttributeProps {
    id?: string;
    workSpaceId: string;
    productId: string;
    groupName: string;
    name: string;
    isActive: boolean;
    sortOrder: number;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class ProductAttributeEntity {
    private constructor(private props: ProductAttributeProps) {
    }

    get id() {
        return this.props.id;
    }

    get workSpaceId() {
        return this.props.workSpaceId;
    }

    get productId() {
        return this.props.productId;
    }

    get groupName() {
        return this.props.groupName;
    }

    get name() {
        return this.props.name;
    }

    get isActive() {
        return this.props.isActive;
    }

    get sortOrder() {
        return this.props.sortOrder;
    }

    get createdAt() {
        return this.props.createdAt;
    }

    get deletedAt() {
        return this.props.deletedAt;
    }

    public static create(props: ProductAttributeProps): ProductAttributeEntity {
        return new ProductAttributeEntity({...props});
    }

    public toJSON(): ProductAttributeProps {
        return {...this.props};
    }
}
