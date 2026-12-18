import {FileClock} from "lucide-react";
import {Card, CardContent} from "@/components/ui/card";

export function NoCycleEmptyState() {
    return (
        <Card>
            <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
                    <FileClock className="h-6 w-6 text-muted-foreground"/>
                </div>
                <div>
                    <p className="font-medium text-foreground">ยังไม่มีรอบบิลสำหรับเดือนนี้</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                        เลือกเดือนอื่น หรือสร้างรอบบิลก่อนเพื่อดูประวัติการดำเนินการ
                    </p>
                </div>
            </CardContent>
        </Card>
    );
}
