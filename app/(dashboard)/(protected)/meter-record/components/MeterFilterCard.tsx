'use client'

import {Search} from "lucide-react";
import {Control, Controller} from "react-hook-form";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Input} from "@/components/ui/input";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";
import {MonthYearPicker} from "./MonthYearPicker";
import {MeterConfigValues} from "./meterRecord.types";

interface MeterFilterCardProps {
    control: Control<MeterConfigValues>;
    cycleMonth: number;
    cycleYear: number;
    // เดือนที่เลือกอยู่ใน URL — เปลี่ยนเดือนคือ navigate ไม่ใช่ setValue ของฟอร์ม
    onCycleChange: (month: number, year: number) => void;
    searchQuery: string;
    onSearchChange: (value: string) => void;
    statusFilter: string;
    onStatusFilterChange: (value: string) => void;
}

export function MeterFilterCard({
    control,
    cycleMonth,
    cycleYear,
    onCycleChange,
    searchQuery,
    onSearchChange,
    statusFilter,
    onStatusFilterChange,
}: MeterFilterCardProps) {
    return (
        <Card className="mb-6">
            <CardHeader className="pb-4">
                <CardTitle className="text-lg font-semibold">ตัวกรองรอบบิล</CardTitle>
            </CardHeader>
            <CardContent>
                <div className="grid gap-3 lg:grid-cols-[1fr_180px_220px_150px]">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                        <Input
                            placeholder="ค้นหาเลขห้อง..."
                            className="pl-9"
                            value={searchQuery}
                            onChange={(event) => onSearchChange(event.target.value)}
                        />
                    </div>
                    <Select value={statusFilter} onValueChange={onStatusFilterChange}>
                        <SelectTrigger className="w-full">
                            <SelectValue placeholder="สถานะห้อง"/>
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">ทุกสถานะ</SelectItem>
                            <SelectItem value="OCCUPIED">มีผู้เช่า</SelectItem>
                            <SelectItem value="VACANT">ว่าง</SelectItem>
                        </SelectContent>
                    </Select>
                    <MonthYearPicker month={cycleMonth} year={cycleYear} onChange={onCycleChange}/>
                    <Controller
                        control={control}
                        name="typeFilter"
                        render={({field}) => (
                            <Select value={field.value} onValueChange={field.onChange}>
                                <SelectTrigger className="w-full">
                                    <SelectValue placeholder="ประเภท"/>
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">น้ำและไฟ</SelectItem>
                                    <SelectItem value="WATER">น้ำ</SelectItem>
                                    <SelectItem value="ELECTRIC">ไฟฟ้า</SelectItem>
                                </SelectContent>
                            </Select>
                        )}
                    />
                </div>
            </CardContent>
        </Card>
    );
}
