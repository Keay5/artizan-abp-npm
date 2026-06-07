import axios, { AxiosInstance } from 'axios';
import { EnvironmentService, useEnvironmentService } from '../environment';
import { HttpErrorReporterService } from './http-error-reporter.service';
import { isUndefinedOrEmptyString } from '../../utils/common-utils';
import { useHttpErrorReporterService } from './http-error-reporter.service';
import {
  HttpRequestConfig,
  HttpInterceptors,
  HttpServiceInterceptors,
} from './types';

/**
 * 全局 HTTP 请求服务（Vue 企业版）
 * 对应 Angular：RestService
 * 双实例隔离：internal(业务) / external(第三方)
 */
export class HttpService {
  // ====================== 实例定义 ======================
  /** 内部业务请求实例（自动带 Token、多语言、统一拦截） */
  private readonly internalHttp: AxiosInstance;
  /** 外部第三方请求实例（无业务头、无强制拦截） */
  private readonly externalHttp: AxiosInstance;

  /** 环境服务（单例） */
  private readonly environmentService: EnvironmentService;
  /** 错误报告服务（单例） */
  private readonly httpErrorReporter: HttpErrorReporterService;

  // ====================== 全局静态拦截器（可外部配置） ======================
  /**
   * 全局拦截器配置（双实例完全隔离）
   * @示例 HttpService.interceptors.internal.request = { ... }
   */
  static interceptors: HttpServiceInterceptors = {
    internal: {},
    external: {},
  };

  /**
   * 构造 → 全局单例
   */
  constructor() {
    // 获取全局单例服务
    this.environmentService = useEnvironmentService();
    this.httpErrorReporter = useHttpErrorReporterService();

    // 创建双 Axios 实例
    this.internalHttp = axios.create();
    this.externalHttp = axios.create();

    // 安装各自独立的拦截器
    this.setupInterceptors(this.internalHttp, HttpService.interceptors.internal);
    this.setupInterceptors(this.externalHttp, HttpService.interceptors.external);
  }

  // ====================== 拦截器安装（核心） ======================
  /**
   * 给 Axios 实例安装拦截器
   * @param instance Axios 实例
   * @param interceptors 拦截器配置
   * @示例 setupInterceptors(axios.create(), { request: {...} })
   */
  private setupInterceptors(
    instance: AxiosInstance,
    interceptors: HttpInterceptors
  ): void {
    const { request, response } = interceptors;

    // 安装请求拦截器
    if (request) {
      instance.interceptors.request.use(
        request.onFulfilled || ((c) => c),
        request.onRejected || ((e) => Promise.reject(e)),
        request.options
      );
    }

    // 安装响应拦截器
    if (response) {
      instance.interceptors.response.use(
        response.onFulfilled || ((r) => r),
        response.onRejected || ((e) => Promise.reject(e))
      );
    }
  }

  // ====================== 工具方法 ======================
  /**
   * 根据 apiName 获取环境基础 URL
   * 
   * 【重要】
   * 每次请求时动态获取，确保 EnvironmentService 已被初始化
   * 避免在构造函数中缓存导致获取到空值
   * 
   * @param apiName 环境配置中的 API 名称
   * @return 基础域名 https://api.xxx.com
   * @throws {Error} 如果环境未初始化
   */
  protected getApiBaseUrl(apiName?: string): string {
    // 每次都重新获取，确保拿到最新的配置
    const apiUrl = this.environmentService.getApiUrl$(apiName).value;
    
    // API URL 为空时输出生产级警告日志
    if (!apiUrl) {
      const apiLabel = apiName ? `[${apiName}]` : 'default';
      console.warn(
        `[ABP HttpService] ⚠️ The base API URL for ${apiLabel} is empty!`,
        '\nPlease ensure EnvironmentService.setState() is called before making ABP HTTP-Service requests.',
        '\nPossible causes: app initialization incomplete, environment config lost, or invalid apiName.'
      );
    }
    
    return apiUrl ?? '';
  }

  /**
   * 统一错误处理
   */
  protected handleError(error: unknown): Promise<never> {
    this.httpErrorReporter.reportError(error);
    return Promise.reject(error);
  }

  /**
   * 过滤空参数（null/undefined/空字符串不发送）
   * @示例 { name: '', age: null } → {}
   */
  private filterRequestParams(params?: Record<string, any>) {
    if (!params) return undefined;

    return Object.entries(params).reduce((acc, [key, value]) => {
      if (isUndefinedOrEmptyString(value)) return acc;
      acc[key] = value;
      return acc;
    }, {} as Record<string, any>);
  }

  /**
   * 移除 URL 中重复斜杠 //
   * @示例 https://api.com//user → https://api.com/user
   */
  private normalizeUrl(url: string): string {
    return url.replace(/([^:]\/)\/+/g, '$1');
  }

  // ====================== 核心请求方法 ======================
  /**
   * 🔥 统一请求入口（支持所有 Axios 能力 + 业务扩展）
   * @param config 请求配置（继承 Axios 全部能力）
   * @returns 业务数据 / 完整响应体
   *
   * @示例1：基础业务请求
   * request({ url: '/api/user', method: 'get', apiName: 'default' })
   *
   * @示例2：带自定义头 + 取消请求
   * request({ url: '/api', headers: { a:1 }, signal: controller.signal })
   */
  async request<R = any>(config: HttpRequestConfig): Promise<R> {
    try {
      // 1. 解构业务配置
      const { apiName, skipAddingHeader, skipHandleError, observe, ...axiosConfig } = config;

      // 2. 获取基础URL并拼接完整请求地址
      const baseUrl = this.getApiBaseUrl(apiName);
      const finalUrl = this.normalizeUrl(baseUrl + (axiosConfig.url || ''));

      // 3. 过滤空查询参数
      const filteredParams = this.filterRequestParams(axiosConfig.params);

      // 4. 选择请求实例
      const httpInstance = skipAddingHeader ? this.externalHttp : this.internalHttp;

      // 5. 发送请求
      const response = await httpInstance.request({
        ...axiosConfig,
        url: finalUrl,
        params: filteredParams,
      });

      // 6. 根据 observe 模式返回对应格式
      if (observe === 'response') {
        return response as R;
      }
      return response.data as R;

    } catch (err) {
      // 7. 错误处理
      if (config.skipHandleError) {
        return Promise.reject(err);
      }
      return this.handleError(err);
    }
  }
}

// ====================== 单例模式（统一风格） ======================
let instance: HttpService | null = null;

/**
 * 获取全局唯一 HTTP 服务实例
 */
export function useHttpService(): HttpService {
  if (!instance) {
    instance = new HttpService();
  }
  return instance;
}