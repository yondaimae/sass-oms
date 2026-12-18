/**
 * @interface ILogger
 * @description สัญญาของ Logger Service ที่ Use Case จะเรียกใช้
 * ใช้เพื่อให้ Application Layer เป็นอิสระจาก Logger Implementation
 */
export interface ILogger {
    info(message: string, context?: object): void;

    warn(message: string, context?: object): void;

    error(message: string, context?: object): void;

    debug(message: string, context?: object): void;
}
