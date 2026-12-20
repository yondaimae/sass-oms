// B3 — checklist ตั้งค่าครั้งแรกต้องรู้ว่าร้านมีแพ็กที่เปิดอยู่หรือยัง (hasPackType) — implement โดย PackTypePublicService ของ catalog
// อ่านสดเสมอ ห้าม cache (docs/fix/cache/onboarding-checklist-stale-across-replicas.md)
export interface IPackTypeRepository {
    hasActivePackType(workSpaceId: string): Promise<boolean>;
}
