import {describe, it, expect, vi, beforeEach} from 'vitest';
import {OnboardingChecklistReadOrchestrator} from './onboardingChecklistRead.orchestrator';
import {IPaymentMethodRepository} from '@/server/billing/domain/repositories/paymentMethod.repository';
import {ICommonExpenseRepository} from '@/server/billing/domain/repositories/commonExpense.repository';
import {IUtilitySettingRepository} from '@/server/billing/domain/repositories/utilitySetting.repository';
import {IBillingConfigRepository} from '@/server/billing/domain/repositories/billingConfig.repository';
import {IRoomRepository} from '@/server/billing/domain/contracts/room.repository';
import {IWorkSpaceRepository} from '@/server/billing/domain/contracts/workSpace.repository';
import {ICommonExpenseSettingRepository} from '@/server/billing/domain/repositories/commonExpenseSetting.repository';
import {IPaymentSetupSettingRepository} from '@/server/billing/domain/repositories/paymentSetupSetting.repository';
import {isOnboardingComplete} from '@/server/billing/applications/dto/onboardingChecklist.dto';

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

const makeCommonExpenseRepo = (): ICommonExpenseRepository => ({
    create: vi.fn(),
    findByName: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    existsByWorkSpaceId: vi.fn(),
});

const makeUtilitySettingRepo = (): IUtilitySettingRepository => ({
    findForCycle: vi.fn(),
    findChainHead: vi.fn(),
    create: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    existsByWorkSpaceId: vi.fn(),
});

const makeBillingConfigRepo = (): IBillingConfigRepository => ({
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    findByWorkSpaceId: vi.fn(),
    findWorkSpaceExist: vi.fn(),
});

const makeRoomRepo = (): IRoomRepository => ({
    findOccupiedByIds: vi.fn(),
    existsByWorkSpaceId: vi.fn(),
    findExistByIds: vi.fn(),
    findLiveIdsByWorkSpaceId: vi.fn(),
    findLiveRentsByWorkSpaceId: vi.fn(),
    findNamesByIds: vi.fn(),
});

const makeWorkSpaceRepo = (): IWorkSpaceRepository => ({
    hasCompletedProfile: vi.fn(),
});

describe('OnboardingChecklistReadOrchestrator', () => {
    let paymentMethodRepo: IPaymentMethodRepository;
    let commonExpenseRepo: ICommonExpenseRepository;
    let utilitySettingRepo: IUtilitySettingRepository;
    let billingConfigRepo: IBillingConfigRepository;
    let roomRepo: IRoomRepository;
    let workSpaceRepo: IWorkSpaceRepository;
    let settingRepo: ICommonExpenseSettingRepository;
    let paymentSetupRepo: IPaymentSetupSettingRepository;
    let orchestrator: OnboardingChecklistReadOrchestrator;

    beforeEach(() => {
        paymentMethodRepo = makePaymentMethodRepo();
        commonExpenseRepo = makeCommonExpenseRepo();
        utilitySettingRepo = makeUtilitySettingRepo();
        billingConfigRepo = makeBillingConfigRepo();
        roomRepo = makeRoomRepo();
        workSpaceRepo = makeWorkSpaceRepo();
        settingRepo = {isNotCollected: vi.fn().mockResolvedValue(false), setNotCollected: vi.fn()};
        paymentSetupRepo = {isSkipped: vi.fn().mockResolvedValue(false), markSkipped: vi.fn()};
        vi.mocked(paymentMethodRepo.countEverByWorkSpaceId).mockResolvedValue(0);
        vi.mocked(paymentMethodRepo.countActiveByWorkSpaceId).mockResolvedValue(0);
        orchestrator = new OnboardingChecklistReadOrchestrator(
            paymentMethodRepo, commonExpenseRepo, utilitySettingRepo, billingConfigRepo, roomRepo, workSpaceRepo, settingRepo, paymentSetupRepo,
        );
    });

    const otherStepsDone = (overrides: {room?: boolean} = {}) => {
        vi.mocked(commonExpenseRepo.existsByWorkSpaceId).mockResolvedValue(true);
        vi.mocked(utilitySettingRepo.existsByWorkSpaceId).mockResolvedValue(true);
        vi.mocked(billingConfigRepo.findWorkSpaceExist).mockResolvedValue(true);
        vi.mocked(roomRepo.existsByWorkSpaceId).mockResolvedValue(overrides.room ?? true);
        vi.mocked(workSpaceRepo.hasCompletedProfile).mockResolvedValue(true);
    };

    // K9-1 — ข้ามขั้นช่องทางชำระเงินได้ (docs/keen/k9-onboarding-skip-payment-plan.md)
    it('Rule A1: setup is complete when the payment step is skipped and the other 5 steps are done', async () => {
        otherStepsDone();
        vi.mocked(paymentSetupRepo.isSkipped).mockResolvedValueOnce(true);

        const result = await orchestrator.execute('ws-1');

        expect(result).toMatchObject({hasPaymentMethod: true, paymentSetupSkipped: true, hasActivePaymentMethod: false});
        expect(isOnboardingComplete(result)).toBe(true);
        expect(paymentSetupRepo.isSkipped).toHaveBeenCalledWith('ws-1');
    });

    it('Rule A2: setup stays incomplete when payment is skipped but another step is missing', async () => {
        otherStepsDone({room: false});
        vi.mocked(paymentSetupRepo.isSkipped).mockResolvedValueOnce(true);

        expect(isOnboardingComplete(await orchestrator.execute('ws-1'))).toBe(false);
    });

    it('Rule A3: a dorm that ever had a payment method stays setup-complete after deleting it', async () => {
        otherStepsDone();
        vi.mocked(paymentMethodRepo.countEverByWorkSpaceId).mockResolvedValueOnce(1);
        vi.mocked(paymentMethodRepo.countActiveByWorkSpaceId).mockResolvedValueOnce(0);

        const result = await orchestrator.execute('ws-1');

        expect(result).toMatchObject({hasPaymentMethod: true, paymentSetupSkipped: false, hasActivePaymentMethod: false});
        expect(isOnboardingComplete(result)).toBe(true);
    });

    it('Rule A3: the payment step is not done for a dorm that never had a method and never skipped', async () => {
        otherStepsDone();

        const result = await orchestrator.execute('ws-1');

        expect(result.hasPaymentMethod).toBe(false);
        expect(isOnboardingComplete(result)).toBe(false);
    });

    it('Rule E1: a dorm with an active payment method and no skip row is complete exactly as before', async () => {
        otherStepsDone();
        vi.mocked(paymentMethodRepo.countEverByWorkSpaceId).mockResolvedValueOnce(1);
        vi.mocked(paymentMethodRepo.countActiveByWorkSpaceId).mockResolvedValueOnce(1);

        const result = await orchestrator.execute('ws-1');

        expect(result).toMatchObject({hasPaymentMethod: true, paymentSetupSkipped: false, hasActivePaymentMethod: true});
        expect(isOnboardingComplete(result)).toBe(true);
    });

    it('Rule A6: hasActivePaymentMethod counts active methods only (inactive-only dorm = no payment info)', async () => {
        otherStepsDone();
        vi.mocked(paymentMethodRepo.countEverByWorkSpaceId).mockResolvedValueOnce(2);
        vi.mocked(paymentMethodRepo.countActiveByWorkSpaceId).mockResolvedValueOnce(0);

        const result = await orchestrator.execute('ws-1');

        expect(result.hasActivePaymentMethod).toBe(false);
        expect(paymentMethodRepo.countActiveByWorkSpaceId).toHaveBeenCalledWith('ws-1');
    });

    // APP-04a — หอที่ไม่เก็บค่าส่วนกลางผ่านขั้น 3 ได้โดยไม่ต้องสร้างรายการ 0 บาท (docs/feature/launch/phase1-sales-launch.md § 7)
    it('Rule B: counts step 3 as done when the workspace is marked not-collected with no expense rows', async () => {
        vi.mocked(commonExpenseRepo.existsByWorkSpaceId).mockResolvedValueOnce(false);
        vi.mocked(settingRepo.isNotCollected).mockResolvedValueOnce(true);

        const result = await orchestrator.execute('ws-1');

        expect(result.hasCommonExpense).toBe(true);
        expect(settingRepo.isNotCollected).toHaveBeenCalledWith('ws-1');
    });

    it('Rule B: step 3 stays undone with neither expense rows nor the not-collected flag', async () => {
        vi.mocked(commonExpenseRepo.existsByWorkSpaceId).mockResolvedValueOnce(false);

        const result = await orchestrator.execute('ws-1');

        expect(result.hasCommonExpense).toBe(false);
    });

    it('checks all 6 steps via a single execute() call (parallel reads, one round trip)', async () => {
        vi.mocked(paymentMethodRepo.countEverByWorkSpaceId).mockResolvedValueOnce(1);
        vi.mocked(commonExpenseRepo.existsByWorkSpaceId).mockResolvedValueOnce(true);
        vi.mocked(utilitySettingRepo.existsByWorkSpaceId).mockResolvedValueOnce(false);
        vi.mocked(billingConfigRepo.findWorkSpaceExist).mockResolvedValueOnce(true);
        vi.mocked(roomRepo.existsByWorkSpaceId).mockResolvedValueOnce(true);
        vi.mocked(workSpaceRepo.hasCompletedProfile).mockResolvedValueOnce(true);

        const result = await orchestrator.execute('ws-1');

        expect(result).toEqual({
            hasWorkSpaceProfile: true,
            hasPaymentMethod: true,
            hasCommonExpense: true,
            hasUtilitySetting: false,
            hasBillingConfig: true,
            hasRoom: true,
            paymentSetupSkipped: false,
            hasActivePaymentMethod: false,
        });
        expect(paymentMethodRepo.countEverByWorkSpaceId).toHaveBeenCalledWith('ws-1');
        expect(commonExpenseRepo.existsByWorkSpaceId).toHaveBeenCalledWith('ws-1');
        expect(utilitySettingRepo.existsByWorkSpaceId).toHaveBeenCalledWith('ws-1');
        expect(billingConfigRepo.findWorkSpaceExist).toHaveBeenCalledWith('ws-1');
        expect(roomRepo.existsByWorkSpaceId).toHaveBeenCalledWith('ws-1');
        expect(workSpaceRepo.hasCompletedProfile).toHaveBeenCalledWith('ws-1');
    });

    it('reports hasPaymentMethod: false when the workspace has zero payment methods (count-based check, not existence)', async () => {
        vi.mocked(paymentMethodRepo.countEverByWorkSpaceId).mockResolvedValueOnce(0);
        vi.mocked(commonExpenseRepo.existsByWorkSpaceId).mockResolvedValueOnce(false);
        vi.mocked(utilitySettingRepo.existsByWorkSpaceId).mockResolvedValueOnce(false);
        vi.mocked(billingConfigRepo.findWorkSpaceExist).mockResolvedValueOnce(false);
        vi.mocked(roomRepo.existsByWorkSpaceId).mockResolvedValueOnce(false);
        vi.mocked(workSpaceRepo.hasCompletedProfile).mockResolvedValueOnce(false);

        const result = await orchestrator.execute('ws-1');

        expect(result.hasPaymentMethod).toBe(false);
    });

    it('reports hasRoom: false when the workspace has zero rooms', async () => {
        vi.mocked(paymentMethodRepo.countEverByWorkSpaceId).mockResolvedValueOnce(1);
        vi.mocked(commonExpenseRepo.existsByWorkSpaceId).mockResolvedValueOnce(true);
        vi.mocked(utilitySettingRepo.existsByWorkSpaceId).mockResolvedValueOnce(true);
        vi.mocked(billingConfigRepo.findWorkSpaceExist).mockResolvedValueOnce(true);
        vi.mocked(roomRepo.existsByWorkSpaceId).mockResolvedValueOnce(false);
        vi.mocked(workSpaceRepo.hasCompletedProfile).mockResolvedValueOnce(true);

        const result = await orchestrator.execute('ws-1');

        expect(result.hasRoom).toBe(false);
    });

    it('reports hasWorkSpaceProfile: false when the workspace still has the placeholder name', async () => {
        vi.mocked(paymentMethodRepo.countEverByWorkSpaceId).mockResolvedValueOnce(1);
        vi.mocked(commonExpenseRepo.existsByWorkSpaceId).mockResolvedValueOnce(true);
        vi.mocked(utilitySettingRepo.existsByWorkSpaceId).mockResolvedValueOnce(true);
        vi.mocked(billingConfigRepo.findWorkSpaceExist).mockResolvedValueOnce(true);
        vi.mocked(roomRepo.existsByWorkSpaceId).mockResolvedValueOnce(true);
        vi.mocked(workSpaceRepo.hasCompletedProfile).mockResolvedValueOnce(false);

        const result = await orchestrator.execute('ws-1');

        expect(result.hasWorkSpaceProfile).toBe(false);
    });

});
