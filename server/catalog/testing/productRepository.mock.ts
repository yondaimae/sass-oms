import {vi} from 'vitest';
import {IProductRepository} from '@/server/catalog/domain/repositories/product.repository';
import {ProductEntity, ProductProps} from '@/server/catalog/domain/entities/product.entity';
import {ProductAttributeEntity, ProductAttributeProps} from '@/server/catalog/domain/entities/productAttribute.entity';

// test helper ของ catalog — IProductRepository ปลอมด้วย vi.fn() + factory ของ entity
export const makeProductRepo = (): IProductRepository => ({
    list: vi.fn().mockResolvedValue([]),
    findById: vi.fn().mockResolvedValue(null),
    existsByName: vi.fn().mockResolvedValue(false),
    maxSortOrder: vi.fn().mockResolvedValue(null),
    create: vi.fn(async (entity: ProductEntity) => ProductEntity.create({...entity.toJSON(), id: 'p-new'})),
    update: vi.fn().mockResolvedValue(null),
    softDeleteWithAttributes: vi.fn().mockResolvedValue(false),
    reorder: vi.fn().mockResolvedValue(undefined),
    countActive: vi.fn().mockResolvedValue(0),
    findAttributeById: vi.fn().mockResolvedValue(null),
    listAttributes: vi.fn().mockResolvedValue([]),
    existsAttributeByName: vi.fn().mockResolvedValue(false),
    maxAttributeSortOrder: vi.fn().mockResolvedValue(null),
    createAttribute: vi.fn(async (entity: ProductAttributeEntity) => ProductAttributeEntity.create({...entity.toJSON(), id: 'a-new'})),
    updateAttribute: vi.fn().mockResolvedValue(null),
    softDeleteAttribute: vi.fn().mockResolvedValue(false),
    reorderAttributes: vi.fn().mockResolvedValue(undefined),
});

export const product = (props: Partial<ProductProps> = {}) => ProductEntity.create({
    id: 'p-1', workSpaceId: 'ws-1', name: 'แป้งกะทิ', price: null, isActive: true, sortOrder: 0, attributes: [], ...props,
});

export const attribute = (props: Partial<ProductAttributeProps> = {}) => ProductAttributeEntity.create({
    id: 'a-1', workSpaceId: 'ws-1', productId: 'p-1', groupName: 'ไส้', name: 'ดาร์กช็อก', isActive: true, sortOrder: 0, ...props,
});
