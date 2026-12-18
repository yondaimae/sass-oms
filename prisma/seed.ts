import {EnumRole, ITransactionClient, prisma, Prisma} from "@/server/share/libs/prisma";
import {FEATURES, paidPlanFeatureRows, paidPlanLimitRows, paidPlanRows, referencePlanLimitRows, referencePlanRow} from "./planCatalog";

async function main() {
    // Plans — แผนที่ซื้อได้ (Basic/Starter/Growth/Pro) มาจาก prisma/planCatalog.ts ที่เดียว (APP-03)
    const planData: Prisma.PlanCreateManyInput[] = [
        {id: 'FreeTrial', name: 'Free Trial', price: 0, billingPeriodDays: 30, isPurchasable: false},
        ...paidPlanRows(),
        referencePlanRow(), // BR-80
    ]
    // Features
    const featureData: Prisma.FeatureCreateManyInput[] = FEATURES
    // PlanFeatures — ทุกแผนได้ทุก feature (แผนเสียเงินมาจาก paidPlanFeatureRows)
    const planFeatureData: Prisma.PlanFeatureCreateManyInput[] = [
        ...['FreeTrial', 'Reference'].flatMap((planId) => FEATURES.map(({key}) => ({planId, featureKey: key}))),
        ...paidPlanFeatureRows(),
    ]
    // FeatureLimits — FreeTrial ไม่มี row สำหรับ room_management = unlimited (ตามที่ user เลือก
    // เพื่อให้ trial ได้ทดลองใช้ฟีเจอร์จริง ไม่ใช่แค่ตัวนับถอยหลัง — ยอมรับความเสี่ยงเรื่อง abuse ไว้แล้ว)
    // user_management cap FreeTrial ที่ 3 คนต่อ tenant (นับรวมทุก workspace ของ tenant เดียวกัน — ดู
    // docs/feature/users/user-management.md ข้อ 4) — workspace_management FreeTrial 1
    // แผนเสียเงินและ Reference (BR-80: 100 ห้อง/5 หอ/10 ผู้ใช้) มาจาก prisma/planCatalog.ts
    const featureLimitData: Prisma.FeatureLimitCreateManyInput[] = [
        {featureKey: 'user_management', value: 3, planId: 'FreeTrial', unit: 'user'},
        {featureKey: 'workspace_management', value: 1, planId: 'FreeTrial', unit: 'workspace'},
        ...paidPlanLimitRows(),
        ...referencePlanLimitRows(),
    ]
    // Roles
    const roleData: Prisma.RoleCreateManyInput[] = [
        {
            id: EnumRole.SUPER_ADMIN,
            name: EnumRole.SUPER_ADMIN,
        },
        {
            id: EnumRole.OWNER,
            name: EnumRole.OWNER,
        },
        {
            id: EnumRole.OPERATOR,
            name: EnumRole.OPERATOR,
        },
        {
            id: EnumRole.USER,
            name: EnumRole.USER,
        }
    ]
    // Permissions
    const permissionsData: Prisma.PermissionCreateManyInput[] = [
        {
            key: 'view_user',
            name: 'view user',
            description: 'Can view user',
            featureKey: 'user_management',
        },
        {
            key: 'add_user',
            name: 'add user',
            description: 'Can add user',
            featureKey: 'user_management',
        },
        {
            key: 'change_user',
            name: 'change user',
            description: 'Can change user',
            featureKey: 'user_management',
        },
        {
            key: 'delete_user',
            name: 'delete user',
            description: 'Can delete user',
            featureKey: 'user_management',
        },
        {
            key: 'view_dashboard',
            name: 'view dashboard',
            description: 'Can view dashboard',
            featureKey: 'dashboard_management',
        },
        {
            key: 'view_room',
            name: 'view room',
            description: 'Can view rooms',
            featureKey: 'room_management',
        },
        {
            key: 'add_room',
            name: 'add room',
            description: 'Can add rooms',
            featureKey: 'room_management',
        },
        {
            key: 'change_room',
            name: 'change room',
            description: 'Can change rooms',
            featureKey: 'room_management',
        },
        {
            key: 'delete_room',
            name: 'delete room',
            description: 'Can delete rooms',
            featureKey: 'room_management',
        },
        {
            key: 'view_meter',
            name: 'view meter',
            description: 'Can view meter records',
            featureKey: 'meter_management',
        },
        {
            key: 'add_meter',
            name: 'add meter',
            description: 'Can add meter records',
            featureKey: 'meter_management',
        },
        {
            key: 'change_meter',
            name: 'change meter',
            description: 'Can change meter records',
            featureKey: 'meter_management',
        },
        {
            key: 'delete_meter',
            name: 'delete meter',
            description: 'Can delete meter records',
            featureKey: 'meter_management',
        },
        {
            key: 'view_billing',
            name: 'view billing',
            description: 'Can view billing cycles and invoices',
            featureKey: 'billing_management',
        },
        {
            key: 'add_billing',
            name: 'add billing',
            description: 'Can generate invoices / upload payment slips',
            featureKey: 'billing_management',
        },
        {
            key: 'change_billing',
            name: 'change billing',
            description: 'Can publish/mark paid/revise/regenerate invoices',
            featureKey: 'billing_management',
        },
        {
            key: 'delete_billing',
            name: 'delete billing',
            description: 'Can cancel invoices / delete billing cycles',
            featureKey: 'billing_management',
        },
        {
            key: 'view_setting',
            name: 'view setting',
            description: 'Can view workspace/billing configuration pages',
            featureKey: 'setting_management',
        },
        {
            key: 'add_setting',
            name: 'add setting',
            description: 'Can add workspace/billing configuration entries',
            featureKey: 'setting_management',
        },
        {
            key: 'change_setting',
            name: 'change setting',
            description: 'Can change workspace/billing configuration entries',
            featureKey: 'setting_management',
        },
        {
            key: 'delete_setting',
            name: 'delete setting',
            description: 'Can delete workspace/billing configuration entries',
            featureKey: 'setting_management',
        },
        {
            // ไม่ผูก featureKey — self-scoped ด้วย actorId อยู่แล้ว (ดู profileUpdate.action.ts) ไม่ได้ถูกบังคับ
            // จริงที่ action layer (requiredPermission ไม่เคยถูกส่งเข้าไปเลย) เก็บไว้เฉยๆ เพื่อไม่กระทบ audit เดิม
            key: 'change_profile',
            name: 'change profile',
            description: 'Can change profile',
        },
        {
            // ไม่ผูก featureKey — purchase_plan ไม่ใช่ feature ที่ถูก gate ด้วยแผนที่มีอยู่ เป็น permission
            // ข้าม feature ที่จำกัดเฉพาะ OWNER/SUPER_ADMIN ผ่าน RolePermission โดยตรง
            key: 'purchase_plan',
            name: 'purchase plan',
            description: 'Can purchase/upgrade the tenant subscription plan',
        },
        {
            key: 'view_workspace',
            name: 'view workspace',
            description: 'Can view workspaces',
            featureKey: 'workspace_management',
        },
        {
            key: 'add_workspace',
            name: 'add workspace',
            description: 'Can add workspaces',
            featureKey: 'workspace_management',
        },
        {
            key: 'change_workspace',
            name: 'change workspace',
            description: 'Can change workspaces',
            featureKey: 'workspace_management',
        },
        {
            key: 'delete_workspace',
            name: 'delete workspace',
            description: 'Can delete workspaces',
            featureKey: 'workspace_management',
        },
    ]
    // RolePermissions
    const rolePermissionData: Prisma.RolePermissionCreateManyInput[] = [
        {
            roleId: EnumRole.SUPER_ADMIN,
            permissionKey: 'view_user',
        }, {
            roleId: EnumRole.SUPER_ADMIN,
            permissionKey: 'add_user',
        }, {
            roleId: EnumRole.SUPER_ADMIN,
            permissionKey: 'change_user',
        }, {
            roleId: EnumRole.SUPER_ADMIN,
            permissionKey: 'delete_user',
        }, {
            roleId: EnumRole.SUPER_ADMIN,
            permissionKey: 'change_profile',
        }, {
            roleId: EnumRole.OWNER,
            permissionKey: 'view_user',
        }, {
            roleId: EnumRole.OWNER,
            permissionKey: 'add_user',
        }, {
            roleId: EnumRole.OWNER,
            permissionKey: 'change_user',
        }, {
            roleId: EnumRole.OWNER,
            permissionKey: 'delete_user',
        }, {
            roleId: EnumRole.OWNER,
            permissionKey: 'change_profile',
        }, {
            // purchase_plan ให้เฉพาะ OWNER เท่านั้น — SUPER_ADMIN เป็นบัญชี platform admin คนละเรื่องกับ
            // เจ้าของ workspace ไม่ควรมีสิทธิ์ซื้อแผนแทน tenant (ตัดออกตามที่ user สั่ง 2026-09-12)
            roleId: EnumRole.OWNER,
            permissionKey: 'purchase_plan',
        },
        // view_dashboard ให้ทั้ง 4 roles — Dashboard เป็นหน้าภาพรวมที่ไม่มีเหตุผลต้องจำกัดตั้งแต่แรก
        // (แก้ทีหลังได้ง่ายถ้าต้องจำกัดจริง เพราะเป็นแค่ data row ไม่ต้องแก้โค้ด)
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'view_dashboard'},
        {roleId: EnumRole.OWNER, permissionKey: 'view_dashboard'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'view_dashboard'},
        {roleId: EnumRole.USER, permissionKey: 'view_dashboard'},
        // room management (view/add/change/delete) ให้ SUPER_ADMIN/OWNER/OPERATOR เท่านั้น — USER ไม่ได้เลย
        // ตามที่ user สั่ง (docs/feature/rooms/dynamic-menu-and-permission.md)
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'view_room'},
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'add_room'},
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'change_room'},
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'delete_room'},
        {roleId: EnumRole.OWNER, permissionKey: 'view_room'},
        {roleId: EnumRole.OWNER, permissionKey: 'add_room'},
        {roleId: EnumRole.OWNER, permissionKey: 'change_room'},
        {roleId: EnumRole.OWNER, permissionKey: 'delete_room'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'view_room'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'add_room'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'change_room'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'delete_room'},
        // meter management (view/add/change/delete) ให้ SUPER_ADMIN/OWNER/OPERATOR เท่านั้น — USER ไม่ได้เลย
        // ตามที่ user สั่ง (docs/feature/meter/dynamic-menu-and-permission.md, ใช้ role matrix เดิมจาก Rooms)
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'view_meter'},
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'add_meter'},
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'change_meter'},
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'delete_meter'},
        {roleId: EnumRole.OWNER, permissionKey: 'view_meter'},
        {roleId: EnumRole.OWNER, permissionKey: 'add_meter'},
        {roleId: EnumRole.OWNER, permissionKey: 'change_meter'},
        {roleId: EnumRole.OWNER, permissionKey: 'delete_meter'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'view_meter'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'add_meter'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'change_meter'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'delete_meter'},
        // billing management (view/add/change/delete) ให้ SUPER_ADMIN/OWNER/OPERATOR เท่านั้น — USER ไม่ได้เลย
        // ตามที่ user สั่ง (docs/feature/billing/dynamic-menu-and-permission.md, ใช้ role matrix เดิมจาก Rooms/Meter)
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'view_billing'},
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'add_billing'},
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'change_billing'},
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'delete_billing'},
        {roleId: EnumRole.OWNER, permissionKey: 'view_billing'},
        {roleId: EnumRole.OWNER, permissionKey: 'add_billing'},
        {roleId: EnumRole.OWNER, permissionKey: 'change_billing'},
        {roleId: EnumRole.OWNER, permissionKey: 'delete_billing'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'view_billing'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'add_billing'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'change_billing'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'delete_billing'},
        // setting management (view/add/change/delete) ให้ SUPER_ADMIN/OWNER/OPERATOR เท่านั้น — USER ไม่ได้เลย
        // ตามที่ user สั่ง (docs/feature/settings/dynamic-menu-and-permission.md, ใช้ role matrix เดิมจาก Rooms/Meter/Billing)
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'view_setting'},
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'add_setting'},
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'change_setting'},
        {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'delete_setting'},
        {roleId: EnumRole.OWNER, permissionKey: 'view_setting'},
        {roleId: EnumRole.OWNER, permissionKey: 'add_setting'},
        {roleId: EnumRole.OWNER, permissionKey: 'change_setting'},
        {roleId: EnumRole.OWNER, permissionKey: 'delete_setting'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'view_setting'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'add_setting'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'change_setting'},
        {roleId: EnumRole.OPERATOR, permissionKey: 'delete_setting'},
        // workspace management (view/add/change/delete) ให้เฉพาะ OWNER เท่านั้น — ตามที่ user สั่ง
        // (docs/feature/workspaces/workspace-management.md) SUPER_ADMIN ไม่ได้ด้วยเพราะเป็น platform-level
        // account ไม่ใช่สมาชิกของ tenant ใดเป็นการเฉพาะ (เหตุผลเดียวกับที่ตัด purchase_plan ออกจาก SUPER_ADMIN)
        {roleId: EnumRole.OWNER, permissionKey: 'view_workspace'},
        {roleId: EnumRole.OWNER, permissionKey: 'add_workspace'},
        {roleId: EnumRole.OWNER, permissionKey: 'change_workspace'},
        {roleId: EnumRole.OWNER, permissionKey: 'delete_workspace'},
        // view_workspace = "ดูหอพักของฉันและสลับได้" — ทุก role ในหอพักต้องสลับกลับหอของตัวเองได้ (ถูกเพิ่มข้าม tenant)
        // add/change/delete ยังเป็นของ OWNER — ดู docs/fix/users/add-member-from-other-tenant.md
        {roleId: EnumRole.OPERATOR, permissionKey: 'view_workspace'},
        {roleId: EnumRole.USER, permissionKey: 'view_workspace'},
    ]
    // Menu
    const menuData: Prisma.MenuCreateManyInput[] = [
        {
            title: 'Dashboard',
            icon: 'dashboard',
            url: '/', // แก้จาก '/dashboard' — sidebar.tsx ใช้ href '/' จริง ('/dashboard' ไม่มี route นี้)
            featureKey: 'dashboard_management',
            number: 1,
        },
        {
            title: 'ห้องพัก',
            icon: 'room',
            url: '/rooms',
            featureKey: 'room_management',
            number: 2,
        },
        {
            title: 'บันทึกมิเตอร์',
            icon: 'gauge',
            url: '/meter-record',
            featureKey: 'meter_management',
            number: 3,
        },
        // เมนู "เจ้าหน้าที่" (Staff/User Management) — Phase 1 ตั้งใจไม่ seed ไว้ก่อน (comment เดิมค้างไว้ที่
        // sidebar.tsx:65) เพราะยังไม่มี route/page จริงรองรับ ตอนนี้มี /users แล้ว (docs/feature/users/
        // user-management.md) จึงเพิ่มกลับเข้ามา
        {
            title: 'เจ้าหน้าที่',
            icon: 'user-cog',
            url: '/users',
            featureKey: 'user_management',
            number: 6,
        },
        // เมนู "พื้นที่ทำงาน" ลิงก์ไปหน้า full-takeover /workspaces (นอก (dashboard) chrome ตั้งใจ — ดู
        // docs/feature/workspaces/workspace-management.md ข้อ 9) คลิกแล้วออกจาก Sidebar/TopBar ไปสู่หน้านั้น
        // number: 0 = อยู่บนสุดของเมนู (เหนือ Dashboard) ตามที่ user ขอ, sidebar.tsx render แยกจากรายการปกติ
        // เป็น pinned block ให้เด่นออกมาต่างหาก (ไม่ใช่แค่ลำดับ)
        {
            title: 'พื้นที่ทำงาน',
            icon: 'building-2',
            url: '/workspaces',
            featureKey: 'workspace_management',
            number: 0,
        },
    ]
    // เมนู "ใบแจ้งหนี้" — เมนูแรกที่มี children (parentId nesting จริง) — สร้าง parent แยกต่างหากก่อนเพื่อเอา
    // id มาใช้เป็น parentId ของ children (createMany เดียวหา id ล่วงหน้าไม่ได้) — เก็บโครงสร้างเดิมของ
    // staticNavigation ไว้ทั้งหมด (child แรกชื่อ/url ซ้ำกับ parent ตั้งใจ ไม่ใช่ bug — ดู
    // docs/feature/billing/dynamic-menu-and-permission.md)
    const billingMenuData = {
        title: 'ใบแจ้งหนี้',
        icon: 'receipt',
        url: '/billing',
        featureKey: 'billing_management',
        number: 4,
    }
    const billingMenuChildrenData = (parentId: string): Prisma.MenuCreateManyInput[] => [
        {title: 'ใบแจ้งหนี้', icon: 'receipt', url: '/billing', featureKey: 'billing_management', number: 1, parentId},
        {title: 'รายงานบิล', icon: 'file-bar-chart', url: '/billing/report', featureKey: 'billing_management', number: 2, parentId},
        {title: 'ประวัติการดำเนินการ', icon: 'clipboard-list', url: '/billing/audit-log', featureKey: 'billing_management', number: 3, parentId},
    ]
    // เมนู "ตั้งค่าระบบ" — parent + 9 children (title/url/icon ตรงกับ settingsChildren เดิมทุกตัว เรียง
    // ลำดับเดิม) — url ของ parent ต้องเป็น '/settings' ตรงๆ เพราะ sidebar.tsx ผูก data-tour="nav-settings"
    // ด้วยการ match url นี้ (toNavItem)
    const settingMenuData = {
        title: 'ตั้งค่าระบบ',
        icon: 'settings',
        url: '/settings',
        featureKey: 'setting_management',
        number: 5,
    }
    const settingMenuChildrenData = (parentId: string): Prisma.MenuCreateManyInput[] => [
        {title: 'ข้อมูลหอพัก', icon: 'bed-double', url: '/settings/information', featureKey: 'setting_management', number: 1, parentId},
        // ไม่มีเมนู 'สร้างห้องพัก' (/settings/rooms) — วิซาร์ดเปิดจากเช็คลิสต์ตั้งค่าครั้งแรกเท่านั้น (APP-20)
        {title: 'ตั้งค่าใบแจ้งหนี้', icon: 'receipt', url: '/settings/billing-config', featureKey: 'setting_management', number: 3, parentId},
        {title: 'อัตราค่าสาธารณูปโภค', icon: 'zap', url: '/settings/utility-rates', featureKey: 'setting_management', number: 4, parentId},
        {title: 'ค่าใช้จ่ายส่วนกลาง', icon: 'dollar-sign', url: '/settings/common-expenses', featureKey: 'setting_management', number: 5, parentId},
        {title: 'ค่าบริการเสริมรายเดือน', icon: 'calendar-days', url: '/settings/room-subscription', featureKey: 'setting_management', number: 6, parentId},
        {title: 'ค่าใช้จ่ายพิเศษ', icon: 'credit-card', url: '/settings/special-charge', featureKey: 'setting_management', number: 7, parentId},
        {title: 'ส่วนลด/ส่วนเพิ่ม', icon: 'badge-percent', url: '/settings/adjustment', featureKey: 'setting_management', number: 8, parentId},
        {title: 'ช่องทางการชำระเงิน', icon: 'qr-code', url: '/settings/payment-methods', featureKey: 'setting_management', number: 9, parentId},
    ]
    await prisma.$transaction(async (tx: ITransactionClient) => {
        const plan = await tx.plan.createMany({data: planData});
        console.log('plan: ', plan)
        const feature = await tx.feature.createMany({data: featureData});
        console.log('feature: ', feature)
        const planFeature = await tx.planFeature.createMany({data: planFeatureData});
        console.log('planFeature: ', planFeature)
        const featureLimit = await tx.featureLimit.createMany({data: featureLimitData});
        console.log('featureLimit: ', featureLimit)
        const role = await tx.role.createMany({data: roleData});
        console.log('role: ', role)
        const permission = await tx.permission.createMany({data: permissionsData});
        console.log('permission: ', permission)
        const rolePermissions = await tx.rolePermission.createMany({data: rolePermissionData});
        console.log('rolePermissions: ', rolePermissions)
        const menu = await tx.menu.createMany({data: menuData});
        console.log('menu: ', menu)
        const billingMenu = await tx.menu.create({data: billingMenuData});
        console.log('billingMenu: ', billingMenu)
        const billingMenuChildren = await tx.menu.createMany({data: billingMenuChildrenData(billingMenu.id)});
        console.log('billingMenuChildren: ', billingMenuChildren)
        const settingMenu = await tx.menu.create({data: settingMenuData});
        console.log('settingMenu: ', settingMenu)
        const settingMenuChildren = await tx.menu.createMany({data: settingMenuChildrenData(settingMenu.id)});
        console.log('settingMenuChildren: ', settingMenuChildren)
    })
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    })
