import { computed, ComputedRef, ref, Ref, watch, watchEffect } from 'vue';
import { useConfigStateService } from '../config-state/config-state.service';
import { useSessionStateService } from '../session-state/session-state.service';
import { interpolate } from '../../utils/strings/string-utils';
import { createLocalizer, createLocalizerWithFallback } from '../../utils/localization-utils';
import type { ABP } from '../../models/common';
import type { LocalizationWithDefault } from '../../models/localization';
import type { 
  ApplicationConfigurationDto,
  ApplicationLocalizationResourceDto 
} from '../../proxy/volo/abp/asp-net-core/mvc/application-configurations/models';

/**
 * ABP 本地化服务 (Vue 版)
 * 
 * 【设计背景】
 * - 对应 Angular 版本的 LocalizationService
 * - 管理应用的多语言本地化资源
 * - 支持 UI 本地化和后端本地化的合并（UI > Backend 优先级）
 * - 提供响应式的本地化文本访问接口
 * 
 * 【核心职责】
 * 1. 管理多语言本地化资源的加载和合并
 * 2. 提供本地化文本的查询和插值功能
 * 3. 监听语言切换并自动刷新本地化资源
 * 4. 支持 UI 本地化贡献者机制（模块化扩展）
 * 5. 提供同步和异步两种访问方式
 * 
 * 【本地化优先级】
 * - UI 本地化（前端定义） > 后端本地化（API 返回）
 * - 允许前端覆盖后端的翻译，便于快速修复或自定义
 * 
 * 【使用场景】
 * - 多语言应用的文本本地化
 * - 模块化应用的本地化扩展
 * - 动态语言切换
 * - 本地化文本的插值（参数替换）
 * 
 * 【技术实现】
 * - 基于 Vue ref 实现响应式状态管理
 * - 使用 Vue computed 派生本地化映射表
 * - 支持数字索引和命名参数两种插值模式
 * - 单例模式确保全局唯一实例
 * 
 * @example
 * ```typescript
 * // 1. 获取服务实例
 * import { useLocalizationService } from '@artizan-abp/vue.core';
 * const localizationService = useLocalizationService();
 * 
 * // 2. 在组件中使用（异步）
 * const welcomeText = await localizationService.get('MyResource::WelcomeMessage');
 * 
 * // 3. 在组件中使用（同步）
 * const welcomeText = localizationService.instant('MyResource::WelcomeMessage');
 * 
 * // 4. 带参数的本地化
 * const message = localizationService.instant(
 *   'MyResource::UserGreeting',
 *   ['张三']  // 数字索引模式
 * );
 * // 或
 * const message = localizationService.instant(
 *   'MyResource::UserGreeting',
 *   { name: '张三' }  // 命名参数模式
 * );
 * 
 * // 5. 添加 UI 本地化资源
 * localizationService.addLocalization([
 *   {
 *     culture: 'zh-Hans',
 *     resources: [
 *       {
 *         resourceName: 'MyResource',
 *         texts: {
 *           WelcomeMessage: '欢迎来到系统'
 *         }
 *       }
 *     ]
 *   }
 * ]);
 * ```
 */
export class LocalizationService {
  /**
   * 配置状态服务（单例）
   * @private
   */
  private readonly configState = useConfigStateService();

  /**
   * 会话状态服务（单例）
   * @private
   */
  private readonly sessionState = useSessionStateService();

  /**
   * 当前语言（最新设置的语言）
   * 
   * 【设计说明】
   * 即使 getLanguage() 可能返回不同的值，latestLang 记录了最近一次显式设置的语言
   * 这确保了在语言切换过程中的一致性
   * 
   * @private
   */
  private latestLang: string = this.sessionState.getLanguage();

  /**
   * UI 本地化资源映射表（响应式）
   * 
   * 【数据结构】
   * Map<culture, Map<resourceName, Record<key, value>>>
   * 
   * 【示例】
   * {
   *   'zh-Hans': {
   *     'MyResource': {
   *       'WelcomeMessage': '欢迎',
   *       'Goodbye': '再见'
   *     }
   *   }
   * }
   * 
   * @private
   */
  private readonly uiLocalizations: Ref<Map<string, Map<string, Record<string, string>>>> = ref(
    new Map()
  );

  /**
   * 合并后的本地化资源映射表（响应式）
   * 
   * 【数据结构】
   * Map<resourceName, Record<key, value>>
   * 
   * 【说明】
   * - 由后端本地化和 UI 本地化合并而成
   * - UI 本地化优先级高于后端本地化
   * 
   * @private
   */
  private readonly localizations: Ref<Map<string, Record<string, string>>> = ref(new Map());

  /**
   * 区域设置注册函数（可选）
   * 
   * 【设计说明】
   * - 对应 Angular 的 CORE_OPTIONS.registerLocaleFn
   * - 用于动态加载区域数据（日期、货币格式等）
   * - 在 Vue 中通过初始化参数传入，而非依赖注入
   * 
   * @private
   */
  private registerLocaleFn?: (locale: string) => Promise<any>;

  constructor(options?: { registerLocaleFn?: (locale: string) => Promise<any> }) {
    // 保存区域设置注册函数
    if (options?.registerLocaleFn) {
      this.registerLocaleFn = options.registerLocaleFn;
    }

    this.initLocalizationValues();
    this.listenToSetLanguage();
  }

  // ---------------------------------------------------------------------------
  // 属性访问器
  // ---------------------------------------------------------------------------

  /**
   * 获取当前语言（瞬时值）
   * 
   * 【功能说明】
   * 返回当前使用的语言文化名称
   * 
   * 【设计说明】
   * 优先返回 latestLang（最近显式设置的语言），如果为空则从 sessionState 获取
   * 
   * @returns string - 当前语言的文化名称（如 'zh-Hans', 'en'）
   * 
   * @example
   * ```typescript
   * const localizationService = useLocalizationService();
   * const currentLang = localizationService.currentLang;
   * console.log(currentLang); // 'zh-Hans'
   * ```
   */
  get currentLang(): string {
    return this.latestLang || this.sessionState.getLanguage();
  }

  /**
   * 获取当前语言（响应式）
   * 
   * 【功能说明】
   * 返回一个 ComputedRef，当语言变化时自动更新
   * 
   * @returns ComputedRef<string> - 响应式的当前语言
   * 
   * @example
   * ```typescript
   * <template>
   *   <div>当前语言: {{ currentLang.value }}</div>
   * </template>
   * 
   * <script setup lang="ts">
   * import { useLocalizationService } from '@artizan-abp/vue.core';
   * 
   * const localizationService = useLocalizationService();
   * const currentLang = localizationService.currentLang$;
   * </script>
   * ```
   */
  get currentLang$(): ComputedRef<string> {
    return computed(() => this.sessionState.getLanguage());
  }

  /**
   * 监听语言变化事件
   * 
   * 【功能说明】
   * 返回一个 ComputedRef，可用于 watch 监听语言变化
   * 
   * 【设计说明】
   * - 对应 Angular 版本的 languageChange$ Observable
   * - 在语言切换完成后触发（包括资源加载和区域注册）
   * 
   * @returns ComputedRef<string> - 响应式的语言值
   * 
   * @example
   * ```typescript
   * import { watch } from 'vue';
   * import { useLocalizationService } from '@artizan-abp/vue.core';
   * 
   * const localizationService = useLocalizationService();
   * 
   * watch(localizationService.languageChange$, (newLang, oldLang) => {
   *   console.log(`语言从 ${oldLang} 切换到 ${newLang}`);
   *   // 执行副作用：重新加载数据、更新 UI 等
   * });
   * ```
   */
  get languageChange$(): ComputedRef<string> {
    // 创建一个响应式引用，用于手动触发语言变化通知
    const languageChangeTrigger = ref(0);
    
    // 监听 sessionState 的语言变化
    watch(
      () => this.sessionState.getLanguage(),
      () => {
        languageChangeTrigger.value++;
      }
    );

    return computed(() => {
      languageChangeTrigger.value; // 追踪变化
      return this.sessionState.getLanguage();
    });
  }

  // ---------------------------------------------------------------------------
  // 初始化
  // ---------------------------------------------------------------------------

  /**
   * 初始化本地化资源
   * 
   * 【执行流程】
   * 1. 监听 UI 本地化贡献者的添加
   * 2. 从 ConfigStateService 获取后端本地化资源
   * 3. 合并 UI 和后端本地化（UI > Backend 优先级）
   * 4. 更新响应式的 localizations 映射表
   * 
   * @private
   */
  private initLocalizationValues(): void {
    // 监听 UI 本地化资源的添加
    watch(
      () => this.uiLocalizations.value,
      (uiLocalizations) => {
        this.mergeLocalizations(uiLocalizations);
      },
      { deep: true }
    );

    // 从 ConfigStateService 获取后端本地化资源
    const legacyResources = this.configState.getDeep('localization.values') as 
      Record<string, Record<string, string>> | undefined;
    
    const remoteLocalizations = this.configState.getDeep('localization.resources') as 
      Record<string, ApplicationLocalizationResourceDto> | undefined;

    // 初始化合并
    this.mergeLocalizations(this.uiLocalizations.value, legacyResources, remoteLocalizations);
  }

  /**
   * 合并本地化资源
   * 
   * 【功能说明】
   * 将 UI 本地化、后端遗留资源和远程资源合并为一个映射表
   * 
   * 【优先级】
   * UI 本地化 > 后端远程资源 > 后端遗留资源
   * 
   * @param uiLocalizations - UI 本地化资源映射表
   * @param legacyResources - 后端遗留资源（旧格式）
   * @param remoteLocalizations - 后端远程资源（新格式）
   * @private
   */
  private mergeLocalizations(
    uiLocalizations: Map<string, Map<string, Record<string, string>>>,
    legacyResources?: Record<string, Record<string, string>>,
    remoteLocalizations?: Record<string, ApplicationLocalizationResourceDto>
  ): void {
    const currentLang = this.sessionState.getLanguage();
    
    // 获取当前语言的 UI 本地化资源
    const uiResources = uiLocalizations.get(currentLang);

    // 合并后端资源
    let backendResources: Record<string, Record<string, string>> = {};
    
    if (remoteLocalizations) {
      backendResources = combineLegacyAndNewResources(legacyResources || {}, remoteLocalizations);
    } else if (legacyResources) {
      backendResources = legacyResources;
    }

    // 合并 UI 和后端资源（UI > Backend）
    const merged = new Map<string, Record<string, string>>();

    // 先添加后端资源
    Object.entries(backendResources).forEach(([resourceName, texts]) => {
      merged.set(resourceName, { ...texts });
    });

    // 再添加 UI 资源（覆盖后端）
    if (uiResources) {
      uiResources.forEach((texts, resourceName) => {
        const existing = merged.get(resourceName) || {};
        merged.set(resourceName, { ...existing, ...texts });
      });
    }

    this.localizations.value = merged;
  }

  /**
   * 监听语言切换
   * 
   * 【执行流程】
   * 1. 监听 SessionStateService 的语言变化
   * 2. 过滤掉相同的语言
   * 3. 调用 ConfigStateService.refreshLocalization() 刷新本地化资源
   * 4. 注册新的区域设置（如果提供了 registerLocaleFn）
   * 5. 更新 latestLang 并触发 languageChange$ 通知
   * 
   * @private
   */
  private listenToSetLanguage(): void {
    watch(
      () => this.sessionState.getLanguage(),
      async (newLang, oldLang) => {
        // 检查语言是否真的改变了
        const configCulture = this.configState.getDeep('localization.currentCulture.cultureName');
        if (configCulture === newLang) {
          return;
        }

        try {
          // 刷新本地化资源
          await this.configState.refreshLocalization(newLang);

          // 注册区域设置（如果提供了函数）
          if (this.registerLocaleFn) {
            await this.registerLocale(newLang);
          }

          // 更新最新语言
          this.latestLang = newLang;

          // languageChange$ 会自动触发（通过 watch）
        } catch (error) {
          console.error('[ABP Localization Service] Failed to switch language:', error);
        }
      }
    );
  }

  /**
   * 注册区域设置
   * 
   * 【功能说明】
   * 动态加载指定语言的区域数据（日期、货币格式等）
   * 
   * 【设计说明】
   * - 对应 Angular 的 registerLocaleData()
   * - 在 Vue 中通常是可选的，取决于是否使用了需要区域数据的库
   * 
   * @param locale - 要注册的语言文化名称
   * @private
   */
  private async registerLocale(locale: string): Promise<void> {
    if (!this.registerLocaleFn) {
      return;
    }

    try {
      const module = await this.registerLocaleFn(locale);
      
      // 如果模块有默认导出，可能需要进一步处理
      // 在 Vue 中通常不需要 registerLocaleData
      if (module?.default) {
        // 根据具体实现处理
        console.debug(`[ABP Localization Service] Locale registered: ${locale}`);
      }
      
      this.latestLang = locale;
    } catch (error) {
      console.error(`[ABP Localization Service] Failed to register locale ${locale}:`, error);
    }
  }

  // ---------------------------------------------------------------------------
  // UI 本地化贡献者
  // ---------------------------------------------------------------------------

  /**
   * 添加 UI 本地化资源
   * 
   * 【功能说明】
   * 允许模块或组件动态添加前端定义的本地化资源
   * 这些资源会覆盖后端返回的同名资源（UI > Backend 优先级）
   * 
   * 【使用场景】
   * - 模块化应用的本地化扩展
   * - 快速修复后端翻译错误
   * - 自定义特定业务的翻译
   * 
   * @param localizations - UI 本地化资源数组
   * 
   * @example
   * ```typescript
   * // 场景1：添加单个资源的翻译
   * localizationService.addLocalization([
   *   {
   *     culture: 'zh-Hans',
   *     resources: [
   *       {
   *         resourceName: 'MyResource',
   *         texts: {
   *           WelcomeMessage: '欢迎来到系统',
   *           Goodbye: '再见'
   *         }
   *       }
   *     ]
   *   }
   * ]);
   * 
   * // 场景2：批量添加多个语言的翻译
   * localizationService.addLocalization([
   *   {
   *     culture: 'zh-Hans',
   *     resources: [
   *       { resourceName: 'MyResource', texts: { Welcome: '欢迎' } }
   *     ]
   *   },
   *   {
   *     culture: 'en',
   *     resources: [
   *       { resourceName: 'MyResource', texts: { Welcome: 'Welcome' } }
   *     ]
   *   }
   * ]);
   * 
   * // 场景3：在模块初始化时添加
   * // modules/my-module/index.ts
   * import { useLocalizationService } from '@artizan-abp/vue.core';
   * 
   * export function initMyModule() {
   *   const localizationService = useLocalizationService();
   *   
   *   localizationService.addLocalization([
   *     {
   *       culture: 'zh-Hans',
   *       resources: [
   *         {
   *           resourceName: 'MyModule',
   *           texts: {
   *             Title: '我的模块',
   *             Description: '这是一个示例模块'
   *           }
   *         }
   *       ]
   *     }
   *   ]);
   * }
   * 
   * // 场景4：覆盖后端翻译
   * // 假设后端返回：{ WelcomeMessage: "欢迎光临" }
   * // 我们可以覆盖为：
   * localizationService.addLocalization([
   *   {
   *     culture: 'zh-Hans',
   *     resources: [
   *       {
   *         resourceName: 'AbpUi',
   *         texts: {
   *           WelcomeMessage: '欢迎来到我们的平台' // 覆盖后端翻译
   *         }
   *       }
   *     ]
   *   }
   * ]);
   * ```
   */
  addLocalization(localizations?: ABP.Localization[]): void {
    if (!localizations || localizations.length === 0) {
      return;
    }

    const localizationMap = new Map(this.uiLocalizations.value);

    localizations.forEach(loc => {
      const cultureMap = localizationMap.get(loc.culture) || new Map<string, Record<string, string>>();

      loc.resources.forEach(res => {
        const existing = cultureMap.get(res.resourceName) || {};
        const merged = { ...existing, ...res.texts };
        cultureMap.set(res.resourceName, merged);
      });

      localizationMap.set(loc.culture, cultureMap);
    });

    this.uiLocalizations.value = localizationMap;
  }

  // ---------------------------------------------------------------------------
  // 本地化文本查询（异步）
  // ---------------------------------------------------------------------------

  /**
   * 获取本地化文本（异步，响应式）
   * 
   * 【功能说明】
   * 返回一个 ComputedRef，当配置状态或语言变化时自动更新
   * 
   * 【格式说明】
   * key 格式：'ResourceName::Key'
   * - ResourceName: 资源名称（可选，默认为 defaultResourceName）
   * - Key: 本地化键
   * 
   * 【插值参数】
   * 支持两种模式：
   * 1. 数字索引：['value1', 'value2'] → {0}, {1}
   * 2. 命名参数：{ name: 'value1' } → {name}
   * 
   * @param key - 本地化键或带默认值的对象
   * @param interpolateParams - 插值参数（可选）
   * @returns ComputedRef<string> - 响应式的本地化文本
   * 
   * @example
   * ```typescript
   * // 场景1：基础用法
   * <template>
   *   <div>{{ welcomeText.value }}</div>
   * </template>
   * 
   * <script setup lang="ts">
   * import { useLocalizationService } from '@artizan-abp/vue.core';
   * 
   * const localizationService = useLocalizationService();
   * const welcomeText = localizationService.get('MyResource::WelcomeMessage');
   * </script>
   * 
   * // 场景2：带数字索引参数
   * const greeting = localizationService.get(
   *   'MyResource::UserGreeting',
   *   ['张三']  // 替换 {0}
   * );
   * 
   * // 场景3：带命名参数
   * const greeting = localizationService.get(
   *   'MyResource::UserGreeting',
   *   { name: '张三' }  // 替换 {name}
   * );
   * 
   * // 场景4：带默认值
   * const text = localizationService.get({
   *   key: 'MyResource::NotFound',
   *   defaultValue: '未找到'
   * });
   * 
   * // 场景5：在计算属性中使用
   * const fullMessage = computed(() => {
   *   const base = localizationService.get('MyResource::Base').value;
   *   return `${base} - 额外信息`;
   * });
   * ```
   */
  get(key: string | LocalizationWithDefault, ...interpolateParams: string[]): ComputedRef<string> {
    return computed(() => {
      const state = this.configState.getAll();
      return this.getLocalization(state, key, ...interpolateParams);
    });
  }

  /**
   * 获取指定资源的所有本地化文本（异步，响应式）
   * 
   * 【功能说明】
   * 返回一个 ComputedRef，包含指定资源的所有键值对
   * 
   * @param resourceName - 资源名称
   * @returns ComputedRef<Record<string, string> | undefined> - 响应式的资源文本映射
   * 
   * @example
   * ```typescript
   * const myResource = localizationService.getResource$('MyResource');
   * 
   * // 在模板中使用
   * <template>
   *   <div v-if="myResource.value">
   *     {{ myResource.value.WelcomeMessage }}
   *   </div>
   * </template>
   * ```
   */
  getResource$(resourceName: string): ComputedRef<Record<string, string> | undefined> {
    return computed(() => {
      return this.localizations.value.get(resourceName);
    });
  }

  // ---------------------------------------------------------------------------
  // 本地化文本查询（同步）
  // ---------------------------------------------------------------------------

  /**
   * 获取本地化文本（同步，瞬时值）
   * 
   * 【功能说明】
   * 立即返回当前语言的本地化文本，不等待异步更新
   * 
   * 【使用场景】
   * - 事件处理器中需要同步返回值
   * - 非响应式上下文（如工具函数）
   * - 性能敏感场景（避免 computed 开销）
   * 
   * @param key - 本地化键或带默认值的对象
   * @param interpolateParams - 插值参数（可选）
   * @returns string - 本地化文本
   * 
   * @example
   * ```typescript
   * // 场景1：基础用法
   * const welcomeText = localizationService.instant('MyResource::WelcomeMessage');
   * console.log(welcomeText); // '欢迎'
   * 
   * // 场景2：在事件处理器中使用
   * const handleClick = () => {
   *   const message = localizationService.instant('MyResource::Success');
   *   showMessage(message);
   * };
   * 
   * // 场景3：带参数
   * const greeting = localizationService.instant(
   *   'MyResource::UserGreeting',
   *   ['张三']
   * );
   * 
   * // 场景4：在工具函数中使用
   * function formatErrorMessage(code: string): string {
   *   return localizationService.instant(`Errors::${code}`);
   * }
   * ```
   */
  instant(key: string | LocalizationWithDefault, ...interpolateParams: string[]): string {
    const state = this.configState.getAll();
    return this.getLocalization(state, key, ...interpolateParams);
  }

  /**
   * 获取指定资源的所有本地化文本（同步，瞬时值）
   * 
   * 【功能说明】
   * 立即返回指定资源的所有键值对
   * 
   * @param resourceName - 资源名称
   * @returns Record<string, string> | undefined - 资源文本映射
   * 
   * @example
   * ```typescript
   * const myResource = localizationService.getResource('MyResource');
   * if (myResource) {
   *   console.log(myResource.WelcomeMessage);
   * }
   * ```
   */
  getResource(resourceName: string): Record<string, string> | undefined {
    return this.localizations.value.get(resourceName);
  }

  // ---------------------------------------------------------------------------
  // 高级本地化方法
  // ---------------------------------------------------------------------------

  /**
   * 本地化文本（异步，支持默认值）
   * 
   * 【功能说明】
   * 使用 createLocalizer 进行本地化，支持更灵活的默认值处理
   * 
   * @param resourceName - 资源名称
   * @param key - 本地化键
   * @param defaultValue - 默认值（找不到时返回）
   * @returns ComputedRef<string | null> - 响应式的本地化文本
   * 
   * @example
   * ```typescript
   * const text = localizationService.localize('MyResource', 'Welcome', '默认欢迎');
   * ```
   */
  localize(resourceName: string, key: string, defaultValue: string): ComputedRef<string | null> {
    return computed(() => {
      const localization = this.configState.getOne('localization');
      const localizer = createLocalizer(localization);
      return localizer(resourceName, key, defaultValue);
    });
  }

  /**
   * 本地化文本（同步，支持默认值）
   * 
   * 【功能说明】
   * 使用 createLocalizer 进行本地化，立即返回值
   * 
   * @param resourceName - 资源名称
   * @param key - 本地化键
   * @param defaultValue - 默认值（找不到时返回）
   * @returns string | null - 本地化文本
   * 
   * @example
   * ```typescript
   * const text = localizationService.localizeSync('MyResource', 'Welcome', '默认欢迎');
   * ```
   */
  localizeSync(resourceName: string, key: string, defaultValue: string): string | null {
    const localization = this.configState.getOne('localization');
    const localizer = createLocalizer(localization);
    return localizer(resourceName, key, defaultValue);
  }

  /**
   * 本地化文本（异步，支持多资源回退）
   * 
   * 【功能说明】
   * 尝试从多个资源中查找本地化文本，按顺序回退
   * 
   * @param resourceNames - 资源名称数组（按优先级排序）
   * @param keys - 本地化键数组（与资源一一对应）
   * @param defaultValue - 默认值（所有资源都找不到时返回）
   * @returns ComputedRef<string> - 响应式的本地化文本
   * 
   * @example
   * ```typescript
   * // 先在 MyResource 中查找 Welcome，找不到则在 AbpUi 中查找 Welcome
   * const text = localizationService.localizeWithFallback(
   *   ['MyResource', 'AbpUi'],
   *   ['Welcome', 'Welcome'],
   *   '默认欢迎'
   * );
   * ```
   */
  localizeWithFallback(
    resourceNames: string[],
    keys: string[],
    defaultValue: string
  ): ComputedRef<string> {
    return computed(() => {
      const localization = this.configState.getOne('localization');
      const localizer = createLocalizerWithFallback(localization);
      return localizer(resourceNames, keys, defaultValue);
    });
  }

  /**
   * 本地化文本（同步，支持多资源回退）
   * 
   * 【功能说明】
   * 尝试从多个资源中查找本地化文本，按顺序回退，立即返回值
   * 
   * @param resourceNames - 资源名称数组（按优先级排序）
   * @param keys - 本地化键数组（与资源一一对应）
   * @param defaultValue - 默认值（所有资源都找不到时返回）
   * @returns string - 本地化文本
   * 
   * @example
   * ```typescript
   * const text = localizationService.localizeWithFallbackSync(
   *   ['MyResource', 'AbpUi'],
   *   ['Welcome', 'Welcome'],
   *   '默认欢迎'
   * );
   * ```
   */
  localizeWithFallbackSync(
    resourceNames: string[],
    keys: string[],
    defaultValue: string
  ): string {
    const localization = this.configState.getOne('localization');
    const localizer = createLocalizerWithFallback(localization);
    return localizer(resourceNames, keys, defaultValue);
  }

  // ---------------------------------------------------------------------------
  // 内部辅助方法
  // ---------------------------------------------------------------------------

  /**
   * 获取本地化文本（核心逻辑）
   * 
   * 【功能说明】
   * 解析本地化键，从映射表中查找对应的文本，并进行插值
   * 
   * 【键格式】
   * - 'ResourceName::Key'：指定资源和键
   * - '::Key'：使用默认资源
   * - 'Key'：警告，缺少分隔符
   * 
   * 【处理流程】
   * 1. 解析键格式，提取资源名称和本地化键
   * 2. 从映射表中查找资源
   * 3. 查找对应的文本
   * 4. 进行插值替换
   * 5. 返回结果或默认值
   * 
   * @param state - 应用配置状态
   * @param key - 本地化键或带默认值的对象
   * @param interpolateParams - 插值参数
   * @returns string - 本地化文本
   * @private
   */
  private getLocalization(
    state: ApplicationConfigurationDto,
    key: string | LocalizationWithDefault,
    ...interpolateParams: string[]
  ): string {
    let defaultValue = '';

    // 处理空键
    if (!key) {
      return defaultValue;
    }

    // 处理带默认值的对象
    if (typeof key !== 'string') {
      defaultValue = key.defaultValue || '';
      key = key.key;
    }

    // 解析键格式
    const keys = key.split('::') as string[];
    
    // 开发环境警告
    const warn = (message: string) => {
      // 简单判断是否为开发环境
      if (typeof window !== 'undefined' && window.location?.hostname === 'localhost') {
        console.warn(`[ABP Localization Service] ${message}`);
      }
    };

    // 检查分隔符
    if (keys.length < 2) {
      warn('The localization source separator (::) not found.');
      return defaultValue || (key as string);
    }

    // 检查本地化配置
    if (!state.localization) {
      return defaultValue || keys[1];
    }

    // 提取资源名称和本地化键
    const sourceName = keys[0] || state.localization.defaultResourceName;
    const sourceKey = keys[1];

    // 特殊处理：下划线表示直接返回键
    if (sourceName === '_') {
      return defaultValue || sourceKey;
    }

    // 检查资源名称
    if (!sourceName) {
      warn(
        'Localization source name is not specified and the defaultResourceName was not defined!'
      );
      return defaultValue || sourceKey;
    }

    // 查找资源
    const source = this.localizations.value.get(sourceName);
    if (!source) {
      warn(`Could not find localization source: ${sourceName}`);
      return defaultValue || sourceKey;
    }

    // 查找文本
    let localization = source[sourceKey];
    if (typeof localization === 'undefined') {
      return defaultValue || sourceKey;
    }

    // 过滤空参数
    interpolateParams = interpolateParams.filter(params => params != null);
    
    // 进行插值
    if (localization) {
      localization = interpolate(localization, interpolateParams);
    }

    // 确保返回字符串
    if (typeof localization !== 'string') {
      localization = '';
    }

    return localization || defaultValue || (key as string);
  }
}

// -----------------------------------------------------------------------------
// 辅助函数
// -----------------------------------------------------------------------------

/**
 * 递归合并基础资源
 * 
 * 【功能说明】
 * 处理资源的继承关系，将基础资源的文本合并到当前资源
 * 
 * @param baseResourceName - 基础资源名称
 * @param source - 资源映射表
 * @returns 合并后的资源
 * @private
 */
function recursivelyMergeBaseResources(
  baseResourceName: string,
  source: ResourceDto
): ApplicationLocalizationResourceDto {
  const item = source[baseResourceName];

  if (!item || item.baseResources.length === 0) {
    return item;
  }

  return item.baseResources.reduce((acc, baseResource) => {
    const baseItem = recursivelyMergeBaseResources(baseResource, source);
    const texts = { ...baseItem.texts, ...acc.texts };
    return { ...acc, texts };
  }, item);
}

/**
 * 合并所有资源与其基础资源
 * 
 * 【功能说明】
 * 遍历所有资源，将每个资源与其基础资源合并
 * 
 * @param resource - 资源映射表
 * @returns 合并后的资源映射表
 * @private
 */
function mergeResourcesWithBaseResource(resource: ResourceDto): ResourceDto {
  const entities: Array<[string, ApplicationLocalizationResourceDto]> = Object.keys(resource).map(
    key => {
      const newValue = recursivelyMergeBaseResources(key, resource);
      return [key, newValue];
    }
  );
  
  return entities.reduce((acc, [key, value]) => ({ ...acc, [key]: value }), {});
}

/**
 * 合并遗留资源和新资源
 * 
 * 【功能说明】
 * 将旧格式的遗留资源与新格式的资源合并
 * 
 * @param legacy - 遗留资源（旧格式）
 * @param resource - 新资源（包含基础资源信息）
 * @returns 合并后的遗留格式资源
 * @private
 */
function combineLegacyAndNewResources(
  legacy: LegacyLanguageDto,
  resource: ResourceDto
): LegacyLanguageDto {
  const mergedResource = mergeResourcesWithBaseResource(resource);

  return Object.entries(mergedResource).reduce((acc, [key, value]) => {
    return { ...acc, [key]: value.texts };
  }, legacy);
}

// -----------------------------------------------------------------------------
// 类型定义
// -----------------------------------------------------------------------------

/**
 * 遗留语言格式（旧格式）
 * @private
 */
type LegacyLanguageDto = Record<string, Record<string, string>>;

/**
 * 资源格式（新格式，包含基础资源信息）
 * @private
 */
type ResourceDto = Record<string, ApplicationLocalizationResourceDto>;

// -----------------------------------------------------------------------------
// 单例模式
// -----------------------------------------------------------------------------

/**
 * 单例实例缓存
 * @private
 */
let instance: LocalizationService | null = null;

/**
 * 获取 LocalizationService 单例实例
 * 
 * 【设计说明】
 * 使用函数式单例模式，确保全局只有一个 LocalizationService 实例
 * 所有组件和服务都通过此函数获取同一个实例，共享本地化状态
 * 
 * 【初始化选项】
 * - registerLocaleFn: 区域设置注册函数（可选）
 *   - 用于动态加载区域数据（日期、货币格式等）
 *   - 在 Vue 中通常不需要，除非使用了需要区域数据的库
 * 
 * @param options - 初始化选项（可选）
 * @returns LocalizationService - 单例服务实例
 * 
 * @example
 * ```typescript
 * // 场景1：基础用法（不需要区域设置）
 * import { useLocalizationService } from '@artizan-abp/vue.core';
 * 
 * const localizationService = useLocalizationService();
 * const welcomeText = localizationService.instant('MyResource::WelcomeMessage');
 * 
 * // 场景2：提供区域设置注册函数
 * import { useLocalizationService } from '@artizan-abp/vue.core';
 * 
 * const localizationService = useLocalizationService({
 *   registerLocaleFn: async (locale) => {
 *     // 动态加载区域数据
 *     // 例如：加载 dayjs 的区域文件
 *     await import(`dayjs/locale/${locale}.js`);
 *     dayjs.locale(locale);
 *   }
 * });
 * 
 * // 场景3：在应用初始化时配置
 * // main.ts
 * import { createApp } from 'vue';
 * import { useLocalizationService } from '@artizan-abp/vue.core';
 * 
 * const app = createApp(App);
 * 
 * // 初始化本地化服务
 * useLocalizationService({
 *   registerLocaleFn: async (locale) => {
 *     // 根据项目需求实现
 *   }
 * });
 * 
 * app.mount('#app');
 * 
 * // 场景4：在组合式函数中使用
 * import { useLocalizationService } from '@artizan-abp/vue.core';
 * 
 * export function useI18nHelper() {
 *   const localizationService = useLocalizationService();
 *   
 *   const t = (key: string, params?: any) => {
 *     return localizationService.instant(key, params);
 *   };
 *   
 *   const currentLang = localizationService.currentLang$;
 *   
 *   return {
 *     t,
 *     currentLang
 *   };
 * }
 * 
 * // 场景5：添加 UI 本地化资源
 * import { useLocalizationService } from '@artizan-abp/vue.core';
 * 
 * const localizationService = useLocalizationService();
 * 
 * localizationService.addLocalization([
 *   {
 *     culture: 'zh-Hans',
 *     resources: [
 *       {
 *         resourceName: 'MyModule',
 *         texts: {
 *           Title: '我的模块',
 *           Description: '这是一个示例模块'
 *         }
 *       }
 *     ]
 *   }
 * ]);
 * 
 * // 场景6：监听语言变化
 * import { watch } from 'vue';
 * import { useLocalizationService } from '@artizan-abp/vue.core';
 * 
 * const localizationService = useLocalizationService();
 * 
 * watch(localizationService.languageChange$, (newLang, oldLang) => {
 *   console.log(`语言从 ${oldLang} 切换到 ${newLang}`);
 *   // 执行副作用：重新加载数据、更新 UI 等
 * });
 * 
 * // 场景7：在 Vue 组件中使用
 * <template>
 *   <div>
 *     <h1>{{ title.value }}</h1>
 *     <p>{{ description.value }}</p>
 *     <button @click="switchLanguage('en')">English</button>
 *     <button @click="switchLanguage('zh-Hans')">中文</button>
 *   </div>
 * </template>
 * 
 * <script setup lang="ts">
 * import { useLocalizationService, useSessionStateService } from '@artizan-abp/vue.core';
 * 
 * const localizationService = useLocalizationService();
 * const sessionStateService = useSessionStateService();
 * 
 * const title = localizationService.get('MyResource::Title');
 * const description = localizationService.get('MyResource::Description');
 * 
 * const switchLanguage = (lang: string) => {
 *   sessionStateService.setLanguage(lang);
 * };
 * </script>
 * ```
 */
export function useLocalizationService(options?: { 
  registerLocaleFn?: (locale: string) => Promise<any> 
}): LocalizationService {
  if (!instance) {
    instance = new LocalizationService(options);
  }
  return instance;
}
