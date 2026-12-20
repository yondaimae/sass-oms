import {vi} from 'vitest';
import {IPackTypeRepository} from '@/server/catalog/domain/repositories/packType.repository';
import {IPresetRepository} from '@/server/catalog/domain/repositories/preset.repository';
import {PackTypeEntity, PackTypeProps} from '@/server/catalog/domain/entities/packType.entity';
import {PresetEntity, PresetProps} from '@/server/catalog/domain/entities/preset.entity';

// B3 test helper — IPackTypeRepository / IPresetRepository ปลอมด้วย vi.fn() + factory ของ entity
export const makePackTypeRepo = (): IPackTypeRepository => ({
    list: vi.fn().mockResolvedValue([]),
    findById: vi.fn().mockResolvedValue(null),
    existsByName: vi.fn().mockResolvedValue(false),
    maxSortOrder: vi.fn().mockResolvedValue(null),
    create: vi.fn(async (entity: PackTypeEntity) => PackTypeEntity.create({...entity.toJSON(), id: 'pk-new'})),
    update: vi.fn().mockResolvedValue(null),
    softDelete: vi.fn().mockResolvedValue(false),
    reorder: vi.fn().mockResolvedValue(undefined),
    countActive: vi.fn().mockResolvedValue(0),
});

export const makePresetRepo = (): IPresetRepository => ({
    list: vi.fn().mockResolvedValue([]),
    findById: vi.fn().mockResolvedValue(null),
    existsByName: vi.fn().mockResolvedValue(false),
    maxSortOrder: vi.fn().mockResolvedValue(null),
    create: vi.fn(async (entity: PresetEntity) => PresetEntity.create({...entity.toJSON(), id: 'ps-new'})),
    update: vi.fn().mockResolvedValue(null),
    softDelete: vi.fn().mockResolvedValue(false),
    reorder: vi.fn().mockResolvedValue(undefined),
});

export const packType = (props: Partial<PackTypeProps> = {}) => PackTypeEntity.create({
    id: 'pk-1', workSpaceId: 'ws-1', name: 'ถุง', ballCount: 10, price: null, isActive: true, sortOrder: 0, ...props,
});

export const preset = (props: Partial<PresetProps> = {}) => PresetEntity.create({
    id: 'ps-1', workSpaceId: 'ws-1', name: 'กะทิคละไส้', packTypeId: 'pk-1', packTypeName: 'ถุง', isActive: true, sortOrder: 0,
    items: [{productId: 'p-1', productAttributeId: 'a-1', ballCount: 10, sortOrder: 0, productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก'}],
    ...props,
});
