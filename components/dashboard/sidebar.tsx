"use client"

import Link from "next/link"
import {usePathname} from "next/navigation"
import {useEffect, useMemo, useState} from "react"
import type {MenuTreeNode} from "@/server/tenant/domain/services/menuAccess.service"
import {ArrowUpRight, ChevronDown, ChevronRight, HelpCircle, LucideIcon, X} from "lucide-react"
import {Button} from "@/components/ui/button"
import {cn} from "@/server/share/libs/helper"
import {resolveMenuIcon} from "@/components/dashboard/menuIcons"
import {PRODUCT} from "@/server/share/config/product"

type SubNavItem = {
    name: string
    href: string
    icon: LucideIcon
}

type NavItem = {
    name: string
    href: string
    icon: LucideIcon
    children?: SubNavItem[]
    tourId?: string
}

// เมนู "แดชบอร์ด"/"ห้องพัก"/"บันทึกมิเตอร์"/"ใบแจ้งหนี้"/"ตั้งค่าระบบ"/"เจ้าหน้าที่" ย้ายไปมาจาก Menu table
// แล้ว (ดู docs/feature/tenant/dynamic-menu-by-feature.md, docs/feature/rooms/dynamic-menu-and-permission.md,
// docs/feature/meter/dynamic-menu-and-permission.md, docs/feature/billing/dynamic-menu-and-permission.md,
// docs/feature/settings/dynamic-menu-and-permission.md, docs/feature/users/user-management.md) — เหลือแค่
// "คู่มือการใช้งาน" (Help) ที่ยัง hardcode ตลอดไปตามข้อตกลง (ไม่ใช่ feature ที่ต้อง gate ตามแผน/role)
// B1 — คู่มือยังเป็นของหอ: ร้านไม่เห็นจนกว่า PRODUCT.showHelp (อ่านตอน render ไม่ใช่ตอนโหลดโมดูล)
const helpNavigation: NavItem[] = [
    {name: "คู่มือการใช้งาน", href: "/help", icon: HelpCircle},
]
const staticNavigation = (): NavItem[] => (PRODUCT.showHelp ? helpNavigation : [])

interface SidebarProps {
    isOpen: boolean
    onClose: () => void
    // เมนู "แดชบอร์ด" มาจาก Menu table (feature + role gate) — fetch ที่ layout.tsx (server component) แล้วส่ง
    // ผ่าน props ลงมา แทนการ fetch เองฝั่ง client ใน useEffect (กันหน้าจอกระพริบ/เมนูหายแวบตอนโหลดครั้งแรก)
    menuItems: MenuTreeNode[]
    // "v<X.Y.Z>" หรือ "dev" จาก readAppVersion() ที่ layout (server) — ให้เจ้าของ/ซัพพอร์ตรู้ว่ารันเวอร์ชันไหน
    appVersion?: string
}

function toNavItem(menu: MenuTreeNode): NavItem {
    return {
        name: menu.title,
        href: menu.url,
        icon: resolveMenuIcon(menu.icon),
        children: menu.children.length
            ? menu.children.map((child) => ({
                name: child.title,
                href: child.url,
                icon: resolveMenuIcon(child.icon),
            }))
            : undefined,
        // product tour ยังอ้างอิง data-tour="nav-settings" อยู่ (ดู force-setting-first-time ฯลฯ) — Menu
        // table ไม่มีแนวคิด tourId จึง match ด้วย url แทน ตอนนี้มีแค่จุดเดียวที่ต้องการ
        tourId: menu.url === '/settings' ? 'nav-settings' : undefined,
    }
}

export function Sidebar({isOpen, onClose, menuItems, appVersion}: SidebarProps) {
    const pathname = usePathname()

    // ยังไม่ migrate ทุก domain มาที่ Menu table — เมนูที่ fetch มาขึ้นก่อน ตามด้วยรายการที่ยัง hardcode
    const navigation = useMemo<NavItem[]>(
        () => [...menuItems.map(toNavItem), ...staticNavigation()],
        [menuItems],
    )

    // เมนู "พื้นที่ทำงาน" ตั้งใจแยก render ต่างหากจากรายการปกติ (pinned block เหนือ nav list ทั้งหมด แทนที่จะ
    // เป็นแค่ลำดับบนสุดในลิสต์เดียวกัน) เพราะคลิกแล้วออกจาก dashboard chrome ทั้งหมดไปที่ full-takeover route
    // (ดู docs/feature/workspaces/workspace-management.md ข้อ 9) — ให้ความรู้สึกว่าเป็นคนละ "ที่" จากเมนูอื่น
    // ที่แค่เปลี่ยนหน้าในแอปเดียวกัน จับคู่ด้วย url แบบเดียวกับ tourId ด้านบน (ไม่มี concept พิเศษใน Menu table)
    // B1 — ร้านเดียวไม่มีการสลับพื้นที่ทำงาน: ไม่แสดงแม้มีแถวเมนู /workspaces (PRODUCT.showWorkspaceSwitcher)
    const workspaceNavItem = PRODUCT.showWorkspaceSwitcher ? navigation.find((item) => item.href === "/workspaces") : undefined
    const mainNavigation = navigation.filter((item) => item.href !== "/workspaces")

    // /settings/profile และ /settings/security เป็นหน้า personal account settings เข้าถึงผ่าน TopBar
    // avatar dropdown เท่านั้น (ไม่อยู่ใน settingsChildren) — ต้องเช็ค active/expand จาก children href
    // ตรงๆ แทนการ match ด้วย prefix "/settings/" เฉยๆ ไม่งั้นแวะไปหน้าโปรไฟล์/ความปลอดภัยจะไป highlight
    // และ auto-expand เมนู "ตั้งค่าระบบ" (คนละ concern กัน) โดยไม่ตั้งใจ
    const isChildActive = (children: SubNavItem[]) =>
        children.some((child) => pathname === child.href || pathname.startsWith(child.href + "/"))

    // แต่ละกลุ่ม (ใบแจ้งหนี้, ตั้งค่าระบบ) ต้อง expand/collapse อิสระจากกัน — เก็บเป็น Set ของชื่อกลุ่ม
    // แทน boolean เดี่ยว ไม่งั้นกดเปิดกลุ่มหนึ่งจะไปเปิด/ปิดอีกกลุ่มโดยไม่ตั้งใจ
    const groupsWithActiveChild = navigation
        .filter((item) => item.children?.length && isChildActive(item.children))
        .map((item) => item.name)

    const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set(groupsWithActiveChild))

    useEffect(() => {
        setExpandedGroups((prev) => {
            const next = new Set(prev)
            let changed = false
            for (const item of navigation) {
                if (item.children?.length && isChildActive(item.children) && !next.has(item.name)) {
                    next.add(item.name)
                    changed = true
                }
            }
            return changed ? next : prev
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname])

    const toggleGroup = (name: string) =>
        setExpandedGroups((prev) => {
            const next = new Set(prev)
            if (next.has(name)) {
                next.delete(name)
            } else {
                next.add(name)
            }
            return next
        })

    const isNavActive = (item: NavItem) => {
        if (item.href === "/") return pathname === "/"
        if (item.children?.length) return isChildActive(item.children)
        return pathname === item.href || pathname.startsWith(item.href + "/")
    }

    return (
        <aside
            className={cn(
                "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-sidebar-border bg-sidebar transition-transform duration-300 ease-in-out lg:translate-x-0",
                isOpen ? "translate-x-0" : "-translate-x-full"
            )}
        >
            {/* Logo */}
            <div className="flex h-16 items-center justify-between border-b border-sidebar-border px-4">
                <Link href="/" className="flex items-center gap-2.5">
                    <span className="text-lg font-bold text-sidebar-foreground">
                        {PRODUCT.name}
                    </span>
                </Link>
                <Button variant="ghost" size="icon" className="lg:hidden" onClick={onClose}>
                    <X className="h-5 w-5"/>
                    <span className="sr-only">ปิด Sidebar</span>
                </Button>
            </div>

            {/* พื้นที่ทำงาน — pinned เหนือเมนูปกติทั้งหมด ตั้งใจให้เด่นแยกจากรายการอื่น (ดูเหตุผลด้านบน) */}
            {workspaceNavItem && (
                <div className="border-b border-sidebar-border p-4">
                    <Link
                        href={workspaceNavItem.href}
                        onClick={onClose}
                        className="group flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2.5 text-sm font-semibold text-primary transition-colors hover:border-primary/50 hover:bg-primary/15"
                    >
                        <workspaceNavItem.icon className="h-5 w-5 shrink-0"/>
                        <span className="flex-1">{workspaceNavItem.name}</span>
                        <ArrowUpRight className="h-4 w-4 shrink-0 opacity-70 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"/>
                    </Link>
                </div>
            )}

            {/* Navigation */}
            <nav className="flex-1 space-y-1 overflow-y-auto p-4" data-tour="nav-sidebar">
                {mainNavigation.map((item) => {
                    const isActive = isNavActive(item)
                    const hasChildren = !!item.children?.length
                    const isExpanded = expandedGroups.has(item.name)

                    if (hasChildren) {
                        return (
                            <div key={item.name} data-tour={item.tourId}>
                                <button
                                    onClick={() => toggleGroup(item.name)}
                                    className={cn(
                                        "group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                                        isActive
                                            ? "bg-sidebar-accent text-sidebar-accent-foreground"
                                            : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                                    )}
                                >
                                    <item.icon
                                        className={cn(
                                            "h-5 w-5 shrink-0",
                                            isActive
                                                ? "text-sidebar-primary"
                                                : "text-sidebar-foreground/50 group-hover:text-sidebar-foreground/70"
                                        )}
                                    />
                                    <span className="flex-1 text-left">{item.name}</span>
                                    {isExpanded
                                        ? <ChevronDown className="h-4 w-4 shrink-0 opacity-60"/>
                                        : <ChevronRight className="h-4 w-4 shrink-0 opacity-60"/>
                                    }
                                </button>

                                {isExpanded && (
                                    <div className="mt-1 space-y-1 pl-4">
                                        {item.children!.map((child) => {
                                            const isChildActive = pathname === child.href
                                            return (
                                                <Link
                                                    key={child.name}
                                                    href={child.href}
                                                    className={cn(
                                                        "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                                                        isChildActive
                                                            ? "bg-sidebar-accent text-sidebar-accent-foreground"
                                                            : "text-sidebar-foreground/60 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                                                    )}
                                                    onClick={onClose}
                                                >
                                                    <child.icon
                                                        className={cn(
                                                            "h-4 w-4 shrink-0",
                                                            isChildActive
                                                                ? "text-sidebar-primary"
                                                                : "text-sidebar-foreground/40 group-hover:text-sidebar-foreground/60"
                                                        )}
                                                    />
                                                    {child.name}
                                                </Link>
                                            )
                                        })}
                                    </div>
                                )}
                            </div>
                        )
                    }

                    return (
                        <Link
                            key={item.name}
                            href={item.href}
                            className={cn(
                                "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                                isActive
                                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                            )}
                            onClick={onClose}
                        >
                            <item.icon
                                className={cn(
                                    "h-5 w-5 shrink-0",
                                    isActive
                                        ? "text-sidebar-primary"
                                        : "text-sidebar-foreground/50 group-hover:text-sidebar-foreground/70"
                                )}
                            />
                            {item.name}
                        </Link>
                    )
                })}
            </nav>

            {/* Footer */}
            <div className="border-t border-sidebar-border p-4">
                {/* B1 — การ์ดแผนราคาเป็นของ platform: ซ่อนจากร้านด้วย PRODUCT.showPlanUi (หน้า /settings/plan ยังเข้าทาง URL ได้) */}
                {PRODUCT.showPlanUi && (
                    <div className="rounded-lg bg-[var(--primary-light)] p-4">
                        <p className="text-sm font-medium text-primary">แผนการใช้งานของคุณ</p>
                        <p className="mt-1 text-xs text-primary/70">
                            ดูแผนปัจจุบันและซื้อ/อัปเกรดแผนการใช้งานของร้านคุณ
                        </p>
                        <Button
                            asChild
                            size="sm"
                            className="mt-3 w-full bg-primary text-primary-foreground hover:bg-[var(--primary-hover)]"
                        >
                            <Link href="/settings/plan" onClick={onClose}>จัดการแผนการใช้งาน</Link>
                        </Button>
                    </div>
                )}
                {appVersion && (
                    <p data-testid="app-version" className="mt-3 text-center text-xs text-sidebar-foreground/50">
                        {appVersion}
                    </p>
                )}
            </div>
        </aside>
    )
}
