'use client'

import {Skeleton} from "@/components/ui/skeleton";
import {Card, CardContent, CardHeader} from "@/components/ui/card";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table";

function SummaryCardSkeleton() {
    return (
        <Card className="mb-6 border-[var(--primary-light)] bg-[var(--primary-light)]/30">
            <CardContent className="py-4">
                <div className="flex items-center gap-3">
                    <Skeleton className="h-10 w-10 shrink-0 rounded-full"/>
                    <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-48"/>
                        <Skeleton className="h-3 w-64"/>
                    </div>
                    <Skeleton className="h-2.5 w-32 rounded-full"/>
                </div>
                <Skeleton className="mt-3 h-10 w-full rounded-lg"/>
            </CardContent>
        </Card>
    );
}

function RoomListSkeleton() {
    const rows = Array.from({length: 5});
    return (
        <>
            {/* Mobile skeleton */}
            <div className="mb-6 grid gap-4 sm:hidden">
                {Array.from({length: 3}).map((_, i) => (
                    <Card key={i}>
                        <CardContent className="p-4 space-y-3">
                            <div className="flex items-start justify-between">
                                <div className="space-y-2">
                                    <Skeleton className="h-5 w-24"/>
                                    <Skeleton className="h-3 w-32"/>
                                </div>
                                <Skeleton className="h-5 w-16 rounded-full"/>
                            </div>
                            <div className="flex gap-6">
                                <Skeleton className="h-4 w-28"/>
                                <Skeleton className="h-4 w-28"/>
                            </div>
                            <Skeleton className="h-8 w-full rounded-md"/>
                        </CardContent>
                    </Card>
                ))}
            </div>

            {/* Desktop skeleton */}
            <Card className="hidden sm:block">
                <CardHeader className="pb-4">
                    <Skeleton className="h-5 w-48"/>
                    <Skeleton className="h-3 w-32 mt-1"/>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow className="hover:bg-transparent">
                                {["w-12", "w-28", "w-24", "w-28", "w-28", "w-24", "w-24", "w-32", "w-24", "w-16"].map((w, i) => (
                                    <TableHead key={i} className={w}>
                                        <Skeleton className="h-4 w-full"/>
                                    </TableHead>
                                ))}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((_, i) => (
                                <TableRow key={i}>
                                    <TableCell><Skeleton className="h-4 w-4"/></TableCell>
                                    <TableCell><Skeleton className="h-4 w-16"/></TableCell>
                                    <TableCell><Skeleton className="h-4 w-20 ml-auto"/></TableCell>
                                    <TableCell><Skeleton className="h-4 w-20 mx-auto"/></TableCell>
                                    <TableCell><Skeleton className="h-4 w-20 mx-auto"/></TableCell>
                                    <TableCell><Skeleton className="h-4 w-6 mx-auto"/></TableCell>
                                    <TableCell><Skeleton className="h-4 w-24 ml-auto"/></TableCell>
                                    <TableCell><Skeleton className="h-5 w-20 mx-auto rounded-full"/></TableCell>
                                    <TableCell><Skeleton className="h-8 w-16 mx-auto rounded-md"/></TableCell>
                                    <TableCell><Skeleton className="h-8 w-8 mx-auto rounded-md"/></TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </>
    );
}

export function BillingCycleSkeleton() {
    return (
        <>
            <SummaryCardSkeleton/>
            <RoomListSkeleton/>
        </>
    );
}
