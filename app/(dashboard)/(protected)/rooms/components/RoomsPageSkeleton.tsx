import {Skeleton} from "@/components/ui/skeleton"
import {Card, CardContent, CardHeader} from "@/components/ui/card"
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table"

export function RoomsPageSkeleton() {
    return (
        <>
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                    <Skeleton className="h-7 w-40"/>
                    <Skeleton className="h-4 w-56"/>
                </div>
                <Skeleton className="h-10 w-full rounded-md sm:w-40"/>
            </div>

            {/* Quick stats - 3 cols */}
            <div className="mb-6 grid grid-cols-3 gap-3 sm:gap-4">
                {Array.from({length: 3}).map((_, i) => (
                    <Card key={i}>
                        <CardContent className="p-3 sm:p-4">
                            <div className="flex items-center gap-2 sm:gap-3">
                                <Skeleton className="h-8 w-8 shrink-0 rounded-lg sm:h-10 sm:w-10"/>
                                <div className="space-y-1.5">
                                    <Skeleton className="h-6 w-8"/>
                                    <Skeleton className="h-3 w-14"/>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                ))}
            </div>

            <Card>
                <CardHeader className="pb-4">
                    <div className="space-y-4">
                        <Skeleton className="h-5 w-32"/>
                        <div className="flex flex-col gap-3 sm:flex-row">
                            <Skeleton className="h-10 w-full sm:flex-1"/>
                            <Skeleton className="h-10 w-full sm:flex-1"/>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    {/* Mobile card skeleton */}
                    <div className="grid gap-3 p-4 sm:hidden">
                        {Array.from({length: 3}).map((_, i) => (
                            <Card key={i} className="overflow-hidden">
                                <CardContent className="p-4">
                                    <div className="flex items-start justify-between">
                                        <div className="flex items-center gap-3">
                                            <Skeleton className="h-10 w-10 shrink-0 rounded-lg"/>
                                            <Skeleton className="h-4 w-20"/>
                                        </div>
                                        <Skeleton className="h-8 w-8 rounded-md"/>
                                    </div>
                                    <div className="mt-4 flex items-center justify-between">
                                        <Skeleton className="h-5 w-16"/>
                                        <Skeleton className="h-5 w-16 rounded-full"/>
                                    </div>
                                </CardContent>
                            </Card>
                        ))}
                    </div>

                    {/* Desktop table skeleton */}
                    <div className="hidden overflow-x-auto sm:block">
                        <Table>
                            <TableHeader>
                                <TableRow className="bg-muted/50 hover:bg-muted/50">
                                    {["w-24", "w-16", "w-24", "w-20", "w-16"].map((w, i) => (
                                        <TableHead key={i} className={w}>
                                            <Skeleton className="h-4 w-full"/>
                                        </TableHead>
                                    ))}
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {Array.from({length: 5}).map((_, r) => (
                                    <TableRow key={r}>
                                        <TableCell><Skeleton className="h-4 w-16"/></TableCell>
                                        <TableCell><Skeleton className="h-4 w-12"/></TableCell>
                                        <TableCell><Skeleton className="h-4 w-16"/></TableCell>
                                        <TableCell><Skeleton className="h-5 w-16 rounded-full"/></TableCell>
                                        <TableCell className="text-right"><Skeleton className="ml-auto h-8 w-8 rounded-md"/></TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>
        </>
    )
}
