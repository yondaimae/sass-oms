"use client"

import Link from "next/link"
import {Building, ChevronDown, Compass} from "lucide-react"
import {Button} from "@/components/ui/button"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {Avatar, AvatarFallback, AvatarImage} from "@/components/ui/avatar"
import {signOutUser} from "@/hooks/signOutRequest"
import {useSignOut} from "@/hooks/useSignOut"
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context"
import {useTour} from "@/components/tour/tour-provider"
import {t} from "i18next"
import {MessageKeyMap} from "@/messages"

interface TopBarProps {
    onMenuClick: () => void
    children?: React.ReactNode
}

export function TopBar({children}: TopBarProps) {
    const {startTour, totalSteps: tourTotalSteps} = useTour()
    const {isSigningOut, signOut: handleSignOut} = useSignOut(signOutUser)
    const {profile, workSpace} = useDashboardProfile()


    const fullName = profile ? `${profile.firstName} ${profile.lastName}` : ""
    const initials = profile
        ? `${profile.firstName.charAt(0)}${profile.lastName.charAt(0)}`.toUpperCase()
        : ""

    return (
        <header
            className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-card px-4 md:px-6">
            <div className="flex items-center gap-3">
                {children}
                <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[var(--primary-light)]">
                        <Building className="h-4 w-4 text-primary"/>
                    </div>
                    {workSpace && (
                        <div className="hidden sm:block">
                            <p className="text-sm font-semibold text-foreground">
                                {workSpace.name}
                            </p>
                            {workSpace.address && (
                                <p className="text-xs text-muted-foreground">{workSpace.address}</p>
                            )}
                        </div>
                    )}
                </div>
            </div>

            <div className="flex items-center gap-2 md:gap-4">
                {/* Notifications */}
                {/*<Button variant="ghost" size="icon" className="relative">*/}
                {/*    <Bell className="h-5 w-5 text-muted-foreground"/>*/}
                {/*    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--accent-pink)]"/>*/}
                {/*    <span className="sr-only">{t(MessageKeyMap.content.viewNotifications)}</span>*/}
                {/*</Button>*/}

                {/* User menu */}
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button
                            variant="ghost"
                            className="flex items-center gap-2 px-2 hover:bg-accent"
                        >
                            <Avatar className="h-8 w-8">
                                {profile?.avatarUrl && (
                                    <AvatarImage
                                        src={profile.avatarUrl}
                                        alt={t(MessageKeyMap.content.userAvatarAlt)}
                                    />
                                )}
                                <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                                    {initials}
                                </AvatarFallback>
                            </Avatar>
                            <div className="hidden text-left md:block">
                                <p className="text-sm font-medium text-foreground">{fullName}</p>
                                <p className="text-xs text-muted-foreground">{profile?.email}</p>
                            </div>
                            <ChevronDown className="hidden h-4 w-4 text-muted-foreground md:block"/>
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                        <DropdownMenuLabel>{t(MessageKeyMap.content.myAccount)}</DropdownMenuLabel>
                        <DropdownMenuSeparator/>
                        <DropdownMenuItem asChild>
                            <Link href="/settings/profile">{t(MessageKeyMap.content.profileSettings)}</Link>
                        </DropdownMenuItem>
                        {/* S2a — tour ปิดไว้ (ไม่มี step) จนกว่าจะมีแท็บออเดอร์ B4–B6 */}
                        {tourTotalSteps > 0 && (
                            <DropdownMenuItem onClick={startTour}>
                                <Compass className="mr-2 h-4 w-4"/>
                                เริ่มทัวร์แนะนำการใช้งาน
                            </DropdownMenuItem>
                        )}
                        {/*<DropdownMenuItem>{t(MessageKeyMap.content.teamMembers)}</DropdownMenuItem>*/}
                        {/*<DropdownMenuItem>{t(MessageKeyMap.content.billing)}</DropdownMenuItem>*/}
                        <DropdownMenuSeparator/>
                        <DropdownMenuItem
                            className="text-destructive"
                            disabled={isSigningOut}
                            onClick={handleSignOut}
                        >
                            {t(MessageKeyMap.content.logOut)}
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
        </header>
    )
}
