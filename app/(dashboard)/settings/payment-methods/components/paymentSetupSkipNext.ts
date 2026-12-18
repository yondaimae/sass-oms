import {
    IResponseOnboardingChecklistStatus,
    isOnboardingComplete,
} from '@/server/billing/applications/dto/onboardingChecklist.dto';

// K9-1 — หลังกด "ข้ามไปก่อน": ถ้าเป็นขั้นสุดท้ายที่ขาด refresh อย่างเดียว (layout เห็นว่าครบ → OnboardingCompleteRedirect พาไป "/")
// ถ้ายังขาดขั้นอื่น ไป /settings ให้ redirect ไปขั้นถัดไป — ห้ามทำทั้งสองอย่างพร้อมกัน: /settings ตอนครบแล้ว redirect ไป
// /settings/profile แข่งกับการพาไปแดชบอร์ด
export function nextAfterPaymentSkip(checklist: IResponseOnboardingChecklistStatus | null): 'refresh' | 'next-step' {
    if (checklist && isOnboardingComplete({...checklist, hasPaymentMethod: true})) return 'refresh';
    return 'next-step';
}
