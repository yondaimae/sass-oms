import {describe, it, expect, vi, beforeEach} from 'vitest';
import {OnboardingChecklistReadOrchestrator} from './onboardingChecklistRead.orchestrator';
import {IPaymentMethodRepository} from '@/server/billing/domain/repositories/paymentMethod.repository';
import {IWorkSpaceRepository} from '@/server/billing/domain/contracts/workSpace.repository';
import {IProductRepository} from '@/server/billing/domain/contracts/product.repository';
import {IPackTypeRepository} from '@/server/billing/domain/contracts/packType.repository';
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
    let productRepo: IProductRepository;
    let packTypeRepo: IPackTypeRepository;
    let orchestrator: OnboardingChecklistReadOrchestrator;

    beforeEach(() => {
        paymentMethodRepo = makePaymentMethodRepo();
        workSpaceRepo = {hasCompletedProfile: vi.fn().mockResolvedValue(true)};
        productRepo = {hasActiveProduct: vi.fn().mockResolvedValue(true)};
        packTypeRepo = {hasActivePackType: vi.fn().mockResolvedValue(true)};
        vi.mocked(paymentMethodRepo.countEverByWorkSpaceId).mockResolvedValue(0);
        vi.mocked(paymentMethodRepo.countActiveByWorkSpaceId).mockResolvedValue(0);
        orchestrator = new OnboardingChecklistReadOrchestrator(paymentMethodRepo, workSpaceRepo, productRepo, packTypeRepo);
    });

    it('Rule A: ร้านที่กรอกข้อมูลร้านและมีแป้งที่เปิดอยู่ ถือว่าตั้งค่าครบ แม้ไม่มีห้อง ค่าน้ำไฟ ค่าส่วนกลาง หรือรอบบิล', async () => {
        const result = await orchestrator.execute('ws-1');

        expect(result).toEqual({
            hasWorkSpaceProfile: true,
            hasProduct: true,
            hasPackType: true,
            hasPaymentMethod: false,
            hasActivePaymentMethod: false,
        });
        expect(isOnboardingComplete(result)).toBe(true);
        expect(workSpaceRepo.hasCompletedProfile).toHaveBeenCalledWith('ws-1');
        expect(productRepo.hasActiveProduct).toHaveBeenCalledWith('ws-1');
        expect(packTypeRepo.hasActivePackType).toHaveBeenCalledWith('ws-1');
    });

    // B3 — docs/feature/bakery/B3-pack-types-presets.md Rule F
    it('Rule F: ไม่มีแพ็กที่เปิดอยู่ = ตั้งค่ายังไม่ครบ', async () => {
        vi.mocked(packTypeRepo.hasActivePackType).mockResolvedValueOnce(false);
        const result = await orchestrator.execute('ws-1');
        expect(result.hasPackType).toBe(false);
        expect(isOnboardingComplete(result)).toBe(false);
    });

    // B2 — docs/feature/bakery/B2-products-attributes.md Rule E
    it('Rule E: ร้านที่มีข้อมูลร้านแต่ไม่มีแป้งที่เปิดอยู่ ยังตั้งค่าไม่ครบ', async () => {
        vi.mocked(productRepo.hasActiveProduct).mockResolvedValueOnce(false);

        const result = await orchestrator.execute('ws-1');

        expect(result.hasProduct).toBe(false);
        expect(isOnboardingComplete(result)).toBe(false);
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
        expect(isOnboardingComplete(result)).toBe(true);
    });

    // S2b — ขั้นข้ามช่องทางชำระของหอถูกลบ: hasPaymentMethod = เคยมีช่องทางเท่านั้น (docs/feature/bakery/S2b-schema-baseline-seed.md)
    it('Rule A: hasPaymentMethod = เคยมีช่องทาง (รวมที่ลบแล้ว) — เป็นข้อมูลประกอบเท่านั้น', async () => {
        expect((await orchestrator.execute('ws-1')).hasPaymentMethod).toBe(false);

        vi.mocked(paymentMethodRepo.countEverByWorkSpaceId).mockResolvedValueOnce(1);
        expect((await orchestrator.execute('ws-1')).hasPaymentMethod).toBe(true);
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
            ['hasActivePaymentMethod', 'hasPackType', 'hasPaymentMethod', 'hasProduct', 'hasWorkSpaceProfile'],
        );
    });
});
