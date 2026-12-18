import {Skeleton} from "@/components/ui/skeleton"
import {Card, CardContent, CardHeader} from "@/components/ui/card"
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table"

interface SettingsListSkeletonProps {
    columns?: number
    hasMobileCards?: boolean
    // 0 = no filter row, 1 = single full-width search field, 2 = search + select grid
    filterFields?: 0 | 1 | 2
    rows?: number
}

// สำหรับหน้า CRUD list ทรงเดียวกันใน settings/* (adjustment, billing-config, common-expenses,
// payment-methods, room-subscription, special-charge, utility-rates) — ทุกหน้ามีโครง header + Card(filter
// แล้วแต่หน้า) + mobile-card/desktop-table + footer เหมือนกันเป๊ะ ต่างกันแค่จำนวนคอลัมน์และ filter row จึง
// parameterize เป็น component เดียวแทนแยกไฟล์ต่อหน้า (ดู BillingCycleSkeleton สำหรับ pattern เดียวกันฝั่ง billing)
export function SettingsListSkeleton({
                                          columns = 4,
                                          hasMobileCards = true,
                                          filterFields = 0,
                                          rows = 5,
                                      }: SettingsListSkeletonProps) {
    return (
        <>
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                    <Skeleton className="h-7 w-48"/>
                    <Skeleton className="h-4 w-64"/>
                </div>
                <Skeleton className="h-10 w-full rounded-md sm:w-40"/>
            </div>

            <Card>
                <CardHeader className="pb-4">
                    <div className="space-y-4">
                        <Skeleton className="h-5 w-40"/>
                        {filterFields === 1 && <Skeleton className="h-10 w-full rounded-md"/>}
                        {filterFields === 2 && (
                            <div className="grid gap-3 md:grid-cols-[1fr_220px]">
                                <Skeleton className="h-10 w-full rounded-md"/>
                                <Skeleton className="h-10 w-full rounded-md"/>
                            </div>
                        )}
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    {hasMobileCards && (
                        <div className="grid gap-3 p-4 sm:hidden">
                            {Array.from({length: 3}).map((_, i) => (
                                <Card key={i}>
                                    <CardContent className="p-4">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="flex min-w-0 items-center gap-3">
                                                <Skeleton className="h-10 w-10 shrink-0 rounded-lg"/>
                                                <div className="space-y-2">
                                                    <Skeleton className="h-4 w-24"/>
                                                    <Skeleton className="h-3 w-20"/>
                                                </div>
                                            </div>
                                            <Skeleton className="h-8 w-8 shrink-0 rounded-md"/>
                                        </div>
                                        <div className="mt-4 flex items-center justify-between">
                                            <Skeleton className="h-5 w-16"/>
                                            <Skeleton className="h-5 w-20 rounded-full"/>
                                        </div>
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    )}

                    <div className={hasMobileCards ? "hidden overflow-x-auto sm:block" : "overflow-x-auto"}>
                        <Table>
                            <TableHeader>
                                <TableRow className="bg-muted/50 hover:bg-muted/50">
                                    {Array.from({length: columns}).map((_, i) => (
                                        <TableHead key={i}>
                                            <Skeleton className="h-4 w-20"/>
                                        </TableHead>
                                    ))}
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {Array.from({length: rows}).map((_, r) => (
                                    <TableRow key={r}>
                                        {Array.from({length: columns}).map((_, c) => (
                                            <TableCell key={c}>
                                                <Skeleton className="h-4 w-20"/>
                                            </TableCell>
                                        ))}
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>

                    <div className="flex items-center justify-between border-t border-border px-4 py-3">
                        <Skeleton className="h-4 w-32"/>
                    </div>
                </CardContent>
            </Card>
        </>
    )
}
