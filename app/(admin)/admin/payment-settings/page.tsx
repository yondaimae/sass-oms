import {adminPlatformPaymentSettingReadAction} from "@/server/platformAdmin/infrastructure/actions/adminPlatformPaymentSettingRead.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {PaymentSettingsPageClient} from "./payment-settings-page-client"

// APP-01 — ช่องทางรับเงินค่าแผนของแพลตฟอร์ม (docs/feature/launch/phase1-sales-launch.md § 2)
// SSR-first; layout ของ /admin guard platform admin แล้ว และ action guard ซ้ำเองอีกชั้น
export default async function AdminPaymentSettingsPage() {
    const res = await adminPlatformPaymentSettingReadAction()
    return (
        <PaymentSettingsPageClient
            initialSetting={isResponseError(res) ? null : res.setting}
            loadError={isResponseError(res) ? res.message : undefined}
        />
    )
}
