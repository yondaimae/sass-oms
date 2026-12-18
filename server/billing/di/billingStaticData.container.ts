import {meterReadingPublicService} from "@/server/meter/di/meterReadingPublic.container";
import {IMeterRecordListRepository} from "@/server/billing/domain/contracts/meterRecord.repository";

// Composition root สำหรับ billingStaticDataReadAction — เป็นจุดเดียวที่ billing domain
// ประกาศ dependency ข้าม domain ไปยัง meter ผ่าน Public Service (ไม่ import meter ตรงๆ ใน action)
// ดู CLAUDE.md § Cross-Domain Dependency Injection / § Public Service Layer
export const billingStaticDataContainer = () => {
    const meterRecordListRepository: IMeterRecordListRepository = meterReadingPublicService();
    return {meterRecordListRepository};
};
