import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PaymentMethodDeleteOrchestrator} from './paymentMethodDelete.orchestrator';
import {IPaymentMethodRepository} from '@/server/billing/domain/repositories/paymentMethod.repository';
import {IPaymentMethodStorageRepository} from '@/server/billing/domain/contracts/paymentMethodStorage.repository';
import {PaymentMethodNotFoundError} from '@/server/billing/domain/errors/billing.error';
import {PaymentMethodEntity} from '@/server/billing/domain/entities/paymentMethod.entity';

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

describe('PaymentMethodDeleteOrchestrator', () => {
    let repo: IPaymentMethodRepository;
    let storageRepo: IPaymentMethodStorageRepository;
    let orchestrator: PaymentMethodDeleteOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        storageRepo = makeStorageRepo();
        orchestrator = new PaymentMethodDeleteOrchestrator(repo, storageRepo);
    });

    it('throws PaymentMethodNotFoundError when method does not exist', async () => {
        vi.mocked(repo.softDelete).mockResolvedValueOnce(null);
        await expect(orchestrator.execute('pm-1', 'ws-1')).rejects.toBeInstanceOf(PaymentMethodNotFoundError);
    });

    it('deletes QR file from storage when deleted method has qrImagePath', async () => {
        const deleted = PaymentMethodEntity.create({
            id: 'pm-1',
            workSpaceId: 'ws-1',
            type: 'PROMPTPAY_QR',
            label: 'พร้อมเพย์เจ้าของหอ',
            qrImagePath: 'payment-method/ws-1/old.png',
            qrImageBucket: 'workspace',
            isActive: true,
            sortOrder: 0,
        });
        vi.mocked(repo.softDelete).mockResolvedValueOnce(deleted);
        vi.mocked(storageRepo.delete).mockResolvedValueOnce(undefined);
        await orchestrator.execute('pm-1', 'ws-1');
        expect(storageRepo.delete).toHaveBeenCalledWith('payment-method/ws-1/old.png', 'workspace');
    });

    it('does not call storage delete when deleted method has no qrImagePath', async () => {
        const deleted = PaymentMethodEntity.create({
            id: 'pm-2',
            workSpaceId: 'ws-1',
            type: 'BANK_TRANSFER',
            label: 'ธนาคารกสิกรไทย',
            bankName: 'กสิกรไทย',
            accountNumber: '1234567890',
            isActive: true,
            sortOrder: 0,
        });
        vi.mocked(repo.softDelete).mockResolvedValueOnce(deleted);
        await orchestrator.execute('pm-2', 'ws-1');
        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    it('does not block delete when storage delete fails', async () => {
        const deleted = PaymentMethodEntity.create({
            id: 'pm-1',
            workSpaceId: 'ws-1',
            type: 'PROMPTPAY_QR',
            label: 'พร้อมเพย์เจ้าของหอ',
            qrImagePath: 'payment-method/ws-1/old.png',
            qrImageBucket: 'workspace',
            isActive: true,
            sortOrder: 0,
        });
        vi.mocked(repo.softDelete).mockResolvedValueOnce(deleted);
        vi.mocked(storageRepo.delete).mockRejectedValueOnce(new Error('storage down'));
        await expect(orchestrator.execute('pm-1', 'ws-1')).resolves.toBeDefined();
    });
});
