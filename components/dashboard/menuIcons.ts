import {
    BadgePercent,
    BedDouble,
    Building2,
    CalendarDays,
    ChefHat,
    ClipboardList,
    Cookie,
    CreditCard,
    DollarSign,
    DoorOpen,
    FileBarChart2,
    Gauge,
    LayoutDashboard,
    ListChecks,
    LucideIcon,
    Package,
    QrCode,
    Receipt,
    Settings,
    Store,
    UserCog,
    Zap,
} from "lucide-react";

// ชื่อ icon ที่เก็บใน Menu.icon (DB) → LucideIcon component — เพิ่ม mapping ใหม่ที่นี่เวลา seed Menu
// domain อื่นเข้ามา
const menuIconMap: Record<string, LucideIcon> = {
    dashboard: LayoutDashboard,
    room: DoorOpen,
    gauge: Gauge,
    receipt: Receipt,
    'file-bar-chart': FileBarChart2,
    'clipboard-list': ClipboardList,
    'chef-hat': ChefHat,
    'bed-double': BedDouble,
    zap: Zap,
    'dollar-sign': DollarSign,
    'calendar-days': CalendarDays,
    'credit-card': CreditCard,
    'badge-percent': BadgePercent,
    'qr-code': QrCode,
    settings: Settings,
    'user-cog': UserCog,
    'building-2': Building2,
    store: Store, // S2b — เมนู "ข้อมูลร้าน"
    cookie: Cookie, // B2 — เมนู "สินค้าและตัวเลือก"
    package: Package, // B3 — เมนู "แพ็ก"
    'list-checks': ListChecks, // B3 — เมนู "สูตร"
};

export function resolveMenuIcon(icon: string | null): LucideIcon {
    return (icon && menuIconMap[icon]) || LayoutDashboard;
}
