import {MenuEntity} from "@/server/tenant/domain/entities/menu.entity";

export interface MenuTreeNode {
    id?: string;
    title: string;
    url: string;
    icon: string | null;
    newTab: boolean;
    number: number;
    children: MenuTreeNode[];
}

export class MenuAccessService {
    /**
     * เมนูแสดงได้ก็ต่อเมื่อ featureKey อยู่ทั้งใน allowedFeatureKeys (แผนของ tenant) และ roleFeatureKeys
     * (permission ของ role) พร้อมกัน — ไม่มี permission เลยในฟีเจอร์นั้น = มองไม่เห็นเมนู แม้แผนจะมี feature ให้
     */
    public buildVisibleMenuTree(
        menus: MenuEntity[],
        allowedFeatureKeys: string[],
        roleFeatureKeys: string[],
    ): MenuTreeNode[] {
        const allowedSet = new Set(allowedFeatureKeys);
        const roleSet = new Set(roleFeatureKeys);

        const visible = menus.filter((menu) =>
            !menu.deletedAt && allowedSet.has(menu.featureKey) && roleSet.has(menu.featureKey)
        );

        const nodeById = new Map<string, MenuTreeNode>();
        visible.forEach((menu) => {
            nodeById.set(menu.id as string, {
                id: menu.id,
                title: menu.title,
                url: menu.url,
                icon: menu.icon,
                newTab: menu.newTab,
                number: menu.number,
                children: [],
            });
        });

        const roots: MenuTreeNode[] = [];
        visible.forEach((menu) => {
            const node = nodeById.get(menu.id as string)!;
            if (menu.parentId === null) {
                roots.push(node);
            } else if (nodeById.has(menu.parentId)) {
                nodeById.get(menu.parentId)!.children.push(node);
            }
            // parentId ชี้ไปยัง menu ที่ไม่ visible (ถูกกรองออก/ไม่มีอยู่จริง) — ไม่ promote ขึ้น root
        });

        const sortByNumber = (nodes: MenuTreeNode[]) => {
            nodes.sort((a, b) => a.number - b.number);
            nodes.forEach((node) => sortByNumber(node.children));
        };
        sortByNumber(roots);

        return roots;
    }
}
