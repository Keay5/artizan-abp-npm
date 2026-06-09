// src/models/environment.ts

/**
 * 全局环境配置（Vue/Vite 版）
 * 对应：.env、environment.ts、动态远程配置
 * 对应 ABP 架构：EnvironmentState / ConfigStateService
 */
export interface Environment {
  /** API 服务配置（多服务、多模块） */
  apis: Apis;

  /** 应用基础信息 */
  application: ApplicationInfo;

  /** 是否开发环境热更新（HMR） */
  hmr?: boolean;

  /** 是否测试环境 */
  test?: boolean;

  /** 国际化/本地化配置 */
  localization?: {
    defaultResourceName?: string;
  };

  /** OAuth2 认证配置（Vue 通用版） */
  oAuthConfig?: OAuthConfig & {
    impersonation?: Impersonation;
    ssrAuthorizationUrl?: string;
  };

  /** 是否生产环境 */
  production: boolean;

  /** 远程动态配置 */
  remoteEnv?: RemoteEnv;

  /** 应用是否在 SSR 环境下启动 */
  appstartedWithSSR?: boolean;

  /** 允许扩展任意自定义配置 */
  [key: string]: unknown;
}

/**
 * 应用基础信息
 */
export interface ApplicationInfo {
  name: string;
  baseUrl?: string;
  logoUrl?: string;
}

/**
 * 扩展属性：允许添加任意字符串字段
 */
export interface HasAdditional {
  [key: string]: string;
}

/**
 * API 配置项
 */
export interface ApiConfig extends Partial<HasAdditional> {
  url: string;
  rootNamespace?: string;
}

/**
 * 多 API 集合
 * default 为必填默认配置
 * 其他可自定义：account / identity / workflow 等
 */
export interface Apis {
  [key: string]: Partial<ApiConfig>;
  default: ApiConfig;
}

/**
 * 远程环境合并函数类型
 */
export type CustomMergeFn = (
  localEnv: Partial<Environment>,
  remoteEnv: unknown
) => Environment;

/**
 * 远程环境配置
 */
export interface RemoteEnv {
  url: string;
  mergeStrategy: 'deepmerge' | 'overwrite' | CustomMergeFn;
  method?: string;
  headers?: Record<string, string>;
}

/**
 * 模拟登录（管理员模拟用户/租户）
 */
export interface Impersonation {
  tenantImpersonation?: boolean;
  userImpersonation?: boolean;
}

/**
 * Vue 通用 OAuth2 配置（不依赖 angular-oauth2-oidc）
 */
export interface OAuthConfig {
  issuer?: string;
  clientId?: string;
  dummyClientSecret?: string;
  scope?: string;
  responseType?: string;
  redirectUri?: string;
  showDebugInformation?: boolean;
  [key: string]: unknown;
}