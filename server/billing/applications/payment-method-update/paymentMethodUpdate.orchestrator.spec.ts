import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PaymentMethodUpdateOrchestrator} from './paymentMethodUpdate.orchestrator';
import {IPaymentMethodRepository} from '@/server/billing/domain/repositories/paymentMethod.repository';
import {IPaymentMethodStorageRepository} from '@/server/billing/domain/contracts/paymentMethodStorage.repository';
import {PaymentMethodNotFoundError, PaymentMethodSaveError} from '@/server/billing/domain/errors/billing.error';
import {PaymentMethodEntity} from '@/server/billing/domain/entities/paymentMethod.entity';

const THAI_QR = '00020101021129370016A000000677010111011300668123456785802TH530376463045D82';

const makeRepo = (): IPaymentMethodRepository => ({
    create: vi.fn(),
    findById: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    countByWorkSpaceId: vi.fn(),
    countEverByWorkSpaceId: vi.fn(),
    countActiveByWorkSpaceId: vi.fn(),
});

const makeStorageRepo = (): IPaymentMethodStorageRepository => ({
    createSignedUrl: vi.fn(),
    delete: vi.fn(),
});

// แถว legacy: พร้อมเพย์ที่มีแต่รูป QR ไม่มีเลข
const makeLegacyQrMethod = (qrImagePath: string | null = 'payment-method/ws-1/old.png', qrImageBucket = 'workspace') =>
    PaymentMethodEntity.create({
        id: 'pm-1',
        workSpaceId: 'ws-1',
        type: 'PROMPTPAY_QR',
        label: 'พร้อมเพย์เจ้าของหอ',
        qrImagePath,
        qrImageBucket: qrImagePath ? qrImageBucket : null,
        isActive: true,
        sortOrder: 0,
    });

const baseCommand = {
    id: 'pm-1',
    workSpaceId: 'ws-1',
    type: 'PROMPTPAY_QR' as const,
    label: 'พร้อมเพย์เจ้าของหอ',
    promptPayId: '0812345678',
    isActive: true,
    sortOrder: 0,
};

describe('PaymentMethodUpdateOrchestrator', () => {
    let repo: IPaymentMethodRepository;
    let storageRepo: IPaymentMethodStorageRepository;
    let orchestrator: PaymentMethodUpdateOrchestrator;

    const savedEntity = () => vi.mocked(repo.update).mock.calls[0][0];

    beforeEach(() => {
        repo = makeRepo();
        storageRepo = makeStorageRepo();
        orchestrator = new PaymentMethodUpdateOrchestrator(repo, storageRepo);
    });

    it('throws PaymentMethodNotFoundError when method does not exist', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(baseCommand)).rejects.toBeInstanceOf(PaymentMethodNotFoundError);
    });

    it('throws PaymentMethodSaveError when update returns null', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(makeLegacyQrMethod());
        vi.mocked(repo.update).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(baseCommand)).rejects.toBeInstanceOf(PaymentMethodSaveError);
        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    // Rule C
    it('clears the PromptPay number when switching to bank transfer', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(makeLegacyQrMethod(null));
        vi.mocked(repo.update).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute({
            ...baseCommand, type: 'BANK_TRANSFER', bankName: 'กสิกรไทย', accountNumber: '1234567890', qrPayload: THAI_QR,
        });

        expect(savedEntity().promptPayId).toBeNull();
        expect(savedEntity().qrPayload).toBe(THAI_QR);
    });

    // Rule D — ไม่รับไฟล์ QR image จาก client และไฟล์ legacy ถูกลบเมื่อแก้ไข
    it('ignores qrImagePath sent by the client', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(makeLegacyQrMethod(null));
        vi.mocked(repo.update).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute({...baseCommand, qrImagePath: 'payment-method/ws-OTHER/qr.png'} as never);

        expect(savedEntity().qrImagePath).toBeNull();
        expect(savedEntity().qrImageBucket).toBeNull();
    });

    it('deletes the legacy QR image file when a method is updated', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(makeLegacyQrMethod('payment-method/ws-1/old.png'));
        vi.mocked(repo.update).mockImplementationOnce(async (entity) => entity);
        vi.mocked(storageRepo.delete).mockResolvedValueOnce(undefined);

        await orchestrator.execute(baseCommand);

        expect(storageRepo.delete).toHaveBeenCalledWith('payment-method/ws-1/old.png', 'workspace');
    });

    it('does not touch storage when there is no legacy QR image', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(makeLegacyQrMethod(null));
        vi.mocked(repo.update).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute(baseCommand);

        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    it('does not block update when storage delete fails', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(makeLegacyQrMethod());
        vi.mocked(repo.update).mockImplementationOnce(async (entity) => entity);
        vi.mocked(storageRepo.delete).mockRejectedValueOnce(new Error('storage down'));
        await expect(orchestrator.execute(baseCommand)).resolves.toBeDefined();
    });

    // wiring — ลบไฟล์เก่าด้วย WORKSPACE_BUCKET เสมอ ไม่ใช่ bucket ที่ค้างอยู่ใน DB
    it('deletes the previous QR with the workspace bucket, not the stored bucket', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(makeLegacyQrMethod('payment-method/ws-1/old.png', 'platFormSlip'));
        vi.mocked(repo.update).mockImplementationOnce(async (entity) => entity);
        vi.mocked(storageRepo.delete).mockResolvedValueOnce(undefined);

        await orchestrator.execute(baseCommand);

        expect(storageRepo.delete).toHaveBeenCalledWith('payment-method/ws-1/old.png', 'workspace');
    });

    // legacy path นอก namespace ของ workspace — ไม่ลบ (ไม่ใช่ไฟล์ของ workspace นี้)
    it('does not delete a legacy QR path outside the workspace namespace', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(makeLegacyQrMethod('payment-method/legacy.png'));
        vi.mocked(repo.update).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute(baseCommand);

        expect(storageRepo.delete).not.toHaveBeenCalled();
    });
});
