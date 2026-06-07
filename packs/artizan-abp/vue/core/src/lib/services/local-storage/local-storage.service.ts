/**
 * Vue 版本的 LocalStorage 服务
 * 
 * 实现 Storage 接口，提供安全的 localStorage 访问
 * 在服务端渲染（SSR）环境下自动降级，避免访问未定义的 window 对象
 */
export class AbpLocalStorageService implements Storage {
  private get isBrowser(): boolean {
    return typeof window !== 'undefined';
  }

  get length(): number {
    return this.isBrowser ? localStorage.length : 0;
  }

  clear(): void {
    if (this.isBrowser) {
      localStorage.clear();
    }
  }

  getItem(key: string): string | null {
    if (!this.isBrowser) {
      return null;
    }
    return localStorage.getItem(key);
  }

  key(index: number): string | null {
    if (!this.isBrowser) {
      return null;
    }
    return localStorage.key(index);
  }

  removeItem(key: string): void {
    if (this.isBrowser) {
      localStorage.removeItem(key);
    }
  }

  setItem(key: string, value: string): void {
    if (this.isBrowser) {
      localStorage.setItem(key, value);
    }
  }

  [name: string]: any;
}

/**
 * 单例实例缓存
 * @private
 */
let instance: AbpLocalStorageService | null = null;

/**
 * 获取 AbpLocalStorageService 单例实例
 * 
 * 在任何组件中调用都返回同一个实例
 * import { useLocalStorage } from '@artizan-abp/vue/core'
 * const storage1 = useLocalStorage()
 * const storage2 = useLocalStorage()
 * console.log(storage1 === storage2) // true ✅ 是同一个实例
 * 
 * 在 Vue 3 Composition API 中使用时：
 * ```typescript
 * import { useLocalStorage } from '@artizan-abp/vue/core'
 * 
 * const storage = useLocalStorage()
 * storage.setItem('key', 'value')
 * ```
 * 
 * 所有调用都返回同一个实例，确保状态共享
 */
export function useLocalStorage(): AbpLocalStorageService {
  if (!instance) {
    instance = new AbpLocalStorageService();
  }
  return instance;
}
