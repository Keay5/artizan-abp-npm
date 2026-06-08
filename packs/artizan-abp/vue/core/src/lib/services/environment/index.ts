import { computed, ComputedRef } from 'vue';
import { InternalStore } from '../../utils/internal-store';
import { Apis, Environment } from '../../models/environment';

/**
 * 辅助函数：根据 API 名称获取对应 url
 */
const mapToApiUrl = (key: string | undefined) => (apis: Apis) =>
  ((key && apis[key]) || apis.default)?.url || apis.default?.url;

/**
 * 辅助函数：标准化 issuer 地址（确保以 / 结尾）
 */
const mapToIssuer = (issuer: string | undefined) => {
  if (!issuer) {
    return issuer;
  }
  return issuer.endsWith('/') ? issuer : issuer + '/';
};

/**
 * 【全局环境配置服务】EnvironmentService
 * 管理应用环境变量（API地址、认证配置、应用信息、远程配置）
 */
export class EnvironmentService {
  /** 内部状态存储 */
  private readonly store: InternalStore<Environment>;

  constructor() {
    this.store = new InternalStore({} as Environment);
  }

  /**
   * 设置完整环境配置（全量覆盖）
   * @param environment 完整环境配置
   */
  setState(environment: Environment) {
    this.store.set(environment);
  }

  /**
   * 获取完整只读环境配置（响应式）
   */
  get environment(): Readonly<Environment> {
    console.log('[ABP EnvironmentService]', 'EnvironmentService.store.state:', this.store.state);
    return this.store.state as Readonly<Environment>;
  }

  /**
   * 获取响应式 API 地址
   * @param key API 服务名（如 default、account、identity）
   * @returns 响应式 URL 地址
   */
  getApiUrl$(key: string | undefined): ComputedRef<string | undefined> {
    return computed(() => {
      const apis = this.store.state?.apis;
      
      if (!apis) {
        console.warn('[ABP EnvironmentService] getApiUrl$() -> APIs configuration is missing');
        return undefined;
      }
      
      return mapToApiUrl(key)(apis);
    });
  }

  /**
   * 获取响应式认证中心地址（issuer）
   */
  get issuer$(): ComputedRef<string | undefined> {
    return computed(() => {
      const issuer = this.store.state?.oAuthConfig?.issuer;
      return mapToIssuer(issuer);
    });
  }

  /**
   * 获取响应式模拟登录配置（Impersonation）
   */
  get impersonation$(): ComputedRef<unknown> {
    return computed(() => {
      return this.store.state?.oAuthConfig?.impersonation || {};
    });
  }
}

// 单例实例
let instance: EnvironmentService | null = null;

/**
 * 获取全局唯一的环境服务实例
 */
export function useEnvironmentService(): EnvironmentService {
  if (!instance) {
    instance = new EnvironmentService();
  }
  return instance;
}