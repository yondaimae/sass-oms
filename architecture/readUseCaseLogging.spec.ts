import {describe, it, expect, vi} from 'vitest';

// กติกา log (CLAUDE.md § Public Service Layer): read สำเร็จ → debug (ไม่ลง AuditLog), ล้มเหลว → AuditLog เสมอ
// ยกเว้น read ที่ให้สิทธิ์เข้าถึงไฟล์ (D1) ที่ยังลง AuditLog ตอนสำเร็จ — ดู docs/fix/architecture/phase1-boundary-rules-and-tooling.md
type UseCaseCtor = new (orchestrator: never, logger: never) => { handle: (command: never, traceId?: string) => Promise<unknown> };

const READS: [string, () => Promise<Record<string, unknown>>, string][] = [
    ['BillingConfigReadUseCase', () => import('@/server/billing/applications/billing-config/billingConfigRead.usecase'), 'billingConfigRead'],
    ['BillingCycleStaleDraftReadUseCase', () => import('@/server/billing/applications/billing-cycle-stale-draft-read/billingCycleStaleDraftRead.usecase'), ''],
    ['BillingCycleFindInvoicedRoomsUseCase', () => import('@/server/billing/applications/billing-cycle-find-invoiced-rooms/billingCycleFindInvoicedRooms.usecase'), ''],
    ['InvoiceDraftExistsUseCase', () => import('@/server/billing/applications/invoice-draft-exists/invoiceDraftExists.usecase'), ''],
    ['PaymentMethodListUseCase', () => import('@/server/billing/applications/payment-method-list/paymentMethodList.usecase'), ''],
    ['RoomSubscriptionGroupOptionsUseCase', () => import('@/server/billing/applications/room-subscription-group-options/roomSubscriptionGroupOptions.usecase'), ''],
    ['SlipListUseCase', () => import('@/server/billing/applications/slip-list/slipList.usecase'), ''],
    ['UtilityRateChangePreviewReadUseCase', () => import('@/server/billing/applications/utility-rate-change-preview-read/utilityRateChangePreviewRead.usecase'), ''],
    ['UtilitySettingFindForCycleUseCase', () => import('@/server/billing/applications/utility-setting-find-for-cycle/utilitySettingFindForCycle.usecase'), ''],
    ['MeterReadingFindByCycleUseCase', () => import('@/server/meter/applications/meter-reading-find-by-cycle/meterReadingFindByCycle.usecase'), ''],
    ['MeterLatestReadingCycleReadUseCase', () => import('@/server/meter/applications/meter-latest-reading-cycle-read/meterLatestReadingCycleRead.usecase'), ''],
    ['MeterRepriceableCountReadUseCase', () => import('@/server/meter/applications/meter-repriceable-count-read/meterRepriceableCountRead.usecase'), ''],
    ['PlatformAdminListContactsUseCase', () => import('@/server/platformAdmin/applications/platform-admin-list-contacts/platformAdminListContacts.usecase'), ''],
    ['OnboardingSetupCompleteReadUseCase', () => import('@/server/billing/applications/onboarding-setup-complete-read/onboardingSetupCompleteRead.usecase'), ''],
    ['PlatformPaymentSettingReadUseCase', () => import('@/server/platformAdmin/applications/platform-payment-setting-read/platformPaymentSettingRead.usecase'), ''],
    ['RoomCountByTenantUseCase', () => import('@/server/rooms/applications/room-count-by-tenant/roomCountByTenant.usecase'), ''],
    ['RoomExistAnyUseCase', () => import('@/server/rooms/applications/room-exist-any/roomExistAny.usecase'), ''],
    ['RoomFindExistUseCase', () => import('@/server/rooms/applications/room-find-exist/roomFindExist.usecase'), ''],
    ['RoomFindOccupiedUseCase', () => import('@/server/rooms/applications/room-find-occupied/roomFindOccupied.usecase'), ''],
    ['RoomFindLiveIdsUseCase', () => import('@/server/rooms/applications/room-find-live-ids/roomFindLiveIds.usecase'), ''],
    ['RoomFindLiveRentsUseCase', () => import('@/server/rooms/applications/room-find-live-rents/roomFindLiveRents.usecase'), ''],
    ['RoomFindNamesUseCase', () => import('@/server/rooms/applications/room-find-names/roomFindNames.usecase'), ''],
    ['RoomListUseCase', () => import('@/server/rooms/applications/room-list/roomList.usecase'), ''],
    ['StorageObjectFindUseCase', () => import('@/server/storage/applications/storage-object-find/storageObjectFind.usecase'), ''],
    ['StorageUnclaimedListUseCase', () => import('@/server/storage/applications/storage-unclaimed-list/storageUnclaimedList.usecase'), ''],
    ['TenantExpiryCheckUseCase', () => import('@/server/tenant/applications/tenant-expiry-check/tenantExpiryCheck.usecase'), ''],
    ['TenantPlanListUseCase', () => import('@/server/tenant/applications/tenant-plan-list/tenantPlanList.usecase'), ''],
    ['TenantPlanPurchaseHistoryListUseCase', () => import('@/server/tenant/applications/tenant-plan-purchase-history-list/tenantPlanPurchaseHistoryList.usecase'), ''],
    ['TenantPlanPurchaseReadUseCase', () => import('@/server/tenant/applications/tenant-plan-purchase-read/tenantPlanPurchaseRead.usecase'), ''],
    ['TenantSupportContactReadUseCase', () => import('@/server/tenant/applications/tenant-support-contact-read/tenantSupportContactRead.usecase'), ''],
    ['TenantPlanPurchaseLatestReadUseCase', () => import('@/server/tenant/applications/tenant-plan-purchase-latest-read/tenantPlanPurchaseLatestRead.usecase'), ''],
    ['TenantPlanPurchaseReviewListUseCase', () => import('@/server/tenant/applications/tenant-plan-purchase-review-list/tenantPlanPurchaseReviewList.usecase'), ''],
    // ใบเสร็จรับเงินค่าแผน — docs/feature/tenant/plan-purchase-receipt.md
    ['TenantPlanReceiptReadUseCase', () => import('@/server/tenant/applications/tenant-plan-receipt-read/tenantPlanReceiptRead.usecase'), ''],
    ['TenantPlanReceiptAdminListUseCase', () => import('@/server/tenant/applications/tenant-plan-receipt-admin-list/tenantPlanReceiptAdminList.usecase'), ''],
    ['TenantPlanQuoteUseCase', () => import('@/server/tenant/applications/tenant-plan-quote/tenantPlanQuote.usecase'), ''],
    ['TenantRoomLimitCheckUseCase', () => import('@/server/tenant/applications/tenant-room-limit-check/tenantRoomLimitCheck.usecase'), ''],
    ['TenantSummaryReadUseCase', () => import('@/server/tenant/applications/tenant-summary-read/tenantSummaryRead.usecase'), ''],
    ['TenantUserLimitCheckUseCase', () => import('@/server/tenant/applications/tenant-user-limit-check/tenantUserLimitCheck.usecase'), ''],
    ['WorkSpaceListUseCase', () => import('@/server/tenant/applications/workspace-list/workSpaceList.usecase'), ''],
    ['WorkSpaceProfileCompleteCheckUseCase', () => import('@/server/tenant/applications/workspace-profile-complete-check/workSpaceProfileCompleteCheck.usecase'), ''],
    ['ProfileFindByEmailUseCase', () => import('@/server/users/applications/profile-find-by-email/profileFindByEmail.usecase'), ''],
    ['ProfileFindContactsByIdsUseCase', () => import('@/server/users/applications/profile-find-contacts-by-ids/profileFindContactsByIds.usecase'), ''],
    ['ProfileFindNamesByIdsUseCase', () => import('@/server/users/applications/profile-find-names-by-ids/profileFindNamesByIds.usecase'), ''],
    ['ProfileFindRecipientUseCase', () => import('@/server/users/applications/profile-find-recipient/profileFindRecipient.usecase'), ''],
    ['MembershipCountSeatsUseCase', () => import('@/server/users/applications/membership-count-seats/membershipCountSeats.usecase'), ''],
    ['ProfileFindOwnerRecipientsUseCase', () => import('@/server/users/applications/profile-find-owner-recipients/profileFindOwnerRecipients.usecase'), ''],
    ['UserListUseCase', () => import('@/server/users/applications/user-list/userList.usecase'), ''],
    ['WorkSpaceFindTenantIdUseCase', () => import('@/server/tenant/applications/workspace-find-tenant-id/workSpaceFindTenantId.usecase'), ''],
    ['WorkSpaceFindNameUseCase', () => import('@/server/tenant/applications/workspace-find-name/workSpaceFindName.usecase'), ''],
    ['MembershipListWorkspaceIdsUseCase', () => import('@/server/users/applications/membership-list-workspace-ids/membershipListWorkspaceIds.usecase'), ''],
    // authorization reads จาก C2
    ['ProfileFindByIdUseCase', () => import('@/server/users/applications/profile-find-by-id/profileFindById.usecase'), ''],
    ['MembershipFindByProfileAndWorkspaceUseCase', () => import('@/server/users/applications/membership-find-by-profile-and-workspace/membershipFindByProfileAndWorkspace.usecase'), ''],
    ['MembershipFindFirstUseCase', () => import('@/server/users/applications/membership-find-first/membershipFindFirst.usecase'), ''],
    ['RolePermissionCheckUseCase', () => import('@/server/users/applications/role-permission-check/rolePermissionCheck.usecase'), ''],
    ['PermissionFindFeatureKeyUseCase', () => import('@/server/users/applications/permission-find-feature-key/permissionFindFeatureKey.usecase'), ''],
];

// D1 — read ที่สร้าง signed URL ให้เปิดไฟล์ (สลิป/รูป) ต้องมีร่องรอยใน AuditLog ว่าใครเปิดอะไรเมื่อไร
const ACCESS_GRANTING_READS: [string, () => Promise<Record<string, unknown>>][] = [
    ['StorageCreateSignedUrlUseCase', () => import('@/server/storage/applications/storage-create-signed-url/storageCreateSignedUrl.usecase')],
    ['StorageCreateSignedUrlsUseCase', () => import('@/server/storage/applications/storage-create-signed-urls/storageCreateSignedUrls.usecase')],
    ['TenantPlanPurchaseSlipReadUseCase', () => import('@/server/tenant/applications/tenant-plan-purchase-slip-read/tenantPlanPurchaseSlipRead.usecase')],
];

// ผลลัพธ์กลางๆ ที่ใช้ได้กับ read ทุกตัว (บางตัวอ่าน field ของผลลัพธ์ต่อ เช่น cutOffDay/data)
const RESULT = {data: [], items: [], total: 0, cutOffDay: 1, invoiceOrientation: 'PORTRAIT', expired: false, allowed: true};
// command กลางๆ — บางตัวอ่าน field ของ command ใน log (เช่น ids.length)
const COMMAND = {ids: [], workSpaceId: 'ws-1'};

const build = async (name: string, load: () => Promise<Record<string, unknown>>) => {
    const UseCase = (await load())[name] as UseCaseCtor;
    const logger = {info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()};
    const orchestrator = {execute: vi.fn()};
    return {useCase: new UseCase(orchestrator as never, logger as never), logger, orchestrator};
};

describe('read UseCase logging', () => {
    it.each(READS)('Rule C: %s logs success at debug level only (no AuditLog row)', async (name, load) => {
        const {useCase, logger, orchestrator} = await build(name, load);
        orchestrator.execute.mockResolvedValueOnce(RESULT);

        await useCase.handle(COMMAND as never, 'trace-1');

        expect(logger.debug).toHaveBeenCalled();
        expect(logger.info).not.toHaveBeenCalled();
    });

    it.each(READS)('Rule C: %s still writes a failure to AuditLog and re-throws', async (name, load) => {
        const {useCase, logger, orchestrator} = await build(name, load);
        orchestrator.execute.mockRejectedValueOnce(new Error('db error'));

        await expect(useCase.handle(COMMAND as never, 'trace-1')).rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });

    it.each(ACCESS_GRANTING_READS)('Rule C: access-granting read %s still writes AuditLog on success', async (name, load) => {
        const {useCase, logger, orchestrator} = await build(name, load);
        orchestrator.execute.mockResolvedValueOnce(RESULT);

        await useCase.handle(COMMAND as never, 'trace-1');

        expect(logger.info).toHaveBeenCalled();
    });
});
