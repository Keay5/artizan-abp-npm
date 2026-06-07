import { computed, ComputedRef, ref, Ref, watch } from 'vue';
import isEqual from 'lodash-es/isEqual';
import { useConfigStateService } from '../config-state/config-state.service';
import { useLocalStorage } from '../local-storage/local-storage.service';
import { useCookieStorage } from '../cookie-storage/cookie-storage.service';
import type { Session } from '../../models/session';
import type { CurrentTenantDto } from '../../proxy/volo/abp/asp-net-core/mvc/multi-tenancy/models';
import { SSR_FLAG_KEY, useTransferState } from './utils';

/**
 * 会话存储键常量
 * 
 * 【设计说明】
 * 统一管理会话状态的存储键名，避免魔法字符串
 */
const SESSION_STORAGE_KEY = 'abpSession' as const;

/**
 * ABP 会话状态服务 (Vue 版)
 * 
 * 【设计背景】
 * - 对应 Angular 版本的 SessionStateService
 * - 管理客户端会话状态，包括语言和租户信息
 * - 支持 SSR（服务端渲染）环境下的 Cookie 存储降级
 * 
 * 【核心职责】
 * 1. 持久化会话状态到 localStorage 或 Cookie（SSR 环境）
 * 2. 管理当前语言设置并同步到 HTML lang 属性
 * 3. 管理当前租户信息
 * 4. 提供响应式状态访问接口
 * 5. 从 ConfigStateService 初始化默认语言
 * 
 * 【存储策略】
 * - 浏览器环境：使用 localStorage 存储会话状态
 * - SSR 环境：使用 Cookie 存储会话状态（便于服务端读取）
 * - 自动检测环境并选择合适的存储方式
 * 
 * 【使用场景】
 * - 多语言应用的语言切换和持久化
 * - 多租户应用的租户切换
 * - SSR 应用的状态 hydration
 * - 需要在服务端访问的客户端状态
 * 
 * 【技术实现】
 * - 基于 InternalStore 实现响应式状态管理
 * - 使用 Vue watch 监听状态变化并自动持久化
 * - 支持 SSR 环境的 Cookie 存储降级
 * - 单例模式确保全局唯一实例
 * 
 * @example
 * ```typescript
 * // 1. 获取服务实例
 * import { useSessionStateService } from '@artizan-abp/vue.core';
 * const sessionStateService = useSessionStateService();
 * 
 * // 2. 在组件中使用
 * const currentLanguage = sessionStateService.getLanguage$();
 * const currentTenant = sessionStateService.getTenant$();
 * 
 * // 3. 切换语言
 * sessionStateService.setLanguage('zh-Hans');
 * 
 * // 4. 切换租户
 * sessionStateService.setTenant({ id: 'xxx', name: '租户A' });
 * ```
 */
export class SessionStateService {
  /**
   * 配置状态服务（单例）
   * @private
   */
  private readonly configState = useConfigStateService();

  /**
   * LocalStorage 服务（单例）
   * @private
   */
  private readonly localStorageService = useLocalStorage();

  /**
   * Cookie Storage 服务（单例）
   * @private
   */
  private readonly cookieStorageService = useCookieStorage();

  /**
   * TransferState 服务
   * @private
   */
  private readonly transferState = useTransferState();

  /**
   * 检测是否在浏览器环境中运行
   * @private
   */
  private get isBrowser(): boolean {
    return typeof window !== 'undefined';
  }

  /**
   * 检测是否从 SSR 环境启动
   * 
   * 【判断逻辑】
   * 1. 如果在 SSR 环境下（window 未定义），返回 true
   * 2. 如果在浏览器环境，检查 Cookie 中是否有 'ssr-init' 标记
   * 3. 读取后删除该标记（只需检测一次）
   * 
   * @private
   */
  private get appStartedWithSSR(): boolean {
    // SSR 环境下直接返回 true
    if (!this.isBrowser) {
      return true;
    }

    // 浏览器环境下检查 Cookie 标记
    const ssrEnabled = this.cookieStorageService.getItem('ssr-init');
    
    // 读取后删除标记（只需检测一次）
    if (ssrEnabled === 'true') {
      this.cookieStorageService.removeItem('ssr-init');
    }

    // 检查是否有 TransferState 标记（SSR 环境），
    // 避免缺少状态传输 hydration，会导致 SSR 渲染时状态不一致。
    const hasTransferState = this.transferState.get(SSR_FLAG_KEY, false);

    return hasTransferState || ssrEnabled === 'true';;
  }

  /**
   * 获取当前文档对象（仅在浏览器环境可用）
   * @private
   */
  private get document(): Document | undefined {
    return this.isBrowser ? window.document : undefined;
  }

  /**
   * 响应式状态存储
   * @private
   */
  private readonly store: Ref<Session.State> = ref({
    language: '',
    tenant: null,
  });

  constructor() {
    this.init();
    this.setInitialLanguage();
  }

  /**
   * 获取存储服务实例
   * @private
   */
  private getStorageService() {
    return this.appStartedWithSSR 
        ? this.cookieStorageService 
        : this.localStorageService;
  }

  // ---------------------------------------------------------------------------
  // 初始化
  // ---------------------------------------------------------------------------

  /**
   * 初始化会话状态
   * 
   * 【执行流程】
   * 1. 根据环境选择存储方式（SSR 用 Cookie，否则用 localStorage）
   * 2. 从存储中恢复会话状态
   * 3. 监听状态变化并自动持久化
   * 
   * @private
   */
  private init(): void {
    // 根据环境选择存储方式
    const storageService = this.getStorageService()

    // 从存储中恢复会话状态
    const session = storageService.getItem(SESSION_STORAGE_KEY);
    if (session) {
      try {
        this.store.value = JSON.parse(session);
      } catch (error) {
        console.error('[ABP Session-State Service] Failed to parse session state:', error);
        // 使用默认状态
        this.store.value = { language: '', tenant: null };
      }
    }

    // 监听状态变化并自动持久化（仅在浏览器环境）
    if (this.isBrowser) {
      watch(
        () => this.store.value,
        (newState) => {
          this.updateLocalStorage(newState);
        },
        { deep: true }
      );
    }
  }

  /**
   * 设置初始语言
   * 
   * 【功能说明】
   * 从 ConfigStateService 获取当前文化名称，并设置为会话语言
   * 这确保了会话语言与应用本地化配置保持一致
   * 
   * 【处理逻辑】
   * 1. 从 localization.currentCulture.cultureName 获取文化名称
   * 2. 如果包含分号（如 'zh-Hans;en'），只取第一部分
   * 3. 调用 setLanguage 设置语言
   * 
   * @private
   */
  private setInitialLanguage(): void {
    // // 使用 setTimeout 确保 ConfigStateService 已初始化
    // // setTimeout(() => {}, 0),不是延迟 0 秒，而是：
    // // 当前同步代码执行完 → 再执行 setTimeout 中的代码
    // setTimeout(() => {
    //   const cultureName = this.configState.getDeep('localization.currentCulture.cultureName');
      
    //   if (cultureName && typeof cultureName === 'string') {
    //     let lang = cultureName;
        
    //     // 如果包含分号，只取第一部分
    //     if (lang.includes(';')) {
    //       lang = lang.split(';')[0];
    //     }

    //     this.setLanguage(lang);
    //   }
    // }, 0);

    const unwatch = watch(
      () => this.configState.getDeep('localization.currentCulture.cultureName'),
      (cultureName) => {
        if (!cultureName) {
          return;
        }

        let lang = cultureName.split(';')[0];
        this.setLanguage(lang);
        unwatch(); // 只执行一次
      },
      { immediate: true }
    );
  }

  /**
   * 更新存储中的会话状态
   * 
   * 【功能说明】
   * 将会话状态序列化并保存到 localStorage 或 Cookie
   * 
   * 【存储键】
   * - Key: SESSION_STORAGE_KEY ('abpSession')
   * - Value: JSON 字符串化的 Session.State 对象
   * 
   * @param state - 要保存的会话状态
   * @private
   */
  private updateLocalStorage(state: Session.State): void {
    const serialized = JSON.stringify(state);

    if (this.appStartedWithSSR) {
      // SSR 环境：使用 Cookie 存储
      this.cookieStorageService.setItem(SESSION_STORAGE_KEY, serialized);
    } else {
      // 浏览器环境：使用 localStorage 存储
      this.localStorageService.setItem(SESSION_STORAGE_KEY, serialized);
    }
  }

  // ---------------------------------------------------------------------------
  // 语言相关方法
  // ---------------------------------------------------------------------------

  /**
   * 获取当前语言（瞬时值）
   * 
   * 【功能说明】
   * 返回当前会话的语言设置
   * 
   * @returns string - 当前语言的文化名称（如 'zh-Hans', 'en'）
   * 
   * @example
   * ```typescript
   * const sessionStateService = useSessionStateService();
   * const lang = sessionStateService.getLanguage();
   * console.log('当前语言:', lang); // 'zh-Hans'
   * ```
   */
  getLanguage(): string {
    return this.store.value.language;
  }

  /**
   * 获取当前语言（响应式）
   * 
   * 【功能说明】
   * 返回一个 ComputedRef，当语言变化时自动更新
   * 用于读取当前值（模板绑定、computed）
   * @returns ComputedRef<string> - 响应式的当前语言
   * 
   * @example
   * ```typescript
   * <template>
   *   <div>当前语言: {{ currentLanguage.value }}</div>
   * </template>
   * 
   * <script setup lang="ts">
   * import { useSessionStateService } from '@artizan-abp/vue.core';
   * 
   * const sessionStateService = useSessionStateService();
   * const currentLanguage = sessionStateService.getLanguage$();
   * </script>
   * ```
   */
  getLanguage$(): ComputedRef<string> {
    return computed(() => this.store.value.language);
  }

  /**
   * 监听语言变化事件
   * 
   * 【功能说明】
   * 返回一个 ComputedRef，用于 watch 监听语言变化 （副作用、日志、导航等）
   * 
   * 【设计说明】
   * - 对应 Angular 版本的 onLanguageChange$()，返回 Observable<string>
   * - 在 Vue 中使用 ComputedRef 实现类似的"变化流"语义：
   *   Vue 没有原生的"变化流"概念，computed 是计算属性，用于派生状态，
   *   但 computed + watch 可以实现类似效果
   * - ComputedRef 会在值变化时触发 watch 回调，符合"只在变化时通知"的语义
   * - 虽然 computed 本身不是"变化流"，但当它被 watch 监听时：
   *   ```typescript
   *      watch(sessionStateService.onLanguageChange$(), (newLang, oldLang) => {
   *        // 这个回调只会在 language 变化时触发
   *        // 等同于 RxJS 的 .subscribe()
   *      });
   *   ```
   * 【使用建议】
   * - ✅ 推荐：配合 watch 使用，监听语言切换事件
   * - ❌ 不推荐: 不推荐直接在模板中使用，因为在语义层面上不符合，应使用 getLanguage$(),
   *      - getXxx$() = 值（用于展示、读取）
   *      - onXxxChange$() = 事件（用于监听、做动作）
   *      功能一样，语义不同。
   * 
   * @returns ComputedRef<string> - 响应式的语言值，可用于 watch 监听
   * 
   * @example
   * ```typescript
   * // 场景1：监听语言切换，执行副作用
   * import { watch } from 'vue';
   * import { useSessionStateService } from '@artizan-abp/vue.core';
   * 
   * const sessionStateService = useSessionStateService();
   * 
   * watch(sessionStateService.onLanguageChange$(), (newLang, oldLang) => {
   *   console.log(`语言从 ${oldLang} 切换到 ${newLang}`);
   *   
   *   // 执行副作用：加载语言包、更新 UI、刷新数据等
   *   loadLocalizationResources(newLang);
   * });
   * 
   * // 场景2：配合 vue-i18n 同步语言
   * import { useI18n } from 'vue-i18n';
   * 
   * const { locale } = useI18n();
   * const sessionStateService = useSessionStateService();
   * 
   * watch(sessionStateService.onLanguageChange$(), (newLang) => {
   *   locale.value = newLang; // 同步更新 i18n
   * });
   * 
   * // 场景3：记录语言切换日志
   * watch(sessionStateService.onLanguageChange$(), (newLang, oldLang) => {
   *   analytics.track('language_changed', {
   *     from: oldLang,
   *     to: newLang,
   *     timestamp: Date.now()
   *   });
   * });
   * 
   * // 场景4：条件性执行（避免初始化时触发）
   * let isFirstChange = true;
   * watch(sessionStateService.onLanguageChange$(), (newLang) => {
   *   if (isFirstChange) {
   *     isFirstChange = false;
   *     return; // 跳过首次初始化
   *   }
   *   
   *   // 用户主动切换语言时的逻辑
   *   showNotification(`语言已切换为: ${newLang}`);
   * });
   * ```
   */
  onLanguageChange$(): ComputedRef<string> {
    return computed(() => this.store.value.language);
  }

  /**
   * 设置当前语言
   * 
   * 【功能说明】
   * 更新会话的语言设置，并同步到 HTML 的 lang 属性
   * 
   * 【执行流程】
   * 1. 检查新语言是否与当前语言相同（避免不必要的更新）
   * 2. 更新内部状态
   * 3. 更新 document.documentElement 的 lang 属性
   * 4. 自动持久化到存储（通过 watch 监听）
   * 
   * 【注意事项】
   * - 语言值应该是有效的文化名称（如 'zh-Hans', 'en', 'tr'）
   * - 会自动更新 HTML lang 属性，便于辅助技术和 SEO
   * 
   * @param language - 要设置的语言文化名称
   * 
   * @example
   * ```typescript
   * // 场景1：用户点击语言切换按钮
   * <template>
   *   <button @click="switchLanguage('zh-Hans')">中文</button>
   *   <button @click="switchLanguage('en')">English</button>
   *   <button @click="switchLanguage('tr')">Türkçe</button>
   * </template>
   * 
   * <script setup lang="ts">
   * import { useSessionStateService } from '@artizan-abp/vue.core';
   * 
   * const sessionStateService = useSessionStateService();
   * 
   * const switchLanguage = (lang: string) => {
   *   sessionState.setLanguage(lang);
   *   // 语言已切换，UI 会自动更新
   * };
   * </script>
   * 
   * // 场景2：配合 i18n 框架使用
   * import { useI18n } from 'vue-i18n';
   * 
   * const { locale } = useI18n();
   * const sessionStateService = useSessionStateService();
   * 
   * const changeLocale = (newLocale: string) => {
   *   sessionState.setLanguage(newLocale);
   *   locale.value = newLocale; // 同步更新 i18n
   * };
   * 
   * // 场景3：从 URL 参数读取语言
   * import { useRoute } from 'vue-router';
   * 
   * const route = useRoute();
   * const lang = route.query.lang as string;
   * if (lang) {
   *   sessionState.setLanguage(lang);
   * }
   * 
   * // 场景4：根据浏览器偏好设置语言
   * const browserLang = navigator.language || 'en';
   * sessionStateService.setLanguage(browserLang);
   * ```
   */
  setLanguage(language: string): void {
    const currentLanguage = this.store.value.language;

    // 如果语言相同，无需更新
    if (language === currentLanguage) {
      return;
    }

    // 更新内部状态
    this.store.value = { ...this.store.value, language };

    // 更新 HTML lang 属性
    if (this.document) {
      const currentAttribute = this.document.documentElement.getAttribute('lang');
      if (language !== currentAttribute) {
        this.document.documentElement.setAttribute('lang', language);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 租户相关方法
  // ---------------------------------------------------------------------------

  /**
   * 获取当前租户（瞬时值）
   * 
   * 【功能说明】
   * 返回当前会话的租户信息
   * 
   * @returns CurrentTenantDto | null - 当前租户信息，未选择租户时返回 null
   * 
   * @example
   * ```typescript
   * const sessionStateService = useSessionStateService();
   * const tenant = sessionStateService.getTenant();
   * 
   * if (tenant) {
   *   console.log('当前租户:', tenant.name);
   * } else {
   *   console.log('未选择租户');
   * }
   * ```
   */
  getTenant(): CurrentTenantDto | null {
    return this.store.value.tenant;
  }

  /**
   * 获取当前租户（响应式）
   * 【功能说明】
   * 返回一个 ComputedRef，当租户变化时自动更新
   * 用于读取当前值（模板绑定、computed）
   * 
   * @returns ComputedRef<CurrentTenantDto | null> - 响应式的当前租户
   * 
   * @example
   * ```typescript
   * <template>
   *   <div v-if="currentTenant.value">
   *     当前租户: {{ currentTenant.value.name }}
   *   </div>
   *   <div v-else>
   *     未选择租户
   *   </div>
   * </template>
   * 
   * <script setup lang="ts">
   * import { useSessionStateService } from '@artizan-abp/vue.core';
   * 
   * const sessionStateService = useSessionStateService();
   * const currentTenant = sessionStateService.getTenant$();
   * </script>
   * ```
   */
  getTenant$(): ComputedRef<CurrentTenantDto | null> {
    return computed(() => this.store.value.tenant);
  }

  /**
   * 监听租户变化事件
   * 
   * 【功能说明】
   * 返回一个 ComputedRef，用于 watch 监听租户变化（副作用、日志、导航等）
   * 
   * 【设计说明】
   * - 对应 Angular 版本的 onTenantChange$()，返回 Observable<CurrentTenantDto | null>
   * - 在 Vue 中使用 ComputedRef 实现类似的"变化流"语义
   * - ComputedRef 会在值变化时触发 watch 回调，符合"只在变化时通知"的语义
   * 
   * 【使用建议】
   * - ✅ 推荐：配合 watch 使用，监听租户切换事件
   * - ❌ 不推荐: 不推荐直接在模板中使用，因为在语义层面上不符合，应使用 getTenant$(),
   *      - getXxx$() = 值（用于展示、读取）
   *      - onXxxChange$() = 事件（用于监听、做动作）
   *      功能一样，语义不同。
   * @returns ComputedRef<CurrentTenantDto | null> - 响应式的租户值，可用于 watch 监听
   * 
   * @example
   * ```typescript
   * // 场景1：监听租户切换，重新加载数据
   * import { watch } from 'vue';
   * import { useSessionStateService } from '@artizan-abp/vue.core';
   * 
   * const sessionStateService = useSessionStateService();
   * 
   * watch(sessionStateService.onTenantChange$(), (newTenant, oldTenant) => {
   *   console.log('租户已切换:');
   *   console.log('旧租户:', oldTenant?.name);
   *   console.log('新租户:', newTenant?.name);
   *   
   *   // 执行副作用：重新加载数据、刷新权限等
   *   if (newTenant) {
   *     refreshDataForTenant(newTenant.id);
   *   } else {
   *     // 切换到主机级别，加载全局数据
   *     loadHostLevelData();
   *   }
   * });
   * 
   * // 场景2：租户切换时刷新认证令牌
   * watch(sessionStateService.onTenantChange$(), async (newTenant) => {
   *   if (newTenant) {
   *     // 获取新租户的访问令牌
   *     const token = await fetchTenantToken(newTenant.id);
   *     updateAuthToken(token);
   *   }
   * });
   * 
   * // 场景3：记录租户切换审计日志
   * watch(sessionStateService.onTenantChange$(), (newTenant, oldTenant) => {
   *   auditLog.record('tenant_switched', {
   *     oldTenantId: oldTenant?.id,
   *     newTenantId: newTenant?.id,
   *     timestamp: Date.now()
   *   });
   * });
   * 
   * // 场景4：条件性导航（租户切换后跳转到首页）
   * import { useRouter } from 'vue-router';
   * 
   * const router = useRouter();
   * const sessionStateService = useSessionStateService();
   * 
   * watch(sessionStateService.onTenantChange$(), (newTenant) => {
   *   if (newTenant && router.currentRoute.value.path !== '/dashboard') {
   *     router.push('/dashboard'); // 租户切换后跳转到仪表板
   *   }
   * });
   * 
   * // 场景5：避免初始化时触发（配合 once 选项）
   * let initialized = false;
   * watch(
   *   sessionStateService.onTenantChange$(),
   *   (newTenant) => {
   *     if (!initialized) {
   *       initialized = true;
   *       return; // 跳过首次初始化
   *     }
   *     
   *     // 用户主动切换租户时的逻辑
   *     showNotification(`已切换到租户: ${newTenant?.name || '主机'}`);
   *   }
   * );
   * ```
   */
  onTenantChange$(): ComputedRef<CurrentTenantDto | null> {
    return computed(() => this.store.value.tenant);
  }

  /**
   * 设置当前租户
   * 
   * 【功能说明】
   * 更新会话的租户信息
   * 
   * 【执行流程】
   * 1. 使用深比较检查新租户是否与当前租户相同
   * 2. 如果相同，跳过更新（避免不必要的持久化）
   * 3. 如果不同，更新内部状态
   * 4. 自动持久化到存储（通过 watch 监听）
   * 
   * 【注意事项】
   * - 传入 null 可以清除当前租户
   * - 使用 lodash-es/isEqual 进行深比较，确保对象内容相同时也跳过更新
   * 
   * @param tenant - 要设置的租户信息，传入 null 清除租户
   * 
   * @example
   * ```typescript
   * // 场景1：用户选择租户
   * <template>
   *   <el-select v-model="selectedTenantId" @change="handleTenantChange">
   *     <el-option 
   *       v-for="tenant in tenants" 
   *       :key="tenant.id" 
   *       :label="tenant.name" 
   *       :value="tenant.id"
   *     />
   *   </el-select>
   * </template>
   * 
   * <script setup lang="ts">
   * import { ref } from 'vue';
   * import { useSessionStateService } from '@artizan-abp/vue.core';
   * 
   * const sessionStateService = useSessionStateService();
   * const selectedTenantId = ref<string>('');
   * const tenants = ref([...]); // 租户列表
   * 
   * const handleTenantChange = (tenantId: string) => {
   *   const tenant = tenants.value.find(t => t.id === tenantId);
   *   if (tenant) {
   *     sessionState.setTenant(tenant);
   *     // 租户已切换，重新加载数据
   *     loadData();
   *   }
   * };
   * </script>
   * 
   * // 场景2：清除租户（切换到主机级别）
   * const switchToHost = () => {
   *   sessionState.setTenant(null);
   *   console.log('已切换到主机级别');
   * };
   * 
   * // 场景3：从 URL 参数读取租户
   * import { useRoute } from 'vue-router';
   * 
   * const route = useRoute();
   * const tenantId = route.query.tenantId as string;
   * 
   * if (tenantId) {
   *   // 从 API 获取租户详情
   *   const tenant = await fetchTenantById(tenantId);
   *   sessionState.setTenant(tenant);
   * }
   * 
   * // 场景4：根据用户默认租户设置
   * const currentUser = configState.getOne('currentUser');
   * if (currentUser.value.tenantId) {
   *   const defaultTenant = await fetchTenantById(currentUser.value.tenantId);
   *   sessionState.setTenant(defaultTenant);
   * }
   * 
   * // 场景5：防止重复设置相同租户
   * const tenant1 = { id: '1', name: '租户A' };
   * const tenant2 = { id: '1', name: '租户A' };
   * 
   * sessionStateService.setTenant(tenant1);
   * sessionStateService.setTenant(tenant2); // 不会触发更新，因为内容相同
   * ```
   */
  setTenant(tenant: CurrentTenantDto | null): void {
    // 使用深比较检查是否相同
    if (isEqual(tenant, this.store.value.tenant)) {
      return;
    }

    // 更新内部状态
    this.store.value = { ...this.store.value, tenant };
  }

  /**
   * 清空会话数据
   * 
   * 【功能说明】
   * 删除会话数据，并清空存储中的数据
   * 
   * 【执行流程】
   * 1. 更新内部状态
   * 2. 删除存储中的数据
   * 
   * 【注意事项】
   * - 删除存储中的数据，确保会话数据在浏览器关闭时丢失
   * 
   */
  clearSession(): void {
    this.store.value = { language: this.store.value.language, tenant: null };
    this.getStorageService().removeItem(SESSION_STORAGE_KEY);
  }
  
}

// -----------------------------------------------------------------------------
// 单例模式
// -----------------------------------------------------------------------------

/**
 * 单例实例缓存
 * @private
 */
let instance: SessionStateService | null = null;

/**
 * 获取 SessionStateService 单例实例
 * 
 * 【设计说明】
 * 使用函数式单例模式，确保全局只有一个 SessionStateService 实例
 * 所有组件和服务都通过此函数获取同一个实例，共享会话状态
 * 
 * 【使用方式】
 * 在任何需要访问会话状态的地方调用此函数
 * 
 * @returns SessionStateService - 单例服务实例
 * 
 * @example
 * ```typescript
 * // 场景1：在 Vue 组件中使用
 * <template>
 *   <div>
 *     <p>当前语言: {{ language.value }}</p>
 *     <p>当前租户: {{ tenant.value?.name || '未选择' }}</p>
 *     
 *     <button @click="switchLanguage('zh-Hans')">中文</button>
 *     <button @click="switchLanguage('en')">English</button>
 *   </div>
 * </template>
 * 
 * <script setup lang="ts">
 * import { useSessionStateService } from '@artizan-abp/vue.core';
 * 
 * const sessionStateService = useSessionStateService();
 * const language = sessionStateService.getLanguage$();
 * const tenant = sessionStateService.getTenant$();
 * 
 * const switchLanguage = (lang: string) => {
 *   sessionState.setLanguage(lang);
 * };
 * </script>
 * 
 * // 场景2：在组合式函数中使用
 * import { useSessionStateService } from '@artizan-abp/vue.core';
 * 
 * export function useLocalization() {
 *   const sessionState = useSessionStateService();
 *   
 *   const currentLanguage = sessionStateService.getLanguage$();
 *   
 *   const switchLanguage = (lang: string) => {
 *     sessionState.setLanguage(lang);
 *   };
 *   
 *   return {
 *     currentLanguage,
 *     switchLanguage
 *   };
 * }
 * 
 * // 场景3：在多租户应用中
 * import { useSessionStateService } from '@artizan-abp/vue.core';
 * 
 * export function useMultiTenancy() {
 *   const sessionState = useSessionStateService();
 *   
 *   const currentTenant = sessionStateService.getTenant$();
 *   const isMultiTenant = computed(() => !!currentTenant.value);
 *   
 *   const switchTenant = (tenant: CurrentTenantDto | null) => {
 *     sessionState.setTenant(tenant);
 *   };
 *   
 *   const clearTenant = () => {
 *     sessionState.setTenant(null);
 *   };
 *   
 *   return {
 *     currentTenant,
 *     isMultiTenant,
 *     switchTenant,
 *     clearTenant
 *   };
 * }
 * 
 * // 场景4：在其他服务中使用
 * import { useSessionStateService } from '@artizan-abp/vue.core';
 * 
 * export function useApiService() {
 *   const sessionState = useSessionStateService();
 *   
 *   async function fetchData() {
 *     const tenant = sessionStateService.getTenant();
 *     const language = sessionStateService.getLanguage();
 *     
 *     // 在请求头中添加租户和语言信息
 *     const headers = {
 *       'Accept-Language': language,
 *       '__tenant': tenant?.id || ''
 *     };
 *     
 *     // 执行 API 请求...
 *   }
 *   
 *   return { fetchData };
 * }
 * 
 * // 场景5：SSR 环境下的状态 Hydration
 * import { useSessionStateService } from '@artizan-abp/vue.core';
 * 
 * // 在服务端
 * if (typeof window === 'undefined') {
 *   const sessionState = useSessionStateService();
 *   // SSR 环境下会自动使用 Cookie 存储
 *   // 服务端可以从 Cookie 中读取 abpSession
 * }
 * 
 * // 在客户端
 * const sessionStateService = useSessionStateService();
 * // 客户端会自动从 Cookie 或 localStorage 恢复状态
 * ```
 */
export function useSessionStateService(): SessionStateService {
  if (!instance) {
    instance = new SessionStateService();
  }
  return instance;
}
