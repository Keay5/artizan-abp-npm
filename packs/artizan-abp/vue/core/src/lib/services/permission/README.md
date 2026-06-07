# PermissionService 使用文档

**适用版本**：Vue 3 + TypeScript + ABP Vue 架构**文档定位**

**核心定位**：，所有按钮 / 菜单 / 路由 / 接口都必须通过它校验

------

# 一、服务总览

## 1. 是什么？

**PermissionService = 前端权限 “总闸门”**

 完全对齐 ABP 官方 Angular 版 `PermissionService`**权限控制唯一标准服务**

## 2. 核心能力

✅ 检查单个权限

 ✅ 支持 **OR（任一）****AND（同时）**

 ✅ 响应式权限（自动更新 UI）

 ✅ 瞬时权限（路由 / 事件 / 接口校验）

 ✅ 过滤菜单 / 按钮 / 操作项（最常用）

 ✅ 类型安全 + 全量注释

 ✅ 单例全局共享

## 3. 权限表达式规则（必须记住）

- **单个权限**：`Pages.Users`
- **或权限（满足一个即可）**：`Pages.Users.Create||Pages.Users.Edit`
- **且权限（必须全部满足）**：`Pages.Users.Create&&Pages.Users.Delete`
- **不传 / 空字符串**：默认返回 `true`（允许）

------

# 二、API 总览（精简版）

| 方法                          | 响应式 | 用途                   |
| :---------------------------- | :----- | :--------------------- |
| `getGrantedPolicy$('xxx')`    | ✅      | 模板 / 响应式权限      |
| `getGrantedPolicy('xxx')`     | ❌      | 路由 / 事件 / 接口校验 |
| `filterItemsByPolicy$(items)` | ✅      | 响应式过滤菜单 / 按钮  |
| `filterItemsByPolicy(items)`  | ❌      | 一次性过滤列表         |

------

# 三、全场景使用指南

## 【场景 1】按钮 / 组件显示隐藏（最常用 → 响应式）

### 适用：页面按钮、卡片、模块显示控制

```vue
<script setup lang="ts">
import { usePermissionService } from '@/services/permission'

const permission = usePermissionService()

// 单个权限
const canCreate = permission.getGrantedPolicy$('Pages.Users.Create')

// 或权限（有一个就行）
const canEditOrDelete = permission.getGrantedPolicy$(
  'Pages.Users.Edit||Pages.Users.Delete'
)

// 且权限（必须全部拥有）
const canFullControl = permission.getGrantedPolicy$(
  'Pages.Users.Create&&Pages.Users.Edit&&Pages.Users.Delete'
)
</script>

<template>
  <el-button v-if="canCreate.value"> 新建用户 </el-button>
  <el-button v-if="canEditOrDelete.value"> 编辑/删除 </el-button>
</template>
```

------

## 【场景 2】点击事件 / 方法内校验（瞬时同步）

### 适用：提交、删除、导出、异步逻辑

```typescript
const handleDelete = async () => {
  // 同步校验权限
  if (!permission.getGrantedPolicy('Pages.Users.Delete')) {
    ElMessage.warning('无删除权限')
    return
  }

  await deleteUserApi()
  ElMessage.success('删除成功')
}
```

------

## 【场景 3】路由守卫权限校验（标准用法）

### 适用：页面进入前权限拦截

```typescript
import { usePermissionService } from '@/services/permission'

const permission = usePermissionService()

router.beforeEach((to, from, next) => {
  const requiredPolicy = to.meta.requiredPolicy as string

  // 校验权限
  if (requiredPolicy && !permission.getGrantedPolicy(requiredPolicy)) {
    next({ path: '/403' })
    return
  }

  next()
})
```

路由定义：

```typescript
{
  path: '/users',
  component: UserList,
  meta: {
    requiredPolicy: 'Pages.Users' // 必须权限
  }
}
```

------

## 【场景 4】菜单 / 操作栏自动过滤（超级常用）

### 适用：左侧菜单、表格操作栏、导航栏、工具栏

只需给项增加 `requiredPolicy`，服务自动过滤无权限项。

**步骤 1：定义项**

```typescript
const actions = [
  { label: '查看', name: 'view' },
  { label: '编辑', name: 'edit', requiredPolicy: 'Pages.Users.Edit' },
  { label: '删除', name: 'delete', requiredPolicy: 'Pages.Users.Delete' },
]
```

**步骤 2：过滤（响应式）**

```typescript
const visibleActions = permission.filterItemsByPolicy$(actions)
```

**模板：**

```vue
<el-button
  v-for="item in visibleActions.value"
  :key="item.name"
>
  {{ item.label }}
</el-button>
```

------

## 【场景 5】一次性过滤列表（非响应式）

```typescript
// 菜单/操作项一次性过滤
const allowedItems = permission.filterItemsByPolicy(actions)
```

------

## 【场景 6】组合式函数封装（大型项目最佳实践）

```typescript
// useUserPermissions.ts
import { usePermissionService } from '@/services/permission'

export function useUserPermissions() {
  const permission = usePermissionService()

  return {
    canView: permission.getGrantedPolicy$('Pages.Users'),
    canCreate: permission.getGrantedPolicy$('Pages.Users.Create'),
    canEdit: permission.getGrantedPolicy$('Pages.Users.Edit'),
    canDelete: permission.getGrantedPolicy$('Pages.Users.Delete'),
  }
}
```

使用：

```typescript
const { canCreate, canEdit, canDelete } = useUserPermissions()
```

------

## 【场景 7】表格列 / 动态表单项控制

```vue
<el-table-column
  label="操作"
  v-if="canEdit.value || canDelete.value"
>
  ...
</el-table-column>
```

------

## 【场景 8】接口请求前权限拦截

```typescript
async function fetchUserList() {
  if (!permission.getGrantedPolicy('Pages.Users')) {
    return Promise.reject('无权限访问用户列表')
  }
  return userApi.getList()
}
```

------

# 四、权限表达式规则（官方标准）

## 1. 单个权限

```typescript
permission.getGrantedPolicy('Pages.Users')
```

## 2. OR 任一权限（最常用）

```typescript
'Pages.Users.Create||Pages.Users.Edit'
```

## 3. AND 全部权限

```typescript
'Pages.Users.Create&&Pages.Users.Edit&&Pages.Users.Delete'
```

## 4. 空 /undefined = 允许

```typescript
permission.getGrantedPolicy('') // true
permission.getGrantedPolicy(undefined) // true
```

------

# 五、生产最佳实践（团队强制规范）

## ✅ 推荐

- **按钮 / UI 一律用 `getGrantedPolicy$`（响应式）**
- **路由 / 事件 / 接口用 `getGrantedPolicy`（同步）**
- **菜单 / 操作栏一律用 `filterItemsByPolicy$`**
- **权限统一集中放到组合式函数**（如 useUserPermissions）
- **权限 key 统一使用后端定义**（Pages.xxx 格式）

## ❌ 禁止

- 禁止手写 `if (user.isAdmin)` 判断
- 禁止硬编码权限
- 禁止在模板中写复杂权限逻辑
- 禁止混用 AND + OR（如 `A||B&&C`，暂不支持）

------

# 六、类型安全说明

所有权限方法**完全类型安全**：

```typescript
permission.getGrantedPolicy$('Pages.Users') // 正常
permission.getGrantedPolicy$(123) // TS 报错
```

列表过滤必须实现 `ABP.HasPolicy`：

```typescript
interface MyItem extends ABP.HasPolicy {
  label: string
  requiredPolicy?: string
}
```

------

# 七、完整可复制示例（生产直接用）

```vue
<script setup lang="ts">
import { usePermissionService } from '@/services/permission'

const permission = usePermissionService()

// 权限
const canCreate = permission.getGrantedPolicy$('Pages.Users.Create')
const canDelete = permission.getGrantedPolicy$('Pages.Users.Delete')

// 操作项
const actions = [
  { label: '编辑', requiredPolicy: 'Pages.Users.Edit' },
  { label: '删除', requiredPolicy: 'Pages.Users.Delete' },
]

// 过滤后项
const visibleActions = permission.filterItemsByPolicy$(actions)

// 删除事件
const handleDelete = () => {
  if (!permission.getGrantedPolicy('Pages.Users.Delete')) {
    ElMessage.warning('无权限')
    return
  }
  // 删除逻辑
}
</script>

<template>
  <el-button v-if="canCreate.value"> 新建 </el-button>
  <el-button v-for="act in visibleActions.value" :key="act.label">
    {{ act.label }}
  </el-button>
</template>
```