import type { Directive, DirectiveBinding } from 'vue';
import { watch, computed } from 'vue';
import { usePermissionService } from '../services/permission';

/**
 * ABP 权限指令 (v-permission)
 * 
 * 【设计背景】
 * - 对应 Angular 版本的 *abpPermission 结构型指令
 * - 基于 Vue 自定义指令实现细粒度的权限控制
 * - 支持响应式权限变化，权限加载后自动更新 UI
 * 
 * 【核心功能】
 * 1. 无权限时隐藏元素（使用 display: none，可恢复）
 * 2. 支持响应式权限变化（权限获取后自动显示/隐藏）
 * 3. 支持 &&（且）、||（或）权限表达式
 * 4. 支持动态权限绑定
 * 5. 自动清理，无内存泄漏
 * 
 * 【设计理念】
 * - 使用 display: none 而非 removeChild，确保权限恢复时元素可以重新显示
 * - 通过 watch 监听权限变化，实现响应式更新
 * - 在 unmounted 时清理监听器，防止内存泄漏
 * 
 * 【与 Angular 版本的差异】
 * - Angular: *abpPermission 是结构型指令，直接操作 DOM 插入/移除
 * - Vue: v-permission 是普通指令，使用 CSS 控制显示/隐藏
 * - 原因：Vue 指令不适合做结构型操作，display: none 更安全
 * 
 * 【使用场景】
 * - 按钮级别的权限控制
 * - 菜单项的权限过滤
 * - 表单字段的权限控制
 * - 动态内容的权限展示
 * 
 * @example
 * ```typescript
 * // 场景1：单个权限
 * <template>
 *   <button v-permission="'Page.User.Create'">创建用户</button>
 * </template>
 * 
 * // 场景2：或逻辑（任一权限即可）
 * <template>
 *   <button v-permission="'Page.User.Edit || Page.User.Delete'">
 *     编辑或删除
 *   </button>
 * </template>
 * 
 * // 场景3：且逻辑（必须同时拥有）
 * <template>
 *   <button v-permission="'Page.User.Create && Page.User.Export'">
 *     创建并导出
 *   </button>
 * </template>
 * 
 * // 场景4：动态权限绑定
 * <template>
 *   <button v-permission="requiredPolicy">
 *     动态权限按钮
 *   </button>
 * </template>
 * 
 * <script setup lang="ts">
 * import { ref } from 'vue';
 * 
 * const requiredPolicy = ref('Page.User.Create');
 * 
 * // 可以动态修改权限
 * const changePolicy = () => {
 *   requiredPolicy.value = 'Page.User.Delete';
 * };
 * </script>
 * 
 * // 场景5：在列表中批量使用
 * <template>
 *   <div v-for="action in actions" :key="action.key">
 *     <button v-permission="action.policy">
 *       {{ action.label }}
 *     </button>
 *   </div>
 * </template>
 * 
 * <script setup lang="ts">
 * const actions = [
 *   { key: 'create', policy: 'Page.User.Create', label: '创建' },
 *   { key: 'edit', policy: 'Page.User.Edit', label: '编辑' },
 *   { key: 'delete', policy: 'Page.User.Delete', label: '删除' }
 * ];
 * </script>
 * 
 * // 场景6：配合 v-if 使用（推荐做法）
 * <template>
 *   <!-- 先判断是否有权限，再渲染 -->
 *   <button 
 *     v-if="hasPermission('Page.User.Create')"
 *     v-permission="'Page.User.Create'"
 *   >
 *     创建用户
 *   </button>
 * </template>
 * 
 * <script setup lang="ts">
 * import { usePermissionService } from '@artizan-abp/vue.core';
 * 
 * const permissionService = usePermissionService();
 * 
 * const hasPermission = (policy: string) => {
 *   return permissionService.getGrantedPolicy(policy);
 * };
 * </script>
 * 
 * // 场景7：复杂权限表达式
 * <template>
 *   <button v-permission="'Admin || (User.Create && User.Edit)'">
 *     管理员或（创建+编辑）
 *   </button>
 * </template>
 * 
 * // 场景8：在表单字段中使用
 * <template>
 *   <div class="form-group">
 *     <label>用户名</label>
 *     <input 
 *       v-model="username" 
 *       :disabled="!hasPermission('Page.User.Edit')"
 *     />
 *   </div>
 * </template>
 * 
 * // 场景9：权限变化时的响应式更新
 * <template>
 *   <div>
 *     <!-- 当用户角色变化时，按钮会自动显示/隐藏 -->
 *     <button v-permission="'Page.Admin.Settings'">
 *       系统设置
 *     </button>
 *   </div>
 * </template>
 * 
 * // 场景10：结合计算属性使用
 * <template>
 *   <button v-permission="canCreate">创建</button>
 * </template>
 * 
 * <script setup lang="ts">
 * import { computed } from 'vue';
 * import { usePermissionService } from '@artizan-abp/vue.core';
 * 
 * const permissionService = usePermissionService();
 * 
 * const canCreate = computed(() => {
 *   return permissionService.getGrantedPolicy('Page.User.Create');
 * });
 * </script>
 * 
 * // ============================================================
 * // 最佳实践建议
 * // ============================================================
 * 
 * // ✅ 推荐：简单场景直接使用指令
 * <button v-permission="'Page.User.Create'">创建</button>
 * 
 * // ✅ 推荐：复杂逻辑使用计算属性
 * const canCreate = computed(() => permissionService.getGrantedPolicy('...'));
 * <button v-if="canCreate.value">创建</button>
 * 
 * // ✅ 推荐：列表中使用动态绑定
 * <button v-for="item in items" v-permission="item.policy">...</button>
 * 
 * // ❌ 不推荐：频繁变化的权限（性能考虑）
 * // 每次权限变化都会触发 watch，如果过于频繁可能影响性能
 * 
 * // ❌ 不推荐：嵌套过深的权限表达式
 * // 复杂的 AND/OR 组合应该拆分为多个简单的判断
 * 
 * // ⚠️ 注意：指令使用的是 display: none，元素仍在 DOM 中
 * // 如果需要完全移除元素，建议使用 v-if + 计算属性
 * ```
 */
export const permissionDirective: Directive = {
  /**
   * 指令挂载时执行
   * 
   * 【执行流程】
   * 1. 获取 PermissionService 实例
   * 2. 验证权限策略值的有效性
   * 3. 获取响应式权限状态
   * 4. 监听权限变化，控制元素显示/隐藏
   * 5. 存储清理函数，供卸载时使用
   * 
   * @param el - 指令绑定的 DOM 元素
   * @param binding - 指令绑定信息，包含 value（权限策略）
   */
  mounted(el: HTMLElement, binding: DirectiveBinding<string>) {
    const permissionService = usePermissionService();
    const requiredPolicy = binding.value;

    // 验证权限策略
    if (!requiredPolicy || typeof requiredPolicy !== 'string') {
      console.warn('[ABP Permission Directive] Invalid policy value:', requiredPolicy);
      return;
    }

    // 获取响应式权限状态
    const isGranted = permissionService.getGrantedPolicy$(requiredPolicy);

    // 监听权限变化，控制元素显示/隐藏
    const stopWatch = watch(
      isGranted,
      (granted) => {
        updateElementVisibility(el, granted);
      },
      { immediate: true }
    );

    // 存储清理函数，组件卸载时使用
    (el as any).__stopWatch = stopWatch;
  },

  /**
   * 指令更新时执行（绑定的值变化时）
   * 
   * 【执行流程】
   * 1. 检查权限策略是否真的改变
   * 2. 清理旧的监听器
   * 3. 创建新的监听器
   * 4. 存储新的清理函数
   * 
   * @param el - 指令绑定的 DOM 元素
   * @param binding - 指令绑定信息，包含新旧值
   */
  updated(el: HTMLElement, binding: DirectiveBinding<string>) {
    // 如果值没有变化，跳过更新
    if (binding.value === binding.oldValue) {
      return;
    }

    const permissionService = usePermissionService();
    const requiredPolicy = binding.value;

    // 验证新值
    if (!requiredPolicy || typeof requiredPolicy !== 'string') {
      console.warn('[ABP Permission Directive] Invalid policy value:', requiredPolicy);
      return;
    }

    // 清理旧监听器
    if ((el as any).__stopWatch) {
      (el as any).__stopWatch();
      delete (el as any).__stopWatch;
    }

    // 创建新监听器
    const isGranted = permissionService.getGrantedPolicy$(requiredPolicy);

    const stopWatch = watch(
      isGranted,
      (granted) => {
        updateElementVisibility(el, granted);
      },
      { immediate: true }
    );

    (el as any).__stopWatch = stopWatch;
  },

  /**
   * 组件卸载时执行
   * 
   * 【执行流程】
   * 1. 清理 watch 监听器
   * 2. 删除存储的清理函数引用
   * 3. 防止内存泄漏
   * 
   * @param el - 指令绑定的 DOM 元素
   */
  unmounted(el: HTMLElement) {
    if ((el as any).__stopWatch) {
      (el as any).__stopWatch();
      delete (el as any).__stopWatch;
    }
  },
};

/**
 * 更新元素可见性
 * 
 * 【功能说明】
 * 根据权限状态控制元素的显示/隐藏
 * 
 * 【设计考量】
 * - 使用 display: none 而非 removeChild
 * - 原因1：权限恢复时元素可以重新显示
 * - 原因2：避免破坏 Vue 的虚拟 DOM 树
 * - 原因3：保持事件监听器和子组件状态
 * 
 * 【备选方案对比】
 * | 方案 | 优点 | 缺点 |
 * |------|------|------|
 * | display: none | ✅ 可恢复<br>✅ 保持状态<br>✅ 安全 | ⚠️ 元素仍在 DOM |
 * | removeChild | ✅ 完全移除 | ❌ 不可恢复<br>❌ 破坏 VDOM<br>❌ 丢失状态 |
 * | v-if | ✅ 完全移除<br>✅ 可恢复 | ❌ 需要模板支持 |
 * 
 * @param el - 要控制的 DOM 元素
 * @param granted - 是否拥有权限
 * @private
 */
function updateElementVisibility(el: HTMLElement, granted: boolean): void {
  if (granted) {
    // 有权限：恢复显示
    el.style.display = '';
  } else {
    // 无权限：隐藏元素
    el.style.display = 'none';
  }
}

export default permissionDirective;
