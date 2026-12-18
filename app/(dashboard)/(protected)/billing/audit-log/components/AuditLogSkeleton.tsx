import {Skeleton} from "@/components/ui/skeleton"
import {Card, CardContent, CardHeader} from "@/components/ui/card"

function CycleSummaryHeaderCardSkeleton() {
    return (
        <Card className="mb-6">
            <CardHeader className="pb-4">
                <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-5 w-28"/>
                    <Skeleton className="h-6 w-24 rounded-full"/>
                </div>
            </CardHeader>
            <CardContent>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {Array.from({length: 4}).map((_, i) => (
                        <div key={i} className="space-y-1.5">
                            <Skeleton className="h-3 w-16"/>
                            <Skeleton className="h-5 w-24"/>
                            <Skeleton className="h-3 w-20"/>
                        </div>
                    ))}
                </div>
            </CardContent>
        </Card>
    )
}

function AuditTimelineSkeleton() {
    return (
        <Card>
            <CardHeader className="pb-4">
                <Skeleton className="h-5 w-40"/>
            </CardHeader>
            <CardContent>
                <ol className="relative space-y-6 border-l border-border pl-6">
                    {Array.from({length: 4}).map((_, i) => (
                        <li key={i} className="relative space-y-1.5">
                            <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-background bg-muted"/>
                            <div className="flex items-center justify-between gap-2">
                                <Skeleton className="h-4 w-32"/>
                                <Skeleton className="h-3 w-24"/>
                            </div>
                            <Skeleton className="h-3 w-40"/>
                        </li>
                    ))}
                </ol>
            </CardContent>
        </Card>
    )
}

export function AuditLogSkeleton() {
    return (
        <>
            <CycleSummaryHeaderCardSkeleton/>
            <AuditTimelineSkeleton/>
        </>
    )
}
