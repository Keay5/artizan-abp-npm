import { computed, ComputedRef, watch } from 'vue';
import { useLocalizationService } from '../services/localization';
import { useSessionStateService } from '../services/session-state';
import type { LocalizationWithDefault } from '../models/localization';

/**
 * ABP Vue 本地化 组合式函数 (Composable)
 *
 * 【功能说明】
 * 基于 LocalizationService 封装的简化版本地化工具，提供符合 Vue 习惯的 API
 * 支持自动补全资源名称、同步/响应式翻译、语言切换、语言监听等核心能力
 *
 * 【使用前提】
 * 项目已正确配置 LocalizationService、SessionStateService
 *
 * 【核心优势】
 * 1. 无需重复写 ResourceName::Key，支持默认资源自动补全
 * 2. 同步 t() / 响应式 t$() 双模式，满足不同场景
 * 3. 语言切换、监听一键调用，无需关心底层逻辑
 * 4. 完全兼容原有 ABP 本地化体系
 *
 * @param defaultResourceName 可选 - 默认使用的资源名（如：AbpUi、MyProject）
 * @returns 本地化工具方法集合
 *
 * @example
 * // 1. 基础用法（指定默认资源）
 * const { t, t$, currentLang, currentLang$, changeLanguage } = useLocalization('MyResource');
 *
 * // 2. 无默认资源（需手动写 ::）
 * const { t } = useLocalization();
 * const text = t('AbpUi::Welcome');
 */
export function useLocalization(defaultResourceName?: string) {
  // 底层 ABP 本地化服务
  const localizationService = useLocalizationService();

  // 会话状态服务（用于语言切换）
  const sessionStateService = useSessionStateService();

  /**
   * 当前语言（响应式计算属性）
   * 语言切换后自动更新，可直接在模板/脚本中使用
   */
  const currentLang$ = localizationService.currentLang$ //computed(() => localizationService.currentLang);

  //----------------------------------------------------------------------------
  // 语言管理
  //----------------------------------------------------------------------------

  /**
   * 切换当前应用语言
   * 内部直接调用 sessionStateService.setLanguage()
   *
   * @param lang 目标语言编码，如：zh-Hans / en / tr
   *
   * @example
   * changeLanguage('zh-Hans');
   * changeLanguage('en');
   */
  const changeLanguage = (lang: string): void => {
    sessionStateService.setLanguage(lang);
  };

  /**
   * 监听应用语言变化事件
   *
   * @param callback 语言变化后的回调函数 (newLang, oldLang) => void
   * @returns watch 销毁函数，可手动停止监听
   *
   * @example
   * const stopWatch = onLanguageChange((newLang, oldLang) => {
   *   console.log('语言从', oldLang, '切换为', newLang);
   * });
   *
   * // 停止监听
   * stopWatch();
   */
  const onLanguageChange = (callback: (newLang: string, oldLang: string) => void) => {
    let oldLang = currentLang$.value;

    return watch(
      localizationService.languageChange$,
      (newLang: string) => {
        // console.log('[ABP Localization Debug] 🔄 语言切换:', { from: oldLang, to: newLang });
        callback(newLang, oldLang);
        oldLang = newLang;
      }
    );
  };

  //----------------------------------------------------------------------------
  // 核心翻译方法
  //----------------------------------------------------------------------------

  /**
   * 同步获取本地化文本（一次性取值）
   * 适合：事件回调、工具函数、非响应式场景
   *
   * @param key 本地化键 或 带默认值的对象
   * @param interpolateParams 插值参数（数组/对象）
   * @returns 本地化后的字符串
   *
   * @example
   * // 基础用法
   * t('Welcome');
   *
   * // 带参数
   * t('Hello', '张三');
   *
   * // 带默认值
   * t({ key: 'NotFound', defaultValue: '未找到' });
   */
  const t = (
    key: string | LocalizationWithDefault,
    ...interpolateParams: any[]
  ): string => {
    const finalKey = processKey(key, defaultResourceName);
    return localizationService.instant(finalKey, ...interpolateParams);
  };

  /**
   * 响应式获取本地化文本
   * 适合：模板展示、需要自动跟随语言切换更新的场景
   * 
   * @param key 本地化键 或 带默认值对象
   * @param interpolateParams 插值参数
   * @returns ComputedRef<string> 响应式字符串
   *
   * @example
   * // 模板中直接使用
   * <div>{{ t$('Welcome') }}</div>
   *
   * // 带参数
   * const hello = t$('Hello', '张三');
   */
  const t$ = (
    key: string | LocalizationWithDefault,
    ...interpolateParams: any[]
  ): ComputedRef<string> => {
    // ✅ 使用 get$() 方法，符合响应式命名规范
    const finalKey = processKey(key, defaultResourceName);
    return localizationService.get$(finalKey, ...interpolateParams);
  };

  //----------------------------------------------------------------------------
  // 资源获取
  //----------------------------------------------------------------------------

  /**
   * 同步获取整个资源的所有文本（键值对）
   */
  const getResource = (resourceName?: string) => {
    const name = resourceName || defaultResourceName;
    return name ? localizationService.getResource(name) : undefined;
  };

  /**
   * 响应式获取整个资源
   */
  const getResource$ = (resourceName?: string) => {
    const name = resourceName || defaultResourceName;
    return computed(() => {
      // ✅ 依赖 localizations$（现在是 reactive Map），确保语言切换时更新
      localizationService.localizations$;
      return name ? localizationService.getResource$(name).value : undefined;
    });
  };

  //----------------------------------------------------------------------------
  // 高级：带回退机制的翻译（找不到 key 时依次查找）
  //----------------------------------------------------------------------------

  /**
   * 同步带回退翻译
   * @example tFallback(['Key1', 'Key2'], '默认值')
   */
    const tFallback = (keys: string[], defaultValue: string) => {
    // 处理后的键数组（只保留纯 string 类型）
    const processedKeys = keys.map(k => {
        const res = processKey(k, defaultResourceName);
        // 强制只取 key 字符串，排除 LocalizationWithDefault 对象
        return typeof res === 'string' ? res : res.key;
    });

    return localizationService.localizeWithFallbackSync(
        processedKeys.map(() => defaultResourceName || ''),
        processedKeys, // 现在是纯 string[]，类型正确
        defaultValue
    );
    };

  /**
   * 响应式带回退翻译
   */
  const tFallback$ = (keys: string[], defaultValue: string) => {
    return computed(() => {
      currentLang$;
      // ✅ 依赖 localizations$（现在是 reactive Map），确保语言切换时更新
      localizationService.localizations$;
      
      return tFallback(keys, defaultValue);
    });
  };

  //----------------------------------------------------------------------------
  // 内部工具：自动补全资源名称（核心逻辑）
  //----------------------------------------------------------------------------
  /**
   * 自动处理本地化键：
   * 1. 如果传入 defaultResourceName，且 key 不包含 ::，则自动拼接为 defaultResourceName::key
   * 2. 如果 key 已包含 ::，则直接返回原 key
   * 3. 支持对象格式 { key, defaultValue }
   *
   * @private 内部工具方法，不对外暴露
   */
  function processKey(
    key: string | LocalizationWithDefault,
    defaultResource?: string
  ): string | LocalizationWithDefault {
    // 无默认资源 → 直接返回原键
    if (!defaultResource) return key;

    // 处理字符串键
    if (typeof key === 'string') {
      return key.includes('::') ? key : `${defaultResource}::${key}`;
    }

    // 处理带默认值的对象
    if (!key.key.includes('::')) {
      return { ...key, key: `${defaultResource}::${key.key}` };
    }

    return key;
  }

  //----------------------------------------------------------------------------
  // 对外暴露方法
  //----------------------------------------------------------------------------
  return {
    t,                // 同步翻译
    l: t,             // 同步翻译（别名）
    t$,               // 响应式翻译
    l$: t$,           // 响应式翻译（别名）
    L: t$,            // 响应式翻译（大写别名）
    currentLang: currentLang$.value, // 当前语言（非响应式）
    currentLang$,      // 当前语言（响应式）
    changeLanguage,   // 切换语言
    onLanguageChange, // 监听语言变化
    getResource,      // 获取资源（同步）
    getResource$,     // 获取资源（响应式）
    tFallback,        // 带回退翻译（同步）
    tFallback$,       // 带回退翻译（响应式）
    localizationService, // 原始服务（保留扩展能力）
    sessionStateService,
  };
}

/**
 * 类型导出
 * 方便在其他文件中使用 useLocalization 的返回类型
 */
export type UseLocalizationReturn = ReturnType<typeof useLocalization>;