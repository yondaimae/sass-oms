// B2 — checklist ตั้งค่าครั้งแรกต้องรู้ว่าร้านมีแป้งที่เปิดอยู่หรือยัง (hasProduct) — implement โดย ProductPublicService ของ catalog
// อ่านสดเสมอ ห้าม cache (docs/fix/cache/onboarding-checklist-stale-across-replicas.md)
export interface IProductRepository {
    hasActiveProduct(workSpaceId: string): Promise<boolean>;
}
