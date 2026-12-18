import {Skeleton} from "@/components/ui/skeleton"
import {Card, CardContent, CardHeader} from "@/components/ui/card"

function StatsCardsSkeleton() {
    return (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({length: 4}).map((_, i) => (
                <Card key={i} className="overflow-hidden">
                    <CardContent className="p-5">
                        <div className="flex items-start justify-between">
                            <div className="space-y-2">
                                <Skeleton className="h-4 w-24"/>
                                <Skeleton className="h-7 w-16"/>
                                <Skeleton className="h-3 w-28"/>
                            </div>
                            <Skeleton className="h-10 w-10 shrink-0 rounded-lg"/>
                        </div>
                    </CardContent>
                </Card>
            ))}
        </div>
    )
}

function RoomStatusTableSkeleton() {
    return (
        <Card>
            <CardHeader className="flex flex-col gap-4 space-y-0 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                    <Skeleton className="h-5 w-28"/>
                    <Skeleton className="h-3 w-48"/>
                </div>
                <Skeleton className="h-9 w-full rounded-md sm:w-32"/>
            </CardHeader>
            <CardContent className="p-0">
                {/* Mobile card skeleton */}
                <div className="flex flex-col gap-3 p-4 sm:hidden">
                    {Array.from({length: 3}).map((_, i) => (
                        <div key={i} className="flex items-center justify-between rounded-lg border border-border p-4">
                            <div className="flex items-center gap-3">
                                <Skeleton className="h-10 w-10 shrink-0 rounded-full"/>
                                <div className="space-y-2">
                                    <Skeleton className="h-4 w-16"/>
                                    <Skeleton className="h-3 w-20"/>
                                </div>
                            </div>
                            <div className="flex flex-col items-end gap-1.5">
                                <Skeleton className="h-5 w-16 rounded-full"/>
                                <Skeleton className="h-5 w-20 rounded-full"/>
                            </div>
                        </div>
                    ))}
                </div>

                {/* Desktop table skeleton */}
                <div className="hidden p-4 sm:block">
                    {Array.from({length: 5}).map((_, i) => (
                        <div key={i} className="flex items-center gap-6 border-b border-border py-3 last:border-0">
                            <div className="flex flex-1 items-center gap-2">
                                <Skeleton className="h-8 w-8 shrink-0 rounded-lg"/>
                                <Skeleton className="h-4 w-16"/>
                            </div>
                            <Skeleton className="h-4 w-20"/>
                            <Skeleton className="h-5 w-16 rounded-full"/>
                            <Skeleton className="h-5 w-24 rounded-full"/>
                        </div>
                    ))}
                </div>
            </CardContent>
        </Card>
    )
}

export function DashboardPageSkeleton() {
    return (
        <>
            <div className="mb-8 space-y-2">
                <Skeleton className="h-8 w-40"/>
                <Skeleton className="h-4 w-56"/>
            </div>

            <StatsCardsSkeleton/>

            <div className="mt-8">
                <RoomStatusTableSkeleton/>
            </div>
        </>
    )
}
