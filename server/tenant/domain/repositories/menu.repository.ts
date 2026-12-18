import {MenuEntity} from "@/server/tenant/domain/entities/menu.entity";

export interface IMenuRepository {
    list(): Promise<MenuEntity[]>;
}
