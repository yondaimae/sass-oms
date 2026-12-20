// B2 — ลำดับแป้ง (ต่อร้าน) และไส้ (ต่อแป้ง): ของใหม่ต่อท้ายเสมอ · ปุ่มขึ้น/ลงสลับกับตัวข้างๆ — pure function ไม่ผูก DB
export type MoveDirection = 'UP' | 'DOWN';

export interface SortableItem {
    id: string;
    sortOrder: number;
    createdAt?: Date;
}

export interface SortOrderChange {
    id: string;
    sortOrder: number;
}

export const nextSortOrder = (max: number | null): number => (max === null ? 0 : max + 1);

// เรียงแบบเดียวกับหน้าจอ: sortOrder → createdAt → id (ถ้าลำดับซ้ำกันยังเรียงได้แน่นอน)
const byDisplayOrder = (a: SortableItem, b: SortableItem) =>
    a.sortOrder - b.sortOrder
    || (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0)
    || a.id.localeCompare(b.id);

/**
 * คืนลำดับใหม่ของแถวที่ต้องเปลี่ยนหลังเลื่อน `id` ขึ้น/ลง 1 ตำแหน่ง
 * - null = ไม่พบ id ในรายการ (ไม่มี / ของร้านอื่น / ถูกลบ)
 * - [] = เลื่อนไม่ได้ (บนสุดเลื่อนขึ้น / ล่างสุดเลื่อนลง) ไม่มีอะไรเปลี่ยน
 * - ปกติเปลี่ยน 2 แถว — ถ้าลำดับใน DB ซ้ำ/ไม่ต่อเนื่อง จะเรียงเลขใหม่ 0..n-1 และคืนทุกแถวที่เลขเปลี่ยน
 */
export function moveItem(items: SortableItem[], id: string, direction: MoveDirection): SortOrderChange[] | null {
    const ordered = [...items].sort(byDisplayOrder);
    const index = ordered.findIndex((item) => item.id === id);
    if (index === -1) return null;
    const target = direction === 'UP' ? index - 1 : index + 1;
    if (target < 0 || target >= ordered.length) return [];

    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    return ordered
        .map((item, position) => ({item, position}))
        .filter(({item, position}) => item.sortOrder !== position)
        .map(({item, position}) => ({id: item.id, sortOrder: position}));
}
