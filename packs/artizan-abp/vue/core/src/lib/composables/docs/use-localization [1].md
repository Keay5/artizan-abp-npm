# ABP Vue 本地化组合式函数使用文档

## 文档说明

本文档针对 `useLocalization` 组合式函数进行全面说明，该函数基于项目原生 `LocalizationService`、`SessionStateService` 封装，适配 Vue 3 + TypeScript + ABP 技术栈，简化多语言开发、统一调用规范。

文档分为 **基础用法、进阶用法、高级用法、实战场景、常见问题** 五大模块，由浅入深讲解所有能力，适用于团队开发、新人上手、功能查阅。

------

## 一、整体介绍

### 1.1 功能概述

`useLocalization` 是面向 ABP Vue 项目的本地化工具组合式函数，封装了底层本地化服务与会话状态服务，提供**翻译取值、语言切换、语言监听、资源读取、多资源回退**等能力，兼顾 ABP 原生规范与 Vue 开发习惯。

### 1.2 核心特性

1. **兼容原生规范**：完全兼容 ABP `资源名::键名` 翻译格式，支持前端 UI 本地化、后端本地化优先级规则。
2. **默认资源简写**：支持配置默认资源名，省略重复的 `资源名::` 前缀。
3. **双模式翻译**：区分**同步翻译**与**响应式翻译**，适配模板、事件、工具函数等不同场景。
4. **完整语言管理**：一键切换语言、监听语言变化，对接项目原生会话服务。
5. **多参数插值**：支持**数字索引数组**、**命名参数对象**两种插值模式。
6. **容错能力**：支持自定义翻译默认值、多资源翻译回退。
7. **TypeScript 友好**：完整类型推导，杜绝类型报错。
8. **向下兼容**：对外暴露原始服务实例，可直接调用底层所有原生方法。

### 1.3 前置依赖

使用前确保项目已存在以下内置服务（项目原有能力，无需额外开发）：

- `LocalizationService`：ABP 核心本地化服务
- `SessionStateService`：会话状态服务（负责语言存储、切换）
- 已配置后端本地化资源 / 前端 UI 本地化资源

### 1.4 导入方式

文件路径：`artizan-abp/vue/core/src/lib/composables/use-localization.ts`

```typescript
// Vue 组件 <script setup> 统一导入方式
import { useLocalization } from '@artizan-abp/vue.core;
```

------

## 二、基础用法（入门必看）

适合日常简单页面、纯文本翻译、基础语言切换场景。

### 2.1 函数初始化

#### 语法

```typescript
useLocalization(defaultResourceName?: string)
```

- `defaultResourceName`：**可选**，全局默认本地化资源名（如 `AbpUi`、`MyResource`、`SysModule`）
- 不传参数：翻译必须使用完整格式 `资源名::键名`
- 传入参数：翻译可直接简写 `键名`，框架自动拼接资源前缀

#### 示例

```typescript
// 方式1：不设置默认资源（必须写完整资源名）
const locale = useLocalization();

// 方式2：设置默认资源 MyResource（推荐，简写翻译键）
const locale = useLocalization('MyResource');
```

### 2.2 核心翻译方法

#### 2.2.1 同步翻译 `t()`

**作用**：一次性获取翻译文本，非响应式，语言切换后不会自动更新。

**适用场景**: 非模板渲染

##### 语法

```typescript
t(key: string | LocalizationWithDefault, ...params: any[]): string
```

##### 基础示例

```vue
<script setup lang="ts">
import { useLocalization } from '@artizan-abp/vue.core';
const { t } = useLocalization('MyResource');

// 1. 简写模式（已配置默认资源）
const text1 = t('Title');

// 2. 完整模式（未配置默认资源 / 跨资源翻译）
const text2 = t('AbpUi::Submit');

// 3. 事件中使用（最常用场景）
const handleClick = () => {
  alert(t('OperationSuccess'));
};
</script>

<template>
  <button @click="handleClick">{{ t('ClickMe') }}</button>
</template>
```

#### 2.2.2 响应式翻译 `t$()`

**作用**：返回 Vue 计算属性 ，语言切换时。**适用场景**

##### 语法

```typescript
t$(key: string | LocalizationWithDefault, ...params: any[]): ComputedRef<string>
```

##### 基础示例

```vue
<script setup lang="ts">
import { useLocalization } from '@artizan-abp/vue.core';
const { t$ } = useLocalization('MyResource');
</script>

<template>
  <!-- 模板直接使用，语言切换自动刷新 -->
  <h1>{{ t$('PageTitle') }}</h1>
  <p>{{ t$('Description') }}</p>
</template>
```

### 2.3 语言基础管理

#### 2.3.1 获取当前语言 `currentLang`

响应式属性，实时获取当前应用语言编码（如 `zh-Hans`、`en`）。

```vue
<script setup lang="ts">
import { useLocalization } from '@artizan-abp/vue.core';
const { currentLang } = useLocalization('MyResource');
</script>

<template>
  <div>当前语言：{{ currentLang.value }}</div>
</template>
```

#### 2.3.2 切换语言 `changeLanguage()`

**作用**：切换应用全局语言，内部调用原生 `sessionStateService.setLanguage`，切换后所有 `t$()` 文本自动刷新。

##### 语法

```typescript
changeLanguage(lang: string): void
```

##### 示例

```vue
<script setup lang="ts">
import { useLocalization } from '@artizan-abp/vue.core';
const { changeLanguage } = useLocalization('MyResource');
</script>

<template>
  <button @click="changeLanguage('zh-Hans')">简体中文</button>
  <button @click="changeLanguage('en')">English</button>
</template>
```

------

## 三、进阶用法（日常开发高频）

包含**参数插值、翻译默认值、语言监听、资源读取**，覆盖 90% 业务场景。

### 3.1 翻译插值（动态参数）

支持两种主流插值模式，完全兼容底层 `interpolate` 工具函数。

#### 3.1.1 数字索引插值（ABP 原生风格）

格式：翻译文本使用 `{0}、{1}...` 占位，参数传入**数组**。

```typescript
const { t, t$ } = useLocalization('MyResource');

// 翻译配置：WelcomeUser = "你好，{0}，当前积分：{1}"
// 同步使用
const msg = t('WelcomeUser', ['李四', '100']);

// 响应式使用（模板）
<p>{{ t$('WelcomeUser', ['李四', '100']) }}</p>
```

#### 3.1.2 命名参数插值（Vue 增强风格）

格式：翻译文本使用 `{name}、{score}...` 占位，参数传入**对象**，语义更清晰。

```typescript
const { t, t$ } = useLocalization('MyResource');

// 翻译配置：WelcomeUser = "你好，{name}，当前积分：{score}"
const msg = t('WelcomeUser', { name: '李四', score: '100' });
```

### 3.2 翻译默认值（容错处理）

当翻译键不存在时，自定义兜底文本，避免页面展示原始键名。

**适用场景**：新功能未配置翻译、第三方模块翻译缺失。

#### 语法

```typescript
// 传入对象格式 { key: 翻译键, defaultValue: 默认文本 }
t({ key: 'KeyName', defaultValue: '兜底文本' })
t$({ key: 'KeyName', defaultValue: '兜底文本' })
```

#### 示例

```vue
<script setup lang="ts">
import { useLocalization } from '@artizan-abp/vue.core';
const { t, t$ } = useLocalization('MyResource');

// 翻译键 NotExistKey 不存在，展示默认值
const tip = t({ key: 'NotExistKey', defaultValue: '功能暂未开放' });
</script>

<template>
  <div>{{ t$({ key: 'NotExistKey', defaultValue: '功能暂未开放' }) }}</div>
</template>
```

### 3.3 监听语言变化 `onLanguageChange`

**作用**：监听全局语言切换事件，执行额外副作用（如：刷新页面、重新请求接口、切换第三方组件语言）。**返回值**`watch`

#### 语法

```typescript
onLanguageChange((newLang: string, oldLang: string) => () => void): () => void
```

#### 完整示例

```typescript
<script setup lang="ts">
import { onUnmounted } from 'vue';
import { useLocalization } from '@artizan-abp/vue.core';
const { onLanguageChange } = useLocalization('MyResource');

// 监听语言变化
const stopWatch = onLanguageChange((newLang, oldLang) => {
  console.log(`语言切换：${oldLang} → ${newLang}`);
  // 业务逻辑：重新加载数据、更新第三方插件、刷新页面等
  // reloadTableData();
});

// 组件卸载时取消监听（规范写法）
onUnmounted(() => {
  stopWatch();
});
</script>
```

### 3.4 读取完整资源包

一次性获取某个资源下**所有翻译键值对**，适合批量渲染、动态菜单、动态表单等场景。

#### 3.4.1 同步读取 `getResource()`

```typescript
const { getResource } = useLocalization('MyResource');
// 获取 MyResource 下全部翻译
const resourceTexts = getResource();
console.log(resourceTexts?.Title, resourceTexts?.Submit);
```

#### 3.4.2 响应式读取 `getResource$()`

模板批量渲染首选，语言切换自动更新：

```vue
<script setup lang="ts">
import { useLocalization } from '@artizan-abp/vue.core';
const { getResource$ } = useLocalization('MyResource');
const allTexts = getResource$();
</script>

<template>
  <div v-if="allTexts.value">
    <p>{{ allTexts.value.Menu1 }}</p>
    <p>{{ allTexts.value.Menu2 }}</p>
  </div>
</template>
```

------

## 四、高级用法（复杂业务 / 模块化项目）

适用于**多模块项目、多资源混用、翻译降级兜底、底层能力扩展**等复杂场景。

### 4.1 多资源翻译回退 `tFallback / tFallback$`

**作用**：按优先级依次在多个翻译键中查找文本，全部找不到则使用默认值。**适用场景**

#### 4.1.1 同步回退 `tFallback`

```typescript
const { tFallback } = useLocalization('MyResource');

// 查找顺序：MyResource::Tips → MyModule::Tips → 最终默认值
const text = tFallback(['Tips', 'MyModule::Tips'], '暂无提示信息');
```

#### 4.1.2 响应式回退 `tFallback$`

模板使用，语言切换自动刷新：

```vue
<script setup lang="ts">
import { useLocalization } from '@artizan-abp/vue.core';
const { tFallback$ } = useLocalization('MyResource');
</script>

<template>
  <div>{{ tFallback$(['Tips', 'AbpUi::Tips'], '暂无提示信息') }}</div>
</template>
```

### 4.2 跨资源翻译

同一个组件中使用**多个不同资源**的翻译，无需多次初始化 `useLocalization`：

```vue
<script setup lang="ts">
import { useLocalization } from '@artizan-abp/vue.core';
// 主资源：MyResource
const { t, t$ } = useLocalization('MyResource');
</script>

<template>
  <!-- 当前默认资源 -->
  <div>{{ t$('Title') }}</div>
  <!-- 跨资源：直接写完整 资源名::键名 -->
  <div>{{ t$('AbpUi::Cancel') }}</div>
  <div>{{ t('SysCommon::Confirm') }}</div>
</template>
```

### 4.3 调用底层原生服务

组合式函数对外暴露了原始服务实例，可直接使用 `LocalizationService`、`SessionStateService` 所有原生方法：

```typescript
const { localizationService, sessionStateService } = useLocalization('MyResource');

// 调用原生方法：添加前端 UI 本地化资源（模块化扩展翻译）
localizationService.addLocalization([
  {
    culture: 'zh-Hans',
    resources: [
      { resourceName: 'MyModule', texts: { DemoText: '前端自定义翻译' } }
    ]
  }
]);

// 调用会话服务原生方法
console.log(sessionStateService.getLanguage());
```

### 4.4 全局统一默认资源

在全局布局组件、根组件初始化一次，整个应用复用默认资源：

```typescript
// layout/Layout.vue 根布局（全局只初始化一次）
import { useLocalization } from '@artizan-abp/vue.core';
// 全局默认公共资源
useLocalization('AbpUi');
```

------

## 五、全场景实战用法（业务落地参考）

汇总项目中**高频业务场景**，直接复制即可使用。

### 场景 1：基础页面（模板文本 + 按钮事件）

```vue
<template>
  <div class="page">
    <h2>{{ t$('FormTitle') }}</h2>
    <button @click="handleSubmit">{{ t$('Submit') }}</button>
  </div>
</template>

<script setup lang="ts">
import { useLocalization } from '@artizan-abp/vue.core';
const { t, t$ } = useLocalization('FormResource');

const handleSubmit = () => {
  // 同步翻译用于弹窗提示
  alert(t('SubmitSuccess'));
};
</script>
```

### 场景 2：动态参数页面（用户名、金额、编号等动态文本）

```vue
<template>
  <div>
    <p>{{ t$('UserInfo', { name: userName, id: userId }) }}</p>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useLocalization } from '@artizan-abp/vue.core';
const { t$ } = useLocalization('UserResource');

const userName = ref('张三');
const userId = ref('10001');
</script>
```

### 场景 3：语言切换组件（独立多语言切换栏）

```vue
<template>
  <div class="lang-select">
    <span>{{ currentLang.value }}</span>
    <button @click="changeLanguage('zh-Hans')">中文</button>
    <button @click="changeLanguage('en')">EN</button>
  </div>
</template>

<script setup lang="ts">
import { useLocalization } from '@artizan-abp/vue.core';
const { currentLang, changeLanguage } = useLocalization();
</script>
```

### 场景 4：弹窗 / 提示框（纯同步翻译）

```typescript
import { useLocalization } from '@artizan-abp/vue.core';
const { t } = useLocalization('CommonResource');

// 二次确认弹窗
const openConfirm = () => {
  ElMessageBox.confirm(
    t('DeleteTip'),
    t('Warning'),
    {
      confirmButtonText: t('Confirm'),
      cancelButtonText: t('Cancel')
    }
  );
};
```

### 场景 5：动态菜单（批量读取资源）

```vue
<template>
  <ul class="menu">
    <li v-for="(text, key) in menuTexts" :key="key">
      {{ text }}
    </li>
  </ul>
</template>

<script setup lang="ts">
import { useLocalization } from '@artizan-abp/vue.core';
const { getResource$ } = useLocalization('MenuResource');
const menuTexts = getResource$();
</script>
```

### 场景 6：模块初始化（添加前端 UI 本地化）

```typescript
// 模块入口文件 module/index.ts
import { useLocalization } from '@artizan-abp/vue.core';

export function initModule() {
  const { localizationService } = useLocalization();
  // 为当前模块添加前端自定义翻译
  localizationService.addLocalization([
    {
      culture: 'zh-Hans',
      resources: [{ resourceName: 'DemoModule', texts: { ModuleTitle: '演示模块' } }]
    },
    {
      culture: 'en',
      resources: [{ resourceName: 'DemoModule', texts: { ModuleTitle: 'Demo Module' } }]
    }
  ]);
}
```

------

## 六、API 完整清单

| API 名称              | 类型           | 返回值                     | 核心用途         | 使用场景                 |
| :-------------------- | :------------- | :------------------------- | :--------------- | :----------------------- |
| `t`                   | 同步翻译       | `string`                   | 一次性获取翻译   | 事件、弹窗、工具函数     |
| `t$`                  | 响应式翻译     | `ComputedRef`              | 自动跟随语言更新 | 模板渲染                 |
| `currentLang`         | 响应式属性     | `ComputedRef`              | 获取当前语言编码 | 展示当前语言、逻辑判断   |
| `changeLanguage`      | 方法           | `void`                     | 切换全局语言     | 语言切换按钮             |
| `onLanguageChange`    | 方法           | `() => void`（销毁函数）   | 监听语言变化     | 刷新数据、第三方语言同步 |
| `getResource`         | 同步方法       | `Record | undefined`       | 读取全量翻译资源 | 批量静态文本             |
| `getResource$`        | 响应式方法     | `ComputedRef | undefined>` | 读取全量翻译资源 | 模板批量渲染             |
| `tFallback`           | 同步回退翻译   | `string`                   | 多键依次查找翻译 | 兼容多资源、降级兜底     |
| `tFallback$`          | 响应式回退翻译 | `ComputedRef`              | 多键依次查找翻译 | 模板降级兜底             |
| `localizationService` | 原始实例       | `LocalizationService`      | 调用底层原生能力 | 扩展翻译、高级定制       |
| `sessionStateService` | 原始实例       | `SessionStateService`      | 调用会话原生能力 | 底层会话操作             |

------

## 七、最佳实践 & 规范建议

### 7.1 编码规范

1. **模板优先使用 `t$`**：保证语言切换自动刷新，符合 Vue 响应式设计。
2. **脚本逻辑优先使用 `t`**：事件、回调、工具函数使用同步翻译，减少响应式开销。
3. **统一设置默认资源**：页面 / 模块固定使用一个资源时，初始化 `useLocalization` 传入默认资源名，简化代码。
4. **翻译键命名规范**：使用大驼峰 / 下划线，统一团队风格（例：`SubmitBtn`、`submit_btn`）。
5. **组件卸载取消监听**：使用 `onLanguageChange` 时，必须在 `onUnmounted` 中销毁监听，防止内存泄漏。

### 7.2 性能建议

1. 避免在 `v-for` 循环内重复调用 `t$`，优先使用 `getResource$` 预取资源。
2. 高频触发的函数（如滚动、输入）不要频繁调用翻译方法，提前取值缓存。
3. 大型项目按**模块拆分资源**，不要将所有翻译放在同一个资源文件中。

### 7.3 避坑指南

1. ❌ 不要在模板中使用 `t()`：语言切换不会自动更新。
2. ❌ 不要混用插值模式：同一个翻译键只使用「数组索引」或「命名参数」一种格式。
3. ❌ 翻译键缺失不处理：线上环境务必配置 `defaultValue` 兜底。
4. ✅ SSR 环境：底层已做 `window` 兼容，无需额外处理。

------

## 八、常见问题 FAQ

### Q1：切换语言后，页面文本不更新？

A：检查是否使用了 `t()`（同步翻译），模板必须使用 `t$()` 响应式翻译。

### Q2：简写翻译键找不到文本？

A：1. 确认 `useLocalization` 传入的默认资源名和后端 / 前端资源名一致；2. 翻译键大小写严格区分。

### Q3：如何在多个模块共用公共翻译？

A：将公共翻译统一放在 `AbpUi` / `SysCommon` 公共资源中，使用完整 `资源名::键名` 调用。

### Q4：新增前端自定义翻译不生效？

A：使用 `localizationService.addLocalization` 时，`culture` 语言编码必须和项目语言编码完全一致（`zh-Hans` / `en`）。

### Q5：TypeScript 报类型错误？

A：检查 `LocalizationWithDefault` 类型导入路径是否正确，确保项目类型文件完整。