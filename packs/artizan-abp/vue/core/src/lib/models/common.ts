//import { EventEmitter, Type } from '@angular/core';
// import { Routes } from '@angular/router';
//import { Subject } from 'rxjs';
//import { eLayoutType } from '../enums/common';
import { Environment } from './environment';

export namespace ABP {
  export interface Root {
    environment: Partial<Environment>;
    registerLocaleFn: (locale: string) => Promise<any>;
    skipGetAppConfiguration?: boolean;
    skipInitAuthService?: boolean;
    sendNullsAsQueryParam?: boolean;
    tenantKey?: string;
    localizations?: Localization[];
    othersGroup?: string;
    dynamicLayouts?: Map<string, string>;
    disableProjectNameInTitle?: boolean;
    uiLocalization?: UILocalizationOptions;
  }

  export interface UILocalizationOptions {
    /**
     * Enable UI localization feature
     * When enabled, localization files are automatically loaded based on selected language
     * Files should be located at: {basePath}/{culture}.json
     * Example: /assets/localization/en.json
     * JSON format: { "ResourceName": { "Key": "Value" } }
     * Merges with backend localizations (UI > Backend priority)
     */
    enabled?: boolean;
    /**
     * Base path for localization JSON files
     * Default: '/assets/localization'
     * Files should be located at: {basePath}/{culture}.json
     * Example: /assets/localization/en.json
     */
    basePath?: string;
  }

  export interface Child {
    localizations?: Localization[];
  }

  export interface Localization {
    culture: string;
    resources: LocalizationResource[];
  }

  export interface LocalizationResource {
    resourceName: string;
    texts: Record<string, string>;
  }

  export interface HasPolicy {
    requiredPolicy?: string;
  }

//   export interface Test extends Partial<Root> {
//     baseHref?: string;
//     listQueryDebounceTime?: number;
//     routes?: Routes;
//   }

  export type PagedResponse<T> = {
    totalCount: number;
  } & PagedItemsResponse<T>;

  export interface PagedItemsResponse<T> {
    items: T[];
  }

  export interface PageQueryParams {
    filter?: string;
    sorting?: string;
    skipCount?: number;
    maxResultCount?: number;
  }

  export interface Lookup {
    id: string;
    displayName: string;
  }

  export interface Nav {
    name: string;
    parentName?: string;
    requiredPolicy?: string;
    order?: number;
    invisible?: boolean;
  }

  export interface Route extends Nav {
    path?: string;
    //layout?: eLayoutType;
    iconClass?: string;
    group?: string;
    breadcrumbText?: string;
  }

//   export interface Tab extends Nav {
//     component: Type<any>;
//   }

  export interface BasicItem {
    id: string;
    name: string;
  }

/**
 * 通用对象键值对选项类型
 * 用于将任意对象 T 的【属性名】和【属性值】封装为标准 { key, value } 结构
 * 并保持严格的类型安全约束
 *
 * @example 假设存在类型 User
 * interface User {
 *   id: number;
 *   name: string;
 *   age: number;
 * }
 *
 * 则 Option<User> 可以表示：
 * { key: 'id', value: 1001 }
 * { key: 'name', value: '小明' }
 * { key: 'age', value: 25 }
 *
 * 错误示例（会触发 TS 报错）：
 * { key: 'id', value: '字符串' } → ❌ value 类型不匹配
 * { key: 'xxx', value: 123 }     → ❌ key 不存在于对象中
 */
export interface Option<T> {
  /**
   * 对象 T 的属性名（仅支持字符串类型的 key）
   */
  key: Extract<keyof T, string>;

  /**
   * 对象 T 中对应 key 的属性值（类型自动匹配）
   */
  value: T[Extract<keyof T, string>];
}

//   export type ExtractFromOutput<T extends EventEmitter<any> | Subject<any>> =
//     T extends EventEmitter<infer X> ? X : T extends Subject<infer Y> ? Y : never;
}
