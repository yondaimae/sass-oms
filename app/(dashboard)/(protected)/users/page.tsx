import {userListAction} from "@/server/users/infrastructure/actions/userList.action"
import {profileReadAction} from "@/server/users/infrastructure/actions/profileRead.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {UsersPageClient} from "./users-page-client"

// SSR-first (ดู CLAUDE.md "Frontend: State & Data Fetching Pattern") — หน้าแรกที่ใช้ pattern นี้แทน
// fetch-on-flag + useEffect เดิม ดึงข้อมูลเริ่มต้นฝั่ง server ตรงๆ แล้วส่งเป็น prop ให้ Client Component
export default async function UsersPage() {
    const [usersRes, profileRes] = await Promise.all([
        userListAction(),
        profileReadAction(),
    ])

    const initialUsers = isResponseError(usersRes) ? [] : usersRes
    const currentProfileId = isResponseError(profileRes) ? null : (profileRes.id ?? null)

    return <UsersPageClient initialUsers={initialUsers} currentProfileId={currentProfileId}/>
}
