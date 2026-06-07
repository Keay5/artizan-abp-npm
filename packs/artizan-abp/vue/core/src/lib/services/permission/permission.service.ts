import { computed, ComputedRef } from 'vue';
import { useConfigStateService } from '../config-state/config-state.service';
import type { ABP } from '../../models/common';
import type { ApplicationConfigurationDto } from '../../proxy/volo/abp/asp-net-core/mvc/application-configurations/models';

/**
 * ABP 权限服务 (Vue 版)
 * 
 * 【设计背景】
 * - 对应 Angular 版本的 PermissionService
 * - 基于 ConfigStateService 提供的权限数据进行权限判断
 * - 提供响应式和同步两种权限检查方式
 * 
 * 【核心职责】
 * 1. 检查单个权限是否授予（支持 AND/OR 组合）
 * 2. 根据权限过滤列表项
 * 3. 提供响应式权限流（ComputedRef）
 * 4. 提供瞬时权限快照（用于同步逻辑）
 * 
 * 【权限表达式语法】
 * - 单个权限：'Pages.Users'
 * - OR 组合：'Pages.Users.Create||Pages.Users.Edit'（任一即可）
 * - AND 组合：'Pages.Users.Create&&Pages.Users.Delete'（全部需要）
 * - 注意：暂不支持混合使用 AND 和 OR
 * 
 * 【使用场景】
 * - UI 元素显示/隐藏控制（按钮、菜单、页面）
 * - 路由守卫中的权限验证
 * - 动态表单字段的权限控制
 * - 批量过滤有权限访问的项目
 * 
 * 【技术实现】
 * - 基于 Vue computed 实现响应式权限检查
 * - 从 ConfigStateService 获取 grantedPolicies
 * - 支持复杂的权限表达式解析（AND/OR）
 * - 单例模式确保全局唯一实例
 * 
 * @example
 * ```typescript
 * // 1. 获取服务实例
 * import { usePermissionService } from '@artizan-abp/vue.core';
 * const permissionService = usePermissionService();
 * 
 * // 2. 在组件中使用
 * const canCreateUser = permissionService.getGrantedPolicy$('Pages.Users.Create');
 * // 模板: <button v-if="canCreateUser.value">创建用户</button>
 * 
 * // 3. 同步检查
 * if (permissionService.getGrantedPolicy('Pages.Users.Edit')) {
 *   showEditButton();
 * }
 * ```
 */
export class PermissionService {
  /**
   * 配置状态服务（单例）
   * @private
   */
  protected readonly configState = useConfigStateService();

  constructor() {
    // 无需初始化，依赖 ConfigStateService 的单例实例
  }

  // ---------------------------------------------------------------------------
  // 权限检查（响应式）
  // ---------------------------------------------------------------------------

  /**
   * 获取权限授予状态的响应式引用
   * 
   * 【功能说明】
   * 返回一个 ComputedRef<boolean>，当权限状态变化时自动更新
   * 适用于需要在模板中响应式控制的 UI 元素
   * 
   * 【支持的权限表达式】
   * - 单个权限：'Pages.Users'
   * - OR 组合：'Pages.Users.Create||Pages.Users.Edit'
   * - AND 组合：'Pages.Users.Create&&Pages.Users.Delete'
   * 
   * 【性能优化】
   * - 使用 computed 缓存结果，避免重复计算
   * - 仅在 grantedPolicies 变化时重新计算
   * 
   * @param key - 权限键名或权限表达式
   * @returns ComputedRef<boolean> - 响应式的权限授予状态
   * 
   * @example
   * ```typescript
   * // 场景1：单个权限检查
   * <template>
   *   <button v-if="canCreate.value" @click="createUser">
   *     创建用户
   *   </button>
   * </template>
   * 
   * <script setup lang="ts">
   * import { usePermissionService } from '@artizan-abp/vue.core';
   * 
   * const permissionService = usePermissionService();
   * const canCreate = permissionService.getGrantedPolicy$('Pages.Users.Create');
   * </script>
   * 
   * // 场景2：OR 组合（任一权限即可）
   * const canEditOrDelete = permissionService.getGrantedPolicy$(
   *   'Pages.Users.Edit||Pages.Users.Delete'
   * );
   * // 只要拥有编辑或删除权限之一，就返回 true
   * 
   * // 场景3：AND 组合（需要所有权限）
   * const canFullManage = permissionService.getGrantedPolicy$(
   *   'Pages.Users.Create&&Pages.Users.Edit&&Pages.Users.Delete'
   * );
   * // 必须同时拥有创建、编辑、删除三个权限才返回 true
   * 
   * // 场景4：在计算属性中使用
   * import { computed } from 'vue';
   * 
   * const canPerformAction = computed(() => {
   *   return permissionService.getGrantedPolicy$('Pages.Users.Create').value &&
   *          someOtherCondition.value;
   * });
   * 
   * // 场景5：空值处理（undefined 或空字符串视为允许）
   * const alwaysAllowed = permissionService.getGrantedPolicy$('');
   * console.log(alwaysAllowed.value); // true
   * 
   * const undefinedKey = permissionService.getGrantedPolicy$(undefined as any);
   * console.log(undefinedKey.value); // true
   * ```
   */
  getGrantedPolicy$(key: string): ComputedRef<boolean> {
    return computed(() => {
      const grantedPolicies = this.mapToPolicies(this.configState.getAll());
      return this.isPolicyGranted(key, grantedPolicies);
    });
  }

  // ---------------------------------------------------------------------------
  // 权限检查（瞬时值）
  // ---------------------------------------------------------------------------

  /**
   * 获取权限授予状态的瞬时值
   * 
   * 【功能说明】
   * 同步返回当前的权限授予状态，非响应式
   * 适用于事件处理器、路由守卫等不需要响应式更新的场景
   * 
   * 【使用场景】
   * - 在点击事件中检查权限
   * - 在路由守卫中进行权限验证
   * - 在服务方法中同步判断权限
   * - 批量权限检查（避免多次创建 computed）
   * 
   * @param key - 权限键名或权限表达式（可选，undefined 视为允许）
   * @returns boolean - 当前权限是否授予
   * 
   * @example
   * ```typescript
   * // 场景1：在事件处理器中使用
   * const handleClick = () => {
   *   if (!permissionService.getGrantedPolicy('Pages.Users.Delete')) {
   *     alert('您没有删除权限');
   *     return;
   *   }
   *   deleteUser();
   * };
   * 
   * // 场景2：在路由守卫中使用
   * import { createRouter } from 'vue-router';
   * 
   * const router = createRouter({ /* ... * / });
   * 
   * router.beforeEach((to, from, next) => {
   *   const requiredPolicy = to.meta.requiredPolicy as string;
   *   
   *   if (requiredPolicy && !permissionService.getGrantedPolicy(requiredPolicy)) {
   *     next('/403'); // 跳转到无权限页面
   *   } else {
   *     next();
   *   }
   * });
   * 
   * // 场景3：在服务方法中检查
   * function deleteUsers(ids: string[]) {
   *   if (!permissionService.getGrantedPolicy('Pages.Users.Delete')) {
   *     throw new Error('没有删除权限');
   *   }
   *   // 执行删除逻辑...
   * }
   * 
   * // 场景4：批量检查多个权限
   * const permissions = [
   *   'Pages.Users.Create',
   *   'Pages.Users.Edit',
   *   'Pages.Users.Delete'
   * ];
   * 
   * const results = permissions.map(p => ({
   *   policy: p,
   *   granted: permissionService.getGrantedPolicy(p)
   * }));
   * 
   * console.table(results);
   * // 输出：
   * // | policy              | granted |
   * // |---------------------|---------|
   * // | Pages.Users.Create  | true    |
   * // | Pages.Users.Edit    | true    |
   * // | Pages.Users.Delete  | false   |
   * 
   * // 场景5：空值处理
   * console.log(permissionService.getGrantedPolicy(undefined)); // true
   * console.log(permissionService.getGrantedPolicy(''));        // true
   * console.log(permissionService.getGrantedPolicy(null as any)); // true
   * ```
   */
  getGrantedPolicy(key: string | undefined): boolean {
    const policies = this.mapToPolicies(this.configState.getAll());
    return this.isPolicyGranted(key, policies);
  }

  // ---------------------------------------------------------------------------
  // 根据权限过滤列表项
  // ---------------------------------------------------------------------------

  /**
   * 根据权限过滤列表项（瞬时值）
   * 
   * 【功能说明】
   * 过滤掉用户没有权限访问的列表项
   * 只有当用户的 grantedPolicies 包含项的 requiredPolicy 时才保留该项
   * 
   * 【过滤规则】
   * - 如果项没有 requiredPolicy → 始终保留
   * - 如果项有 requiredPolicy → 检查权限，通过则保留
   * - 支持 AND/OR 组合表达式
   * 
   * 【使用场景】
   * - 菜单项过滤（只显示有权限的菜单）
   * - 操作按钮列表过滤
   * - 表格操作列的动态显示
   * - 导航栏项目过滤
   * 
   * @param items - 需要过滤的列表项数组（每项可包含 requiredPolicy 属性）
   * @returns T[] - 过滤后的列表（仅包含有权限访问的项）
   * 
   * @example
   * ```typescript
   * // 场景1：菜单项过滤
   * <template>
   *   <nav>
   *     <router-link 
   *       v-for="menu in visibleMenus" 
   *       :key="menu.name"
   *       :to="menu.path"
   *     >
   *       {{ menu.label }}
   *     </router-link>
   *   </nav>
   * </template>
   * 
   * <script setup lang="ts">
   * import { ref } from 'vue';
   * import { usePermissionService } from '@artizan-abp/vue.core';
   * 
   * interface MenuItem extends ABP.HasPolicy {
   *   name: string;
   *   label: string;
   *   path: string;
   * }
   * 
   * const permissionService = usePermissionService();
   * 
   * const allMenus = ref<MenuItem[]>([
   *   { name: 'dashboard', label: '仪表板', path: '/' },
   *   { name: 'users', label: '用户管理', path: '/users', requiredPolicy: 'Pages.Users' },
   *   { name: 'roles', label: '角色管理', path: '/roles', requiredPolicy: 'Pages.Roles' },
   *   { name: 'settings', label: '系统设置', path: '/settings', requiredPolicy: 'Pages.Settings' }
   * ]);
   * 
   * // 过滤出有权限访问的菜单
   * const visibleMenus = permissionService.filterItemsByPolicy(allMenus.value);
   * </script>
   * 
   * // 场景2：表格操作按钮过滤
   * <template>
   *   <el-table-column label="操作">
   *     <template #default="{ row }">
   *       <el-button 
   *         v-for="action in getVisibleActions(row)" 
   *         :key="action.name"
   *         @click="action.handler(row)"
   *       >
   *         {{ action.label }}
   *       </el-button>
   *     </template>
   *   </el-table-column>
   * </template>
   * 
   * <script setup lang="ts">
   * import { usePermissionService } from '@artizan-abp/vue.core';
   * 
   * interface Action extends ABP.HasPolicy {
   *   name: string;
   *   label: string;
   *   handler: (row: any) => void;
   * }
   * 
   * const permissionService = usePermissionService();
   * 
   * const allActions: Action[] = [
   *   { name: 'view', label: '查看', handler: viewDetail },
   *   { name: 'edit', label: '编辑', handler: editItem, requiredPolicy: 'Pages.Items.Edit' },
   *   { name: 'delete', label: '删除', handler: deleteItem, requiredPolicy: 'Pages.Items.Delete' }
   * ];
   * 
   * const getVisibleActions = (row: any) => {
   *   return permissionService.filterItemsByPolicy(allActions);
   * };
   * </script>
   * 
   * // 场景3：OR 组合权限的菜单项
   * const menusWithOrPolicy = [
   *   { 
   *     name: 'reports', 
   *     label: '报表中心', 
   *     path: '/reports',
   *     requiredPolicy: 'Pages.Reports.View||Pages.Reports.Export' 
   *   }
   * ];
   * // 只要拥有查看或导出权限之一，就显示该菜单
   * 
   * // 场景4：没有 requiredPolicy 的项始终显示
   * const mixedMenus = [
   *   { name: 'home', label: '首页', path: '/' }, // 始终显示
   *   { name: 'admin', label: '管理', path: '/admin', requiredPolicy: 'Pages.Admin' } // 需权限
   * ];
   * const visible = permissionService.filterItemsByPolicy(mixedMenus);
   * // home 始终在结果中，admin 取决于权限
   * ```
   */
  filterItemsByPolicy<T extends ABP.HasPolicy>(items: Array<T>): T[] {
    const policies = this.mapToPolicies(this.configState.getAll());
    return items.filter(
      item => !item.requiredPolicy || this.isPolicyGranted(item.requiredPolicy, policies),
    );
  }

  /**
   * 根据权限过滤列表项（响应式）
   * 
   * 【功能说明】
   * 返回一个 ComputedRef，当权限状态变化时自动重新过滤列表
   * 适用于需要根据权限动态显示/隐藏列表项的场景
   * 
   * 【性能考虑】
   * - 使用 computed 缓存过滤结果
   * - 仅在权限状态变化时重新过滤
   * - 适合中小型列表（< 1000 项）
   * - 大型列表建议使用虚拟滚动或其他优化方案
   * 
   * @param items - 需要过滤的列表项数组
   * @returns ComputedRef<T[]> - 响应式的过滤后列表
   * 
   * @example
   * ```typescript
   * // 场景1：响应式菜单列表
   * <template>
   *   <ul>
   *     <li v-for="menu in visibleMenus.value" :key="menu.name">
   *       <router-link :to="menu.path">{{ menu.label }}</router-link>
   *     </li>
   *   </ul>
   * </template>
   * 
   * <script setup lang="ts">
   * import { ref } from 'vue';
   * import { usePermissionService } from '@artizan-abp/vue.core';
   * 
   * interface MenuItem extends ABP.HasPolicy {
   *   name: string;
   *   label: string;
   *   path: string;
   * }
   * 
   * const permissionService = usePermissionService();
   * 
   * const allMenus = ref<MenuItem[]>([
   *   { name: 'dashboard', label: '仪表板', path: '/' },
   *   { name: 'users', label: '用户管理', path: '/users', requiredPolicy: 'Pages.Users' }
   * ]);
   * 
   * // 响应式过滤：权限变化时自动更新
   * const visibleMenus = permissionService.filterItemsByPolicy$(allMenus.value);
   * </script>
   * 
   * // 场景2：动态操作按钮组
   * <template>
   *   <div class="action-buttons">
   *     <el-button 
   *       v-for="action in visibleActions.value" 
   *       :key="action.name"
   *       :type="action.type"
   *       @click="action.handler"
   *     >
   *       {{ action.label }}
   *     </el-button>
   *   </div>
   * </template>
   * 
   * <script setup lang="ts">
   * import { usePermissionService } from '@artizan-abp/vue.core';
   * 
   * interface Action extends ABP.HasPolicy {
   *   name: string;
   *   label: string;
   *   type: 'primary' | 'danger' | 'warning';
   *   handler: () => void;
   * }
   * 
   * const permissionService = usePermissionService();
   * 
   * const actions: Action[] = [
   *   { name: 'create', label: '新建', type: 'primary', handler: createItem },
   *   { name: 'edit', label: '编辑', type: 'warning', handler: editItem, requiredPolicy: 'Pages.Items.Edit' },
   *   { name: 'delete', label: '删除', type: 'danger', handler: deleteItem, requiredPolicy: 'Pages.Items.Delete' }
   * ];
   * 
   * const visibleActions = permissionService.filterItemsByPolicy$(actions);
   * </script>
   * 
   * // 场景3：配合 watch 监听变化
   * import { watch } from 'vue';
   * 
   * const visibleItems = permissionService.filterItemsByPolicy$(items);
   * 
   * watch(visibleItems, (newItems) => {
   *   console.log('可见项数量变化:', newItems.length);
   *   // 可以在这里执行其他副作用，如 analytics 追踪
   * });
   * 
   * // 场景4：嵌套过滤（多级菜单）
   * interface NestedMenu extends ABP.HasPolicy {
   *   name: string;
   *   label: string;
   *   children?: NestedMenu[];
   * }
   * 
   * const filterNestedMenus = (menus: NestedMenu[]): NestedMenu[] => {
   *   return menus
   *     .filter(menu => !menu.requiredPolicy || permissionService.getGrantedPolicy(menu.requiredPolicy))
   *     .map(menu => ({
   *       ...menu,
   *       children: menu.children ? filterNestedMenus(menu.children) : undefined
   *     }));
   * };
   * 
   * const visibleNestedMenus = computed(() => filterNestedMenus(allNestedMenus.value));
   * ```
   */
  filterItemsByPolicy$<T extends ABP.HasPolicy>(items: Array<T>): ComputedRef<T[]> {
    return computed(() => {
      const policies = this.mapToPolicies(this.configState.getAll());
      return items.filter(
        item => !item.requiredPolicy || this.isPolicyGranted(item.requiredPolicy, policies),
      );
    });
  }

  // ---------------------------------------------------------------------------
  // 内部方法：权限判断逻辑
  // ---------------------------------------------------------------------------

  /**
   * 判断权限是否授予（支持 AND/OR 组合）
   * 
   * 【功能说明】
   * 核心的权限判断逻辑，支持复杂的权限表达式
   * 这是一个受保护的方法，主要供内部使用
   * 
   * 【权限表达式解析规则】
   * 1. 空值或未定义 → 返回 true（默认允许）
   * 2. 包含 '||' → OR 逻辑，任一权限满足即返回 true
   * 3. 包含 '&&' → AND 逻辑，所有权限都满足才返回 true
   * 4. 普通权限键 → 直接查找 grantedPolicies
   * 
   * 【注意事项】
   * - TODO: 目前不支持 AND 和 OR 的混合使用
   * - 如果需要复杂逻辑，建议在业务层拆分判断
   * - 表达式会先 trim 去除空格
   * 
   * @param key - 权限键名或权限表达式（可能为 undefined）
   * @param grantedPolicies - 已授予的权限映射表
   * @returns boolean - 权限是否授予
   * 
   * @protected
   * 
   * @example
   * ```typescript
   * // 内部使用示例（通常不直接调用）
   * const policies = {
   *   'Pages.Users': true,
   *   'Pages.Users.Create': true,
   *   'Pages.Users.Edit': false,
   *   'Pages.Users.Delete': true
   * };
   * 
   * // 单个权限
   * isPolicyGranted('Pages.Users', policies); // true
   * isPolicyGranted('Pages.Users.Edit', policies); // false
   * 
   * // OR 组合
   * isPolicyGranted('Pages.Users.Edit||Pages.Users.Delete', policies); // true
   * 
   * // AND 组合
   * isPolicyGranted('Pages.Users.Create&&Pages.Users.Edit', policies); // false
   * 
   * // 空值
   * isPolicyGranted(undefined, policies); // true
   * isPolicyGranted('', policies); // true
   * ```
   */
  protected isPolicyGranted(
    key: string | undefined,
    grantedPolicies: Record<string, boolean>,
  ): boolean {
    // 空值或未定义视为允许
    if (!key) {
        return true;
    }

    // 正则表达式：匹配 OR 和 AND 运算符
    const orRegexp = /\|\|/g;
    const andRegexp = /&&/g;

    // TODO: Allow combination of ANDs & ORs
    // 目前不支持混合使用，如：'A||B&&C' 会导致不可预期的行为
    
    // OR 逻辑：任一权限满足即可
    if (orRegexp.test(key)) {
      const keys = key.split('||').filter(Boolean);

      if (keys.length < 2) return false;

      return keys.some(k => this.getPolicy(k.trim(), grantedPolicies));
    } 
    // AND 逻辑：所有权限都必须满足
    else if (andRegexp.test(key)) {
      const keys = key.split('&&').filter(Boolean);

      if (keys.length < 2) {
        return false;
      }

      return keys.every(k => this.getPolicy(k.trim(), grantedPolicies));
    }

    // 单个权限：直接查找
    return this.getPolicy(key, grantedPolicies);
  }

  /**
   * 获取单个权限的授予状态
   * 
   * 【功能说明】
   * 从 grantedPolicies 映射表中查找指定权限的状态
   * 如果权限不存在，返回 false
   * 
   * @param key - 权限键名
   * @param grantedPolicies - 已授予的权限映射表
   * @returns boolean - 权限是否授予（不存在则返回 false）
   * 
   * @protected
   * 
   * @example
   * ```typescript
   * const policies = {
   *   'Pages.Users': true,
   *   'Pages.Roles': false
   * };
   * 
   * getPolicy('Pages.Users', policies); // true
   * getPolicy('Pages.Roles', policies); // false
   * getPolicy('Pages.NonExistent', policies); // false
   * ```
   */
  protected getPolicy(key: string, grantedPolicies: Record<string, boolean>): boolean {
    return grantedPolicies[key] || false;
  }

  // ---------------------------------------------------------------------------
  // 内部方法：数据转换
  // ---------------------------------------------------------------------------

  /**
   * 从应用配置中提取权限映射表
   * 
   * 【功能说明】
   * 从 ApplicationConfigurationDto 中提取 auth.grantedPolicies
   * 如果配置为空或未定义，返回空对象
   * 
   * 【数据结构】
   * grantedPolicies 的结构：
   * {
   *   'Pages.Users': true,
   *   'Pages.Users.Create': true,
   *   'Pages.Users.Edit': false,
   *   'Pages.Roles': true,
   *   ...
   * }
   * 
   * @param applicationConfiguration - 完整的应用配置对象
   * @returns Record<string, boolean> - 权限键名到布尔值的映射
   * 
   * @protected
   * 
   * @example
   * ```typescript
   * const config = {
   *   auth: {
   *     grantedPolicies: {
   *       'Pages.Users': true,
   *       'Pages.Roles': false
   *     }
   *   },
   *   // ... 其他配置
   * };
   * 
   * const policies = mapToPolicies(config);
   * // 返回: { 'Pages.Users': true, 'Pages.Roles': false }
   * 
   * // 空配置处理
   * const emptyPolicies = mapToPolicies({} as any);
   * // 返回: {}
   * ```
   */
  protected mapToPolicies(applicationConfiguration: ApplicationConfigurationDto): Record<string, boolean> {
    return applicationConfiguration?.auth?.grantedPolicies || {};
  }
}

// -----------------------------------------------------------------------------
// 单例模式
// -----------------------------------------------------------------------------

/**
 * 单例实例缓存
 * @private
 */
let instance: PermissionService | null = null;

/**
 * 获取 PermissionService 单例实例
 * 
 * 【设计说明】
 * 使用函数式单例模式，确保全局只有一个 PermissionService 实例
 * 所有组件和服务都通过此函数获取同一个实例，共享权限状态
 * 
 * 【使用方式】
 * 在任何需要权限检查的地方调用此函数
 * 
 * @returns PermissionService - 单例服务实例
 * 
 * @example
 * ```typescript
 * // 场景1：在 Vue 组件中使用
 * <template>
 *   <div>
 *     <button v-if="canCreate.value" @click="createUser">创建用户</button>
 *     <button v-if="canEdit.value" @click="editUser">编辑用户</button>
 *   </div>
 * </template>
 * 
 * <script setup lang="ts">
 * import { usePermissionService } from '@artizan-abp/vue.core';
 * 
 * const permissionService = usePermissionService();
 * const canCreate = permissionService.getGrantedPolicy$('Pages.Users.Create');
 * const canEdit = permissionService.getGrantedPolicy$('Pages.Users.Edit');
 * </script>
 * 
 * // 场景2：在组合式函数中使用
 * import { usePermissionService } from '@artizan-abp/vue.core';
 * 
 * export function useUserManagement() {
 *   const permissionService = usePermissionService();
 *   
 *   const canView = permissionService.getGrantedPolicy$('Pages.Users');
 *   const canCreate = permissionService.getGrantedPolicy$('Pages.Users.Create');
 *   const canEdit = permissionService.getGrantedPolicy$('Pages.Users.Edit');
 *   const canDelete = permissionService.getGrantedPolicy$('Pages.Users.Delete');
 *   
 *   return {
 *     canView,
 *     canCreate,
 *     canEdit,
 *     canDelete
 *   };
 * }
 * 
 * // 场景3：在路由守卫中使用
 * import { createRouter } from 'vue-router';
 * import { usePermissionService } from '@artizan-abp/vue.core';
 * 
 * const router = createRouter({ /* ... * / });
 * const permissionService = usePermissionService();
 * 
 * router.beforeEach((to, from, next) => {
 *   const requiredPolicy = to.meta.requiredPolicy as string;
 *   
 *   if (requiredPolicy && !permissionService.getGrantedPolicy(requiredPolicy)) {
 *     next('/403');
 *   } else {
 *     next();
 *   }
 * });
 * 
 * // 场景4：在其他服务中使用
 * import { usePermissionService } from '@artizan-abp/vue.core';
 * 
 * export function useDataService() {
 *   const permissionService = usePermissionService();
 *   
 *   async function fetchData() {
 *     if (!permissionService.getGrantedPolicy('Pages.Data.Read')) {
 *       throw new Error('没有读取数据的权限');
 *     }
 *     
 *     // 执行数据请求...
 *   }
 *   
 *   return { fetchData };
 * }
 * 
 * // 场景5：批量权限检查工具
 * export function usePermissionChecker() {
 *   const permissionService = usePermissionService();
 *   
 *   function checkMultiplePermissions(policies: string[]): Record<string, boolean> {
 *     return policies.reduce((acc, policy) => {
 *       acc[policy] = permissionService.getGrantedPolicy(policy);
 *       return acc;
 *     }, {} as Record<string, boolean>);
 *   }
 *   
 *   return { checkMultiplePermissions };
 * }
 * ```
 */
export function usePermissionService(): PermissionService {
  if (!instance) {
    instance = new PermissionService();
  }
  return instance;
}
