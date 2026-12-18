import {Skeleton} from "@/components/ui/skeleton"
import {Card, CardContent, CardHeader} from "@/components/ui/card"

function ReportSummaryCardSkeleton() {
    return (
        <Card className="mb-6">
            <CardHeader className="pb-4">
                <Skeleton className="h-5 w-32"/>
            </CardHeader>
            <CardContent>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {Array.from({length: 4}).map((_, i) => (
                        <div key={i} className="space-y-1.5">
                            <Skeleton className="h-3 w-16"/>
                            <Skeleton className="h-5 w-24"/>
                        </div>
                    ))}
                </div>
            </CardContent>
        </Card>
    )
}

function ReportRoomCardSkeleton() {
    return (
        <Card>
            <CardContent className="flex items-center justify-between gap-3 p-4">
                <div className="flex items-center gap-3">
                    <Skeleton className="h-10 w-10 shrink-0 rounded-lg"/>
                    <div className="space-y-1.5">
                        <Skeleton className="h-4 w-20"/>
                        <Skeleton className="h-3 w-28"/>
                    </div>
                </div>
                <Skeleton className="h-5 w-16"/>
            </CardContent>
        </Card>
    )
}

export function BillingReportSkeleton() {
    return (
        <>
            <ReportSummaryCardSkeleton/>
            <div className="mt-6 space-y-3">
                {Array.from({length: 4}).map((_, i) => (
                    <ReportRoomCardSkeleton key={i}/>
                ))}
            </div>
        </>
    )
}
