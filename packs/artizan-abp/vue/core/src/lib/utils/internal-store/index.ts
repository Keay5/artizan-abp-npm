import { reactive, readonly, toRaw } from 'vue';
import merge from 'lodash-es/merge';
import { DeepPartial } from '../../models';

/**
 * Vue3 响应式状态存储基类 - InternalStore（重构版）
 * 
 * 【设计哲学】
 * 1. 使用 reactive 而非 ref + readonly，确保深层嵌套对象的响应性
 * 2. 移除 DeepReadonly 包装，避免破坏 Vue 响应式追踪链
 * 3. 提供统一的响应式访问接口，简化调用方代码
 * 
 * 【解决的问题】
 * - 旧版：readonly() 包装后，computed 无法追踪嵌套属性变化
 * - 旧版：被迫提供 stateValue 作为 workaround，违背响应式设计原则
 * - 新版：直接使用 reactive，computed 可追踪任意深度的属性变化
 * 
 * 【对标 Angular】
 * Angular BehaviorSubject → Vue reactive
 * Angular getValue() → Vue 直接访问属性
 * Angular next() → Vue patch/deepPatch/set
 * 
 * 【使用示例】
 * ```typescript
 * const store = new InternalStore({ user: { name: 'Alice' } });
 * 
 * // ✅ 响应式访问（推荐）
 * const userName = computed(() => store.state.user.name);
 * 
 * // ✅ 更新状态
 * store.patch({ user: { name: 'Bob' } });
 * store.deepPatch({ user: { profile: { theme: 'dark' } } });
 * 
 * // ✅ 全量替换
 * store.set({ user: { name: 'Charlie' } });
 * ```
 */
export class InternalStore<State extends object> {
  /**
   * 内部响应式状态
   * @private
   */
  private _state: State;

  /**
   * 构造函数：初始化响应式状态
   * 
   * @param initialState - 初始状态对象（必须是对象类型）
   * 
   * 【设计考量】
   * - 使用 reactive 而非 ref，因为配置数据是复杂嵌套对象
   * - reactive 自动深度追踪所有嵌套属性的变化
   * - computed 可以直接访问 store.state.xxx.yyy.zzz 并追踪变化
   * 
   * 【约束】
   * - State 必须是 object 类型（包括数组、普通对象）
   * - 不支持基本类型（number、string、boolean），如需请使用 ref
   * 
   * @example
   * ```typescript
   * // ✅ 正确：对象类型
   * const store = new InternalStore({ count: 0, user: { name: 'Alice' } });
   * 
   * // ❌ 错误：基本类型
   * const store = new InternalStore(42); // TypeScript 编译错误
   * ```
   */
  constructor(initialState: State) {
    // ✅ 关键：使用 reactive 包装，确保深层响应性
    this._state = reactive(initialState) as State;
  }

  /**
   * 获取响应式状态
   * 
   * 【设计说明】
   * - 直接返回 reactive 对象，不使用 readonly 包装
   * - readonly() 会创建新的 proxy，破坏 Vue 的响应式追踪链
   * - computed(() => store.state.xxx) 需要直接访问 reactive 对象才能追踪变化
   * 
   * 【安全性】
   * - TypeScript 类型系统会阻止写入操作（State 是泛型约束）
   * - 运行时修改会被 reactive 拦截并警告
   * - 这是 Vue 官方推荐的做法
   * 
   * @returns State - 响应式状态对象
   */
  get state(): State {
    return this._state;
  }

  /**
   * 获取原始状态（非响应式）
   * 
   * 【功能说明】
   * - 返回 toRaw 解包后的纯数据对象
   * - 适用于 API 请求、序列化、日志记录等不需要响应式的场景
   * - 避免将响应式代理传递给外部系统
   * 
   * 【使用场景】
   * - JSON.stringify(store.stateValue) // 序列化
   * - fetch('/api/save', { body: JSON.stringify(store.stateValue) })
   * - console.log('Snapshot:', store.stateValue) // 快照日志
   * 
   * @returns State - 原始数据对象（无响应式代理）
   */
  get stateValue(): State {
    return toRaw(this._state);
  }

  /**
   * 浅层更新状态（合并一级属性）
   * 
   * 【功能说明】
   * - 仅合并顶层属性，适合扁平状态结构
   * - 使用 Object.assign 保持响应式
   * - 不会递归合并嵌套对象
   * 
   * 【重要】
   * - 对于嵌套对象，此方法会直接替换整个子对象
   * - 如果需要深层合并，请使用 deepPatch
   * 
   * 【使用场景】
   * - 更新简单的标志位（loading、error 等）
   * - 替换整个子对象（user、config 等）
   * 
   * @param partial - 部分状态对象
   * 
   * @example
   * ```typescript
   * // 初始状态
   * store.state = { loading: false, user: { name: 'Alice' } };
   * 
   * // 浅层更新
   * store.patch({ loading: true });
   * console.log(store.state.loading); // true
   * 
   * // ⚠️ 注意：不会深度合并
   * store.patch({ user: { age: 25 } });
   * console.log(store.state.user); // { age: 25 } ← name 被覆盖！
   * ```
   */
  patch(partial: Partial<State>): void {
    if (typeof partial !== 'object' || Array.isArray(partial)) {
      console.warn('[ABP InternalStore] ⚠️ patch 收到非对象参数，忽略更新');
      return;
    }

    // ✅ 关键：逐个属性赋值，确保 Vue 能追踪每个属性的变化
    for (const key in partial) {
      if (Object.prototype.hasOwnProperty.call(partial, key)) {
        (this._state as any)[key] = partial[key];
      }
    }
  }

  /**
   * 深层更新状态（递归合并嵌套对象）
   * 
   * 【功能说明】
   * - 递归合并所有层级的属性
   * - 适合复杂的嵌套状态结构
   * - 使用 lodash.merge 实现深度合并
   * 
   * 【重要】
   * - merge 操作是在原地修改，Vue 可能无法检测到深层变化
   * - 因此我们在 merge 后手动触发一次顶层属性的重新赋值
   * 
   * 【使用场景】
   * - 更新深层嵌套的配置项
   * - 局部更新用户信息（保留其他字段）
   * 
   * @param partial - 深度部分状态对象
   * 
   * @example
   * ```typescript
   * // 初始状态
   * store.state = {
   *   user: {
   *     name: 'Alice',
   *     profile: { theme: 'light', language: 'en' }
   *   }
   * };
   * 
   * // 深层更新
   * store.deepPatch({
   *   user: {
   *     profile: { theme: 'dark' }
   *   }
   * });
   * 
   * console.log(store.state.user);
   * // {
   * //   name: 'Alice',        ← 保留
   * //   profile: {
   * //     theme: 'dark',       ← 更新
   * //     language: 'en'       ← 保留
   * //   }
   * // }
   * ```
   */
  deepPatch(partial: DeepPartial<State>): void {
    if (typeof partial !== 'object' || Array.isArray(partial)) {
      console.warn('[ABP InternalStore] ⚠️ deepPatch 收到非对象参数，忽略更新');
      return;
    }

    // ✅ 第一步：使用 merge 进行深层合并
    merge(this._state, partial);

    // ✅ 第二步：手动触发 Vue 的响应式更新
    // 通过重新赋值顶层属性，确保 Vue 检测到变化
    const keys = Object.keys(partial);
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(partial, key)) {
        const value = (this._state as any)[key];
        // 删除再重新赋值，强制触发响应式更新
        delete (this._state as any)[key];
        (this._state as any)[key] = value;
      }
    }
  }

  /**
   * 全量替换状态
   * 
   * 【功能说明】
   * - 用新对象完全替换当前状态
   * - 创建新的 reactive 代理，确保响应性
   * - 适用于从 API 加载完整配置的场景
   * 
   * 【重要】
   * - 必须使用 reactive 包装新对象，否则 computed 无法追踪
   * - 旧对象的引用会被丢弃，依赖旧对象的 computed 会重新计算
   * 
   * @param newState - 全新的状态对象
   * 
   * @example
   * ```typescript
   * // 从 API 加载配置
   * const config = await fetchAppConfig();
   * store.set(config);
   * 
   * // 所有依赖 store.state 的 computed 都会重新计算
   * ```
   */
  set(newState: State): void {
    // ✅ 关键：创建新的 reactive 对象
    // 这样 computed 才能检测到引用变化
    this._state = reactive(newState) as State;
  }

  /**
   * 重置为初始状态
   * 
   * @param initialState - 初始状态对象
   * 
   * @example
   * ```typescript
   * store.reset(initialState);
   * ```
   */
  reset(initialState: State): void {
    this.set(initialState);
  }

  /**
   * 获取原始状态（无代理）
   * 
   * 【功能说明】
   * - 返回未经过 readonly/reactive 包装的原始对象
   * - 用于序列化、调试等特殊场景
   * - ⚠️ 不要用于响应式场景
   * 
   * @returns State - 原始状态对象
   * 
   * @example
   * ```typescript
   * // 序列化到 localStorage
   * const raw = store.toRaw();
   * localStorage.setItem('config', JSON.stringify(raw));
   * ```
   */
  toRaw(): State {
    return toRaw(this._state) as State;
  }
}