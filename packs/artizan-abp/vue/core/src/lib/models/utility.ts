/**
 * 原始类型定义
 * 这些类型是 JS 最基础的值类型，不需要进行深度遍历/深度可选
 *
 * 示例：string / number / boolean / null / symbol 等
 * 例如：123、true、'abc'、null、Symbol('test')
 */
export type Primitive = undefined | null | boolean | string | number | bigint | symbol;

/**
 * 核心判断类型：判断一个类型是否是【可深度遍历的纯对象】
 *
 * 满足条件才会被视为「可深度遍历」：
 * 1. 不是原始类型（Primitive）
 * 2. 不是数组（Array<any>）
 * 3. 不是 DOM 节点（Node）
 * 4. 对象内部不包含任何方法（function）
 *
 * 返回规则：
 * - 符合纯对象 → 返回自身类型 T
 * - 不符合 → 返回 never（表示不能深度处理）
 *
 * 示例：
 * Partible<{ name: string }> → { name: string }
 * Partible<number> → never
 * Partible<() => void> → never
 * Partible<{ a: () => void }> → never
 */
type Partible<T> = T extends Primitive | Array<any> | Node
  ? never
  : {
      [K in keyof T]: T[K] extends Function ? never : T[K];
    } extends T
  ? T
  : never;

/**
 * 深度可选工具类型：DeepPartial<T>
 * 功能：把一个【纯对象】的所有层级属性都变成可选（?），
 * 但非纯对象（数组、函数、原始类型）保持原样，不做修改
 *
 * 逻辑：
 * 1. 如果类型不能深度遍历（Partible<T> = never）→ 直接返回原类型
 * 2. 如果是纯对象 → 递归把所有属性变成可选
 *
 * 示例 1：类型转换效果
 * interface User {
 *   name: string;
 *   info: { age: number };
 *   list: string[];
 *   fn: () => void;
 * }
 *
 * DeepPartial<User>
 * 结果：
 * {
 *   name?: string;
 *   info?: { age?: number };
 *   list: string[];     // 保持不变
 *   fn: () => void;     // 保持不变
 * }
 *
 * 示例 2：状态管理中的实际用法（RxJS / Vue / Pinia）
 * interface State {
 *   user: { name: string; age: number };
 *   loading: boolean;
 *   list: string[];
 *   fn: () => void;
 * }
 *
 * // 更新时只需要传部分对象，无需传递完整状态
 * const update = (data: DeepPartial<State>) => {
 *   // 执行 merge / patch 状态更新
 * };
 *
 * // 正确用法：只传递需要修改的部分属性
 * update({
 *   user: { name: '张三' }
 * });
 */
export type DeepPartial<T> = Partible<T> extends never
  ? T
  : {
      [K in keyof T]?: DeepPartial<T[K]>;
    };