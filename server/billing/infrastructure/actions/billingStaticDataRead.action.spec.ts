import {describe, it, expect, vi, beforeEach} from 'vitest';
import {getAuthorizedActionContext} from '@/server/share/libs/actionContext';
import {roomSubscriptionContainer} from '@/server/billing/di/roomSubscription.container';
import {utilitySettingContainer} from '@/server/billing/di/utilitySetting.container';
import {paymentMethodContainer} from '@/server/billing/di/paymentMethod.container';
import {BillingConfigContainer} from '@/server/billing/di/billingConfig.container';
import {billingStaticDataContainer} from '@/server/billing/di/billingStaticData.container';
import {billingStaticDataReadAction} from './billingStaticDataRead.action';

vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: vi.fn(),
}));

const roomSubscriptionListUseCaseHandle = vi.fn();
vi.mock('@/server/billing/di/roomSubscription.container', () => ({
    roomSubscriptionContainer: vi.fn(() => ({
        roomSubscriptionListUseCase: {handle: roomSubscriptionListUseCaseHandle},
    })),
}));

const utilitySettingListUseCaseHandle = vi.fn();
vi.mock('@/server/billing/di/utilitySetting.container', () => ({
    utilitySettingContainer: vi.fn(() => ({
        utilitySettingListUseCase: {handle: utilitySettingListUseCaseHandle},
    })),
}));

const paymentMethodListUseCaseHandle = vi.fn();
vi.mock('@/server/billing/di/paymentMethod.container', () => ({
    paymentMethodContainer: vi.fn(() => ({
        paymentMethodListUseCase: {handle: paymentMethodListUseCaseHandle},
    })),
}));

const billingConfigReadUseCaseHandle = vi.fn();
vi.mock('@/server/billing/di/billingConfig.container', () => ({
    BillingConfigContainer: vi.fn(() => ({
        billingConfigReadUseCase: {handle: billingConfigReadUseCaseHandle},
    })),
}));

const meterRecordListHandle = vi.fn();
vi.mock('@/server/billing/di/billingStaticData.container', () => ({
    billingStaticDataContainer: vi.fn(() => ({
        meterRecordListRepository: {list: meterRecordListHandle},
    })),
}));

const AUTH_CONTEXT = {ip: '127.0.0.1', userAgent: 'vitest', workSpaceId: 'ws-1', actorId: 'actor-1'};

describe('billingStaticDataReadAction', () => {
    beforeEach(() => {
        vi.mocked(getAuthorizedActionContext).mockReset().mockResolvedValue(AUTH_CONTEXT as never);
        roomSubscriptionListUseCaseHandle.mockReset().mockResolvedValue({data: [{id: 'sub-1'}], total: 1});
        utilitySettingListUseCaseHandle.mockReset().mockResolvedValue({data: [{id: 'util-1'}], total: 1});
        paymentMethodListUseCaseHandle.mockReset().mockResolvedValue({data: [{id: 'pm-1'}], total: 1});
        billingConfigReadUseCaseHandle.mockReset().mockResolvedValue({cutOffDay: 25, invoiceOrientation: 'PORTRAIT'});
        meterRecordListHandle.mockReset().mockResolvedValue({data: [{id: 'meter-1'}], total: 1});
        vi.mocked(roomSubscriptionContainer).mockClear();
        vi.mocked(utilitySettingContainer).mockClear();
        vi.mocked(paymentMethodContainer).mockClear();
        vi.mocked(BillingConfigContainer).mockClear();
        vi.mocked(billingStaticDataContainer).mockClear();
    });

    it('resolves auth context exactly once, not once per data source', async () => {
        await billingStaticDataReadAction();

        expect(getAuthorizedActionContext).toHaveBeenCalledTimes(1);
    });

    it('returns null only for the failed data source when one usecase rejects, others still resolve', async () => {
        paymentMethodListUseCaseHandle.mockReset().mockRejectedValue(new Error('db down'));

        const result = await billingStaticDataReadAction();

        expect(result).toMatchObject({
            paymentMethods: null,
            roomSubscriptions: {data: [{id: 'sub-1'}], total: 1},
            utilitySettings: {data: [{id: 'util-1'}], total: 1},
            billingConfig: {cutOffDay: 25, invoiceOrientation: 'PORTRAIT'},
            meterRecords: {data: [{id: 'meter-1'}], total: 1},
        });
    });

    it('passes the same workSpaceId from auth context to all 5 usecases', async () => {
        await billingStaticDataReadAction();

        expect(billingConfigReadUseCaseHandle).toHaveBeenCalledWith('ws-1', expect.anything(), expect.anything());

        const filterOf = (mockFn: typeof roomSubscriptionListUseCaseHandle) => mockFn.mock.calls[0][0].filter;
        expect(filterOf(roomSubscriptionListUseCaseHandle).workSpaceId).toBe('ws-1');
        expect(filterOf(utilitySettingListUseCaseHandle).workSpaceId).toBe('ws-1');
        expect(filterOf(paymentMethodListUseCaseHandle).workSpaceId).toBe('ws-1');
        expect(meterRecordListHandle.mock.calls[0][0].workSpaceId).toBe('ws-1');
    });
});
