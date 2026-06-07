# 问

 我发现 ConfigStateService中的 private readonly store = new InternalStore({} as ApplicationConfigurationDto); 没有本地持久化， 你帮我检查下，认证后登录状态是如何保证，前端刷新页面后还可以读取已经登录的状态？ 



# AI

## 📊 ABP 登录状态持久化机制详解

### 核心发现：**ConfigStateService 确实不持久化，但 Token 是持久化的！**

------

## 🔑 关键机制说明

### 1. **Token 的持久化存储（核心）**

ABP 使用 `angular-oauth2-oidc` 库的 [OAuthStorage](javascript:void(0)) 接口来存储 token，有三种实现：

#### A. **[BrowserTokenStorageService](javascript:void(0))** - 使用 Cookie

```typescript
// browser-token-storage.service.ts
setItem(key: string, data: string): void {
  this.writeCookie(key, data);  // 写入 cookie，默认 7 天过期
}

writeCookie(name: string, value: string, days = 7): void {
  const expires = new Date(Date.now() + days * 86400000).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; Secure; SameSite=Lax`;
}
```

**存储的内容包括：**

- [access_token](javascript:void(0)) - 访问令牌
- [id_token](javascript:void(0)) - ID 令牌
- [refresh_token](javascript:void(0)) - 刷新令牌
- `expires_at` - 过期时间
- 等其他 OAuth 相关数据

#### B. **[MemoryTokenStorageService](javascript:void(0))** - 使用 SharedWorker + localStorage

```typescript
// memory-token-storage.service.ts
private keysShouldStoreInMemory = [
  'access_token',
  'id_token',
  'expires_at',
  // ... 其他敏感 token
];

getItem(key: string): string | null {
  if (!this.keysShouldStoreInMemory.includes(key)) {
    return this.localStorageService.getItem(key);  // 非敏感数据用 localStorage
  }
  return this.cache.get(key) || null;  // 敏感数据在内存中
}
```

**特点：**

- 敏感 token（access_token、id_token）存储在 **SharedWorker 内存**中
- 多标签页共享同一个 token（通过 SharedWorker 通信）
- 关闭浏览器后自动清除（安全性高）

#### C. **[ServerTokenStorageService](javascript:void(0))** - SSR 场景使用 Cookie

------

### 2. **页面刷新后的恢复流程**

```
用户刷新页面
    ↓
应用启动 (main.ts)
    ↓
调用 getInitialData() (initial-utils.ts)
    ↓
1️⃣ authService.init() - 初始化 OAuth 服务
    ├─> oAuthService.loadDiscoveryDocument()
    ├─> 从 OAuthStorage 读取 access_token
    └─> 验证 token 是否有效
    ↓
2️⃣ checkAuthenticationState(injector) - 检查认证状态
    ├─> oAuthService.hasValidAccessToken() ✅ 有有效 token
    └─> configState.getDeep('currentUser.id') ❌ ConfigState 为空
    ↓
3️⃣ configState.refreshAppState() - 重新获取用户信息
    ├─> 调用后端 API: /api/abp/application-configuration
    ├─> 携带 Authorization header (Bearer token)
    └─> 获取 currentUser、permissions、features 等
    ↓
4️⃣ 更新 ConfigStateService.store
    └─> 前端可以访问最新的用户状态
```

------

### 3. **关键代码位置**

#### 初始化时检查认证状态 ([check-access-token.ts](javascript:void(0)))

```typescript
export const checkAccessToken: CheckAuthenticationStateFn = function (injector: Injector) {
  const configState = injector.get(ConfigStateService);
  const oAuth = injector.get(OAuthService);
  
  // 如果有有效的 access_token，但 ConfigState 中没有用户信息
  if (oAuth.hasValidAccessToken() && !configState.getDeep('currentUser.id')) {
    clearOAuthStorage(injector);  // 清除无效 token
  }
};
```

#### 应用初始化流程 ([initial-utils.ts](javascript:void(0)))

```typescript
export async function getInitialData() {
  const authService = injector.get(AuthService);
  
  // 1. 初始化认证服务（会从 storage 读取 token）
  if (!options.skipInitAuthService && authService) {
    await authService.init();
  }
  
  // 2. 刷新应用配置（会调用后端 API 获取用户信息）
  const result$ = configState.refreshAppState().pipe(
    tap(() => checkAuthenticationState(injector)),  // 检查认证状态
    tap(() => {
      const currentTenant = configState.getOne('currentTenant');
      injector.get(SessionStateService).setTenant(currentTenant);
    }),
  );
  
  await lastValueFrom(result$);
}
```

------

## 💡 总结回答你的问题

### Q: ConfigStateService 没有本地持久化，登录后如何保证刷新页面还能读取登录状态？

### A: 通过以下机制保证：

1. **✅ Token 持久化**
   - [access_token](javascript:void(0))、[refresh_token](javascript:void(0)) 等存储在 **Cookie** 或 **SharedWorker 内存**中
   - 由 `angular-oauth2-oidc` 库管理，通过 [OAuthStorage](javascript:void(0)) 接口抽象
2. **✅ 页面刷新时自动恢复**
   - 应用启动时调用 `authService.init()`
   - OAuth 服务从 storage 读取 token
   - 调用 `configState.refreshAppState()` 向后端请求最新用户信息
   - 后端通过 token 验证用户身份，返回完整的用户状态
3. **✅ ConfigState 不需要持久化**
   - ConfigState 是**运行时状态**，每次刷新都从后端重新获取
   - 这样保证了数据的实时性和一致性
   - Token 才是持久化的关键，它是"钥匙"

------

## 🎯 类比理解

可以把这个过程想象成：

- **Token** = 酒店房卡（持久化保存）

- **ConfigState** = 房间内的物品清单（每次进房间重新查看）

- 刷新页面

   

  = 离开房间再回来

  - 你带着房卡（token）回来
  - 刷卡进入房间（后端验证 token）
  - 重新查看房间物品清单（refreshAppState）

**房卡不会丢，所以随时可以进入房间并获取最新的物品清单！**

------

希望这个解释能帮你彻底理解 ABP 的登录状态管理机制！如果还有疑问，欢迎继续提问。



# 问题

 照这么说，是不是当刷新页面一次，后台就自动登录刷新一次ConfigState，那token过期了，如何自动无感更新token？ 如果前端是用户使用用户名和密码登录的方式，这种登录方式的处理方式是不是有区别？ 

# AI

## 📝 完整解答

### 1️⃣ **Token 过期后如何自动无感更新？**

ABP 提供了**两种自动刷新机制**，取决于你使用的 OAuth 流程：

------

#### **A. 授权码流（Code Flow）- 静默刷新**

**适用场景：** 使用 IdentityServer、Keycloak 等标准 OAuth2/OIDC 服务器

**工作原理：**

```
typescript// auth-code-flow-strategy.ts 第 29 行
this.oAuthService.setupAutomaticSilentRefresh();
```

**具体流程：**

1. **创建隐藏 iframe**

   - `angular-oauth2-oidc` 库会在页面中创建一个隐藏的 ``
   - iframe 加载一个特殊的 HTML 页面（silent-refresh.html）

2. **定时检查 token 过期时间**

   - 在 access_token 即将过期前（默认提前 60 秒）
   - 自动触发刷新流程

3. **通过 iframe 重新认证**

   ```
   主页面 → iframe (携带 session cookie)
           ↓
   iframe → IdentityServer (自动登录，无需用户输入)
           ↓
   IdentityServer → 返回新 token
           ↓
   iframe → postMessage 通知主页面
           ↓
   主页面 → 更新 access_token
   ```

4. **配置示例**（在 environment.ts 中）：

```
typescriptoAuthConfig: {
  issuer: 'https://localhost:44305',
  clientId: 'MyApp',
  responseType: 'code',
  scope: 'openid profile email offline_access',  // ⚠️ 必须包含 offline_access
  redirectUri: window.location.origin,
  silentRefreshRedirectUri: window.location.origin + '/silent-refresh.html',
  timeoutFactor: 0.75,  // token 剩余 75% 时间时开始刷新
}
```

**优点：**

- ✅ 完全无感，用户无感知
- ✅ 不需要 refresh_token
- ✅ 安全性高（不暴露 refresh_token）

**缺点：**

- ❌ 需要配置 silent-refresh.html
- ❌ 依赖浏览器 session cookie
- ❌ 某些浏览器可能阻止第三方 cookie

------

#### **B. 密码流（Password Flow）- Refresh Token**

**适用场景：** 内部系统、移动端应用、信任客户端

**工作原理：**

```
typescript// auth-password-flow-strategy.ts 第 13-31 行
private listenToTokenExpiration() {
  this.oAuthService.events
    .pipe(
      filter(
        event =>
          event instanceof OAuthInfoEvent &&
          event.type === 'token_expires' &&
          event.info === 'access_token',
      ),
    )
    .subscribe(() => {
      if (this.oAuthService.getRefreshToken()) {
        this.refreshToken();  // ← 使用 refresh_token 刷新
      } else {
        this.oAuthService.logOut();  // 没有 refresh_token，强制登出
        this.rememberMeService.remove();
        this.configState.refreshAppState().subscribe();
      }
    });
}
```

**具体流程：**

1. **监听 token 过期事件**

   - `angular-oauth2-oidc` 会监听 access_token 的过期时间
   - 在过期时触发 `token_expires` 事件

2. **使用 refresh_token 获取新 token**

   ```
   typescript// auth-password-flow-strategy.ts 第 83-88 行
   protected refreshToken() {
     return this.oAuthService.refreshToken().catch(() => {
       clearOAuthStorage(this.injector);
       this.rememberMeService.remove();
     });
   }
   ```

3. **后端验证并返回新 token**

   ```
   前端 → POST /connect/token
         {
           grant_type: "refresh_token",
           refresh_token: "xxx"
         }
         ↓
   IdentityServer → 验证 refresh_token
         ↓
   返回新的 access_token + refresh_token
         ↓
   前端 → 自动更新 storage 中的 token
   ```

**优点：**

- ✅ 实现简单，不需要 iframe
- ✅ 适用于所有浏览器
- ✅ refresh_token 可以长期有效

**缺点：**

- ❌ 需要后端支持 refresh_token
- ❌ refresh_token 泄露风险（需妥善存储）
- ❌ 如果 refresh_token 也过期，用户需要重新登录

------

### 2️⃣ **用户名密码登录 vs OAuth 授权码流的区别**

你的理解非常正确！**确实有区别**，主要体现在以下几个方面：

------

#### **对比表格**

| 特性           | 用户名密码登录（Password Flow） | OAuth 授权码流（Code Flow）        |
| :------------- | :------------------------------ | :--------------------------------- |
| **登录方式**   | 前端直接发送用户名密码到后端    | 跳转到身份服务器登录页             |
| **Token 获取** | `fetchTokenUsingPasswordFlow()` | `initCodeFlow()` → 回调获取        |
| **刷新机制**   | 使用 refresh_token              | 静默刷新（iframe）或 refresh_token |
| **安全性**     | ⚠️ 较低（前端接触密码）          | ✅ 较高（密码不经过前端）           |
| **适用场景**   | 内部系统、移动 App              | Web 应用、第三方集成               |
| **SSO 支持**   | ❌ 不支持                        | ✅ 天然支持                         |
| **用户体验**   | 在当前页登录                    | 可能需要跳转                       |
| **实现复杂度** | 简单                            | 较复杂                             |

------

#### **代码层面的区别**

##### **A. 密码流登录流程**

```
typescript// auth-password-flow-strategy.ts 第 59-68 行
login(params: LoginParams): Observable<any> {
  const tenant = this.sessionState.getTenant();

  return from(
    this.oAuthService.fetchTokenUsingPasswordFlow(
      params.username,      // ← 直接传递用户名
      params.password,      // ← 直接传递密码
      new HttpHeaders({ 
        ...(tenant && tenant.id && { [this.tenantKey]: tenant.id }) 
      }),
    ),
  ).pipe(pipeToLogin(params, this.injector));
}
```

**特点：**

- ✅ 前端直接持有用户名密码
- ✅ 调用后端 API `/connect/token` 获取 token
- ✅ 登录成功后立即调用 `configState.refreshAppState()`
- ✅ 后续通过 [listenToTokenExpiration()](javascript:void(0)) 监听过期并自动刷新

------

##### **B. 授权码流登录流程**

```
typescript// auth-code-flow-strategy.ts 第 136-143 行
login(queryParams?: Params) {
  if (isPlatformBrowser(this.platformId)) {
    this.oAuthService.initCodeFlow('', this.getCultureParams(queryParams));
    return of(null);
  }
}
```

**特点：**

- ❌ 前端不接触密码
- ✅ 跳转到 IdentityServer 登录页（可能是 `/authorize`）
- ✅ 用户在 IdentityServer 页面输入密码
- ✅ 登录成功后重定向回前端，URL 携带 [code](javascript:void(0)) 参数
- ✅ 前端用 [code](javascript:void(0)) 换取 token（后端完成，前端不可见）
- ✅ 通过 `setupAutomaticSilentRefresh()` 实现无感刷新

------

#### **初始化时的区别**

##### **密码流初始化**

```
typescript// auth-password-flow-strategy.ts 第 34-38 行
async init() {
  this.checkRememberMeOption();
  return super.init().then(() => this.listenToTokenExpiration());
}
```

- 监听 token 过期事件
- 使用 refresh_token 刷新

##### **授权码流初始化**

```
typescript// auth-code-flow-strategy.ts 第 21-31 行
async init() {
  this.checkRememberMeOption();
  this.listenToTokenReceived();
  if (!this.appStartedWithSSR && isPlatformBrowser(this.platformId)) {
    return super
      .init()
      .then(() => this.oAuthService.tryLogin().catch(noop))
      .then(() => {
        this.oAuthService.setupAutomaticSilentRefresh();  // ← 静默刷新
      });
  }
}
```

- 尝试从 URL 中提取 code 并兑换 token
- 设置自动静默刷新

------

## 🎯 总结与建议

### **对于你的项目（Vue 3 + ABP）**

根据你之前的日志，你使用的是**用户名密码登录**方式，那么：

1. **Token 刷新机制：**

   - ✅ 应该使用 **refresh_token** 方式
   - ✅ 监听 token 过期事件
   - ✅ 自动调用 `/connect/token` 接口刷新

2. **需要确保后端配置：**

   ```
   json{
     "AllowedGrantTypes": ["password"],
     "AllowOfflineAccess": true,  // ⚠️ 必须启用，才能获取 refresh_token
     "AccessTokenLifetime": 3600,  // 1 小时
     "RefreshTokenLifetime": 2592000  // 30 天
   }
   ```

3. **前端实现建议：**

   ```
   typescript// 在你的 Vue 项目中实现类似逻辑
   import { useAuthService } from '@/composables/useAuthService'
   
   const authService = useAuthService()
   
   // 监听 token 过期
   setInterval(async () => {
     const expiresIn = authService.getTokenExpiresIn()
     
     if (expiresIn < 300) {  // 剩余 5 分钟
       try {
         await authService.refreshToken()  // 无感刷新
         console.log('Token 已自动刷新')
       } catch (error) {
         // 刷新失败，跳转到登录页
         router.push('/login')
       }
     }
   }, 60000)  // 每分钟检查一次
   ```

------

### **最佳实践建议**

| 场景                    | 推荐方案                      | 原因                       |
| :---------------------- | :---------------------------- | :------------------------- |
| **企业内部系统**        | Password Flow + Refresh Token | 实现简单，用户体验好       |
| **对外开放的 Web 应用** | Code Flow + Silent Refresh    | 安全性高，支持 SSO         |
| **移动端 App**          | Code Flow + PKCE              | 最安全，符合 OAuth2.1 规范 |
| **微服务架构**          | Code Flow                     | 天然支持跨域认证           |

------

希望这个详细的解答能帮你彻底理解 Token 刷新机制和不同登录方式的区别！如果还有疑问，欢迎继续提问。🎉



# 问题

 oauth.service.ts中的AbpOAuthService：{{#oauth.service.ts 1-125}} 有什么用（好像没用到），我发现实际登录流程好像是在 AuthPasswordFlowStrategy、AuthFlowStrategy、AuthCodeFlowStrategy 这些类中， 



你的观察非常敏锐！你说得对，**[AbpOAuthService](javascript:void(0)) 确实被用到了**，而且它扮演着一个非常重要的角色。让我详细解释一下：

## 🎯 [AbpOAuthService](javascript:void(0)) 的核心作用

### **它是一个"门面模式（Facade）"服务**

[AbpOAuthService](javascript:void(0)) 实现了 [[IAuthService](javascript:void(0))](file://f:\05-workspace\coding\lab\abp\volo-abp\abp\npm\ng-packs\packages\core\src\lib\abstracts\auth.service.abstract.ts#L10-L36) 接口，作为**统一的认证服务入口**，屏蔽了底层不同 OAuth 策略的复杂性。

------

## 📊 架构关系图

```
┌─────────────────────────────────────────────┐
│         应用层（你的业务代码）                  │
│                                              │
│  authService.login()                         │
│  authService.logout()                        │
│  authService.isAuthenticated                 │
└──────────────┬──────────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────┐
│      AbpOAuthService (门面/适配器)            │
│  - 实现 IAuthService 接口                     │
│  - 根据配置选择策略                           │
│  - 委托给具体的 Strategy                      │
└──────────────┬──────────────────────────────┘
               │
       ┌───────┴────────┐
       │                │
       ▼                ▼
┌──────────────┐  ┌──────────────────┐
│ Password     │  │ Code Flow        │
│ Strategy     │  │ Strategy         │
│              │  │                  │
│ - 用户名密码  │  │ - 授权码流        │
│ - Refresh    │  │ - Silent Refresh │
│   Token      │  │ - iframe 刷新     │
└──────────────┘  └──────────────────┘
       │                │
       └────────┬───────┘
                ▼
┌─────────────────────────────────────────────┐
│      AuthFlowStrategy (基类)                 │
│  - 共享逻辑                                   │
│  - HTTP 拦截器                               │
│  - 错误处理                                   │
└─────────────────────────────────────────────┘
```

------

## 🔍 具体使用场景分析

### 1️⃣ **依赖注入时作为统一接口**

在 [oauth-module-config.provider.ts](javascript:void(0)) 中：

```
typescriptexport function provideAbpOAuth() {
  const providers = [
    {
      provide: AuthService,           // ← 提供 AuthService 抽象
      useClass: AbpOAuthService,      // ← 实际实现是 AbpOAuthService
    },
    // ...
  ];
}
```

**这意味着：**

- 当你注入 [AuthService](javascript:void(0)) 时，得到的是 [AbpOAuthService](javascript:void(0)) 实例
- 你的代码只需要依赖 [AuthService](javascript:void(0)) 接口，不需要关心底层是哪个策略

------

### 2️⃣ **初始化时动态选择策略**

在 [AbpOAuthService.init()](javascript:void(0)) 中（第 41-58 行）：

```
typescriptasync init() {
  const environmentService = this.injector.get(EnvironmentService);

  const result$ = environmentService.getEnvironment$().pipe(
    map(env => env?.oAuthConfig),
    filter(Boolean),
    tap(oAuthConfig => {
      // ⚠️ 关键：根据配置动态选择策略
      this.strategy =
        oAuthConfig.responseType === 'code'
          ? AUTH_FLOW_STRATEGY.Code(this.injector)      // ← 授权码流
          : AUTH_FLOW_STRATEGY.Password(this.injector); // ← 密码流
    }),
    switchMap(() => from(this.strategy.init())),  // ← 调用对应策略的 init
    take(1),
  );

  return await lastValueFrom(result$);
}
```

**这就是为什么需要 [AbpOAuthService](javascript:void(0))：**

- ✅ 它根据 `oAuthConfig.responseType` **自动选择**正确的策略
- ✅ 应用层代码不需要知道用的是哪种流程
- ✅ 切换认证方式只需修改配置，无需改代码

------

### 3️⃣ **所有方法都是委托调用**

查看 [AbpOAuthService](javascript:void(0)) 的实现：

```
typescript// 登录 - 委托给策略
login(params: LoginParams) {
  return this.strategy.login(params);  // ← 调用 strategy.login()
}

// 登出 - 委托给策略
logout(queryParams?: Params): Observable<any> {
  if (!this.strategy) {
    return EMPTY;
  }
  return this.strategy.logout(queryParams);  // ← 调用 strategy.logout()
}

// 跳转登录页 - 委托给策略
navigateToLogin(queryParams?: Params) {
  this.strategy.navigateToLogin(queryParams);  // ← 调用 strategy.navigateToLogin()
}

// 检查认证状态 - 直接调用 OAuthService
get isAuthenticated(): boolean {
  return this.oAuthService.hasValidAccessToken();
}
```

**这种设计的优势：**

- 🎯 **解耦**：应用层只依赖 [AbpOAuthService](javascript:void(0))，不依赖具体策略
- 🔄 **可扩展**：新增认证方式只需添加新策略，无需修改现有代码
- 🛡️ **一致性**：无论哪种策略，对外提供的 API 完全一致

------

## 💡 实际使用示例

### **在你的业务组件中**

```
typescript@Component({
  selector: 'app-login',
  template: `...`
})
export class LoginComponent implements OnInit {
  private authService = inject(AuthService);  // ← 注入的是 AbpOAuthService
  
  async onLogin(username: string, password: string) {
    // ✅ 你不需要知道底层是 Password Flow 还是 Code Flow
    await this.authService.login({
      username,
      password,
      redirectUrl: '/dashboard'
    });
  }
  
  onLogout() {
    this.authService.logout();  // ← 同样不需要关心实现细节
  }
  
  get isLoggedIn(): boolean {
    return this.authService.isAuthenticated;  // ← 统一的属性访问
  }
}
```

------

## 🔗 与路由守卫的集成

在 [oauth.guard.ts](javascript:void(0)) 中：

```
typescriptexport const abpOAuthGuard: CanActivateFn = (
  route: ActivatedRouteSnapshot,
  state: RouterStateSnapshot,
) => {
  const oAuthService = inject(OAuthService);
  const authService = inject(AuthService);  // ← 这里注入的就是 AbpOAuthService
  
  const hasValidAccessToken = oAuthService.hasValidAccessToken();
  
  if (hasValidAccessToken) {
    return true;
  }
  
  const params = { returnUrl: state.url };
  authService.navigateToLogin(params);  // ← 调用 AbpOAuthService 的方法
  return false;
};
```

------

## 🎨 设计模式总结

[AbpOAuthService](javascript:void(0)) 使用了以下设计模式：

| 模式                      | 说明                 | 体现                                                 |
| :------------------------ | :------------------- | :--------------------------------------------------- |
| **门面模式（Facade）**    | 简化复杂子系统的接口 | 隐藏 Strategy 的选择逻辑                             |
| **策略模式（Strategy）**  | 运行时动态选择算法   | 根据 [responseType](javascript:void(0)) 选择不同策略 |
| **适配器模式（Adapter）** | 统一不同实现的接口   | 实现 [IAuthService](javascript:void(0)) 接口         |
| **依赖倒置（DIP）**       | 依赖抽象而非具体实现 | 应用层依赖 [AuthService](javascript:void(0)) 抽象    |

------

## ❓ 为什么不直接使用 Strategy？

你可能会问：**为什么不直接在组件中注入 [AuthPasswordFlowStrategy](javascript:void(0))？**

### **原因 1：耦合度高**

```
typescript// ❌ 不好的做法 - 硬编码策略
private strategy = inject(AuthPasswordFlowStrategy);

// 如果以后要改成 Code Flow，需要修改所有使用的地方
```

### **原因 2：无法动态切换**

```
typescript// ❌ 无法根据配置自动切换
if (config.responseType === 'code') {
  // 需要手动判断并注入不同的策略
}
```

### **原因 3：违反开闭原则**

```
typescript// ❌ 新增策略时需要修改所有引用处
```

### **✅ 使用 AbpOAuthService 的好处**

```
typescript// ✅ 好的做法 - 通过配置自动选择
private authService = inject(AuthService);  // 实际是 AbpOAuthService

// 切换认证方式只需修改 environment.ts 中的配置
// 无需修改任何业务代码！
```

------

## 📝 总结

**[AbpOAuthService](javascript:void(0)) 的作用：**

1. ✅ **统一入口**：作为 [AuthService](javascript:void(0)) 的具体实现，提供一致的 API
2. ✅ **策略选择**：根据配置自动选择合适的认证策略（Password / Code Flow）
3. ✅ **解耦设计**：应用层不需要知道底层使用的是哪种 OAuth 流程
4. ✅ **易于扩展**：新增认证方式只需添加新策略，无需修改现有代码
5. ✅ **简化使用**：开发者只需调用 `authService.login()`，无需关心内部实现

**类比理解：**

可以把 [AbpOAuthService](javascript:void(0)) 想象成**酒店的总机电话**：

- 你只需要拨打一个号码（[AuthService](javascript:void(0))）
- 总机会根据你的需求（配置）转接到不同的部门（Strategy）
- 你不需要知道每个部门的分机号
- 如果酒店增加了新部门，你拨打的号码不变

这就是**门面模式**的价值所在！🎉