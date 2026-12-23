import {vi} from 'vitest';
import {IOrderRepository} from '@/server/order/domain/repositories/order.repository';
import {ICatalogOrderOptionsRepository, OrderCatalogOptions} from '@/server/order/domain/contracts/catalogOrderOptions.repository';
import {OrderEntity, OrderProps} from '@/server/order/domain/entities/order.entity';

// B4 test helper — IOrderRepository / contract ของ catalog ปลอมด้วย vi.fn() + factory ของ entity
export const makeOrderRepo = (): IOrderRepository => ({
    list: vi.fn().mockResolvedValue([]),
    findById: vi.fn().mockResolvedValue(null),
    create: vi.fn(async (entity: OrderEntity) => OrderEntity.create({...entity.toJSON(), id: 'o-new'})),
    replacePending: vi.fn().mockResolvedValue(null),
    cancelPending: vi.fn().mockResolvedValue(false),
    markDonePending: vi.fn().mockResolvedValue(false),
    reopenDone: vi.fn().mockResolvedValue(false),
    deleteCancelled: vi.fn().mockResolvedValue(false),
});

// ร้าน ws-1: แป้งกะทิ (ไส้ ดาร์กช็อก/เผือก) · แป้งธรรมดา (ไม่มีไส้) · ถุง 10 ลูก · สูตร "กะทิคละไส้" (ใช้ได้)
export const catalogOptions = (overrides: Partial<OrderCatalogOptions> = {}): OrderCatalogOptions => ({
    products: [
        {id: 'p-kati', name: 'แป้งกะทิ', isActive: true, attributes: [
            {id: 'a-dark', name: 'ดาร์กช็อก', isActive: true},
            {id: 'a-taro', name: 'เผือก', isActive: true},
        ]},
        {id: 'p-plain', name: 'แป้งธรรมดา', isActive: true, attributes: []},
    ],
    packTypes: [{id: 'pk-bag', name: 'ถุง', ballCount: 10, isActive: true}],
    presets: [{
        id: 'ps-mix', name: 'กะทิคละไส้', packTypeId: 'pk-bag', packTypeName: 'ถุง', packSize: 10,
        items: [
            {productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount: 5},
            {productId: 'p-kati', productAttributeId: 'a-taro', productName: 'แป้งกะทิ', attributeName: 'เผือก', ballCount: 5},
        ],
    }],
    ...overrides,
});

export const makeCatalog = (options: OrderCatalogOptions = catalogOptions()): ICatalogOrderOptionsRepository => ({
    listOrderOptions: vi.fn().mockResolvedValue(options),
});

export const order = (props: Partial<OrderProps> = {}) => OrderEntity.create({
    id: 'o-1', workSpaceId: 'ws-1', customerName: 'คุณแอน', channel: 'LINE', orderedOn: '2026-12-20', dueOn: '2026-12-24',
    itemsAmount: 450, shippingAmount: 50, status: 'PENDING', note: null,
    items: [{productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount: 10, presetId: null, sortOrder: 0}],
    packs: [{packTypeId: 'pk-bag', packTypeName: 'ถุง', packBallCount: 10, quantity: 1, sortOrder: 0}],
    presets: [], // B4b — ไม่มีสูตร (สั่งเดี่ยวล้วน)
    ...props,
});

// คำสั่งบันทึกที่ผ่าน DTO แล้ว
export const content = (overrides: Record<string, unknown> = {}) => ({
    workSpaceId: 'ws-1',
    customerName: 'คุณแอน',
    channel: 'LINE' as const,
    orderedOn: '2026-12-20',
    dueOn: '2026-12-24',
    itemsAmount: 450,
    shippingAmount: 50,
    note: null,
    items: [{productId: 'p-kati', productAttributeId: 'a-dark', ballCount: 10, presetId: null}],
    presets: [], // B4b — สูตรที่เติม [{presetId, quantity}]
    packs: [{packTypeId: 'pk-bag', quantity: 1}],
    ...overrides,
});
