import {DoorOpen, LucideIcon, Receipt, TrendingUp, Users} from "lucide-react"
import {Card, CardContent} from "@/components/ui/card"
import {RoomCommand} from "@/server/rooms/applications/dto/room.dto"
import {IResponseBillingCyclePeriod} from "@/server/billing/applications/dto/billingCycle.dto"
import {computeCycleBreakdown, formatCurrency} from "@/app/(dashboard)/(protected)/billing/components/billing.types"

interface StatCard {
    name: string
    value: string
    subtitle: string
    icon: LucideIcon
    iconBg: string
    iconColor: string
    subtitleColor: string
}

interface StatsCardsProps {
    rooms: RoomCommand[]
    cyclePeriod: IResponseBillingCyclePeriod | null
}

export function StatsCards({rooms, cyclePeriod}: StatsCardsProps) {
    const breakdown = computeCycleBreakdown(cyclePeriod)

    const totalRooms = rooms.length
    const vacantRooms = rooms.filter((r) => r.status === "VACANT").length
    const occupiedRooms = totalRooms - vacantRooms
    const occupancyRate = totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0
    const unpaidCount = breakdown.statusBreakdown.DRAFT.count + breakdown.statusBreakdown.PUBLISHED.count
    const unpaidAmount = breakdown.statusBreakdown.DRAFT.amount + breakdown.statusBreakdown.PUBLISHED.amount
    const monthlyRevenue = breakdown.statusBreakdown.PAID.amount

    const stats: StatCard[] = [
        {
            name: "ห้องทั้งหมด",
            value: String(totalRooms),
            subtitle: `ว่าง ${vacantRooms} ห้อง`,
            icon: DoorOpen,
            iconBg: "bg-[var(--primary-light)]",
            iconColor: "text-primary",
            subtitleColor: "text-muted-foreground",
        },
        {
            name: "ห้องมีผู้เช่า",
            value: String(occupiedRooms),
            subtitle: `อัตราการเข้าพัก ${occupancyRate}%`,
            icon: Users,
            iconBg: "bg-[var(--accent-teal-light)]",
            iconColor: "text-[var(--accent-teal)]",
            subtitleColor: "text-primary",
        },
        {
            name: "บิลค้างชำระ",
            value: String(unpaidCount),
            subtitle: `รอชำระ ${formatCurrency(unpaidAmount)} บาท`,
            icon: Receipt,
            iconBg: "bg-[var(--accent-pink-light)]",
            iconColor: "text-[var(--accent-pink)]",
            subtitleColor: "text-[var(--accent-pink)]",
        },
        {
            name: "รายได้เดือนนี้",
            value: `${formatCurrency(monthlyRevenue)} บาท`,
            subtitle: "จากบิลที่ชำระแล้วเดือนนี้",
            icon: TrendingUp,
            iconBg: "bg-[var(--accent-yellow-light)]",
            iconColor: "text-[var(--accent-yellow)]",
            subtitleColor: "text-muted-foreground",
        },
    ]

    return (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stats.map((stat) => (
                <Card key={stat.name} className="overflow-hidden">
                    <CardContent className="p-5">
                        <div className="flex items-start justify-between">
                            <div className="space-y-2">
                                <p className="text-sm font-medium text-muted-foreground">
                                    {stat.name}
                                </p>
                                <p className="text-2xl font-bold tracking-tight text-foreground">
                                    {stat.value}
                                </p>
                                <p className={`text-xs font-medium ${stat.subtitleColor}`}>
                                    {stat.subtitle}
                                </p>
                            </div>
                            <div className={`rounded-lg p-2.5 ${stat.iconBg}`}>
                                <stat.icon className={`h-5 w-5 ${stat.iconColor}`}/>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            ))}
        </div>
    )
}
