// B4 — สิ่งที่ order ต้องการจาก catalog (implement โดย PresetPublicService ของ catalog — server/catalog/infrastructure/services/presetPublic.service.ts)
// ตัวเลือกที่เปิดอยู่เท่านั้น: แป้ง (พร้อมไส้ที่เปิดอยู่) · แพ็ก · สูตรที่เปิดอยู่และใช้ได้ (คำนวณสดทุกครั้ง ไม่ cache)
export interface OrderCatalogProduct {
    id: string;
    name: string;
    isActive: boolean;
    attributes: { id: string; name: string; isActive: boolean }[];
}

export interface OrderCatalogPackType {
    id: string;
    name: string;
    ballCount: number;
    isActive: boolean;
}

export interface OrderCatalogPreset {
    id: string;
    name: string;
    packTypeId: string;
    packTypeName: string;
    packSize: number | null;
    items: { productId: string; productAttributeId: string | null; productName: string; attributeName: string | null; ballCount: number }[];
}

export interface OrderCatalogOptions {
    products: OrderCatalogProduct[];
    packTypes: OrderCatalogPackType[];
    presets: OrderCatalogPreset[];
}

export interface ICatalogOrderOptionsRepository {
    listOrderOptions(workSpaceId: string): Promise<OrderCatalogOptions>;
}
