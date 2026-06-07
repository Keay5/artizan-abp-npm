# ABP Vue3 全套认证体系开发计划说明书（小白可落地·完整版）

## 0\. 文档说明（最重要）

本文档为**专属上下文归档文档**，后续所有 ABP 前端认证开发、修改、答疑、调试，全部以本文档为准。

本文档整合了：

- 你所有的疑问（为什么单独写 RememberMe、为什么从 Token 取字段、uiCulture 对接逻辑、OIDC 两种登录模式）

- 所有已手写的 Vue 架构服务（AuthService、OidcAuthService、RememberMeService、ConfigStateService）

- ABP 官方 Angular 底层原理 \+ 改造 Vue 适配逻辑

- 小白向基础知识、每一步「是什么、为什么、必须这么做」

- 完整分阶段开发步骤，可逐条落地

**后续开发规则：不跳步骤、不私自改逻辑、所有实现对齐本文档规范。**

## 1\. 前置基础知识（小白必看）

### 1\.1 ABP 框架认证核心是什么？

ABP 后端默认基于**OpenIddict（原 IdentityServer）** 实现标准 OAuth2\.0 / OIDC 认证协议。

通俗理解：

- ABP **不使用传统的 Session 登录**

- 全程使用 **Token 令牌登录**

- 所有接口请求靠 Token 识别用户、权限、角色、租户

### 1\.2 什么是 OIDC / OAuth2\.0？（极简白话）

**OAuth2**：授权协议（谁有权访问资源）

**OIDC**：在 OAuth2 基础上，增加「用户身份信息」标准化（登录、用户信息、语言、记住我）

ABP 前端登录、刷新 Token、用户信息、语言、记住我，**全部由 OIDC 协议标准化控制**。

### 1\.3 前端为什么不用手写 Token 逻辑？

最开始你拿到的 Angular 源码是空壳 AuthService，原因：

- ABP 把真实认证逻辑**全部封装在 oidc 官方库**

- 空服务是「占位抽象层」，用于用户自行实现 OIDC / 内部登录

Vue 项目同理：**空的 AuthService 是接口规范，OidcAuthService 是真实实现**。

### 1\.4 ABP 前端固定两套登录模式（必须都支持）

1. **PKCE 授权码模式（SSO 统一登录页）—— 生产推荐**

    - 跳转到后端统一登录页

    - 支持单点登录、多系统共享登录态

    - 安全最高，公网使用

2. **Password 密码模式（表单登录）—— 内网后台使用**

    - 前端自己写登录表单

    - 直接传账号密码换取 Token

    - 不对外网暴露

## 2\. 核心服务架构总览（我们已搭建的全套架构）

所有服务**严格对齐 ABP Angular 源码架构**，1:1 迁移 Vue3 版本。

### 2\.1 架构层级关系

- **IAuthService（接口层）**：统一规范，定义所有登录、Token、登出方法

- **AuthService（空实现）**：默认兜底空服务，提示需要实现 OIDC

- **OidcAuthService（真实实现）**：基于 oidc\-client\-ts 实现两套登录、Token 管理

- **RememberMeService**：独立管理「记住我」状态（SSR/SPA 双适配）

- **ConfigStateService**：全局配置、多语言、权限、功能开关、登录流语言缓存

- **HttpService**：请求拦截器自动携带 Token

## 3\. 重点难点原理答疑（你之前所有疑惑官方标准答案）

### 3\.1 为什么要单独写 RememberMeService？（核心疑问）

小白误区：记住我只是一个布尔值，为什么不直接存在登录页？

**原因1：适配 SSR / SPA 双环境（硬性需求）**

- 客户端 SPA：可以用 localStorage

- SSR 服务端渲染：**没有 window、没有 localStorage**，只能用 Cookie

所以必须封装统一服务，自动判断存储介质。

**原因2：前端本地存储可篡改、可清空，不可信**

用户清空浏览器缓存、无痕模式、换设备，本地记住我状态会丢失。

所以必须提供 **getFromToken\(\)**从后端下发的 JWT 读取真实状态。

**原因3：多处复用，解耦架构**

记住我状态在：登录页、静默刷新 Token、路由守卫、初始化配置 多处使用，不能写死在 Auth 里。

### 3\.2 为什么要从 Token 里面解析 remember\_me？

**核心原则：后端 Token 是可信的，前端本地存储是不可信的。**

场景必须依赖 Token 解析：

- 静默刷新 Token（无登录表单，无法读取本地勾选状态）

- 用户清空缓存但 Token 还在

- PKCE 跳转登录回调，本地状态还没写入

### 3\.3 uiCultureFromAuthCodeFlow 设计原理 \& 为什么必须有？

小白误区：语言直接存在本地不就行了？

**不行！因为 OIDC 登录是页面跳转，会丢失前端状态。**

完整链路：

1. 用户在 Vue 登录页选择语言 zh\-Hans

2. 跳转 OIDC 统一登录页（页面刷新、前端状态清空）

3. 登录成功回调返回 Vue 项目

4. 需要临时变量保存「跳转前的语言」

5. 刷新配置时优先使用该语言

**这就是 uiCultureFromAuthCodeFlow 的唯一作用：OIDC 登录流程的临时语言中转站。**

并且你的 ConfigState 已经写好了优先级逻辑：

临时登录语言 \> 后端默认语言

## 4\. 技术栈依赖说明（为什么选这些库）

### 4\.1 为什么 Vue 不用 angular\-oauth2\-oidc？

angular\-oauth2\-oidc **强耦合 Angular 依赖注入、RxJS**，Vue 无法使用。

Vue 标准替代：**oidc\-client\-ts**（官方标准、无框架依赖、ABP Vue 生态通用）

### 4\.2 为什么全部用 Promise 不用 Observable？

Observable 是 Angular RxJS 专属，Vue 生态统一使用 Promise \+ async/await。

所有接口 1:1 语义对齐，只是异步方式适配 Vue。

## 5\. 整体开发阶段计划（逐条落地，后续按此执行）

本章节为**后续开发执行清单**，我们之后一步步做完。

### 阶段1：环境配置初始化（已完成架构）

- 配置 environment 增加 oAuthConfig 认证参数

- 完善多环境适配

- 确认后端 ClientId、Issuer、Scope 正确

### 阶段2：基础核心服务落地（已完成编码）

- IAuthService 接口规范

- AuthService 空兜底服务

- RememberMeService 双存储适配 \+ Token 解析

- ConfigStateService 全局配置 \+ 登录流语言缓存

### 阶段3：核心 OIDC 认证服务落地（待完整对接）

- AbpAuthService 实现双登录模式

- 自动刷新 Token、静默续期

- Token 读取、过期判断、登出清除

### 阶段4：路由 \& 回调页面对接

- 配置 /auth/callback 登录回调页

- 配置 /auth/silent\-renew 静默刷新回调页

- 路由守卫：未登录拦截、登录态判断

### 阶段5：多语言登录流完整对接

- 登录页切换语言 → 赋值 uiCultureFromAuthCodeFlow

- 回调后自动用对应语言刷新全局配置

- 实现登录记忆语言功能

### 阶段6：Http 拦截器 Token 自动注入

- 请求拦截器自动携带 Bearer Token

- 401/403 自动登出、跳转登录

- 适配多租户、请求头通用规则

### 阶段7：登录页面业务实现

- 密码模式表单登录

- 记住我功能绑定 RememberMeService

- 语言切换绑定 ConfigState 登录流缓存

- 错误提示、loading 状态、防重复点击

### 阶段8：全局初始化流程最终整合

- 应用启动 init 初始化认证

- 自动恢复登录态

- 自动刷新 Token

- 全局权限、功能开关、多语言初始化完成

## 6\. 关键设计规范（后续开发必须遵守）

1. **所有认证逻辑不散落页面，统一走 AbpAuthService**

2. **记住我状态绝不手写存储，统一走 RememberMeService**

3. **全局配置、语言、权限绝不单独请求，统一走 ConfigStateService**

4. **OIDC 登录跳转前必须赋值 uiCultureFromAuthCodeFlow**

5. **所有异步认证方法统一 Promise 风格，禁止回调嵌套**

6. **优先使用后端 Token 中的状态，前端本地存储仅做缓存**

## 7\. 上下文锁定声明

从本文档生成开始，**所有后续对话、开发、修改、调试全部基于本文档上下文**。

不再重复解释基础原理、不再重复架构讨论、严格按照本开发计划迭代。

> （注：文档部分内容可能由 AI 生成）
