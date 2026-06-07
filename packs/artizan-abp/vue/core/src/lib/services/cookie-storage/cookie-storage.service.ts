import { CookieOptions } from './types';

/**
 * Vue 版本的 CookieStorage 服务
 *
 * 【设计思路】
 * 实现 Web Storage API 的 Storage 接口，提供基于 Cookie 的存储能力。
 * 与 localStorage 不同，Cookie 会在每次 HTTP 请求时自动发送到服务器，
 * 适合需要服务端访问的场景（如认证 Token、用户偏好等）。
 *
 * 【核心特性】
 * 1. SSR 安全：在服务端渲染环境下自动降级，避免访问未定义的 document 对象
 * 2. 完整的 Storage 接口：兼容 localStorage/sessionStorage 的使用方式
 * 3. 安全性默认值：默认启用 Secure 和 SameSite=Lax，提升安全性
 * 4. 支持过期时间：通过 setItemWithExpiry 方法设置带过期时间的 Cookie
 *
 * 【使用场景】
 * - 需要在服务端读取的客户端数据（如 JWT Token）
 * - 跨标签页共享的状态
 * - 用户偏好设置（主题、语言等）
 * - 会话级别的临时数据
 *
 * 【注意事项】
 * 1. Cookie 有大小限制（通常 4KB），不适合存储大量数据
 * 2. Cookie 会随每次请求发送，影响性能，应谨慎使用
 * 3. 在生产环境中务必设置 secure: true 和合适的 sameSite 策略
 * 4. SSR 环境下，服务端无法直接操作 Cookie，需通过其他机制传递
 */
export class AbpCookieStorageService implements Storage {
  /**
   * 检测是否在浏览器环境中运行
   *
   * @private
   * @returns 如果在浏览器环境返回 true，否则返回 false
   *
   * @example
   * ```typescript
   * // 在组件中使用
   * if (this.isBrowser) {
   *   this.setItem('key', 'value');
   * }
   * ```
   */
  private get isBrowser(): boolean {
    return typeof window !== 'undefined';
  }

  /**
   * 获取当前文档对象（仅在浏览器环境可用）
   *
   * @private
   * @returns Document 对象或 undefined（SSR 环境）
   */
  private get document(): Document | undefined {
    return this.isBrowser ? window.document : undefined;
  }

  /**
   * 获取 Cookie 的数量
   *
   * 【功能说明】
   * 返回当前域名下可访问的 Cookie 数量
   *
   * @returns Cookie 数量，SSR 环境下返回 0
   *
   * @example
   * ```typescript
   * const storage = useCookieStorage();
   * console.log(storage.length); // 5
   * ```
   */
  get length(): number {
    return this.isBrowser ? this.keys().length : 0;
  }

  /**
   * 清除所有 Cookie
   *
   * 【功能说明】
   * 删除当前域名下所有可通过 JavaScript 访问的 Cookie
   * 通过将 max-age 设置为 -1 使 Cookie 立即过期
   *
   * 【注意事项】
   * 1. 只能删除 HttpOnly 标志之外的 Cookie
   * 2. 某些系统 Cookie（如 __Host- 前缀）可能无法删除
   * 3. SSR 环境下此方法不执行任何操作
   *
   * @example
   * ```typescript
   * const storage = useCookieStorage();
   * storage.clear();
   * console.log(storage.length); // 0
   * ```
   */
  clear(): void {
    if (!this.isBrowser) {
      return;
    }
    this.keys().forEach(k => this.removeItem(k));
  }

  /**
   * 获取指定 Cookie 的值
   *
   * 【功能说明】
   * 根据键名查找并返回对应的 Cookie 值
   *
   * @param key - Cookie 的键名
   * @returns Cookie 的值，如果不存在则返回 null
   *
   * @example
   * ```typescript
   * const storage = useCookieStorage();
   *
   * // 基础用法
   * const token = storage.getItem('auth_token');
   * if (token) {
   *   console.log('用户已登录');
   * }
   *
   * // 配合默认值使用
   * const theme = storage.getItem('theme') || 'light';
   * ```
   */
  getItem(key: string): string | null {
    if (!this.isBrowser) {
      return null;
    }
    const name = key + '=';
    const parts = (this.document!.cookie || '').split('; ');
    for (const p of parts) {
      if (p.startsWith(name)) {
        return decodeURIComponent(p.slice(name.length));
      }
    }
    return null;
  }

  /**
   * 根据索引获取 Cookie 的键名
   *
   * 【功能说明】
   * 返回指定索引位置的 Cookie 键名，用于遍历所有 Cookie
   *
   * @param index - Cookie 的索引位置（从 0 开始）
   * @returns Cookie 的键名，如果索引超出范围则返回 null
   *
   * @example
   * ```typescript
   * const storage = useCookieStorage();
   *
   * // 遍历所有 Cookie
   * for (let i = 0; i < storage.length; i++) {
   *   const key = storage.key(i);
   *   if (key) {
   *     console.log(`${key}: ${storage.getItem(key)}`);
   *   }
   * }
   * ```
   */
  key(index: number): string | null {
    if (!this.isBrowser){
      return null;
    }
    return this.keys()[index] ?? null;
  }

  /**
   * 删除指定的 Cookie
   *
   * 【功能说明】
   * 通过将 Cookie 的 max-age 设置为 -1，使其立即过期
   *
   * @param key - 要删除的 Cookie 键名
   *
   * @example
   * ```typescript
   * const storage = useCookieStorage();
   *
   * // 删除单个 Cookie
   * storage.removeItem('temp_data');
   *
   * // 验证删除成功
   * console.log(storage.getItem('temp_data')); // null
   * ```
   */
  removeItem(key: string): void {
    if (!this.isBrowser) {
      return;
    }

    this.setCookie(key, '', { maxAge: -1, path: '/' });
  }

  /**
   * 设置 Cookie 值
   *
   * 【功能说明】
   * 创建或更新一个 Cookie，值会自动进行 URL 编码
   *
   * 【安全默认值】
   * - path: '/' （全站可访问）
   * - sameSite: 'Lax' （防止 CSRF 攻击）
   * - secure: true （仅 HTTPS 传输）
   *
   * @param key - Cookie 的键名
   * @param value - Cookie 的值（会自动进行 URL 编码）
   *
   * @example
   * ```typescript
   * const storage = useCookieStorage();
   *
   * // 基础用法
   * storage.setItem('username', 'john_doe');
   *
   * // 存储 JSON 数据
   * const userPreferences = { theme: 'dark', lang: 'zh-CN' };
   * storage.setItem('preferences', JSON.stringify(userPreferences));
   *
   * // 读取并解析
   * const prefs = JSON.parse(storage.getItem('preferences') || '{}');
   * ```
   */
  setItem(key: string, value: string): void {
    if (!this.isBrowser) {
      return;
    }
        
    this.setCookie(key, encodeURIComponent(value), {
      path: '/',
      sameSite: 'Lax',
      secure: true,
    });
  }

  /**
   * 设置带过期时间的 Cookie
   *
   * 【功能说明】
   * 创建或更新一个带有过期时间的 Cookie，过期后自动失效
   *
   * @param key - Cookie 的键名
   * @param value - Cookie 的值（会自动进行 URL 编码）
   * @param seconds - 过期时间（秒），最小值为 0
   *
   * @example
   * ```typescript
   * const storage = useCookieStorage();
   *
   * // 设置 1 小时后过期的 Token
   * storage.setItemWithExpiry('auth_token', 'xyz123', 3600);
   *
   * // 设置 7 天后过期的用户偏好
   * storage.setItemWithExpiry('user_prefs', 'dark_mode', 7 * 24 * 3600);
   *
   * // 设置会话级别的 Cookie（浏览器关闭后失效）
   * storage.setItemWithExpiry('session_id', 'abc', 0);
   * ```
   */
  setItemWithExpiry(key: string, value: string, seconds: number): void {
    if (!this.isBrowser) return;
    this.setCookie(key, encodeURIComponent(value), {
      path: '/',
      sameSite: 'Lax',
      secure: true,
      maxAge: Math.max(0, Math.floor(seconds)),
    });
  }

  /**
   * 获取所有 Cookie 的键名列表
   *
   * 【功能说明】
   * 解析 document.cookie 字符串，提取所有 Cookie 的键名
   *
   * @private
   * @returns Cookie 键名数组
   *
   * @example
   * ```typescript
   * // 内部使用示例
   * const allKeys = this.keys();
   * console.log(allKeys); // ['token', 'theme', 'lang']
   * ```
   */
  private keys(): string[] {
    const raw = (this.document!.cookie || '').split('; ').filter(Boolean);
    return raw.map(c => decodeURIComponent(c.split('=')[0]));
  }

  /**
   * 设置 Cookie 的底层实现
   *
   * 【功能说明】
   * 根据提供的选项构建 Cookie 字符串并写入 document.cookie
   *
   * 【Cookie 属性说明】
   * - Path: 指定 Cookie 可见的路径
   * - Domain: 指定 Cookie 可见的域名
   * - Secure: 仅通过 HTTPS 传输
   * - SameSite: 防止 CSRF 攻击的策略
   * - Expires: 绝对过期时间（UTC 格式）
   * - Max-Age: 相对过期时间（秒），优先级高于 Expires
   *
   * @private
   * @param name - Cookie 名称
   * @param value - Cookie 值（应已编码）
   * @param opts - Cookie 配置选项
   *
   * @example
   * ```typescript
   * // 内部调用示例
   * this.setCookie('token', 'xyz', {
   *   path: '/',
   *   secure: true,
   *   sameSite: 'Strict',
   *   maxAge: 3600
   * });
   * // 生成: token=xyz; Path=/; SameSite=Strict; Secure; Max-Age=3600
   * ```
   */
  private setCookie(
    name: string,
    value: string,
    opts: CookieOptions
  ) {
    let s = `${name}=${value}`;
    if (opts.path) s += `; Path=${opts.path}`;
    if (opts.domain) s += `; Domain=${opts.domain}`;
    if (opts.sameSite) s += `; SameSite=${opts.sameSite}`;
    if (opts.secure) s += `; Secure`;
    if (opts.expires) s += `; Expires=${opts.expires.toUTCString()}`;
    if (typeof opts.maxAge === 'number') s += `; Max-Age=${opts.maxAge}`;
    this.document!.cookie = s;
  }
}

/**
 * 单例实例缓存
 * @private
 */
let instance: AbpCookieStorageService | null = null;

/**
 * 获取 AbpCookieStorageService 单例实例
 *
 * 【功能说明】
 * 返回全局唯一的 CookieStorage 服务实例，所有组件共享同一实例
 *
 * 【使用场景】
 * - 在 Vue 组件中管理需要持久化的状态
 * - 在服务端和客户端之间共享数据
 * - 实现跨标签页的状态同步
 *
 * 【返回值说明】
 * 始终返回同一个实例，确保状态共享和数据一致性
 *
 * @returns AbpCookieStorageService 单例实例
 *
 * @example
 * ```typescript
 * import { useCookieStorage } from '@artizan-abp/vue/core';
 *
 * // 在组件中使用
 * const cookieStorage = useCookieStorage();
 *
 * // 存储认证 Token
 * cookieStorage.setItemWithExpiry('auth_token', 'jwt_xyz', 3600);
 *
 * // 读取 Token
 * const token = cookieStorage.getItem('auth_token');
 *
 * // 存储用户偏好
 * cookieStorage.setItem('theme', 'dark');
 *
 * // 读取偏好（带默认值）
 * const theme = cookieStorage.getItem('theme') || 'light';
 *
 * // 删除 Cookie
 * cookieStorage.removeItem('temp_data');
 *
 * // 清空所有 Cookie
 * cookieStorage.clear();
 * ```
 *
 * @example
 * ```typescript
 * // 在 Pinia Store 中使用
 * import { defineStore } from 'pinia';
 * import { useCookieStorage } from '@artizan-abp/vue/core';
 *
 * export const useAuthStore = defineStore('auth', {
 *   state: () => ({
 *     token: null as string | null,
 *   }),
 *   actions: {
 *     setToken(token: string) {
 *       this.token = token;
 *       const storage = useCookieStorage();
 *       storage.setItemWithExpiry('auth_token', token, 7200); // 2小时
 *     },
 *     loadToken() {
 *       const storage = useCookieStorage();
 *       this.token = storage.getItem('auth_token');
 *     },
 *     logout() {
 *       this.token = null;
 *       const storage = useCookieStorage();
 *       storage.removeItem('auth_token');
 *     }
 *   }
 * });
 * ```
 *
 * @example
 * ```typescript
 * // 在组合式函数中使用
 * import { ref, watch } from 'vue';
 * import { useCookieStorage } from '@artizan-abp/vue/core';
 *
 * export function useTheme() {
 *   const storage = useCookieStorage();
 *   const theme = ref(storage.getItem('theme') || 'light');
 *
 *   // 监听主题变化并同步到 Cookie
 *   watch(theme, (newTheme) => {
 *     storage.setItem('theme', newTheme);
 *   });
 *
 *   const toggleTheme = () => {
 *     theme.value = theme.value === 'light' ? 'dark' : 'light';
 *   };
 *
 *   return { theme, toggleTheme };
 * }
 * ```
 *
 * @example
 * ```typescript
 * // SSR 环境下的安全使用
 * import { useCookieStorage } from '@artizan-abp/vue/core';
 *
 * const storage = useCookieStorage();
 *
 * // 在浏览器环境中正常工作
 * if (typeof window !== 'undefined') {
 *   storage.setItem('client_only', 'data');
 * }
 *
 * // 在 SSR 环境下不会报错，只是不执行实际操作
 * storage.setItem('any_key', 'any_value'); // 安全，无副作用
 * ```
 *
 * @example
 * ```typescript
 * // 批量操作示例
 * import { useCookieStorage } from '@artizan-abp/vue/core';
 *
 * const storage = useCookieStorage();
 *
 * // 保存多个用户设置
 * const saveUserSettings = (settings: Record<string, string>) => {
 *   Object.entries(settings).forEach(([key, value]) => {
 *     storage.setItemWithExpiry(`setting_${key}`, value, 30 * 24 * 3600); // 30天
 *   });
 * };
 *
 * // 读取所有设置
 * const loadUserSettings = (): Record<string, string> => {
 *   const settings: Record<string, string> = {};
 *   for (let i = 0; i < storage.length; i++) {
 *     const key = storage.key(i);
 *     if (key?.startsWith('setting_')) {
 *       const value = storage.getItem(key);
 *       if (value) {
 *         settings[key.replace('setting_', '')] = value;
 *       }
 *     }
 *   }
 *   return settings;
 * };
 *
 * // 使用
 * saveUserSettings({ language: 'zh-CN', fontSize: '14px' });
 * const settings = loadUserSettings();
 * console.log(settings); // { language: 'zh-CN', fontSize: '14px' }
 * ```
 */
export function useCookieStorage(): AbpCookieStorageService {
  if (!instance) {
    instance = new AbpCookieStorageService();
  }
  return instance;
}
