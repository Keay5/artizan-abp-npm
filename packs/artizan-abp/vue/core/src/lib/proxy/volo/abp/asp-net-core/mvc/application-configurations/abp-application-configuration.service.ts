import type { ApplicationConfigurationDto, ApplicationConfigurationRequestOptions } from './models';
import { useHttpService, HttpRequestConfig } from '../../../../../../services';

/**
 * ABP 应用配置服务 (Vue 版)
 * 对应 Angular: AbpApplicationConfigurationService
 */
export class AbpApplicationConfigurationService {
  // 🔥 HttpService（单例）
  private readonly httpService = useHttpService();

  // 固定 API Name
  private readonly apiName = 'abp';

  /**
   * 获取应用配置
   * @param options 请求参数
   * @param config 扩展请求配置
   */
  get(
    options: ApplicationConfigurationRequestOptions,
    config?: Partial<HttpRequestConfig>
  ): Promise<ApplicationConfigurationDto> {
    return this.httpService.request<ApplicationConfigurationDto>({
      method: 'GET',
      url: '/api/abp/application-configuration',
      params: {
        includeLocalizationResources: options.includeLocalizationResources,
      },
      apiName: this.apiName,
      ...config,
    });
  }
}

// ======================
// 全局单例
// ======================
let instance: AbpApplicationConfigurationService | null = null;

export function useAbpApplicationConfigurationService() {
  if (!instance) {
    instance = new AbpApplicationConfigurationService();
  }
  return instance;
}