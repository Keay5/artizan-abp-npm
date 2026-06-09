import type { AxiosRequestConfig, InternalAxiosRequestConfig  } from "axios";
import type { HttpRequestConfig } from  "@artizan-abp/vue.core";
import { useHttpService, useSessionStateService } from "@artizan-abp/vue.core";
import { useAbpAuthService } from "../services/abp-oauth.service";

export class HttpServiceOAuthInterceptor {
  private readonly httpService = useHttpService();
  private readonly sessionStateService = useSessionStateService();

  /**
   * 注册拦截器到 httpService 单例（正确！）
   */
  register(): void {
    // 直接给当前单例的 internalHttp 实例添加拦截器
    this.httpService['internalHttp'].interceptors.request.use(
      (config: InternalAxiosRequestConfig) => {
        // 强转成你项目的 HttpRequestConfig，正确读取 skipAddingHeader
        const reqConfig = config as HttpRequestConfig;

        // 跳过外部请求
        if (reqConfig.skipAddingHeader) {
          return config;
        }

        // 正确用法：AxiosHeaders 是类，用 set() / has() 操作，不能直接展开覆盖
        const additionalHeaders = this.getAdditionalHeaders(config.headers);

        // 批量追加请求头（安全、不报错）
        Object.entries(additionalHeaders).forEach(([key, value]) => {
          config.headers.set(key, value);
        });

        return config;
      }
    );
  }

  /**
   * 构建 ABP 标准请求头
   */
  private getAdditionalHeaders(
    existingHeaders: Record<string, any>
  ): Record<string, any> {
    const headers: Record<string, any> = {};

    // 🔥 方法内部获取（打破循环）
    const abpAuthService = useAbpAuthService(); 
    // 1. Token
    const token = abpAuthService.getAccessToken();
    if (token && !existingHeaders.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }

    // 2. 语言
    const lang = this.sessionStateService.getLanguage();
    if (lang && !existingHeaders["Accept-Language"]) {
      headers["Accept-Language"] = lang;
    }

    // 3. 租户
    const tenant = this.sessionStateService.getTenant();
    const tenantKey = "tenant"; //TODO: Volo.Angular版本该处是“tenant”，不知道什么地方用？
    if (tenant?.id && !existingHeaders[tenantKey]) {
      headers[tenantKey] = tenant.id;
    }

    // 4. ABP 标准头
    headers["X-Requested-With"] = "XMLHttpRequest";

    return headers;
  }
  
}

// 全局单例导出
let instance: HttpServiceOAuthInterceptor | null = null;
export function useOAuthApiInterceptor() {
  if (!instance) {
    instance = new HttpServiceOAuthInterceptor();
  }
  return instance;
}
