import {Skeleton} from "@/components/ui/skeleton";

// skeleton ระหว่าง page.tsx (Server Component) ดึงข้อมูล — เดิมอยู่ใน page แบบ fetch-on-flag
export default function PlanLoading() {
    return (
        <div className="space-y-6">
            <div className="space-y-2">
                <Skeleton className="h-7 w-48"/>
                <Skeleton className="h-4 w-64"/>
            </div>
            <Skeleton className="h-24 w-full rounded-lg"/>
            <div className="grid gap-4 sm:grid-cols-2">
                <Skeleton className="h-56 w-full rounded-lg"/>
                <Skeleton className="h-56 w-full rounded-lg"/>
            </div>
        </div>
    );
}
