/**
 * HTTP 全局错误报告服务
 * 职责：统一日志、统一提示、统一监控上报
 */
export class HttpErrorReporterService {
   constructor() {}

  /**
   * 报告 HTTP 错误
   * @param error 错误对象
   * @示例 reportError(new Error('网络异常'))
   */
  reportError(error: unknown): void {
    console.error('[ABP HTTP Service Global Error] →', error);
    // 可扩展：ElMessage.error / 监控系统 / 日志服务
  }
}

// ====================== 单例模式（统一风格） ======================
let instance: HttpErrorReporterService | null = null;

/**
 * 获取全局唯一错误报告服务实例
 */
export function useHttpErrorReporterService(): HttpErrorReporterService {
  if (!instance) {
    instance = new HttpErrorReporterService();
  }
  return instance;
}