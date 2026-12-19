import {describe, it, expect, vi, beforeEach} from 'vitest';
import {OnboardingChecklistReadOrchestrator} from './onboardingChecklistRead.orchestrator';
import {IPaymentMethodRepository} from '@/server/billing/domain/repositories/paymentMethod.repository';
import {IWorkSpaceRepository} from '@/server/billing/domain/contracts/workSpace.repository';
import {IPaymentSetupSettingRepository} from '@/server/billing/domain/repositories/paymentSetupSetting.repository';
import {isOnboardingComplete} from '@/server/billing/applications/dto/onboardingChecklist.dto';

// S2a — checklist ของร้านขนม: บังคับแค่ข้อมูลร้าน ช่องทางชำระเป็นข้อมูลประกอบ (docs/feature/bakery/S2a-remove-dorm-business-code.md)
const makePaymentMethodRepo = (): IPaymentMethodRepository => ({
    create: vi.fn(),
    findById: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    countByWorkSpaceId: vi.fn(),
    countEverByWorkSpaceId: vi.fn(),
    countActiveByWorkSpaceId: vi.fn(),
});

describe('OnboardingChecklistReadOrchestrator', () => {
    let paymentMethodRepo: IPaymentMethodRepository;
    let workSpaceRepo: IWorkSpaceRepository;
    let paymentSetupRepo: IPaymentSetupSettingRepository;
    let orchestrator: OnboardingChecklistReadOrchestrator;

    beforeEach(() => {
        paymentMethodRepo = makePaymentMethodRepo();
        workSpaceRepo = {hasCompletedProfile: vi.fn().mockResolvedValue(true)};
        paymentSetupRepo = {isSkipped: vi.fn().mockResolvedValue(false), markSkipped: vi.fn()};
        vi.mocked(paymentMethodRepo.countEverByWorkSpaceId).mockResolvedValue(0);
        vi.mocked(paymentMethodRepo.countActiveByWorkSpaceId).mockResolvedValue(0);
        orchestrator = new OnboardingChecklistReadOrchestrator(paymentMethodRepo, workSpaceRepo, paymentSetupRepo);
    });

    it('Rule A: ร้านที่กรอกข้อมูลร้านแล้ว ถือว่าตั้งค่าครบ แม้ไม่มีห้อง ค่าน้ำไฟ ค่าส่วนกลาง หรือรอบบิล', async () => {
        const result = await orchestrator.execute('ws-1');

        expect(result).toEqual({
            hasWorkSpaceProfile: true,
            hasPaymentMethod: false,
            paymentSetupSkipped: false,
            hasActivePaymentMethod: false,
        });
        expect(isOnboardingComplete(result)).toBe(true);
        expect(workSpaceRepo.hasCompletedProfile).toHaveBeenCalledWith('ws-1');
    });

    it('Rule A: ร้านที่ยังไม่กรอกข้อมูลร้าน ยังไม่ครบ', async () => {
        vi.mocked(workSpaceRepo.hasCompletedProfile).mockResolvedValueOnce(false);

        const result = await orchestrator.execute('ws-1');

        expect(result.hasWorkSpaceProfile).toBe(false);
        expect(isOnboardingComplete(result)).toBe(false);
    });

    it('Rule A: ไม่มีช่องทางชำระก็ถือว่าครบ — ช่องทางชำระเป็นข้อมูลประกอบ ไม่บังคับ', async () => {
        const result = await orchestrator.execute('ws-1');

        expect(result.hasActivePaymentMethod).toBe(false);
        expect(result.paymentSetupSkipped).toBe(false);
        expect(isOnboardingComplete(result)).toBe(true);
    });

    // K9-1 — hasPaymentMethod ยังคืนเป็นข้อมูลประกอบ (เคยมีช่องทาง หรือข้ามไว้) — การตัดสินข้อ 2 ของเจ้าของ
    it('Rule A: hasPaymentMethod = เคยมีช่องทาง (รวมที่ลบแล้ว) หรือข้ามไว้ — เป็นข้อมูลประกอบเท่านั้น', async () => {
        vi.mocked(paymentMethodRepo.countEverByWorkSpaceId).mockResolvedValueOnce(1);

        expect((await orchestrator.execute('ws-1')).hasPaymentMethod).toBe(true);

        vi.mocked(paymentSetupRepo.isSkipped).mockResolvedValueOnce(true);
        expect(await orchestrator.execute('ws-1')).toMatchObject({hasPaymentMethod: true, paymentSetupSkipped: true});
    });

    it('Rule A: hasActivePaymentMethod นับเฉพาะช่องทางที่ใช้งานอยู่', async () => {
        vi.mocked(paymentMethodRepo.countEverByWorkSpaceId).mockResolvedValueOnce(2);
        vi.mocked(paymentMethodRepo.countActiveByWorkSpaceId).mockResolvedValueOnce(1);

        const result = await orchestrator.execute('ws-1');

        expect(result.hasActivePaymentMethod).toBe(true);
        expect(paymentMethodRepo.countActiveByWorkSpaceId).toHaveBeenCalledWith('ws-1');
    });

    it('returns exactly the bakery checklist keys (no dorm steps left)', async () => {
        const result = await orchestrator.execute('ws-1');

        expect(Object.keys(result).sort()).toEqual(
            ['hasActivePaymentMethod', 'hasPaymentMethod', 'hasWorkSpaceProfile', 'paymentSetupSkipped'],
        );
    });
});
