import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PaymentMethodCreateOrchestrator} from './paymentMethodCreate.orchestrator';
import {IPaymentMethodRepository} from '@/server/billing/domain/repositories/paymentMethod.repository';
import {PaymentMethodLimitExceededError, PaymentMethodSaveError} from '@/server/billing/domain/errors/billing.error';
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

const baseCommand = {
    workSpaceId: 'ws-1',
    type: 'BANK_TRANSFER' as const,
    label: 'ธนาคารกสิกรไทย',
    bankName: 'กสิกรไทย',
    accountName: 'บริษัท หอพัก',
    accountNumber: '1234567890',
    qrPayload: THAI_QR,
    isActive: true,
    sortOrder: 0,
};

describe('PaymentMethodCreateOrchestrator', () => {
    let repo: IPaymentMethodRepository;
    let orchestrator: PaymentMethodCreateOrchestrator;

    const savedEntity = () => vi.mocked(repo.create).mock.calls[0][0];

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new PaymentMethodCreateOrchestrator(repo);
    });

    it('throws PaymentMethodLimitExceededError when workspace already has 2 methods', async () => {
        vi.mocked(repo.countByWorkSpaceId).mockResolvedValueOnce(2);
        await expect(orchestrator.execute(baseCommand)).rejects.toBeInstanceOf(PaymentMethodLimitExceededError);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('throws PaymentMethodSaveError when repository fails to create', async () => {
        vi.mocked(repo.countByWorkSpaceId).mockResolvedValueOnce(0);
        vi.mocked(repo.create).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(baseCommand)).rejects.toBeInstanceOf(PaymentMethodSaveError);
    });

    it('creates a payment method when under the limit', async () => {
        vi.mocked(repo.countByWorkSpaceId).mockResolvedValueOnce(1);
        const entity = PaymentMethodEntity.create({...baseCommand, id: 'pm-1'});
        vi.mocked(repo.create).mockResolvedValueOnce(entity);
        const result = await orchestrator.execute(baseCommand);
        expect(result.id).toBe('pm-1');
    });

    // Rule C — ฟิลด์ของประเภทอื่นไม่ค้าง
    it('clears bank fields and QR payload when saving a PromptPay method', async () => {
        vi.mocked(repo.countByWorkSpaceId).mockResolvedValueOnce(0);
        vi.mocked(repo.create).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute({...baseCommand, type: 'PROMPTPAY_QR', promptPayId: '0812345678'});

        const saved = savedEntity();
        expect(saved.promptPayId).toBe('0812345678');
        expect(saved.bankName).toBeNull();
        expect(saved.accountName).toBeNull();
        expect(saved.accountNumber).toBeNull();
        expect(saved.qrPayload).toBeNull();
    });

    it('clears the PromptPay number when saving a bank transfer method', async () => {
        vi.mocked(repo.countByWorkSpaceId).mockResolvedValueOnce(0);
        vi.mocked(repo.create).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute({...baseCommand, promptPayId: '0812345678'});

        const saved = savedEntity();
        expect(saved.promptPayId).toBeNull();
        expect(saved.qrPayload).toBe(THAI_QR);
        expect(saved.accountNumber).toBe('1234567890');
    });

    it('stores the PromptPay number without separators', async () => {
        vi.mocked(repo.countByWorkSpaceId).mockResolvedValueOnce(0);
        vi.mocked(repo.create).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute({...baseCommand, type: 'PROMPTPAY_QR', promptPayId: '081-234 5678'});

        expect(savedEntity().promptPayId).toBe('0812345678');
    });

    // Rule D — ไม่รับไฟล์ QR image จาก client อีก
    it('never stores a QR image, even when the client sends one', async () => {
        vi.mocked(repo.countByWorkSpaceId).mockResolvedValueOnce(0);
        vi.mocked(repo.create).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute({
            ...baseCommand, type: 'PROMPTPAY_QR', promptPayId: '0812345678',
            qrImagePath: 'payment-method/ws-1/qr.png', qrImageUrl: 'https://x', qrImageBucket: 'workspace',
        } as never);

        const saved = savedEntity();
        expect(saved.qrImagePath).toBeNull();
        expect(saved.qrImageUrl).toBeNull();
        expect(saved.qrImageBucket).toBeNull();
    });
});
