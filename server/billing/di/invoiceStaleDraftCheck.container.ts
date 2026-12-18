import {prisma} from "@/server/share/libs/prisma";
import {BillingCyclePrismaRepository} from "@/server/billing/infrastructure/prisma/billingCycle.prisma.repository";
import {BillingCalculationService} from "@/server/billing/domain/services/billingCalculation.service";
import {InvoiceStaleDraftFinder} from "@/server/billing/domain/services/invoiceStaleDraft.service";
import {InvoiceStaleDraftCheck} from "@/server/billing/applications/invoice-stale-draft-check/invoiceStaleDraftCheck.service";
import {roomPublicService} from "@/server/rooms/di/roomPublic.container";
import {meterReadingPublicService} from "@/server/meter/di/meterReadingPublic.container";

// ใช้ร่วมกันโดย billing.container (เผยแพร่ทั้งรอบ, อ่านบิลเก่า) และ invoice.container (เผยแพร่รายห้อง, สร้างบิลร่างใหม่)
// อ่านอย่างเดียว ไม่อยู่ใน tx ของผู้เรียก — docs/fix/billing/rate-change-flow.md Rule E
export const invoiceStaleDraftCheck = () => new InvoiceStaleDraftCheck(
    new BillingCyclePrismaRepository(prisma),
    roomPublicService(),
    meterReadingPublicService(),
    new BillingCalculationService(),
    new InvoiceStaleDraftFinder(),
);
