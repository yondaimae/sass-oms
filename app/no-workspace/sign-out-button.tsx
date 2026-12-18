"use client"

import {Loader2, LogOut} from "lucide-react"
import {Button} from "@/components/ui/button"
import {signOutUser} from "@/hooks/signOutRequest"
import {useSignOut} from "@/hooks/useSignOut"

// ทางออกเดียวของผู้ใช้ที่ไม่เหลือหอพัก (หน้า dashboard authorize ไม่ผ่านทุกหน้า) ดู docs/fix/auth/removed-member-signin.md
export function SignOutButton() {
    const {isSigningOut, signOut: handleSignOut} = useSignOut(signOutUser)


    return (
        <Button onClick={handleSignOut} disabled={isSigningOut}
                className="mt-8 bg-primary text-primary-foreground hover:bg-[var(--primary-hover)]">
            {isSigningOut ? <Loader2 className="h-4 w-4 animate-spin"/> : <LogOut className="h-4 w-4"/>}
            ออกจากระบบ
        </Button>
    )
}
