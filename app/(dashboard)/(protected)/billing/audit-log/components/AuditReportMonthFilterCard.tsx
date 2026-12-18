'use client'

import {MonthYearPicker} from "@/app/(dashboard)/(protected)/billing/components/MonthYearPicker";

interface AuditReportMonthFilterCardProps {
    month: number;
    year: number;
    onChange: (month: number, year: number) => void;
}

// ใช้ MonthYearPicker เดียวกับ /billing (CycleFilterCard) และ /billing/report — เดิมไฟล์นี้ใช้ react-day-picker
// แบบเลือกวันแล้ว derive month/year ทิ้งวันไป ทำให้ผู้ใช้ต้องเลือก "วัน" ทั้งที่หน้านี้สนใจแค่เดือน/ปี
export function AuditReportMonthFilterCard({month, year, onChange}: AuditReportMonthFilterCardProps) {
    return <MonthYearPicker month={month} year={year} onChange={onChange}/>;
}
