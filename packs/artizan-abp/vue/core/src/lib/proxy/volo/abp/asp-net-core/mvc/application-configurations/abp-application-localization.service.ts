import type { ApplicationLocalizationDto, ApplicationLocalizationRequestDto } from './models';
import { useHttpService, HttpRequestConfig } from '../../../../../../services';

/**
 * ABP 应用多语言服务 (Vue 版)
 * 对应 Angular: AbpApplicationLocalizationService
 */
export class AbpApplicationLocalizationService {
  // 🔥 HttpService（单例）
  private readonly httpService = useHttpService();

  /** 固定 API 名称 */
  private readonly apiName = 'abp';

  /**
   * 获取多语言资源
   * 完全对齐 Angular 版本的用法、参数、返回值
   * @param input 请求参数 DTO
   * @param config 扩展请求配置（可覆盖 apiName 等）
   */
  get(
    input: ApplicationLocalizationRequestDto,
    config?: Partial<HttpRequestConfig>
  ): Promise<ApplicationLocalizationDto> {

    return this.httpService.request<ApplicationLocalizationDto>({
      method: 'GET',
      url: '/api/abp/application-localization',
      params: {
        cultureName: input.cultureName,
        onlyDynamics: input.onlyDynamics,
      },
      apiName: this.apiName,
      ...config, // 允许外部扩展/覆盖配置
    });
  }
}

// ======================
// Vue 标准单例导出
// ======================
let instance: AbpApplicationLocalizationService | null = null;

export function useAbpApplicationLocalizationService() {
  if (!instance) {
    instance = new AbpApplicationLocalizationService();
  }
  return instance;
}