# Feature: Sidebar Navigation Menu Setup

## Description

ปรับปรุงโครงสร้าง Sidebar Navigation ของระบบจัดการหอพัก เพื่อให้เจ้าหน้าที่สามารถเข้าถึงเมนูต่างๆ
ได้อย่างเป็นระเบียบและครอบคลุมงานบริหารจัดการหอพักทั้งหมด

## Reference Files

- Main Layout: `components/dashboard/sidebar.tsx`

## UI Structure

เมนูหลักและเมนูย่อยมีดังนี้:

- **Dashboard**: สรุปภาพรวมหอพัก
- **Staff**: จัดการข้อมูลเจ้าหน้าที่
- **Rooms**: จัดการข้อมูลห้องพัก
- **Meter Logs**: บันทึกและตรวจสอบข้อมูลมิเตอร์ (น้ำ/ไฟ)
- **Billing**: จัดการการออกใบแจ้งหนี้และสถานะการชำระเงิน
- **Audit Logs**: ประวัติการแก้ไขข้อมูลระบบ
- **Settings**: เมนูตั้งค่าหลักประกอบด้วย:
    - Room Master Data (ข้อมูลห้องพัก)
    - Utility Rates (อัตราค่าบริการต่อหน่วยมิเตอร์)
    - Common Expenses (ค่าบริการประจำ/ค่าส่วนกลาง)
    - Monthly Recurring Fees (ค่าบริการรายเดือน เช่น ที่จอดรถ, อินเตอร์เน็ต)
    - Special Charge (ค่าบริการพิเศษ เช่น ค่าปรับ, ค่าติดตั้ง)
    - Monthly Discounts (ส่วนลดประจำเดือน)

## Technical Guidelines

- [x] จัดกลุ่มเมนูใน Settings ให้เป็น Sub-menu ภายใต้เมนูหลัก "Settings" ภายใต้ `components/dashboard/sidebar.tsx`
- [x] ใช้ Icon ที่สื่อความหมายสำหรับแต่ละเมนู
- [x] โครงสร้าง Sidebar ควรเป็น Responsive Layout
