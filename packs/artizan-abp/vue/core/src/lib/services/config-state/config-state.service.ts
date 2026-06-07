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
 * 【使用场景】
 * - 应用初始化时加载全局配置
 * - 动态切换语言时刷新本地化资源
 * - 根据功能开关控制 UI 显示
 * - 读取系统设置项（如主题、时区等）
 * 
 * 【技术实现】
 * - 基于 InternalStore 实现响应式状态管理
 * - 使用 Vue computed 替代 RxJS Observable
 * - 单例模式确保全局唯一实例
 * - 支持类型安全的泛型访问
 * 
 * @example
 * ```typescript
 * // 1. 获取服务实例
 * import { useConfigStateService } from '@artizan-abp/vue.core';
 * const configState = useConfigStateService();
 * 
 * // 2. 初始化加载配置
 * await configState.refreshAppState();
 * 
 * // 3. 在组件中使用
 * const appName = configState.getOne$('application').value.applicationName;
 * const isFeatureEnabled = configState.getFeatureIsEnabled('MyFeature');
 * ```
 */
export class ConfigStateService {
  // 依赖服务（全部单例）
  private readonly configService = useAbpApplicationConfigurationService();
  private readonly localizationService = useAbpApplicationLocalizationService();
  private readonly environmentService = useEnvironmentService();

  // 响应式状态存储（内部使用 DeepReadonly 保证数据安全）
  private readonly store = new InternalStore({} as ApplicationConfigurationDto);

  /**
   * 认证流程中传递的语言参数
   * 
   * 【使用场景】
   * OAuth2/OIDC 认证回调时，从 URL 参数中提取用户选择的语言，
   * 用于首次加载时设置正确的文化（Culture）
   * 
   * @example
   * ```typescript
   * // 在认证回调处理中
   * configState.uiCultureFromAuthCodeFlow = 'zh-Hans';
   * await configState.refreshAppState(); // 会使用此语言加载配置
   * ```
   */
  public uiCultureFromAuthCodeFlow: string | undefined;

  // 是否加载中（响应式）
  private readonly loadingRef: Ref<boolean> = ref(false);

  constructor() {
    // 注意：不在构造函数中注册 watch，避免 Vue 上下文问题
    // 如需监听环境变化，应在外部调用 startWatchingEnvironment()
  }

  // ---------------------------------------------------------------------------
  // 环境变化监听（可选，需手动启动）
  // ---------------------------------------------------------------------------
  
  /**
   * 启动环境变化监听
   * 
   * 【功能说明】
   * 当 EnvironmentService 的环境配置发生变化时，自动刷新应用状态
   * 
   * 【使用场景】
   * - 开发环境下热重载配置
   * - 动态切换后端 API 地址后重新加载配置
   * - 测试环境中模拟不同环境配置
   * 
   * 【注意事项】
   * - 必须在 Vue 组件的 setup() 或 <script setup> 中调用
   * - 因为 watch API 需要 Vue 的响应式上下文
   * - 生产环境通常不需要调用此方法
   * 
   * @example
   * ```typescript
   * // 在 App.vue 的 setup 中
   * import { onMounted } from 'vue';
   * import { useConfigStateService } from '@artizan-abp/vue.core';
   * 
   * const configState = useConfigStateService();
   * 
   * onMounted(() => {
   *   // 启动环境监听（开发环境推荐）
   *   configState.startWatchingEnvironment();
   * });
   * ```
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

  // ---------------------------------------------------------------------------
  // 状态设置
  // ---------------------------------------------------------------------------
  
  /**
   * 全量设置应用配置状态
   * 
   * 【功能说明】
   * 直接覆盖当前所有配置状态，通常由内部方法调用
   * 
   * 【使用场景】
   * - 手动注入配置（测试场景）
   * - 从缓存恢复配置
   * - SSR 服务端渲染时注入初始配置
   * 
   * @param config - 完整的应用配置对象
   * 
   * @example
   * ```typescript
   * // 从 localStorage 恢复配置
   * const cachedConfig = localStorage.getItem('app-config');
   * if (cachedConfig) {
   *   configState.setState(JSON.parse(cachedConfig));
   * }
   * 
   * // SSR 场景：服务端注入配置
   * if (typeof window === 'undefined') {
   *   configState.setState(serverInitialConfig);
   * }
   * ```
   */
  setState(config: ApplicationConfigurationDto): void {
    this.store.set(config);
  }

  // ---------------------------------------------------------------------------
  // 刷新应用状态（核心方法）
  // ---------------------------------------------------------------------------
  
  /**
   * 刷新全部应用配置（含本地化资源）
   * 
   * 【功能说明】
   * 从后端 API 获取最新的应用配置和本地化资源，并更新内部状态
   * 这是应用初始化的核心方法，通常在应用启动时调用
   * 
   * 【执行流程】
   * 1. 设置 loading 状态为 true
   * 2. 调用后端 API 获取应用配置（包含基础信息、权限、功能开关等）
   * 3. 根据当前文化（Culture）获取本地化资源
   * 4. 合并配置并更新内部状态
   * 5. 清除 auth flow 中的临时语言标记
   * 6. 设置 loading 状态为 false
   * 
   * 【返回值】
   * 返回合并后的完整配置对象，可用于同步操作
   * 
   * 【错误处理】
   * - 如果获取失败，会抛出异常并记录错误日志
   * - loading 状态会在 finally 块中重置，确保不会卡住
   * 
   * @returns Promise<ApplicationConfigurationDto> - 完整的应用配置
   * 
   * @example
   * ```typescript
   * // 场景1：应用初始化
   * import { createApp } from 'vue';
   * import { useConfigStateService } from '@artizan-abp/vue.core';
   * 
   * const app = createApp(App);
   * const configState = useConfigStateService();
   * 
   * // 在挂载前加载配置
   * await configState.refreshAppState();
   * app.mount('#app');
   * 
   * // 场景2：带错误处理的初始化
   * try {
   *   const config = await configState.refreshAppState();
   *   console.log('应用名称:', config.localization.defaultResourceName);
   *   console.log('当前语言:', config.localization.currentCulture.cultureName);
   * } catch (error) {
   *   console.error('配置加载失败:', error);
   *   // 降级处理：使用默认配置或显示错误页面
   * }
   * 
   * // 场景3：配合 loading 状态显示加载动画
   * const isLoading = configState.getLoading$();
   * // 在模板中: <div v-if="isLoading.value">加载中...</div>
   * ```
   */
  async refreshAppState(): Promise<ApplicationConfigurationDto> {
    this.loadingRef.value = true;

    try {
      // 1. 获取应用配置
      const appState = await this.configService.get({
        includeLocalizationResources: true,
      });

      // 2. 获取并合并本地化
      const combined = await this.getLocalizationAndCombineWithAppState(appState);

      // 3. 更新状态
      this.setState(combined);
      return combined;
    } catch (err) {
      console.error('[ABP Config-State Service] Failed to refresh app state', err);
      throw err;
    } finally {
      this.loadingRef.value = false;
    }
  }

  // ---------------------------------------------------------------------------
  // 合并本地化
  // ---------------------------------------------------------------------------
  
  /**
   * 获取本地化资源并合并到应用配置
   * 
   * 【功能说明】
   * 根据指定的文化（Culture）从后端获取本地化资源，并与应用配置合并
   * 这是一个私有方法，由 refreshAppState 内部调用
   * 
   * 【合并策略】
   * - 优先使用 uiCultureFromAuthCodeFlow（认证流程传入的语言）
   * - 其次使用 appState 中的当前文化
   * - 本地化资源会覆盖原有配置中的 localization 部分
   * - defaultResourceName 会从环境配置中继承（如果未设置）
   * 
   * 【副作用】
   * - 会清除 uiCultureFromAuthCodeFlow 标记（使用后清空）
   * 
   * @param appState - 基础应用配置（不含完整本地化资源）
   * @returns Promise<ApplicationConfigurationDto> - 合并后的完整配置
   * 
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

  // ---------------------------------------------------------------------------
  // 刷新本地化语言
  // ---------------------------------------------------------------------------
  
  /**
   * 刷新指定语言的本地化资源
   * 
   * 【功能说明】
   * 动态切换语言时，仅更新本地化资源，不重新获取全部应用配置
   * 比 refreshAppState 更轻量，适合频繁的语言切换场景
   * 
   * 【使用场景】
   * - 用户在界面上切换语言
   * - 根据浏览器语言偏好自动调整
   * - URL 路径中包含语言参数时的动态切换
   * 
   * 【性能优势】
   * - 只请求本地化资源 API，不请求完整配置
   * - 减少网络传输量，提升切换速度
   * - 保持其他配置不变（权限、功能开关等）
   * 
   * @param lang - 目标语言的文化名称（如 'zh-Hans', 'en', 'tr'）
   * 
   * @example
   * ```typescript
   * // 场景1：用户点击语言切换按钮
   * <template>
   *   <button @click="switchLanguage('zh-Hans')">中文</button>
   *   <button @click="switchLanguage('en')">English</button>
   * </template>
   * 
   * <script setup lang="ts">
   * import { useConfigStateService } from '@artizan-abp/vue.core';
   * 
   * const configState = useConfigStateService();
   * 
   * const switchLanguage = async (lang: string) => {
   *   await configState.refreshLocalization(lang);
   *   // 语言切换完成，UI 会自动更新（如果使用响应式绑定）
   * };
   * </script>
   * 
   * // 场景2：配合 i18n 框架使用
   * import { useI18n } from 'vue-i18n';
   * 
   * const { locale } = useI18n();
   * 
   * const changeLocale = async (newLocale: string) => {
   *   await configState.refreshLocalization(newLocale);
   *   locale.value = newLocale; // 同步更新 i18n 的语言设置
   * };
   * 
   * // 场景3：从 URL 参数读取语言
   * import { useRoute } from 'vue-router';
   * 
   * const route = useRoute();
   * const lang = route.query.lang as string;
   * if (lang) {
   *   await configState.refreshLocalization(lang);
   * }
   * ```
   */
  async refreshLocalization(lang: string): Promise<void> {
    this.loadingRef.value = true;

    try {
      const localization = await this.localizationService.get({
        cultureName: lang,
        onlyDynamics: false,
      });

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
    } finally {
      this.loadingRef.value = false;
    }
  }

  // ---------------------------------------------------------------------------
  // 状态读取（响应式）
  // ---------------------------------------------------------------------------
  
  /**
   * 获取单个配置项（响应式）
   * 
   * 【功能说明】
   * 返回一个 ComputedRef，当配置状态变化时自动更新
   * 适用于需要在模板中响应式显示的配置项
   * 
   * 【类型安全】
   * 使用泛型确保返回值的类型与配置的键匹配
   * 
   * @param key - 配置对象的顶层键名（如 'auth', 'currentUser', 'localization'）
   * @returns ComputedRef<ApplicationConfigurationDto[K]> - 响应式的配置值
   * 
   * @example
   * ```typescript
   * // 场景1：在组件中响应式读取
   * <template>
   *   <div>当前用户: {{ currentUser.value.name }}</div>
   *   <div>已登录: {{ currentUser.value.isAuthenticated }}</div>
   * </template>
   * 
   * <script setup lang="ts">
   * import { useConfigStateService } from '@artizan-abp/vue.core';
   * 
   * const configState = useConfigStateService();
   * const currentUser = configState.getOne$('currentUser');
   * // 当用户登录/登出时，currentUser 会自动更新
   * </script>
   * 
   * // 场景2：在 computed 中使用
   * import { computed } from 'vue';
   * 
   * const userName = computed(() => {
   *   return configState.getOne$('currentUser').value?.name || '访客';
   * });
   * 
   * // 场景3：条件渲染
   * const authConfig = configState.getOne$('auth');
   * // 在模板中: <div v-if="authConfig.value.grantedPolicies['Pages.Users']">显示用户管理</div>
   * ```
   */
  getOne$<K extends keyof ApplicationConfigurationDto>(
    key: K
  ): ComputedRef<ApplicationConfigurationDto[K]> {
    return computed(() => this.store.state[key] as ApplicationConfigurationDto[K]);
  }

  /**
   * 获取单个配置项（瞬时值）
   * 
   * 【功能说明】
   * 返回当前的配置值（非响应式），适用于一次性读取或在非响应式上下文中使用
   * 
   * 【使用场景】
   * - 在事件处理器中读取当前值
   * - 在服务方法中同步读取配置
   * - 不需要响应式更新的场景（性能更好）
   * 
   * @param key - 配置对象的顶层键名
   * @returns ApplicationConfigurationDto[K] - 当前配置值
   * 
   * @example
   * ```typescript
   * // 场景1：在事件处理器中使用
   * const handleClick = () => {
   *   const currentUser = configState.getOne('currentUser');
   *   console.log('当前用户ID:', currentUser.id);
   * };
   * 
   * // 场景2：在服务方法中读取
   * function checkPermission(permissionName: string): boolean {
   *   const auth = configState.getOne('auth');
   *   return auth.grantedPolicies[permissionName] === true;
   * }
   * 
   * // 场景3：初始化时读取
   * const appConfig = configState.getOne('localization');
   * console.log('默认资源:', appConfig.defaultResourceName);
   * ```
   */
  getOne<K extends keyof ApplicationConfigurationDto>(
    key: K
  ): ApplicationConfigurationDto[K] {
    return this.store.stateValue[key] as ApplicationConfigurationDto[K];
  }

  /**
   * 获取全部配置（响应式）
   * 
   * 【功能说明】
   * 返回整个应用配置的 ComputedRef，任何配置项的变化都会触发更新
   * 
   * 【注意事项】
   * - 返回的是完整配置对象，数据量较大
   * - 仅在确实需要监听全部配置时使用
   * - 大多数场景建议使用 getOne$ 获取特定配置项
   * 
   * @returns ComputedRef<ApplicationConfigurationDto> - 响应式的完整配置
   * 
   * @example
   * ```typescript
   * // 场景1：调试时查看完整配置
   * const allConfig = configState.getAll$();
   * watch(allConfig, (newConfig) => {
   *   console.log('配置已更新:', newConfig);
   * }, { deep: true });
   * 
   * // 场景2：导出配置用于诊断
   * const exportConfig = () => {
   *   const config = configState.getAll$().value;
   *   const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
   *   // 下载文件...
   * };
   * ```
   */
  getAll$(): ComputedRef<ApplicationConfigurationDto> {
    return computed(() => this.store.state as ApplicationConfigurationDto);
  }

  /**
   * 获取全部配置（瞬时值）
   * 
   * 【功能说明】
   * 返回当前的完整配置对象（非响应式）
   * 
   * 【使用场景】
   * - 序列化配置到 localStorage
   * - 发送配置到后端进行分析
   * - 一次性读取多个配置项
   * 
   * @returns ApplicationConfigurationDto - 当前完整配置
   * 
   * @example
   * ```typescript
   * // 场景1：保存到本地存储
   * const saveConfig = () => {
   *   const config = configState.getAll();
   *   localStorage.setItem('app-config-backup', JSON.stringify(config));
   * };
   * 
   * // 场景2：批量读取多个配置
   * const config = configState.getAll();
   * const userName = config.currentUser.name;
   * const tenantName = config.currentTenant.name;
   * const features = config.features.values;
   * ```
   */
  getAll(): ApplicationConfigurationDto {
    return this.store.stateValue as ApplicationConfigurationDto;
  }

  // ---------------------------------------------------------------------------
  // 深层读取（支持 a.b.c）
  // ---------------------------------------------------------------------------
  
  /**
   * 深层读取配置（响应式）
   * 
   * 【功能说明】
   * 支持通过点分字符串或数组路径访问嵌套配置项
   * 返回 ComputedRef，配置变化时自动更新
   * 
   * 【路径格式】
   * - 字符串格式：'localization.currentCulture.cultureName'
   * - 数组格式：['localization', 'currentCulture', 'cultureName']
   * 
   * 【使用场景】
   * - 访问深层嵌套的配置项
   * - 路径动态生成的场景
   * - 避免多次调用 getOne$ 的繁琐
   * 
   * @param keys - 配置路径（点分字符串或字符串数组）
   * @returns ComputedRef<any> - 响应式的深层配置值（可能为 undefined）
   * 
   * @example
   * ```typescript
   * // 场景1：字符串路径
   * const cultureName = configState.getDeep$('localization.currentCulture.cultureName');
   * // 在模板中: <span>{{ cultureName.value }}</span>
   * 
   * // 场景2：数组路径
   * const dateTimeFormat = configState.getDeep$(['localization', 'currentCulture', 'dateTimeFormat']);
   * 
   * // 场景3：动态路径
   * const getConfigValue = (path: string) => {
   *   return configState.getDeep$(path).value;
   * };
   * 
   * const value = getConfigValue('currentUser.roles[0]');
   * 
   * // 场景4：安全访问（路径不存在时返回 undefined）
   * const maybeValue = configState.getDeep$('non.existent.path');
   * console.log(maybeValue.value); // undefined
   * ```
   */
  getDeep$(keys: string | string[]): ComputedRef<any> {
    return computed(() => this.getDeep(keys));
  }

  /**
   * 深层读取配置（瞬时值）
   * 
   * 【功能说明】
   * 同步读取深层嵌套的配置项，非响应式
   * 
   * @param keys - 配置路径（点分字符串或字符串数组）
   * @returns any - 深层配置值（可能为 undefined）
   * 
   * @example
   * ```typescript
   * // 场景1：快速读取深层配置
   * const cultureName = configState.getDeep('localization.currentCulture.cultureName');
   * console.log('当前文化:', cultureName); // 'zh-Hans'
   * 
   * // 场景2：在条件判断中使用
   * const isRTL = configState.getDeep('localization.currentCulture.isRightToLeft');
   * if (isRTL) {
   *   document.body.dir = 'rtl';
   * }
   * 
   * // 场景3：数组路径
   * const format = configState.getDeep(['timing', 'timeZoneInfo', 'ianaTimeZoneName']);
   * ```
   */
  getDeep(keys: string | string[]): any {
    const keyArr = this.splitKeys(keys);
    return keyArr.reduce((acc, key) => acc?.[key], this.store.state as any);
  }

  /**
   * 分割路径字符串为数组
   * 
   * @param keys - 路径字符串或数组
   * @returns string[] - 路径数组
   * @private
   */
  private splitKeys(keys: string | string[]): string[] {
    if (typeof keys === 'string') {
      return keys.split('.');
    }
    if (!Array.isArray(keys)) {
      throw new Error('[ABP Config-State Service] config keys must be string or string[]');
    }
    return keys;
  }

  // ---------------------------------------------------------------------------
  // 加载状态（响应式）
  // ---------------------------------------------------------------------------
  
  /**
   * 获取加载状态（响应式）
   * 
   * 【功能说明】
   * 返回 loading 状态的 ComputedRef，用于显示加载动画或禁用交互
   * 
   * @returns ComputedRef<boolean> - 响应式的加载状态
   * 
   * @example
   * ```typescript
   * // 在组件模板中使用
   * <template>
   *   <div v-if="isLoading.value" class="loading-overlay">
   *     <spinner />
   *   </div>
   *   <button :disabled="isLoading.value">提交</button>
   * </template>
   * 
   * <script setup lang="ts">
   * import { useConfigStateService } from '@artizan-abp/vue.core';
   * 
   * const configState = useConfigStateService();
   * const isLoading = configState.getLoading$();
   * </script>
   * ```
   */
  getLoading$(): ComputedRef<boolean> {
    return computed(() => this.loadingRef.value);
  }

  /**
   * 获取加载状态（瞬时值）
   * 
   * 【功能说明】
   * 同步读取当前的加载状态
   * 
   * @returns boolean - 当前是否正在加载
   * 
   * @example
   * ```typescript
   * // 在事件处理器中检查
   * const handleSubmit = () => {
   *   if (configState.getLoading()) {
   *     alert('正在加载中，请稍候...');
   *     return;
   *   }
   *   // 执行提交逻辑...
   * };
   * ```
   */
  getLoading(): boolean {
    return this.loadingRef.value;
  }

  // ---------------------------------------------------------------------------
  // 功能（Feature）相关
  // ---------------------------------------------------------------------------
  
  /**
   * 获取单个功能特性的值
   * 
   * 【功能说明】
   * 读取指定功能特性（Feature）的字符串值
   * ABP 的功能特性通常用于控制模块级别的启用/禁用
   * 
   * 【常见用途】
   * - 控制某个模块是否可用
   * - 读取功能的配置参数
   * - 根据功能状态显示不同的 UI
   * 
   * @param key - 功能特性的名称（如 'MyModule.IsEnabled'）
   * @returns string | undefined - 功能特性的值（通常为 'true'/'false' 或其他字符串）
   * 
   * @example
   * ```typescript
   * // 场景1：检查功能是否启用
   * const isEnabled = configState.getFeature('ChatModule.IsEnabled');
   * if (isEnabled === 'true') {
   *   showChatButton();
   * }
   * 
   * // 场景2：读取功能配置
   * const maxFileSize = configState.getFeature('FileUpload.MaxSize');
   * console.log('最大文件大小:', maxFileSize); // '10485760' (10MB)
   * ```
   */
  getFeature(key: string): string | undefined {
    return this.store.state.features?.values?.[key];
  }

  /**
   * 获取单个功能特性的值（响应式）
   * 
   * @param key - 功能特性的名称
   * @returns ComputedRef<string | undefined> - 响应式的功能值
   * 
   * @example
   * ```typescript
   * const featureValue = configState.getFeature$('MyModule.IsEnabled');
   * // 在模板中: <div v-if="featureValue.value === 'true'">功能可用</div>
   * ```
   */
  getFeature$(key: string): ComputedRef<string | undefined> {
    return computed(() => this.getFeature(key));
  }

  /**
   * 批量获取多个功能特性的值
   * 
   * 【功能说明】
   * 一次性读取多个功能特性，减少重复调用
   * 
   * @param keys - 功能特性名称数组
   * @returns Record<string, string | undefined> - 键值对映射
   * 
   * @example
   * ```typescript
   * const features = configState.getFeatures([
   *   'ChatModule.IsEnabled',
   *   'FileUpload.MaxSize',
   *   'Notification.Enabled'
   * ]);
   * 
   * console.log(features['ChatModule.IsEnabled']); // 'true'
   * console.log(features['FileUpload.MaxSize']); // '10485760'
   * ```
   */
  getFeatures(keys: string[]): Record<string, string | undefined> {
    const values = (this.store.state.features?.values || {}) as Record<string, string | undefined>;
    return keys.reduce((acc, k) => ({ ...acc, [k]: values[k] }), {} as Record<string, string | undefined>);
  }

  /**
   * 批量获取多个功能特性的值（响应式）
   * 
   * @param keys - 功能特性名称数组
   * @returns ComputedRef<Record<string, string | undefined>> - 响应式的键值对映射
   */
  getFeatures$(keys: string[]): ComputedRef<Record<string, string | undefined>> {
    return computed(() => this.getFeatures(keys));
  }

  /**
   * 检查功能特性是否启用
   * 
   * 【功能说明】
   * 判断功能特性的值是否为 'true'（字符串比较）
   * 这是最常用的功能检查方法
   * 
   * @param key - 功能特性的名称
   * @returns boolean - 是否启用
   * 
   * @example
   * ```typescript
   * // 场景1：条件渲染
   * if (configState.getFeatureIsEnabled('ChatModule.IsEnabled')) {
   *   renderChatComponent();
   * }
   * 
   * // 场景2：权限控制
   * const canUseExport = configState.getFeatureIsEnabled('ExportModule.IsEnabled');
   * if (!canUseExport) {
   *   hideExportButton();
   * }
   * 
   * // 场景3：在计算属性中使用
   * import { computed } from 'vue';
   * 
   * const isChatAvailable = computed(() => {
   *   return configState.getFeatureIsEnabled('ChatModule.IsEnabled');
   * });
   * ```
   */
  getFeatureIsEnabled(key: string): boolean {
    return this.store.state.features?.values?.[key] === 'true';
  }

  /**
   * 检查功能特性是否启用（响应式）
   * 
   * @param key - 功能特性的名称
   * @returns ComputedRef<boolean> - 响应式的启用状态
   * 
   * @example
   * ```typescript
   * // 在模板中使用
   * <template>
   *   <chat-widget v-if="isChatEnabled.value" />
   * </template>
   * 
   * <script setup lang="ts">
   * const isChatEnabled = configState.getFeatureIsEnabled$('ChatModule.IsEnabled');
   * </script>
   * ```
   */
  getFeatureIsEnabled$(key: string): ComputedRef<boolean> {
    return computed(() => this.getFeatureIsEnabled(key));
  }

  // ---------------------------------------------------------------------------
  // 设置（Setting）相关
  // ---------------------------------------------------------------------------
  
  /**
   * 获取单个设置项的值
   * 
   * 【功能说明】
   * 读取系统设置（Setting）的字符串值
   * 设置通常用于用户偏好、系统配置等可自定义的选项
   * 
   * 【与 Feature 的区别】
   * - Feature：模块级别的功能开关，通常由管理员配置
   * - Setting：用户级别或系统级别的配置项，可以更细粒度
   * 
   * 【常见用途】
   * - 用户界面偏好（主题、语言、布局）
   * - 业务规则配置（分页大小、超时时间）
   * - 系统行为控制（邮件通知、日志级别）
   * 
   * @param key - 设置项的名称（如 'Abp.UI.Theme.Color'）
   * @returns string | undefined - 设置项的值
   * 
   * @example
   * ```typescript
   * // 场景1：读取用户主题偏好
   * const theme = configState.getSetting('Abp.UI.Theme.Color');
   * console.log('当前主题:', theme); // 'dark' | 'light'
   * 
   * // 场景2：读取分页大小
   * const pageSize = configState.getSetting('App.Paging.DefaultPageSize');
   * const itemsPerPage = parseInt(pageSize || '10');
   * ```
   */
  getSetting(key: string): string | undefined {
    return this.store.state.setting?.values?.[key];
  }

  /**
   * 获取单个设置项的值（响应式）
   * 
   * @param key - 设置项的名称
   * @returns ComputedRef<string | undefined> - 响应式的设置值
   * 
   * @example
   * ```typescript
   * const theme = configState.getSetting$('Abp.UI.Theme.Color');
   * // 在模板中: <body :class="theme.value">...</body>
   * ```
   */
  getSetting$(key: string): ComputedRef<string | undefined> {
    return computed(() => this.getSetting(key));
  }

  /**
   * 获取匹配关键字的所有设置项
   * 
   * 【功能说明】
   * 根据关键字过滤设置项，返回所有匹配的设置
   * 适用于批量读取某一类别的设置
   * 
   * @param keyword - 过滤关键字（可选），如果不传则返回所有设置
   * @returns Record<string, string> - 匹配的设置项键值对
   * 
   * @example
   * ```typescript
   * // 场景1：获取所有主题相关设置
   * const themeSettings = configState.getSettings('Abp.UI.Theme');
   * // 返回: { 'Abp.UI.Theme.Color': 'dark', 'Abp.UI.Theme.Size': 'medium' }
   * 
   * // 场景2：获取所有分页相关设置
   * const pagingSettings = configState.getSettings('Paging');
   * 
   * // 场景3：获取所有设置
   * const allSettings = configState.getSettings();
   * console.log('总设置数:', Object.keys(allSettings).length);
   * ```
   */
  getSettings(keyword?: string): Record<string, string> {
    const settings = (this.store.state.setting?.values || {}) as Record<string, string>;
    
    if (!keyword) {
      return { ...settings };
    }

    return Object.entries(settings).reduce((acc, [k, v]) => {
      if (k.indexOf(keyword) > -1) {
        acc[k] = v;
      }
      return acc;
    }, {} as Record<string, string>);
  }

  /**
   * 获取匹配关键字的所有设置项（响应式）
   * 
   * @param keyword - 过滤关键字（可选）
   * @returns ComputedRef<Record<string, string>> - 响应式的设置项集合
   */
  getSettings$(keyword?: string): ComputedRef<Record<string, string>> {
    return computed(() => this.getSettings(keyword));
  }

  // ---------------------------------------------------------------------------
  // 全局功能（GlobalFeature）相关
  // ---------------------------------------------------------------------------
  
  /**
   * 获取全局功能配置
   * 
   * 【功能说明】
   * 返回全局功能配置的完整对象
   * 全局功能通常是跨模块的、影响整个应用的核心功能
   * 
   * 【与 Feature 的区别】
   * - GlobalFeature：应用级别的全局开关，影响范围更广
   * - Feature：模块级别的特性开关
   * 
   * @returns ApplicationGlobalFeatureConfigurationDto - 全局功能配置对象
   * 
   * @example
   * ```typescript
   * const globalFeatures = configState.getGlobalFeatures();
   * console.log('已启用的全局功能:', globalFeatures.enabledFeatures);
   * // ['MultiTenancy', 'IdentityServer', 'AuditLogging']
   * ```
   */
  getGlobalFeatures(): ApplicationGlobalFeatureConfigurationDto {
    return (this.store.state.globalFeatures || {}) as ApplicationGlobalFeatureConfigurationDto;
  }

  /**
   * 获取全局功能配置（响应式）
   * 
   * @returns ComputedRef<ApplicationGlobalFeatureConfigurationDto> - 响应式的全局功能配置
   */
  getGlobalFeatures$(): ComputedRef<ApplicationGlobalFeatureConfigurationDto> {
    return computed(() => this.getGlobalFeatures());
  }

  /**
   * 检查全局功能是否启用
   * 
   * 【功能说明】
   * 判断指定的全局功能是否在启用列表中
   * 
   * @param key - 全局功能的名称
   * @returns boolean - 是否启用
   * 
   * @example
   * ```typescript
   * // 场景1：检查多租户功能
   * if (configState.getGlobalFeatureIsEnabled('MultiTenancy')) {
   *   showTenantSelector();
   * }
   * 
   * // 场景2：检查审计日志功能
   * const isAuditEnabled = configState.getGlobalFeatureIsEnabled('AuditLogging');
   * if (isAuditEnabled) {
   *   enableAuditTracking();
   * }
   * 
   * // 场景3：响应式使用
   * const isMultiTenant = configState.getGlobalFeatureIsEnabled$('MultiTenancy');
   * // 在模板中: <tenant-switcher v-if="isMultiTenant.value" />
   * ```
   */
  getGlobalFeatureIsEnabled(key: string): boolean {
    const enabled = this.store.state.globalFeatures?.enabledFeatures || [];
    return enabled.includes(key);
  }

  /**
   * 检查全局功能是否启用（响应式）
   * 
   * @param key - 全局功能的名称
   * @returns ComputedRef<boolean> - 响应式的启用状态
   */
  getGlobalFeatureIsEnabled$(key: string): ComputedRef<boolean> {
    return computed(() => this.getGlobalFeatureIsEnabled(key));
  }
}

// -----------------------------------------------------------------------------
// 单例模式
// -----------------------------------------------------------------------------

/**
 * 单例实例缓存
 * @private
 */
let instance: ConfigStateService | null = null;

/**
 * 获取 ConfigStateService 单例实例
 * 
 * 【设计说明】
 * 使用函数式单例模式，确保全局只有一个 ConfigStateService 实例
 * 所有组件和服务都通过此函数获取同一个实例，共享配置状态
 * 
 * 【使用方式】
 * 在任何需要访问配置的地方调用此函数
 * 
 * @returns ConfigStateService - 单例服务实例
 * 
 * @example
 * ```typescript
 * // 场景1：在 Vue 组件中使用
 * <script setup lang="ts">
 * import { useConfigStateService } from '@artizan-abp/vue.core';
 * 
 * const configState = useConfigStateService();
 * const appName = configState.getOne$('application').value.applicationName;
 * </script>
 * 
 * // 场景2：在其他服务中使用
 * import { useConfigStateService } from '@artizan-abp/vue.core';
 * 
 * export function useAuthService() {
 *   const configState = useConfigStateService();
 *   
 *   function checkPermission(permission: string): boolean {
 *     return configState.getOne('auth').grantedPolicies[permission] === true;
 *   }
 *   
 *   return { checkPermission };
 * }
 * 
 * // 场景3：在应用初始化时使用
 * import { createApp } from 'vue';
 * import { useConfigStateService } from '@artizan-abp/vue.core';
 * 
 * const app = createApp(App);
 * const configState = useConfigStateService();
 * 
 * // 加载配置后再挂载应用
 * await configState.refreshAppState();
 * app.mount('#app');
 * ```
 */
export function useConfigStateService(): ConfigStateService {
  if (!instance) {
    instance = new ConfigStateService();
  }
  return instance;
}
