# ConfigStateService 使用文档

**适用版本**：Vue 3 + TypeScript + ABP Vue 架构**文档定位**

**规范遵循**：你要求的 TSDoc 标准、目录规范、类型分离、生产最佳实践

------

# 一、服务总览

## 1. 是什么？

**ConfigStateService = ABP 前端全局配置 “总管家”**

 对应 ABP Angular 原版 `ConfigStateService`**最核心**

## 2. 核心职责

- 加载 / 缓存后端全局配置（应用信息、权限、功能、设置、多语言资源）
- 提供**响应式 / 瞬时**两种安全读取方式
- 支持深层路径读取 `a.b.c`
- 语言切换时仅刷新本地化（轻量）
- 提供 Feature / Setting / GlobalFeature 标准查询
- 单例模式，全应用共享一份状态

## 3. 为什么必须用它？

✅ 状态统一、无重复请求

 ✅ 类型安全、全链路提示

 ✅ 响应式自动更新 UI

 ✅ 生产级错误处理

 ✅ 完全对齐 ABP 后端结构

------

# 二、目录规范

```plaintext
src/
└── services/
    └── config/
        ├── types.ts        # 所有类型定义
        ├── utils.ts        # 工具方法
        ├── service.ts      # ConfigStateService 核心
        └── index.ts        # 统一导出
```

------

# 三、全场景使用指南（生产必备）

## 【场景 1】应用初始化（最核心）

### 作用

应用启动前**必须加载配置**，否则权限 / 多语言 / 功能全部无法使用。

```typescript
// main.ts / app.ts
import { createApp } from 'vue'
import App from './App.vue'
import { useConfigStateService } from '@/services/config'

async function bootstrap() {
  const app = createApp(App)
  const configState = useConfigStateService()

  // 加载全量配置（含本地化资源）
  await configState.refreshAppState()

  app.mount('#app')
}

bootstrap()
```

------

## 【场景 2】响应式读取配置（模板自动更新）

### 读取一级节点

```typescript
const currentUser = configState.getOne$('currentUser')
const localization = configState.getOne$('localization')
const auth = configState.getOne$('auth')
```

### 模板使用

```vue
<div>{{ currentUser.value.name }}</div>
<div v-if="currentUser.value.isAuthenticated">已登录</div>
```

------

## 【场景 3】瞬时读取（一次性获取，不监听变化）

### 适用于：事件处理、工具函数、异步逻辑

```typescript
const currentUser = configState.getOne('currentUser')
const userName = currentUser?.name
const isAuthenticated = currentUser?.isAuthenticated
```

------

## 【场景 4】深层路径读取（最常用）

支持：

- 字符串 `a.b.c`
- 数组 `['a','b','c']`



### 响应式

```typescript
const cultureName = configState.getDeep$('localization.currentCulture.cultureName')
const timeZone = configState.getDeep$('timing.timeZoneInfo.ianaTimeZoneName')
```



### 瞬时

```typescript
const cultureName = configState.getDeep('localization.currentCulture.cultureName')
```

------

## 【场景 5】语言切换（轻量刷新）

### 作用

只刷新语言资源，不重新请求全量配置（性能高）

```typescript
await configState.refreshLocalization('zh-Hans')
await configState.refreshLocalization('en')
```

------

## 【场景 6】功能开关（Feature）判断

ABP 最常用：控制模块是否显示

### 是否启用（返回 boolean）

```typescript
const enabled = configState.getFeatureIsEnabled('Doc.Enable')
```

### 响应式

```typescript
const enabled = configState.getFeatureIsEnabled$('Doc.Enable')
```

### 获取原始值

```typescript
const val = configState.getFeature('Doc.MaxSize')
```

------

## 【场景 7】系统设置（Setting）读取

用户 / 系统级配置，如主题、布局、列表页大小

```typescript
const theme = configState.getSetting('App.UI.Theme')
const pageSize = configState.getSetting('App.Paging.PageSize')
```

### 响应式

```typescript
const theme = configState.getSetting$('App.UI.Theme')
```

### 批量获取某类设置

```typescript
const uiSettings = configState.getSettings('App.UI')
```

------

## 【场景 8】全局功能（GlobalFeature）

应用级开关，如多租户、审计日志

```typescript
const enabled = configState.getGlobalFeatureIsEnabled('MultiTenancy')
```

### 响应式

```typescript
const enabled = configState.getGlobalFeatureIsEnabled$('MultiTenancy')
```

------

## 【场景 9】加载状态（loading）

用于页面 loading、按钮禁用

```typescript
const loading = configState.getLoading$()
```

```vue
<el-button :disabled="loading.value">提交</el-button>
```

------

## 【场景 10】OAuth 认证后语言恢复

```typescript
configState.uiCultureFromAuthCodeFlow = 'zh-Hans'
await configState.refreshAppState()
```

------

## 【场景 11】开发环境监听环境变化

```typescript
// App.vue setup
onMounted(() => {
  configState.startWatchingEnvironment()
})
```

------

# 四、API 速查（生产级精简版）

## 1. 状态读取

| 方法             | 类型   | 用途         |
| :--------------- | :----- | :----------- |
| `getOne$(key)`   | 响应式 | 读取一级配置 |
| `getOne(key)`    | 瞬时   | 读取一级配置 |
| `getDeep$(path)` | 响应式 | 深层路径     |
| `getDeep(path)`  | 瞬时   | 深层路径     |
| `getAll$()`      | 响应式 | 全量配置     |
| `getAll()`       | 瞬时   | 全量配置     |

## 2. 功能 / 设置

| 方法                        | 用途             |
| :-------------------------- | :--------------- |
| `getFeatureIsEnabled`       | 功能是否启用     |
| `getFeature`                | 获取功能值       |
| `getSetting`                | 获取系统设置     |
| `getGlobalFeatureIsEnabled` | 全局功能是否启用 |

## 3. 控制方法

| 方法                        | 用途                       |
| :-------------------------- | :------------------------- |
| `refreshAppState()`         | 全量刷新配置               |
| `refreshLocalization(lang)` | 仅刷新语言                 |
| `setState()`                | 手动覆盖状态（测试 / SSR） |
| `getLoading$()`             | 加载状态                   |

------

# 五、最佳实践（团队必须遵守）

## ✅ 推荐

- **初始化必须 await `refreshAppState()`**
- **模板用响应式 `getOne$ / getDeep$`**
- **脚本逻辑用瞬时 `getOne / getDeep`**
- **语言切换用 `refreshLocalization`**
- **功能判断统一用 `getFeatureIsEnabled`**

## ❌ 禁止

- 禁止直接修改 `store.state`（内部状态只读）
- 禁止在循环中高频调用 `getAll()`
- 禁止不等待初始化直接读取状态
- 禁止手写硬编码功能开关 / 语言文本

------

# 六、类型安全提示（高级）

所有方法**自带 TypeScript 提示**，无需手动断言：

```typescript
// 自动提示所有顶级 key
configState.getOne('')

// 自动提示返回值类型
const user = configState.getOne('currentUser')
user.id // 有提示
user.name // 有提示
user.isAuthenticated // 有提示
```

------

# 七、完整示例（可直接贴进项目）

```vue
<script setup lang="ts">
import { useConfigStateService } from '@/services/config'

const config = useConfigStateService()

// 响应式
const cultureName = config.getDeep$('localization.currentCulture.cultureName')
const user = config.getOne$('currentUser')
const loading = config.getLoading$()
const docEnabled = config.getFeatureIsEnabled$('Doc.Enable')

// 瞬时
const tenant = config.getOne('currentTenant')

// 切换语言
const switchLang = async (lang: string) => {
  await config.refreshLocalization(lang)
}
</script>

<template>
  <div v-if="loading.value">加载中...</div>
  <div>当前语言：{{ cultureName.value }}</div>
  <div>当前用户：{{ user.value?.name }}</div>
  <div v-if="docEnabled.value">文档功能已启用</div>
  <button @click="switchLang('zh-Hans')">中文</button>
</template>
```