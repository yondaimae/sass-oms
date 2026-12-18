'use client'

import {Skeleton} from "@/components/ui/skeleton";
import {Card, CardContent, CardHeader} from "@/components/ui/card";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table";

function ProgressCardSkeleton() {
    return (
        <Card className="mb-6 border-[var(--primary-light)] bg-[var(--primary-light)]/30">
            <CardContent className="py-4">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                        <Skeleton className="h-10 w-10 shrink-0 rounded-full"/>
                        <div className="space-y-2">
                            <Skeleton className="h-4 w-40"/>
                            <Skeleton className="h-3 w-56"/>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <Skeleton className="h-2.5 flex-1 rounded-full sm:w-48"/>
                        <Skeleton className="h-4 w-10"/>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}

function MeterCardSkeleton() {
    return (
        <div className="mb-6 grid gap-4 sm:hidden">
            {Array.from({length: 3}).map((_, i) => (
                <Card key={i}>
                    <CardContent className="p-4 space-y-3">
                        <div className="flex items-start justify-between">
                            <div className="space-y-2">
                                <Skeleton className="h-5 w-20"/>
                                <Skeleton className="h-3 w-36"/>
                            </div>
                            <Skeleton className="h-5 w-16 rounded-full"/>
                        </div>
                        <Skeleton className="h-16 w-full rounded-lg"/>
                        <Skeleton className="h-16 w-full rounded-lg"/>
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}

function MeterTableSkeleton() {
    const rows = Array.from({length: 5});
    return (
        <Card className="hidden sm:block">
            <CardHeader className="pb-4">
                <Skeleton className="h-5 w-48"/>
                <Skeleton className="mt-1 h-3 w-32"/>
            </CardHeader>
            <CardContent>
                <Table>
                    <TableHeader>
                        <TableRow className="hover:bg-transparent">
                            {["w-28", "w-24", "w-24", "w-24", "w-24", "w-24"].map((w, i) => (
                                <TableHead key={i} className={w}>
                                    <Skeleton className="h-4 w-full"/>
                                </TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map((_, i) => (
                            <TableRow key={i}>
                                <TableCell><Skeleton className="h-4 w-16"/></TableCell>
                                <TableCell><Skeleton className="mx-auto h-9 w-20"/></TableCell>
                                <TableCell><Skeleton className="mx-auto h-9 w-20"/></TableCell>
                                <TableCell><Skeleton className="mx-auto h-9 w-20"/></TableCell>
                                <TableCell><Skeleton className="mx-auto h-9 w-20"/></TableCell>
                                <TableCell><Skeleton className="mx-auto h-5 w-16 rounded-full"/></TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
    );
}

export function MeterRecordSkeleton() {
    return (
        <>
            <ProgressCardSkeleton/>
            <MeterCardSkeleton/>
            <MeterTableSkeleton/>
        </>
    );
}
