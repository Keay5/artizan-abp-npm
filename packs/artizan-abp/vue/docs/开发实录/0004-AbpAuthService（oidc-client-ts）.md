# AbpAuthService 最终无报错稳定版（oidc\-client\-ts@3\.5\.0 官方规范）

**文件路径：artizan\-abp/vue/oauth/src/lib/services/abp\-auth\.service\.ts**

**适配环境：**TS6\.0 \+ moduleResolution: bundler \+ tsup \+ oidc\-client\-ts@3\.5\.0

## 最终完整源码（你的最新定稿版）

```typescript
import type { LocationQuery } from 'vue-router';
import { UserManager, User, UserProfile } from 'oidc-client-ts';
import { useEnvironmentService, useConfigStateService } from '@artizan-abp/vue.core';
import type { IAuthService, LoginParams, AbpAuthResponse } from '@artizan-abp/vue.core';
import { useRememberMeService } from './remember-me.service';

/**
 * ABP OIDC 认证服务
 * 100%对齐 oidc-client-ts 官方最新类型与API规范
 * 双登录模式、记住我、自定义redirectUrl+固定首页兜底、多语言、静默续期完整闭环
 * 完全适配ABP官方架构，无私有API、无违规赋值
 */
// 【可自定义】全局固定首页兜底路径，按需修改此处即可全局生效
const DEFAULT_HOME_PATH = '/';

export class AbpAuthService implements IAuthService {
  protected readonly configState = useConfigStateService();
  protected readonly envService = useEnvironmentService();
  protected readonly rememberMeService = useRememberMeService();

  // OIDC 核心实例（官方标准类型）
  protected userManager: UserManager;
  protected currentUser: User | null = null;

  constructor() {
    this.userManager = this.createUserManager();
    this.registerSilentRenewEvent();
  }

  // #region 基础属性实现（严格对齐IAuthService接口）
  get oidc(): boolean {
    return true;
  }

  set oidc(_value: boolean) {}

  get isInternalAuth(): boolean {
    // 开启内网密码表单登录，对齐ABP架构设计
    return true;
  }

  get isAuthenticated(): boolean {
    // 双重校验：存在用户实例 + token未过期
    return !!this.currentUser && !this.currentUser.expired;
  }
  // #endregion

  // #region 初始化 & UserManager 官方实例创建
  /**
   * 创建标准化OIDC UserManager
   */
  protected createUserManager(): UserManager {
    const { oAuthConfig } = this.envService.environment;

    // 核心配置非空守卫，杜绝undefined报错
    if (!oAuthConfig?.issuer || !oAuthConfig.clientId || !oAuthConfig.scope) {
      throw new Error('[ABP OIDC-Auth Service] 核心OIDC配置缺失(issuer/clientId/scope)，请检查环境配置');
    }

    return new UserManager({
      authority: oAuthConfig.issuer,
      client_id: oAuthConfig.clientId,
      scope: oAuthConfig.scope,
      response_type: 'code',
      redirect_uri: `${window.location.origin}/auth/callback`,
      post_logout_redirect_uri: window.location.origin,
      silent_redirect_uri: `${window.location.origin}/auth/silent-renew`,
      automaticSilentRenew: true,
      loadUserInfo: true,
    });
  }

  /**
   * 应用初始化认证
   * 页面刷新、应用启动自动恢复本地登录态
   */
  async init(): Promise<void> {
    // 从官方存储中恢复用户实例
    this.currentUser = await this.userManager.getUser();
    // 监听用户异地登出事件
    this.userManager.events.addUserSignedOut(() => this.logout());
    // 严格匹配官方异步回调类型
    this.userManager.events.addUserUnloaded(async () => {
      this.currentUser = null;
    });
  }

  /**
   * 注册静默续期异常监听
   * 适配官方SilentRenewErrorCallback回调类型
   */
  protected registerSilentRenewEvent(): void {
    this.userManager.events.addSilentRenewError(async (error) => {
      console.warn('[ABP OIDC-Auth Service] 静默续期失败，即将清空登录态并登出', error);
      await this.logout();
    });
  }
  // #endregion

  // #region 标准OIDC授权码模式（跳转统一登录页）
  /**
   * 跳转第三方统一登录页，携带自定义参数
   * 适配多语言缓存逻辑
   */
  navigateToLogin(queryParams?: LocationQuery): void {
    // 缓存当前语言，适配授权流程多语言同步
    const currentCulture = this.configState.getDeep('localization.currentCulture.cultureName');
    if (currentCulture) {
      this.configState.uiCultureFromAuthCodeFlow = currentCulture;
    }

    // 官方标准跳转方法
    this.userManager.signinRedirect({
      extraQueryParams: queryParams as Record<string, string>,
    });
  }

  /**
   * 授权登录回调处理 /auth/callback
   * 完全对齐官方signinRedirectCallback返回值
   */
  async signinCallback(): Promise<void> {
    this.currentUser = await this.userManager.signinRedirectCallback();
  }

  /**
   * 静默续期回调处理 /auth/silent-renew
   * 严格对齐官方类型：signinSilentCallback返回Promise<void>
   * 执行回调后主动刷新内存用户态，保证数据同步
   */
  async silentCallback(): Promise<void> {
    await this.userManager.signinSilentCallback();
    this.currentUser = await this.userManager.getUser();
  }
  // #endregion

  // #region 密码模式登录（内网表单登录，100%官方合规）
  /**
   * 通用授权模式登录实现
   * 适配标准OAuth2密码模式，无私有API、无类型违规
   * 完全对齐 oidc-client-ts 最新规范
   */
  async loginUsingGrant(
    grantType: string,
    parameters: Record<string, any>,
    headers?: Record<string, string>,
  ): Promise<AbpAuthResponse> {
    const { oAuthConfig } = this.envService.environment;
    // 前置非空守卫，修复issuer未定义报错
    if (!oAuthConfig?.issuer) {
      throw new Error('[ABP OIDC-Auth Service] 未配置OIDC授权地址（issuer）');
    }

    // 标准OAuth2 Token请求，对齐RFC6749规范
    const res = await fetch(`${oAuthConfig.issuer}/connect/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        ...headers,
      },
      body: new URLSearchParams({
        client_id: oAuthConfig.clientId!,
        scope: oAuthConfig.scope!,
        grant_type: grantType,
        ...parameters,
      }),
    });

    const data = await res.json();

    // 统一异常处理
    if (!res.ok) {
      throw new Error(`[ABP OIDC-Auth Service] ${data.error_description || '账号密码登录失败，请重试'}`);
    }

    // 密码模式无真实用户信息，使用官方 UserProfile 填充必填字段
    // 无 any、无类型逃逸、完全通过TS严格校验
    const emptyProfile: UserProfile = {
      sub: '',
      iss: '',
      aud: '',
      exp: 0,
      iat: 0
    };

    // 【关键BUG修复】
    // oidc-client-ts User 构造器不支持 expires_in(剩余秒数)
    // 仅支持 expires_at(绝对时间戳)，做好空值容错防止报错
    const nowTimestamp = Math.floor(Date.now() / 1000);
    const expiresAt = data.expires_in ? (nowTimestamp + data.expires_in) : 0;

    // 完全官方合法参数，无非法字段、无TS报错
    const user = new User({
      access_token: data.access_token,
      id_token: data.id_token ?? '',
      refresh_token: data.refresh_token ?? '',
      token_type: data.token_type || 'Bearer',
      scope: data.scope ?? '',
      profile: emptyProfile,
      expires_at: expiresAt,
    });

    // 官方唯一合法持久化方式：storeUser 存储标准User实例
    await this.userManager.storeUser(user);
    // 同步内存用户态
    this.currentUser = user;

    return data as AbpAuthResponse;
  }

  /**
   * 密码模式表单登录封装（对外暴露业务登录方法）
   * 优先级：传入redirectUrl > 全局固定默认首页
   */
  async login(params: LoginParams): Promise<void> {
    const { username, password, rememberMe, redirectUrl } = params;

    // 调用标准密码授权模式
    await this.loginUsingGrant('password', {
      username,
      password,
      remember_me: rememberMe,
    });

    // 持久化记住我状态
    this.rememberMeService.set(!!rememberMe);

    // 优先跳转自定义回跳地址，无参数则跳转全局固定首页
    window.location.href = redirectUrl || `${window.location.origin}${DEFAULT_HOME_PATH}`;
  }
  // #endregion

  // #region Token 读取 & 刷新 & 过期管理
  /**
   * 获取当前有效AccessToken
   */
  getAccessToken(): string {
    return this.currentUser?.access_token || '';
  }

  /**
   * 获取刷新Token
   */
  getRefreshToken(): string {
    return this.currentUser?.refresh_token || '';
  }

  /**
   * 获取Token过期时间戳
   */
  getAccessTokenExpiration(): number {
    if (!this.currentUser?.expires_at) return 0;
    return this.currentUser.expires_at * 1000;
  }

  /**
   * 主动刷新Token（适配长效/短效Token）
   * 对齐官方signinSilent静默刷新逻辑
   */
  async refreshToken(): Promise<AbpAuthResponse | void> {
    const refreshToken = this.getRefreshToken();
    if (!refreshToken) return;

    try {
      const user = await this.userManager.signinSilent();
      this.currentUser = user;
    } catch (error) {
      // 刷新失败清空登录态，防止无效缓存
      console.warn('[ABP OIDC-Auth Service] Token刷新失败', error);
      await this.logout();
    }
  }
  // #endregion

  // #region 标准化登出逻辑
  /**
   * 完整登出流程：清空缓存、清空内存、跳转登出页
   * 对齐官方signoutRedirect登出规范
   */
  async logout(queryParams?: LocationQuery): Promise<void> {
    // 清空记住我状态
    this.rememberMeService.remove();
    // 清空内存用户实例
    this.currentUser = null;
    // 清除官方本地存储的用户缓存
    await this.userManager.removeUser();
    // 跳转统一登出页面
    await this.userManager.signoutRedirect({
      extraQueryParams: queryParams as Record<string, string>,
    });
  }
  // #endregion
}

// 全局单例导出（符合Vue3组合式API规范）
let instance: AbpAuthService | null = null;
export function useAbpAuthService() {
  if (!instance) {
    instance = new AbpAuthService();
  }
  return instance;
}

```

> （注：文档部分内容可能由 AI 生成）
