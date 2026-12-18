import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PaymentMethodListOrchestrator} from './paymentMethodList.orchestrator';
import {IPaymentMethodRepository} from '@/server/billing/domain/repositories/paymentMethod.repository';
import {IPaymentMethodStorageRepository} from '@/server/billing/domain/contracts/paymentMethodStorage.repository';
import {IResponsePaymentMethod} from '@/server/billing/applications/dto/paymentMethod.dto';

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

const baseCommand = {
    filter: {workSpaceId: 'ws-1'},
    skip: 0,
    take: 100,
};

describe('PaymentMethodListOrchestrator', () => {
    let repo: IPaymentMethodRepository;
    let storageRepo: IPaymentMethodStorageRepository;
    let orchestrator: PaymentMethodListOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        storageRepo = makeStorageRepo();
        orchestrator = new PaymentMethodListOrchestrator(repo, storageRepo);
    });

    it('creates a signed URL for a PROMPTPAY_QR method with an uploaded QR', async () => {
        const item: IResponsePaymentMethod = {
            id: 'pm-1', type: 'PROMPTPAY_QR', label: 'พร้อมเพย์', isActive: true, sortOrder: 0,
            qrImagePath: 'payment-method/ws-1/a.png', qrImageBucket: 'workspace',
        };
        vi.mocked(repo.list).mockResolvedValueOnce({total: 1, data: [item]});
        vi.mocked(storageRepo.createSignedUrl).mockResolvedValueOnce('https://signed/a.png');

        const result = await orchestrator.execute(baseCommand);

        expect(storageRepo.createSignedUrl).toHaveBeenCalledWith('payment-method/ws-1/a.png', 'workspace', 3600);
        expect(result.data[0].qrImageUrl).toBe('https://signed/a.png');
    });

    it('creates a signed URL for a BANK_TRANSFER method with an uploaded QR', async () => {
        const item: IResponsePaymentMethod = {
            id: 'pm-2', type: 'BANK_TRANSFER', label: 'ธนาคารกสิกรไทย', isActive: true, sortOrder: 1,
            bankName: 'กสิกรไทย', accountNumber: '1234567890',
            qrImagePath: 'payment-method/ws-1/b.png', qrImageBucket: 'workspace',
        };
        vi.mocked(repo.list).mockResolvedValueOnce({total: 1, data: [item]});
        vi.mocked(storageRepo.createSignedUrl).mockResolvedValueOnce('https://signed/b.png');

        const result = await orchestrator.execute(baseCommand);

        expect(storageRepo.createSignedUrl).toHaveBeenCalledWith('payment-method/ws-1/b.png', 'workspace', 3600);
        expect(result.data[0].qrImageUrl).toBe('https://signed/b.png');
    });

    it('does not call storage when a method has no uploaded QR', async () => {
        const item: IResponsePaymentMethod = {
            id: 'pm-3', type: 'BANK_TRANSFER', label: 'ธนาคารกสิกรไทย', isActive: true, sortOrder: 0,
            bankName: 'กสิกรไทย', accountNumber: '1234567890',
        };
        vi.mocked(repo.list).mockResolvedValueOnce({total: 1, data: [item]});

        const result = await orchestrator.execute(baseCommand);

        expect(storageRepo.createSignedUrl).not.toHaveBeenCalled();
        expect(result.data[0].qrImageUrl).toBeUndefined();
    });

    // Rule E — ไม่ sign QR path ที่ไม่ใช่ของ workspace นี้ และไม่ใช้ bucket ที่ค้างอยู่ใน DB
    it('does not sign a QR path outside the workspace scope', async () => {
        const item: IResponsePaymentMethod = {
            id: 'pm-4', type: 'PROMPTPAY_QR', label: 'พร้อมเพย์', isActive: true, sortOrder: 0,
            qrImagePath: 'payment-method/ws-OTHER/a.png', qrImageBucket: 'workspace',
        };
        vi.mocked(repo.list).mockResolvedValueOnce({total: 1, data: [item]});

        const result = await orchestrator.execute(baseCommand);

        expect(storageRepo.createSignedUrl).not.toHaveBeenCalled();
        expect(result.data[0].qrImageUrl).toBeNull();
    });

    it('signs with the workspace bucket even if a different bucket is stored', async () => {
        const item: IResponsePaymentMethod = {
            id: 'pm-5', type: 'PROMPTPAY_QR', label: 'พร้อมเพย์', isActive: true, sortOrder: 0,
            qrImagePath: 'payment-method/ws-1/a.png', qrImageBucket: 'platFormSlip',
        };
        vi.mocked(repo.list).mockResolvedValueOnce({total: 1, data: [item]});
        vi.mocked(storageRepo.createSignedUrl).mockResolvedValueOnce('https://signed/a.png');

        await orchestrator.execute(baseCommand);

        expect(storageRepo.createSignedUrl).toHaveBeenCalledWith('payment-method/ws-1/a.png', 'workspace', 3600);
    });
});
