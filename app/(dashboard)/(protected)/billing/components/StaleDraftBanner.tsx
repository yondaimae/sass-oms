'use client'

import {AlertTriangle, RefreshCcw} from "lucide-react";
import {Button} from "@/components/ui/button";

interface StaleDraftBannerProps {
    staleCount: number;
    isRecreating: boolean;
    onRecreate: () => void;
}

// บิลร่างที่คำนวณใหม่แล้วไม่ตรง (อัตรา/ค่าตั้งเปลี่ยนหลังสร้าง) — เผยแพร่ไม่ได้จนกว่าจะสร้างใหม่ (docs/fix/billing/rate-change-flow.md Rule E/H)
export function StaleDraftBanner({staleCount, isRecreating, onRecreate}: StaleDraftBannerProps) {
    if (staleCount === 0) return null;
    return (
        <div
            className="mb-4 flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/>
                <span>
                    <strong>บิลร่างนี้ใช้ข้อมูลเก่า</strong> ({staleCount} ห้อง) — อัตราหรือค่าตั้งเปลี่ยนหลังสร้างบิล
                    สร้างบิลร่างใหม่ก่อนเผยแพร่ (บิลที่ไม่เก่าและบิลที่เผยแพร่แล้วไม่เปลี่ยน)
                </span>
            </div>
            <Button size="sm" variant="outline" className="shrink-0 gap-1.5 bg-white/60" disabled={isRecreating} onClick={onRecreate}>
                <RefreshCcw className={`h-3.5 w-3.5 ${isRecreating ? 'animate-spin' : ''}`}/>สร้างบิลร่างใหม่
            </Button>
        </div>
    );
}
