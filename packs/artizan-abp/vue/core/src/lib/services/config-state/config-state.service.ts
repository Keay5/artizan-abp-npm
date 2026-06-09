import { computed, ComputedRef, ref, Ref, watch } from 'vue';
import { InternalStore } from '../../utils/internal-store';
import { useEnvironmentService } from '../environment';
import { useAbpApplicationConfigurationService } from '../../proxy/volo/abp/asp-net-core/mvc/application-configurations';
import { useAbpApplicationLocalizationService } from '../../proxy/volo/abp/asp-net-core/mvc/application-configurations';
import type {
  ApplicationConfigurationDto,
  ApplicationFeatureConfigurationDto,
  ApplicationGlobalFeatureConfigurationDto,
  ApplicationLocalizationConfigurationDto,
} from '../../proxy/volo/abp/asp-net-core/mvc/application-configurations/models';

/**
 * ABP 全局配置状态服务 (Vue 版)
 * 
 * 【设计背景】
 * - 对应 Angular 版本的 ConfigStateService
 * - 管理 ABP 应用的全局配置状态，包括：应用信息、本地化资源、功能开关、系统设置等
 * - 提供响应式数据访问接口，支持 Vue 3 的 Composition API
 * 
 * 【核心职责】
 * 1. 从后端获取并缓存应用配置（Application Configuration）
 * 2. 管理多语言本地化资源（Localization Resources）
 * 3. 提供功能特性开关查询（Feature Flags）
 * 4. 提供系统设置项查询（Settings）
 * 5. 提供全局功能配置查询（Global Features）
 * 
 * 【技术实现】
 * - 基于 InternalStore 实现响应式状态管理
 * - 使用 Vue computed 替代 RxJS Observable
 * - 单例模式确保全局唯一实例
 */
export class ConfigStateService {
  // 依赖服务（全部单例）
  private readonly configService = useAbpApplicationConfigurationService();
  private readonly localizationService = useAbpApplicationLocalizationService();
  private readonly environmentService = useEnvironmentService();

  // 响应式状态存储
  private readonly store = new InternalStore({} as ApplicationConfigurationDto);

  /**
   * 认证流程中传递的语言参数
   * OAuth2/OIDC 认证回调时，从 URL 参数中提取用户选择的语言
   */
  public uiCultureFromAuthCodeFlow: string | undefined;

  // 是否加载中（响应式）
  private readonly loadingRef: Ref<boolean> = ref(false);

  constructor() {
    // 注意：不在构造函数中注册 watch，避免 Vue 上下文问题
  }

  /**
   * 启动环境变化监听
   * 当 EnvironmentService 的环境配置发生变化时，自动刷新应用状态
   * 必须在 Vue 组件的 setup() 或 <script setup> 中调用
   */
  startWatchingEnvironment(): void {
    watch(
      () => this.environmentService.environment,
      () => {
        this.refreshAppState();
      },
      { deep: true }
    );
  }

  /**
   * 全量设置应用配置状态
   * @param config - 完整的应用配置对象
   */
  setState(config: ApplicationConfigurationDto): void {
    this.store.set(config);
  }

  /**
   * 刷新全部应用配置（含本地化资源）
   * 从后端 API 获取最新的应用配置和本地化资源，并更新内部状态
   * 这是应用初始化的核心方法，通常在应用启动时调用
   * 
   * @returns Promise<ApplicationConfigurationDto> - 完整的应用配置
   */
  async refreshAppState(): Promise<ApplicationConfigurationDto> {
    console.log('[ABP Config-State Service] 🚀 开始刷新应用配置...');
    this.loadingRef.value = true;

    try {
      // 1. 获取应用配置
      console.log('[ABP Config-State Service] 📡 调用后端 API: /api/abp/application-configuration');
      const appState = await this.configService.get({
        includeLocalizationResources: true,
      });
      
      console.log('[ABP Config-State Service] ✅ 应用配置获取成功:', {
        hasLocalization: !!appState.localization,
        hasAuth: !!appState.auth,
      });

      // 2. 获取并合并本地化
      console.log('[ABP Config-State Service] 🌍 开始合并本地化资源...');
      const combined = await this.getLocalizationAndCombineWithAppState(appState);
      
      console.log('[ABP Config-State Service] ✅ 本地化合并完成:', {
        hasValues: !!combined.localization?.values,
        hasResources: !!combined.localization?.resources,
        valuesCount: Object.keys(combined.localization?.values || {}).length,
        resourcesCount: Object.keys(combined.localization?.resources || {}).length,
      });

      // 3. 更新状态
      console.log('[ABP Config-State Service] 💾 准备更新 store...');
      console.log('[ABP Config-State Service] 📊 Store 更新前的状态:', {
        isEmpty: Object.keys(this.store.state).length === 0,
      });
      
      this.setState(combined);
      
      console.log('[ABP Config-State Service] ✅ Store 更新成功:', {
        isEmpty: Object.keys(this.store.state).length === 0,
        hasLocalization: !!this.store.state.localization,
        localizationValuesKeys: Object.keys(this.store.state.localization?.values || {}),
      });
      
      return combined;
    } catch (err) {
      console.error('[ABP Config-State Service] ❌ 刷新应用配置失败:', err);
      throw err;
    } finally {
      this.loadingRef.value = false;
      console.log('[ABP Config-State Service] 🏁 刷新完成');
    }
  }

  /**
   * 获取本地化资源并合并到应用配置
   * @param appState - 基础应用配置（不含完整本地化资源）
   * @returns Promise<ApplicationConfigurationDto> - 合并后的完整配置
   * @private
   */
  private async getLocalizationAndCombineWithAppState(
    appState: ApplicationConfigurationDto
  ): Promise<ApplicationConfigurationDto> {

    console.log('[ABP Config-State Service] uiCultureFromAuthCodeFlow:', this.uiCultureFromAuthCodeFlow);
    console.log('[ABP Config-State Service] appState.localization.currentCulture?.cultureName:', appState.localization.currentCulture?.cultureName);

    const cultureName =
      this.uiCultureFromAuthCodeFlow ??
      appState.localization.currentCulture?.cultureName;

    console.log('[ABP Config-State Service] Using culture:', cultureName);
    if (!cultureName) {
      throw new Error('[ABP Config-State Service] Culture name is required');
    }

    // 获取本地化资源
    const localization = await this.localizationService.get({
      cultureName,
      onlyDynamics: false,
    });

    // 合并环境配置
    const envLocalization = this.environmentService.environment?.localization;

    // 清除 auth flow 中的语言标记（已使用，避免重复使用）
    this.uiCultureFromAuthCodeFlow = undefined;

    return {
      ...appState,
      localization: {
        ...appState.localization,
        ...localization,
        defaultResourceName:
          appState.localization?.defaultResourceName ??
          envLocalization?.defaultResourceName,
      } as ApplicationLocalizationConfigurationDto,
    };
  }

  /**
   * 刷新指定语言的本地化资源
   * 动态切换语言时，仅更新本地化资源，不重新获取全部应用配置
   * 比 refreshAppState 更轻量，适合频繁的语言切换场景
   * 
   * @param lang - 目标语言的文化名称（如 'zh-Hans', 'en', 'tr'）
   */
  async refreshLocalization(lang: string): Promise<void> {
    //console.log('[ABP Localization Debug] 🌍 开始刷新语言:', lang);
    
    this.loadingRef.value = true;

    try {
      const localization = await this.localizationService.get({
        cultureName: lang,
        onlyDynamics: false,
      });

      // console.log('[ABP Localization Debug] 📥 后端返回的本地化数据:', {
      //   hasResources: !!localization.resources,
      //   resourcesCount: Object.keys(localization.resources || {}).length,
      //   sampleKeys: Object.keys(localization.resources || {}).slice(0, 3),
      // });

      const envLocalization = this.environmentService.environment?.localization;
      const currentLocalization = this.store.state.localization;
      
      this.store.patch({
        localization: {
          ...currentLocalization,
          ...localization,
          defaultResourceName:
            currentLocalization?.defaultResourceName ??
            envLocalization?.defaultResourceName,
        } as ApplicationLocalizationConfigurationDto,
      });

      // // 调试：打印后端返回的本地化资源 sample，避免硬编码特定资源名
      // try {
      //   const resourceNames = Object.keys(localization.resources || {});
      //   const sampleResourceName = resourceNames.length
      //     ? resourceNames[1]
      //     : undefined;
      //   const sampleResource = sampleResourceName
      //     ? localization.resources?.[sampleResourceName]
      //     : undefined;
      //   const sampleTextKey = sampleResource
      //     ? Object.keys(sampleResource.texts || {})[0]
      //     : undefined;

      //   console.log('[ABP Localization Debug] 🔎 Localization resource sample:', {
      //     requestedLang: lang,
      //     sampleResourceName,
      //     sampleTextKey,
      //     sampleTexts: sampleResource ? Object.keys(sampleResource.texts || {}).slice(0, 10) : [],
      //     sampleTextValue: sampleResource ? sampleResource.texts?.[sampleTextKey || ''] : undefined,
      //   });
      // } catch (err) {
      //   console.warn('[ABP Localization Debug] ⚠️ 打印 localization 资源 sample 失败', err);
      // }

      // console.log('[ABP Localization Debug] ✅ Store 已更新:', {
      //   newLang: lang,
      //   storeHasLocalization: !!this.store.state.localization,
      //   storeResourcesCount: Object.keys(this.store.state.localization?.resources || {}).length,
      // });
    } catch (error) {
      console.error('[ABP Localization Debug] ❌ 刷新语言失败:', error);
      throw error;
    } finally {
      this.loadingRef.value = false;
      // console.log('[ABP Localization Debug] 🏁 语言刷新完成');
    }
  }

  /**
   * 获取全部配置（响应式）
   * 
   * 【功能说明】
   * 返回 reactive 对象，可直接用于模板绑定、computed、watch
   * 
   * @returns ApplicationConfigurationDto - reactive 对象
   */
  getAll$(): ApplicationConfigurationDto {
    return this.store.state; // ✅ 直接返回 reactive 对象
  }

  /**
   * 获取全部配置（瞬时值/纯数据）
   * 
   * 【功能说明】
   * 返回 toRaw 解包后的纯数据对象，适用于 API 请求、序列化等场景
   * 
   * @returns ApplicationConfigurationDto - 纯数据对象（无响应式代理）
   */
  getAll(): ApplicationConfigurationDto {
    return this.store.stateValue; // ✅ 返回原始数据
  }

  /**
   * 获取单个配置项（瞬时值）
   * @param key - 配置对象的顶层键名
   * @returns ApplicationConfigurationDto[K] - 当前配置值
   */
  getOne<K extends keyof ApplicationConfigurationDto>(
    key: K
  ): ApplicationConfigurationDto[K] {
    return this.store.state[key] as ApplicationConfigurationDto[K];
  }

  /**
   * 深层读取配置（响应式）
   * @param keys - 配置路径（点分字符串或字符串数组）
   * @returns ComputedRef<any> - 响应式的深层配置值
   */
  getDeep$(keys: string | string[]): ComputedRef<any> {
    return computed(() => this.getDeep(keys));
  }

  /**
   * 深层读取配置（瞬时值）
   * @param keys - 配置路径（点分字符串或字符串数组）
   * @returns any - 深层配置值
   */
  getDeep(keys: string | string[]): any {
    const keyArr = typeof keys === 'string' ? keys.split('.') : keys;
    return keyArr.reduce((acc, key) => acc?.[key], this.store.state as any);
  }
}

// 单例实例
let instance: ConfigStateService | null = null;

/**
 * 获取 ConfigStateService 单例实例
 * 
 * @returns ConfigStateService - 单例实例
 */
export function useConfigStateService(): ConfigStateService {
  if (!instance) {
    instance = new ConfigStateService();
  }
  return instance;
}
