import * as winston from 'winston';
import {ILogger} from "@/server/logger/domain/repositories/logger.interface";
import {PrismaTransport} from "./prisma.winston";
import {prisma} from "@/server/share/libs/prisma";

/**
 * @class WinstonLogger
 * @description Implementation ของ ILogger ที่ใช้ Winston
 * เป็นคลาสที่อยู่ใน Infrastructure Layer
 */
export class WinstonLogger implements ILogger {
    private readonly logger: winston.Logger;

    constructor() {
        this.logger = winston.createLogger({
            level: 'info',
            format: winston.format.json(),
            transports: [
                new winston.transports.Console(),
                new PrismaTransport({prisma: prisma, level: 'info'}),
            ],
        });
    }

    info(message: string, context?: object): void {
        this.logger.info(message, context);
    }

    warn(message: string, context?: object): void {
        this.logger.warn(message, context);
    }

    error(message: string, context?: object): void {
        this.logger.error(message, context);
    }

    debug(message: string, context?: object): void {
        this.logger.debug(message, context);
    }
}
