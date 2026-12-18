'use client'

import {Search} from "lucide-react";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Input} from "@/components/ui/input";
import {MonthYearPicker} from "./MonthYearPicker";

interface CycleFilterCardProps {
    searchQuery: string;
    onSearchChange: (value: string) => void;
    cycleMonth: number;
    onMonthChange: (month: number) => void;
    cycleYear: number;
    onYearChange: (year: number) => void;
}

export function CycleFilterCard({searchQuery, onSearchChange, cycleMonth, onMonthChange, cycleYear, onYearChange}: CycleFilterCardProps) {
    return (
        <Card className="mb-6">
            <CardHeader className="pb-4">
                <CardTitle className="text-lg font-semibold">ตัวกรองรอบบิล</CardTitle>
            </CardHeader>
            <CardContent>
                <div className="grid gap-3 lg:grid-cols-[1fr_220px]">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                        <Input
                            placeholder="ค้นหาเลขห้อง..."
                            className="pl-9"
                            value={searchQuery}
                            onChange={(e) => onSearchChange(e.target.value)}
                        />
                    </div>
                    <MonthYearPicker
                        month={cycleMonth}
                        year={cycleYear}
                        onChange={(m, y) => {
                            onMonthChange(m);
                            onYearChange(y);
                        }}
                        triggerClassName="w-full justify-start gap-2 font-normal"
                    />
                </div>
            </CardContent>
        </Card>
    );
}
