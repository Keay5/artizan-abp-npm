/**
 * ABP 官方原版 RememberMeService（Vue3 复刻增强版）
 * 对标 Angular 官方源码：完全一致存储、解码、SSR 逻辑
 * 额外增强：保留业务兜底 getSafe 方法，适配 Vue OIDC 认证流程
 */

// 全局唯一存储 Key（和官方一致）
const REMEMBER_ME_KEY = 'remember_me';

export class RememberMeService {
  /**
   * 设置记住我状态
   * 官方逻辑：SSR环境存Cookie，SPA环境存LocalStorage
   * @param remember 是否记住我
   */
  set(remember: boolean): void {
    // 简易SSR判断：存在window为SPA，否则SSR
    const isSsr = typeof window === 'undefined';
    const value = JSON.stringify(remember);

    if (isSsr) {
      // SSR 环境：Cookie 存储（适配服务端渲染）
      document.cookie = `${REMEMBER_ME_KEY}=${value};path=/`;
      return;
    }
    // SPA 环境：LocalStorage 存储
    localStorage.setItem(REMEMBER_ME_KEY, value);
  }

  /**
   * 移除记住我状态（登出调用）
   */
  remove(): void {
    const isSsr = typeof window === 'undefined';

    if (isSsr) {
      document.cookie = `${REMEMBER_ME_KEY}=;path=/;max-age=0`;
      return;
    }
    localStorage.removeItem(REMEMBER_ME_KEY);
  }

  /**
   * 获取本地存储的记住我状态（官方原生逻辑）
   * @returns boolean
   */
  get(): boolean {
    const isSsr = typeof window === 'undefined';
    let storageValue = 'false';

    if (isSsr) {
      // 解析 Cookie
      const cookieArr = document.cookie.split('; ');
      const targetCookie = cookieArr.find(item => item.startsWith(`${REMEMBER_ME_KEY}=`));
      if (targetCookie) {
        storageValue = targetCookie.split('=')[1];
      }
    } else {
      // 读取 LocalStorage
      storageValue = localStorage.getItem(REMEMBER_ME_KEY) || 'false';
    }

    // 官方统一 JSON 解析兜底
    return Boolean(JSON.parse(storageValue));
  }

  /**
   * 从 Token 解析记住我状态（完全对标官方解码逻辑）
   * 修复原生 atob 不支持 URL 安全 Base64 的问题
   * @param accessToken JWT令牌
   * @returns boolean
   */
  getFromToken(accessToken: string): boolean {
    if (!accessToken || accessToken.split('.').length !== 3) {
      return false;
    }

    // 【官方核心解码逻辑】处理JWT URL安全Base64字符
    //  URL 安全 Base64 编码会把 + 换成 -，/ 换成 _
    //  官方源码做了做了字符还原、补位
    let tokenBody = accessToken.split('.')[1]
      .replace(/-/g, '+')
      .replace(/_/g, '/');

    // 补齐Base64位数
    while (tokenBody.length % 4 !== 0) {
      tokenBody += '=';
    }

    try {
      const parsedToken = JSON.parse(atob(tokenBody));
      return Boolean(parsedToken[REMEMBER_ME_KEY]);
    } catch {
      return false;
    }
  }

  /**
   * 【Vue业务增强】终极安全获取方法
   * 优先级：本地存储 > Token兜底
   * 解决OIDC跳转、缓存清空、静默刷新场景
   * @param token 可选AccessToken
   * @returns boolean
   */
  getSafe(token?: string): boolean {
    // 优先读取本地官方存储状态
    const localState = this.get();
    if (localState) return true;

    // 本地无状态，有Token则从Token兜底解析
    if (token) {
      return this.getFromToken(token);
    }

    return false;
  }
}

// 全局单例（Vue项目统一规范）
let instance: RememberMeService | null = null;

export function useRememberMeService(): RememberMeService {
  if (!instance) {
    instance = new RememberMeService();
  }
  return instance;
}
