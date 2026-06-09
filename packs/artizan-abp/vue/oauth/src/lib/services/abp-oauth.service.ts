import type { LocationQuery } from 'vue-router';
import { UserManager, User, UserProfile, UserManagerSettings, WebStorageStateStore  } from 'oidc-client-ts';
import { useEnvironmentService, useConfigStateService } from '@artizan-abp/vue.core';
import type { IAuthService, LoginParams, AbpAuthResponse } from '@artizan-abp/vue.core';
import { useRememberMeService } from './remember-me.service';
import { useOAuthApiInterceptor } from '../interceptors/http-service.oauth.interceptor';

/**
 * ABP OIDC 认证服务【重构版｜对标 Angular 架构】
 * 
 * 【设计哲学】
 * 1. 懒初始化：构造器无业务逻辑，环境配置后置加载
 * 2. 单一职责：专注 OAuth 协议层，不混入业务逻辑
 * 3. 防御编程：完善的空值检查和错误处理
 * 4. 事件驱动：监听 Token 生命周期，自动管理状态
 * 
 * 【对标 Angular 版本】
 * - Angular: AbpOAuthService (Facade) + AuthFlowStrategy (Strategy)
 * - Vue:     AbpOAuthService (Facade + Strategy 合并，因 Vue 无 DI)
 * 
 * 【核心改进】
 * ✅ 完善的 Token 自动刷新机制（对标 angular-oauth2-oidc）
 * ✅ 统一的错误处理和日志输出
 * ✅ F5 刷新后自动恢复登录态
 * ✅ 支持密码流和授权码流双模式
 */
export class AbpOAuthService implements IAuthService {
  // #region 依赖注入（对标 Angular Injector）
  protected readonly configStateService = useConfigStateService();
  protected readonly environmentService = useEnvironmentService();
  protected readonly rememberMeService = useRememberMeService();
  // #endregion

  // #region 核心状态
  private isInitialized = false;
  protected userManager!: UserManager;
  protected currentUser: User | null = null;
  
  /**
   * Token 自动刷新定时器 ID
   * 对标 Angular: oAuthService.setupAutomaticSilentRefresh()
   */
  private refreshTimerId: number | null = null;
  // #endregion

  // #region 构造器（纯声明，无业务逻辑）
  /**
   * 【架构规范】构造器只做变量声明，不做任何初始化
   * 原因：避免 main.ts 环境配置未完成时提前加载导致报错
   */
  constructor() {
    // 空构造器，符合企业级架构规范
  }
  // #endregion

  // #region IAuthService 接口实现
  
  get oidc(): boolean {
    return true;
  }

  set oidc(_value: boolean) {
    // OIDC 模式固定为 true，不支持动态切换
  }

  get isInternalAuth(): boolean {
    // 当前实现支持内网密码表单登录
    // 未来可扩展：根据 oAuthConfig.responseType 动态判断
    return true;
  }

  get isAuthenticated(): boolean {
    // 双重校验：用户实例存在 + Token 未过期
    return !!this.currentUser && !this.currentUser.expired;
  }

  /**
   * 应用启动初始化
   * 
   * 【对标 Angular】AuthFlowStrategy.init()
   * - 加载发现文档 → loadDiscoveryDocument()
   * - 检查 Token 有效性 → hasValidAccessToken()
   * - 自动刷新过期 Token → refreshToken()
   * 
   * 【执行时机】main.ts 中调用，确保环境配置已就绪
   */
  async init(): Promise<void> {
    if (this.isInitialized && this.currentUser) {
      console.debug('[ABP OAuth] 服务已初始化，跳过重复初始化');
      return;
    }
    
    try {
      // 1️⃣ 创建 UserManager 实例
      this.userManager = this.createUserManager();
      console.log('[ABP OAuth] UserManager 初始化成功', {
        authority: this.userManager.settings.authority,
        clientId: this.userManager.settings.client_id,
      });

      // 2️⃣ 注册事件监听（对标 Angular: oAuthService.events）
      this.registerEventListeners();

      // 3️⃣ 恢复本地登录态（F5 刷新场景）
      this.currentUser = await this.userManager.getUser();
      console.log('[ABP OAuth] 恢复登录态', {
        isAuthenticated: this.isAuthenticated,
        hasUser: !!this.currentUser,
      });

      // 4️⃣ 如果已登录，初始化应用状态
      if (this.isAuthenticated) {
        await this.handleAuthenticatedState();
      }

      // 5️⃣ 启动 Token 自动刷新机制
      this.startAutoRefresh();

      this.isInitialized = true;
      console.log('[ABP OAuth] 初始化完成');
    } catch (error) {
      console.error('[ABP OAuth] 初始化失败', error);
      throw error;
    }
  }

  // #region 标准OIDC授权码模式（跳转统一登录页）
  /**
   * 跳转第三方统一登录页，携带自定义参数
   * 适配多语言缓存逻辑
   * 【对标 Angular】AuthCodeFlowStrategy.navigateToLogin()
   * - 缓存当前语言
   * - 调用 signinRedirect()
   */
  navigateToLogin(queryParams?: LocationQuery): void {
    // 缓存当前语言，用于授权回调后同步多语言
    const currentCulture = this.configStateService.getDeep(
      'localization.currentCulture.cultureName'
    );
    if (currentCulture) {
      this.configStateService.uiCultureFromAuthCodeFlow = currentCulture;
    }

    // 官方标准跳转方法
    this.userManager.signinRedirect({
      extraQueryParams: queryParams as Record<string, string>,
    });
  }

  /**
   * 密码模式登录
   * 
   * 【对标 Angular】AuthPasswordFlowStrategy.login()
   * - 调用 fetchTokenUsingPasswordFlow()
   * - 监听 Token 过期事件
   * - 初始化应用状态
   */
  async login(params: LoginParams): Promise<void> {
    const { username, password, rememberMe } = params;

    try {
      // 1️⃣ 使用密码流获取 Token
      await this.loginUsingGrant('password', {
        username,
        password,
        remember_me: rememberMe ? 'true' : 'false',
      });

      // 2️⃣ 持久化"记住我"状态
      this.rememberMeService.set(!!rememberMe);

      // 3️⃣ 初始化应用状态（权限、菜单、路由）
      await this.handleAuthenticatedState();

      console.log('[ABP OAuth] 密码登录成功', {
        username,
        isAuthenticated: this.isAuthenticated,
      });
    } catch (error) {
      console.error('[ABP OAuth] 密码登录失败', error);
      throw error;
    }
  }

  /**
   * 通用授权模式登录
   * 
   * 【对标 Angular】oAuthService.fetchTokenUsingGrant()
   * - 支持 password / client_credentials / refresh_token 等
   * - 完全遵循 RFC6749 OAuth2 规范
   */
  async loginUsingGrant(
    grantType: string,
    parameters: Record<string, any>,
    headers?: Record<string, string>,
  ): Promise<AbpAuthResponse> {
    const { oAuthConfig } = this.environmentService.environment;

    // 前置校验
    if (!oAuthConfig?.issuer) {
      throw new Error('[ABP OAuth] 未配置 OIDC 授权地址（issuer）');
    }
    if (!oAuthConfig.clientId) {
      throw new Error('[ABP OAuth] 未配置客户端 ID（clientId）');
    }
    if (!oAuthConfig.scope) {
      throw new Error('[ABP OAuth] 未配置授权范围（scope）');
    }

    // 构建 Token 请求
    const tokenUrl = `${oAuthConfig.issuer}/connect/token`;
    const requestBody = new URLSearchParams({
      client_id: oAuthConfig.clientId,
      scope: oAuthConfig.scope,
      grant_type: grantType,
      ...parameters,
    });

    // 添加 client_secret（如果配置了）
    if (oAuthConfig.dummyClientSecret) {
      requestBody.append('client_secret', oAuthConfig.dummyClientSecret);
    }

    try {
      const response = await fetch(tokenUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          ...headers,
        },
        body: requestBody,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          `[ABP OAuth] Token 请求失败: ${data.error_description || data.error || '未知错误'}`
        );
      }

      // 构建 User 对象（对标 oidc-client-ts 规范）
      const user = this.buildUserFromTokenResponse(data);

      // 存储用户信息
      await this.userManager.storeUser(user);
      this.currentUser = user;

      console.log('[ABP OAuth] Token 获取成功', {
        grantType,
        hasAccessToken: !!user.access_token,
        hasRefreshToken: !!user.refresh_token,
        expiresIn: user.expires_at ? new Date(user.expires_at * 1000).toISOString() : 'N/A',
      });

      return data as AbpAuthResponse;
    } catch (error) {
      console.error('[ABP OAuth] Token 请求异常', error);
      throw error;
    }
  }

  /**
   * 登出系统
   * 
   * 【对标 Angular】AuthFlowStrategy.logout()
   * - 清除本地存储
   * - 清空内存状态
   * - 跳转登出页
   */
  async logout(queryParams?: LocationQuery): Promise<void> {
    console.log('[ABP OAuth] 开始登出流程');

    // 1️⃣ 停止自动刷新
    this.stopAutoRefresh();

    // 2️⃣ 清除"记住我"状态
    this.rememberMeService.remove();

    // 3️⃣ 清空内存状态
    this.currentUser = null;

    // 4️⃣ 清除本地存储（对标 oAuthService.logOut()）
    await this.userManager.removeUser();

    // 5️⃣ 跳转登出页
    await this.userManager.signoutRedirect({
      extraQueryParams: queryParams as Record<string, string>,
    });

    console.log('[ABP OAuth] 登出完成');
  }

  /**
   * 授权码流回调处理（/auth/callback）
   * 
   * 【对标 Angular】oAuthService.tryLogin()
   * - 从 URL 提取 code
   * - 兑换 access_token
   * - 初始化应用状态
   */
  async signinCallback(): Promise<void> {
    try {
      this.currentUser = await this.userManager.signinRedirectCallback();
      console.log('[ABP OAuth] 授权码回调成功', {
        isAuthenticated: this.isAuthenticated,
      });

      await this.handleAuthenticatedState();
    } catch (error) {
      console.error('[ABP OAuth] 授权码回调失败', error);
      throw error;
    }
  }

  /**
   * 静默续期回调处理（/auth/silent-renew）
   * 
   * 【对标 Angular】oAuthService.setupAutomaticSilentRefresh()
   */
  async silentCallback(): Promise<void> {
    try {
      await this.userManager.signinSilentCallback();
      this.currentUser = await this.userManager.getUser();
      console.log('[ABP OAuth] 静默续期回调成功');
    } catch (error) {
      console.error('[ABP OAuth] 静默续期回调失败', error);
      throw error;
    }
  }

  /**
   * 主动刷新 Token
   * 
   * 【对标 Angular】oAuthService.refreshToken()
   * - 优先使用 refresh_token
   * - 降级使用静默刷新（iframe）
   */
  async refreshToken(): Promise<AbpAuthResponse | void> {
    const refreshToken = this.getRefreshToken();

    if (!refreshToken) {
      console.warn('[ABP OAuth] 无 refresh_token，尝试静默刷新');
      return this.silentRefresh();
    }

    try {
      // 方式1：使用 refresh_token 刷新
      const user = await this.userManager.signinSilent();
      this.currentUser = user;

      console.log('[ABP OAuth] Token 刷新成功（refresh_token）', {
        expiresAt: user?.expires_at ? new Date(user.expires_at * 1000).toISOString() : 'N/A',
      });

      return undefined;
    } catch (error) {
      console.error('[ABP OAuth] refresh_token 刷新失败，降级到静默刷新', error);
      return this.silentRefresh();
    }
  }

  /**
   * 获取 AccessToken
   */
  getAccessToken(): string {
    return this.currentUser?.access_token || '';
  }

  /**
   * 获取 RefreshToken
   */
  getRefreshToken(): string {
    return this.currentUser?.refresh_token || '';
  }

  /**
   * 获取 Token 过期时间戳（毫秒）
   */
  getAccessTokenExpiration(): number {
    if (!this.currentUser?.expires_at) {
      return 0;
    }
    return this.currentUser.expires_at * 1000; // 秒 → 毫秒
  }

  // #endregion

  // #region 私有方法（内部实现细节）

  /**
   * 创建 UserManager 实例
   * 
   * 【对标 Angular】oAuthService.configure(oAuthConfig)
   */
  protected createUserManager(): UserManager {
    const { oAuthConfig } = this.environmentService.environment;

    // 核心配置校验
    if (!oAuthConfig?.issuer || !oAuthConfig.clientId || !oAuthConfig.scope) {
      throw new Error(
        '[ABP OAuth] OIDC 核心配置缺失（issuer/clientId/scope），请检查环境配置'
      );
    }

    const settings: UserManagerSettings = {
      authority: oAuthConfig.issuer,
      client_id: oAuthConfig.clientId,
      scope: oAuthConfig.scope,
      response_type: 'code',
      redirect_uri: `${window.location.origin}/auth/callback`,
      post_logout_redirect_uri: window.location.origin,
      silent_redirect_uri: `${window.location.origin}/auth/silent-renew`,
      automaticSilentRenew: false, // 手动控制刷新，更灵活
      loadUserInfo: true,
    };

    if (this.isBrowser) {
      // 使用 localStorage 存储状态，确保多标签页可共享状态
      // 默认的 sessionStorage 不支持跨标签页共享状态
      settings.monitorSession = true;  // 监听跨标签页登录状态变化
      settings.userStore = new WebStorageStateStore({ store: window.localStorage });
      settings.stateStore = new WebStorageStateStore({ store: window.localStorage });
    }

    return new UserManager(settings);
  }

  /**
   * 注册事件监听器
   * 
   * 【对标 Angular】oAuthService.events.subscribe()
   */
  protected registerEventListeners(): void {
    // 1️⃣ 监听静默刷新错误
    this.userManager.events.addSilentRenewError(async (error: Error) => {
      console.warn('[ABP OAuth] 静默续期失败', error);
      await this.handleTokenRefreshFailure();
    });

    // 2️⃣ 监听用户登出（跨标签页同步）
    this.userManager.events.addUserSignedOut(async () => {
      console.log('[ABP OAuth] 检测到用户登出事件');
      await this.logout();
    });

    // 3️⃣ 监听用户卸载
    this.userManager.events.addUserUnloaded(() => {
      console.log('[ABP OAuth] 用户实例已卸载');
      this.currentUser = null;
    });
  }

  /**
   * 处理已认证状态
   * 
   * 【对标 Angular】configState.refreshAppState()
   * - 注册 HTTP 拦截器
   * - 刷新应用配置
   */
  private async handleAuthenticatedState(): Promise<void> {
    // 1️⃣ 注册 Token 拦截器（延迟获取，避免循环引用）
    const oAuthApiInterceptor = useOAuthApiInterceptor();
    oAuthApiInterceptor.register();

    // 2️⃣ 刷新应用状态（权限、菜单、路由、配置）
    await this.configStateService.refreshAppState();

    console.log('[ABP OAuth] 应用状态初始化完成');
  }

  /**
   * 启动 Token 自动刷新机制
   * 
   * 【对标 Angular】setupAutomaticSilentRefresh()
   * - 在 Token 过期前 60 秒自动刷新
   * - 每分钟检查一次
   */
  private startAutoRefresh(): void {
    if (this.refreshTimerId) {
      console.debug('[ABP OAuth] 自动刷新定时器已存在，跳过');
      return;
    }

    const checkInterval = 60 * 1000; // 每分钟检查一次
    const refreshThreshold = 60; // 过期前 60 秒触发刷新

    this.refreshTimerId = window.setInterval(() => {
      if (!this.isAuthenticated) {
        console.debug('[ABP OAuth] 用户未登录，跳过自动刷新');
        return;
      }

      const expiresAt = this.getAccessTokenExpiration();
      const now = Date.now();
      const timeUntilExpiry = expiresAt - now;

      if (timeUntilExpiry > 0 && timeUntilExpiry < refreshThreshold * 1000) {
        console.log('[ABP OAuth] Token 即将过期，触发自动刷新', {
          expiresAt: new Date(expiresAt).toISOString(),
          timeUntilExpiry: `${Math.floor(timeUntilExpiry / 1000)}s`,
        });

        this.refreshToken().catch((error) => {
          console.error('[ABP OAuth] 自动刷新失败', error);
        });
      }
    }, checkInterval);

    console.log('[ABP OAuth] 自动刷新定时器已启动', {
      checkInterval: `${checkInterval / 1000}s`,
      refreshThreshold: `${refreshThreshold}s`,
    });
  }

  /**
   * 停止 Token 自动刷新
   */
  private stopAutoRefresh(): void {
    if (this.refreshTimerId) {
      clearInterval(this.refreshTimerId);
      this.refreshTimerId = null;
      console.log('[ABP OAuth] 自动刷新定时器已停止');
    }
  }

  /**
   * 静默刷新（iframe 方式）
   * 
   * 【对标 Angular】oAuthService.setupAutomaticSilentRefresh()
   */
  private async silentRefresh(): Promise<void> {
    try {
      const user = await this.userManager.signinSilent();
      this.currentUser = user;

      console.log('[ABP OAuth] 静默刷新成功', {
        expiresAt: user?.expires_at ? new Date(user.expires_at * 1000).toISOString() : 'N/A',
      });
    } catch (error) {
      console.error('[ABP OAuth] 静默刷新失败', error);
      await this.handleTokenRefreshFailure();
    }
  }

  /**
   * 处理 Token 刷新失败
   * 
   * 【对标 Angular】navigateToLogin()
   * - 清空登录态
   * - 跳转登录页
   */
  private async handleTokenRefreshFailure(): Promise<void> {
    console.warn('[ABP OAuth] Token 刷新失败，清空登录态并跳转登录页');

    // 清空状态
    this.currentUser = null;
    this.rememberMeService.remove();
    await this.userManager.removeUser();

    // 跳转登录页
    this.navigateToLogin();
  }

  /**
   * 从 Token 响应构建 User 对象
   * 
   * 【对标 oidc-client-ts】User 构造函数规范
   */
  private buildUserFromTokenResponse(data: any): User {
    // 空 UserProfile（密码模式无用户信息端点）
    const emptyProfile: UserProfile = {
      sub: '',
      iss: '',
      aud: '',
      exp: 0,
      iat: 0,
    };

    // 计算绝对过期时间戳
    const nowTimestamp = Math.floor(Date.now() / 1000);
    const expiresAt = data.expires_in ? nowTimestamp + data.expires_in : 0;

    return new User({
      access_token: data.access_token,
      id_token: data.id_token ?? '',
      refresh_token: data.refresh_token ?? '',
      token_type: data.token_type || 'Bearer',
      scope: data.scope ?? '',
      profile: emptyProfile,
      expires_at: expiresAt,
    });
  }

  // #endregion

    private get isBrowser(): boolean {
    return typeof window !== 'undefined';
  }
}

// #region 单例导出（符合 Vue3 组合式 API 规范）
let instance: AbpOAuthService | null = null;

/**
 * 获取 AbpOAuthService 单例
 * 
 * 【使用示例】
 * ```ts
 * import { useAbpAuthService } from '@artizan-abp/vue.oauth';
 * 
 * const authService = useAbpAuthService();
 * await authService.init();
 * ```
 */
export function useAbpAuthService(): AbpOAuthService {
  if (!instance) {
    instance = new AbpOAuthService();
  }
  return instance;
}
// #endregion
