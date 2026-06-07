import { ref, readonly, DeepReadonly, Ref } from 'vue';
import merge from 'lodash-es/merge';
import { DeepPartial } from '../../models';

/**
 * Vue3 响应式状态存储基类 - InternalStore
 * 功能：响应式状态管理 + 只读封装 + 浅层/深层更新 + 状态重置
 * 定位：服务/全局状态底层核心（等价 RxJS BehaviorSubject）
 * 等价：迷你 Pinia $state / $patch / $reset
 */
export class InternalStore<State> {
  // 内部真实响应式引用
  private readonly stateRef: Ref<State>;

  /**
   * 构造函数：初始化状态
   * @param initialState 初始状态
   *
   * 示例：
   * const store = new InternalStore(initialState);
   */
  constructor(initialState: State) {
    this.stateRef = ref(initialState) as Ref<State>;
  }

  /**
   * 获取【响应式 · 深度只读】状态
   * 外部直接访问属性，无需 .value，自动依赖收集
   * 用于：组件 / computed 中实现响应式监听
   *
   * 示例：
   * const name = store.state.user.name;
   * const loading = store.state.loading;
   */
  get state(): DeepReadonly<State> {
    return readonly(this.stateRef) as unknown as DeepReadonly<State>;
  }

  /**
   * 获取【当前原始值 · 静态快照】（非响应式）
   * 作用：获取状态的当前最新值，仅用于同步读取，不具备响应式
   * 对应：Angular getEnvironment()
   * 命名：value → 符合 Vue ref 规范
   *
   * 示例：
   * const currentValue = store.stateValue;
   * console.log(currentValue.loading);
   */
  get stateValue(): State {
    return this.stateRef.value;
  }

  /**
   * 浅层更新（仅合并一级属性，适合扁平状态）
   * @param partial 一级部分状态
   *
   * 【使用示例】
   * 初始：store.state.loading = false
   *
   * // 读取响应式状态
   * console.log(store.state.loading); // 输出：false
   *
   * // 执行更新
   * store.patch({ loading: true });
   *
   * // 状态自动响应式更新
   * console.log(store.state.loading); // 输出：true
   */
  patch(partial: Partial<State>) {
    if (typeof partial === 'object' && !Array.isArray(partial)) {
      this.stateRef.value = { ...this.stateValue, ...partial } as State;
    } else {
      this.stateRef.value = partial as State;
    }
  }

  /**
   * 深层更新（递归合并嵌套对象，适合复杂状态）
   * @param partial 深度部分状态
   *
   * 【使用示例】
   * 初始：store.state.user.profile.theme = 'light'
   *
   * // 读取响应式状态
   * console.log(store.state.user.profile.theme); // 输出：light
   *
   * // 执行深层更新
   * store.deepPatch({
   *   user: { profile: { theme: 'dark' } }
   * });
   *
   * // 状态自动响应式更新
   * console.log(store.state.user.profile.theme); // 输出：dark
   */
  deepPatch(partial: DeepPartial<State>) {
    const nextState = merge({}, this.stateValue, partial);
    this.stateRef.value = nextState as State;
  }

  /**
   * 全量覆盖状态
   * @param newState 全新状态
   *
   * 示例：
   * store.set({ user: { name: '新用户' }, loading: false });
   * console.log(store.state.user.name); // 输出：新用户
   */
  set(newState: State) {
    this.stateRef.value = newState;
  }

  /**
   * 重置为初始状态
   * @param initialState 初始状态
   *
   * 示例：
   * store.reset(initialState);
   * console.log(store.state.loading); // 输出：false
   */
  reset(initialState: State) {
    this.set(initialState);
  }
}