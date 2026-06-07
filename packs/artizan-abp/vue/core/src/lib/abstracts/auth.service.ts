// 修复：VueRouter 无 RouteLocationQuery 导出，使用原生查询参数类型
import type { LocationQuery } from 'vue-router';
import type { LoginParams } from '../models/auth';
import type { AbpAuthResponse } from './auth-response.model';

/**
 * 认证服务抽象接口
 * 对应 Angular: IAuthService
 * 【架构规范】所有认证实现类（Oidc/内部登录）必须完全实现此接口
 */
export interface IAuthService {
  /** 是否为 OIDC 认证模式 */
  oidc: boolean;

  /** 是否为系统内部账号密码登录模式 */
  readonly isInternalAuth: boolean;

  /** 是否存在有效登录态 */
  readonly isAuthenticated: boolean;

  /**
   * 应用初始化认证
   * 用途：页面刷新、应用启动时恢复登录态、初始化认证信息
   */
  init(): Promise<void>;

  /**
   * 登出系统
   * @param queryParams 登出跳转携带参数
   */
  logout(queryParams?: LocationQuery): Promise<void>;

  /**
   * 跳转登录页（OIDC 授权码模式专用）
   * @param queryParams 跳转携带参数
   */
  navigateToLogin(queryParams?: LocationQuery): void;

  /**
   * 密码模式登录（账号密码表单登录）
   * @param params 登录参数：账号、密码、记住我等
   */
  login(params: LoginParams): Promise<void>;

  /**
   * 通用授权模式登录
   * 支持：password / client_credentials / 自定义授权模式
   * @param grantType 授权类型
   * @param parameters 接口参数
   * @param headers 自定义请求头
   */
  loginUsingGrant(
    grantType: string,
    parameters: Record<string, any>,
    headers?: Record<string, string>,
  ): Promise<AbpAuthResponse>;

  /** 获取 AccessToken 过期时间戳 */
  getAccessTokenExpiration(): number;

  /** 获取当前 RefreshToken */
  getRefreshToken(): string;

  /** 获取当前有效 AccessToken */
  getAccessToken(): string;

  /** 主动刷新 Token */
  refreshToken(): Promise<AbpAuthResponse | void>;
}

/**
 * 基础认证服务（默认空兜底实现）
 * 对应 Angular: AuthService
 * 【设计目的】
 * 1. 项目默认兜底服务，避免空指针报错
 * 2. 强制提示开发者必须接入 OIDC 认证实现
 * 3. 统一全局服务注入规范
 * 【规则】业务中永远使用 OidcAuthService 重写此服务能力
 */
export class AuthService implements IAuthService {
  /** 统一未实现提示 */
  private throwUnimplementedError(): never {
    throw new Error('[ABP-Auth] 未实现认证服务，请配置 OIDC 认证！');
  }

  get oidc(): boolean {
    return false;
  }

  set oidc(_value: boolean) {
    // 空实现：兜底兼容接口
  }

  get isInternalAuth(): boolean {
    return false;
  }

  get isAuthenticated(): boolean {
    return false;
  }

  init(): Promise<void> {
    return Promise.resolve();
  }

  login(_params: LoginParams): Promise<void> {
    this.throwUnimplementedError();
  }

  logout(_queryParams?: LocationQuery): Promise<void> {
    this.throwUnimplementedError();
  }

  navigateToLogin(_queryParams?: LocationQuery): void {
    // 空兜底
  }

  loginUsingGrant(
    _grantType: string,
    _parameters: Record<string, any>,
    _headers?: Record<string, string>,
  ): Promise<AbpAuthResponse> {
    this.throwUnimplementedError();
  }

  getAccessTokenExpiration(): number {
    return 0;
  }

  getRefreshToken(): string {
    return '';
  }

  getAccessToken(): string {
    return '';
  }

  refreshToken(): Promise<AbpAuthResponse | void> {
    return Promise.resolve();
  }
}

// -----------------------------------------------------------------------------
// 单例模式（全局统一服务实例）
// -----------------------------------------------------------------------------
let instance: AuthService | null = null;

export function useAuthService(): AuthService {
  if (!instance) {
    instance = new AuthService();
  }
  return instance;
}