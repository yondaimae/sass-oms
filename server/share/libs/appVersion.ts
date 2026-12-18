// เวอร์ชันของแอปที่รันอยู่ — CI ส่ง output ของ docker/metadata-action ตัวเดียวกับ label ของ image (org.opencontainers.image.version/
// revision ที่ `make version` อ่าน) เข้า Dockerfile เป็น build-arg แล้ว runner stage ตั้งเป็น ENV — image ที่ไม่ได้ build จาก CI (local,
// prod-like, `pnpm dev`) ไม่มีค่า = "dev" — อ่านฝั่ง server เท่านั้น (ไม่ใช่ NEXT_PUBLIC_) แล้วส่งเป็น prop ให้ shell ที่ login แล้ว
export type AppVersion = {
    label: string
    revision: string | null
}

type VersionEnv = Record<string, string | undefined>

export const readAppVersion = (env: VersionEnv = process.env): AppVersion => {
    const version = env.APP_VERSION?.trim() ?? ''
    const revision = env.APP_REVISION?.trim() ?? ''
    if (!version) return {label: 'dev', revision: null}
    return {
        // label ของ release เป็น X.Y.Z (metadata-action ตัด v ออก) — manual run ที่ไม่มี tag ได้ sha-xxxxxxx แสดงตามนั้น
        label: /^\d+\.\d+\.\d+/.test(version) ? `v${version}` : version,
        revision: revision ? revision.slice(0, 7) : null,
    }
}
