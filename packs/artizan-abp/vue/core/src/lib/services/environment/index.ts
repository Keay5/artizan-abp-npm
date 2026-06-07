import { computed, ComputedRef, readonly } from 'vue';
import { InternalStore } from '../../utils/internal-store';
import { Apis, Environment } from '../../models/environment';

/**
 * 辅助函数：根据 API 名称获取对应 url
 * 规则：
 * 1. 传入 key → 取 apis[key] 的 url
 * 2. 未传入 key 或找不到 → 使用 default 的 url
 *
 * @param key API 名称（如：account、identity）
 * @returns 对应的 API 地址
 *
 * 示例：
 * mapToApiUrl('account')(apis)
 */
const mapToApiUrl = (key: string | undefined) => (apis: Apis) =>
  ((key && apis[key]) || apis.default)?.url || apis.default?.url;

/**
 * 辅助函数：标准化 issuer 地址（确保以 / 结尾）
 * 避免拼接地址时出现双斜杠 // 问题
 *
 * @param issuer 授权地址
 * @returns 标准化后的地址
 *
 * 示例：
 * mapToIssuer('https://auth.test.com') → 'https://auth.test.com/'
 */
const mapToIssuer = (issuer: string | undefined) => {
  if (!issuer) {
    return issuer;
  }
  return issuer.endsWith('/') ? issuer : issuer + '/';
};

/**
 * 【全局环境配置服务】EnvironmentService
 * 作用：全局管理应用环境变量（API地址、认证配置、应用信息、远程配置）
 * 特点：
 * - 响应式状态
 * - 只读保护
 * - 单例模式
 * - 基于 InternalStore 实现
 */
export class EnvironmentService {
  /** 内部状态存储（基于 InternalStore） */
  private readonly store: InternalStore<Environment>;

  constructor() {
    // 初始化状态存储
    this.store = new InternalStore({} as Environment);
  }

  /**
   * 设置完整环境配置（全量覆盖）
   * 通常在应用启动时（main.ts）调用
   *
   * @param environment 完整环境配置
   *
   * 示例：
   * service.setState(environment)
   */
  setState(environment: Environment) {
    this.store.set(environment);
  }

  /**
   * 获取【完整只读】环境配置（响应式）
   * 外部只能读取，不能直接修改
   */
  get environment(): Readonly<Environment> {
    console.log('[ABP EnvironmentService]', 'EnvironmentService.store.state:', this.store.stateValue);
    return this.store.stateValue as Readonly<Environment>;
  }

  /**
   * 获取【响应式】API 地址
   * 根据传入的服务名自动匹配，未匹配则返回默认地址
   * 
   * 【关键修复】
   * 使用 stateValue 而非 state，避免 DeepReadonly 代理导致的属性访问问题
   * stateValue 返回原始值（非只读代理），确保属性访问正常
   *
   * @param key API 服务名（如 default、account、identity）
   * @returns 响应式 URL 地址
   *
   * 示例：
   * const apiUrl = service.getApiUrl$('default')
   * const accountUrl = service.getApiUrl$('account')
   */
  getApiUrl$(key: string | undefined): ComputedRef<string | undefined> {
    return computed(() => {
      
      // 注意：此处使用 stateValue 而非 state，避免 DeepReadonly 代理导致的属性访问问题
      // this.store.state返回的是 DeepReadonly<Environment>
      const stateValue = this.store.stateValue;
      // console.log('[ABP EnvironmentService.getApiUrl$]:', {
      //   key,
      //   hasStateValue: !!stateValue,
      //   stateValueType: typeof stateValue,
      //   stateValueKeys: stateValue ? Object.keys(stateValue) : [],
      //   apisExists: stateValue ? 'apis' in stateValue : false,
      //   apisValue: stateValue?.apis,
      //   apisType: typeof stateValue?.apis,
      // });
      
      // ✅ 使用 stateValue 获取原始值，避免 readonly 代理问题
      const apis = stateValue?.apis;
      
      if (!apis) {
        console.warn('[ABP EnvironmentService] getApiUrl$() -> APIs configuration is missing:', {
          hasState: !!stateValue,
          keys: stateValue ? Object.keys(stateValue) : [],
        });
        return undefined;
      }
      
      const result = mapToApiUrl(key)(apis);
      //console.log('[ABP EnvironmentService] getApiUrl$() -> result:', { key, result });
      
      return result;
    });
  }

  /**
   * 获取【响应式】认证中心地址（issuer）
   * 自动标准化结尾斜杠 /
   */
  get issuer$(): ComputedRef<string | undefined> {
    return computed(() => {
      const issuer = this.store.state?.oAuthConfig?.issuer;
      return mapToIssuer(issuer);
    });
  }

  /**
   * 获取【响应式】模拟登录配置（Impersonation）
   * 用于管理员模拟用户/租户登录
   */
  get impersonation$(): ComputedRef<unknown> {
    return computed(() => {
      return this.store.state?.oAuthConfig?.impersonation || {};
    });
  }
}

// 单例实例（全局唯一）
let instance: EnvironmentService | null = null;

/**
 * 获取全局唯一的环境服务实例（单例模式）
 * 确保整个应用只使用一个 EnvironmentService
 */
export function useEnvironmentService(): EnvironmentService {
  if (!instance) {
    instance = new EnvironmentService();
  }
  return instance;
}