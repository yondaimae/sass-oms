import {orderBallTotal, orderPackCapacity, orderTotalAmount} from "@/server/order/domain/services/orderComposition.service";

// B4 — ออเดอร์ของร้าน — docs/feature/bakery/B4-order-entry.md
// แถวขนม/แพ็ก คัดลอกชื่อ ณ ตอนสั่งเก็บเอง (แก้/ลบแป้ง ไส้ แพ็ก สูตรทีหลัง ออเดอร์เดิมไม่เปลี่ยน)
// customerName = plaintext ใน entity (repository เข้ารหัสตอนเขียน / ถอดตอนอ่าน) · วันที่ = "YYYY-MM-DD"
export const ORDER_CHANNEL_VALUES = ['LINE', 'FACEBOOK', 'PHONE', 'STOREFRONT', 'OTHER'] as const;
export type OrderChannelValue = (typeof ORDER_CHANNEL_VALUES)[number];
export const ORDER_STATUS_VALUES = ['PENDING', 'DONE', 'CANCELLED'] as const;
export type OrderStatusValue = (typeof ORDER_STATUS_VALUES)[number];

export interface OrderItemProps {
    id?: string;
    productId: string;
    productAttributeId: string | null;
    productName: string;
    attributeName: string | null;
    ballCount: number;
    presetId: string | null;
    sortOrder: number;
}

export interface OrderPackProps {
    id?: string;
    packTypeId: string;
    packTypeName: string;
    packBallCount: number;
    quantity: number;
    sortOrder: number;
}

// B4b — สูตรที่เติมในออเดอร์ (1 สูตร/ออเดอร์) — แถวขนมที่ presetId ตรงกัน = "สั่งตามสูตร" · presetId ว่าง = "สั่งแยกเดี่ยว"
export interface OrderPresetProps {
    id?: string;
    presetId: string;
    presetName: string; // ชื่อ ณ ตอนสั่ง
    quantity: number; // กี่แพ็กของสูตร
    sortOrder: number;
}

export interface OrderProps {
    id?: string;
    workSpaceId: string;
    customerName: string;
    channel: OrderChannelValue;
    orderedOn: string;
    dueOn: string;
    itemsAmount: number;
    shippingAmount: number;
    status: OrderStatusValue;
    note: string | null;
    createdAt?: Date;
    updatedAt?: Date;
    doneAt?: Date | null;
    cancelledAt?: Date | null;
    items: OrderItemProps[];
    packs: OrderPackProps[];
    presets: OrderPresetProps[];
}

export class OrderEntity {
    private constructor(private props: OrderProps) {
    }

    get id() {
        return this.props.id;
    }

    get workSpaceId() {
        return this.props.workSpaceId;
    }

    get customerName() {
        return this.props.customerName;
    }

    get channel() {
        return this.props.channel;
    }

    get orderedOn() {
        return this.props.orderedOn;
    }

    get dueOn() {
        return this.props.dueOn;
    }

    get itemsAmount() {
        return this.props.itemsAmount;
    }

    get shippingAmount() {
        return this.props.shippingAmount;
    }

    get status() {
        return this.props.status;
    }

    get note() {
        return this.props.note;
    }

    get createdAt() {
        return this.props.createdAt;
    }

    get doneAt() {
        return this.props.doneAt;
    }

    get cancelledAt() {
        return this.props.cancelledAt;
    }

    get items(): OrderItemProps[] {
        return this.props.items.map((item) => ({...item}));
    }

    get packs(): OrderPackProps[] {
        return this.props.packs.map((pack) => ({...pack}));
    }

    get presets(): OrderPresetProps[] {
        return this.props.presets.map((preset) => ({...preset}));
    }

    get isDone() {
        return this.props.status === 'DONE';
    }

    get isPending() {
        return this.props.status === 'PENDING';
    }

    get totalAmount() {
        return orderTotalAmount(this.props.itemsAmount, this.props.shippingAmount);
    }

    get totalBalls() {
        return orderBallTotal(this.props.items);
    }

    get packCapacity() {
        return orderPackCapacity(this.props.packs);
    }

    public static create(props: OrderProps): OrderEntity {
        return new OrderEntity({
            ...props,
            items: props.items.map((item) => ({...item})),
            packs: props.packs.map((pack) => ({...pack})),
            presets: props.presets.map((preset) => ({...preset})),
        });
    }

    public toJSON(): OrderProps {
        return {...this.props, items: this.items, packs: this.packs, presets: this.presets};
    }
}
