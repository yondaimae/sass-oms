import {ProductAttributeEntity, ProductAttributeProps} from "@/server/catalog/domain/entities/productAttribute.entity";

// B2 — แป้ง (สินค้า) ของร้าน — docs/feature/bakery/B2-products-attributes.md
// ลบ = soft delete (deletedAt) · isActive=false = ยังอยู่แต่ไม่ให้เลือกตอนกรอกออเดอร์ใหม่ (B4)
export interface ProductProps {
    id?: string;
    workSpaceId: string;
    name: string;
    price: number | null; // ยังไม่ใช้ (ยังไม่มี UI)
    isActive: boolean;
    sortOrder: number;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
    attributes?: ProductAttributeProps[];
}

export class ProductEntity {
    private constructor(private props: ProductProps) {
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

    get price() {
        return this.props.price;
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

    get attributes(): ProductAttributeEntity[] {
        return (this.props.attributes ?? []).map((attribute) => ProductAttributeEntity.create(attribute));
    }

    public static create(props: ProductProps): ProductEntity {
        return new ProductEntity({...props});
    }

    public toJSON(): ProductProps {
        return {...this.props, attributes: this.props.attributes?.map((attribute) => ({...attribute}))};
    }
}
