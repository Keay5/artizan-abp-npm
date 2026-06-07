import type {
  AxiosRequestConfig,
  AxiosResponse,
  AxiosError,
  InternalAxiosRequestConfig,
  AxiosInterceptorOptions
} from 'axios';

/**
 * HTTP 请求方法类型（标准 REST 方法）
 * 示例：'get' | 'post' | 'put' | 'delete'
 */
export type HttpMethod = 'get' | 'post' | 'put' | 'delete' | 'patch' | 'head' | 'options';

/**
 * 响应数据格式类型
 * 示例：'json' 自动解析JSON | 'text' 纯文本 | 'blob' 文件流
 */
export type HttpResponseType = 'json' | 'text' | 'blob' | 'arraybuffer';

/**
 * 响应返回模式（控制返回内容结构）
 * - body：只返回业务数据（默认）
 * - response：返回完整 AxiosResponse 对象（包含 headers/status）
 */
export type HttpObserveType = 'body' | 'response';

// -----------------------------------------------------------------------------
// 🔥 【全局最优】请求配置类型
// 继承 AxiosRequestConfig → 拥有 Axios 100% 原生配置能力
// 扩展业务字段 → 支持多域名/行为控制/错误处理
// 示例：{ url: '/api/user', apiName: 'identity', method: 'post', data: {} }
// -----------------------------------------------------------------------------
export interface HttpRequestConfig<TBody = any>
  extends Partial<AxiosRequestConfig<TBody>> {
  /** 【业务】API 名称，用于从环境配置中获取对应基础域名 */
  apiName?: string;
  /** 【业务】是否跳过全局错误处理 */
  skipHandleError?: boolean;
  /** 【业务】是否跳过自动添加 Token/语言等默认请求头 */
  skipAddingHeader?: boolean;
  /** 【业务】控制响应返回模式 */
  observe?: HttpObserveType;
}

// -----------------------------------------------------------------------------
// 🔥 请求拦截器类型（严格匹配 Axios 内部类型 · 零报错）
// 示例使用：{ onFulfilled: (config) => { config.headers.token = 'xxx'; return config } }
// -----------------------------------------------------------------------------
export interface HttpRequestInterceptor {
  onFulfilled?: (config: InternalAxiosRequestConfig) => InternalAxiosRequestConfig | Promise<InternalAxiosRequestConfig>;
  onRejected?: (error: AxiosError) => any;
  options?: AxiosInterceptorOptions;
}

// -----------------------------------------------------------------------------
// 🔥 响应拦截器类型
// 示例使用：{ onRejected: (err) => { if(err.status===401) 跳转登录 } }
// -----------------------------------------------------------------------------
export interface HttpResponseInterceptor {
  onFulfilled?: (response: AxiosResponse) => AxiosResponse | Promise<AxiosResponse>;
  onRejected?: (error: AxiosError) => any;
  options?: AxiosInterceptorOptions;
}

/** 单组拦截器（请求 + 响应） */
export interface HttpInterceptors {
  request?: HttpRequestInterceptor;
  response?: HttpResponseInterceptor;
}

/**
 * 双实例拦截器（完全隔离）
 * - internal：内部业务接口（带Token、统一拦截）
 * - external：外部第三方接口（无业务头、无强制拦截）
 */
export interface HttpServiceInterceptors {
  internal: HttpInterceptors;
  external: HttpInterceptors;
}