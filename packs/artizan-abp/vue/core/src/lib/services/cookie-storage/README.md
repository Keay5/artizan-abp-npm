# Vue CookieStorageService 实现指南

## 一、设计背景与目标

### 1.1 解决的问题

在 Web 应用中，`localStorage` 虽然方便但存在以下局限：

- **服务端不可访问**：SSR 环境下服务器无法读取 `localStorage`
- **不随请求发送**：每次需要手动附加到请求头
- **跨域限制严格**：受同源策略严格限制

Cookie 存储则提供了不同的能力：

- ✅ **自动随请求发送**：适合认证 Token、会话 ID
- ✅ **服务端可访问**：SSR 场景下服务器可直接读取
- ✅ **支持过期时间**：内置 `Max-Age` 和 `Expires` 机制
- ✅ **跨子域共享**：通过 `Domain` 属性可在子域间共享

### 1.2 设计目标

1. **接口一致性**：实现标准 `Storage` 接口，与 `localStorage` 使用方式一致
2. **SSR 安全**：在服务端渲染环境下优雅降级，不抛出错误
3. **安全性优先**：默认启用 `Secure` 和 `SameSite=Lax`，防止常见攻击
4. **类型安全**：完整的 TypeScript 类型定义和智能提示
5. **单例模式**：符合框架规范，所有组件共享同一实例

## 二、架构设计与选型

### 2.1 技术栈选择

| 特性           | Angular 版本                        | Vue 版本                        | 选择理由                     |
| :------------- | :---------------------------------- | :------------------------------ | :--------------------------- |
| **依赖注入**   | `inject(PLATFORM_ID)`               | `typeof window !== 'undefined'` | Vue 无需 DI，直接检测环境    |
| **文档访问**   | `inject(DOCUMENT)`                  | `window.document`               | 浏览器全局对象               |
| **SSR 请求头** | `inject(REQUEST)`                   | ❌ 移除                          | Vue SSR 通常通过其他机制处理 |
| **实例管理**   | `@Injectable({providedIn: 'root'})` | 模块级单例缓存                  | 符合项目规范                 |

### 2.2 核心组件职责

```
AbpCookieStorageService
├── Storage 接口实现
│   ├── length - Cookie 数量
│   ├── getItem() - 读取 Cookie
│   ├── setItem() - 设置 Cookie
│   ├── removeItem() - 删除 Cookie
│   ├── clear() - 清空所有 Cookie
│   └── key() - 按索引获取键名
├── 扩展功能
│   └── setItemWithExpiry() - 设置带过期时间的 Cookie
└── 内部工具
    ├── isBrowser (getter) - SSR 检测
    ├── document (getter) - 安全访问 document
    ├── keys() - 解析所有 Cookie 键名
    └── setCookie() - 底层 Cookie 写入逻辑
```

### 2.3 单例模式实现

```typescript
// 模块级变量缓存实例
let instance: AbpCookieStorageService | null = null;

export function useCookieStorage(): AbpCookieStorageService {
  if (!instance) {
    instance = new AbpCookieStorageService();
  }
  return instance; // 始终返回同一实例
}
```

**设计考量**：

- ✅ 确保全局状态一致性
- ✅ 避免重复创建实例的内存开销
- ✅ 与其他服务（ConfigStateService、PermissionService）保持架构统一

## 三、核心难点与解决方案

### 3.1 SSR 环境下的安全访问

**问题**：在服务端渲染时，`window` 和 [document](javascript:void(0)) 未定义，直接访问会抛出错误。

**解决方案**：

```typescript
private get isBrowser(): boolean {
  return typeof window !== 'undefined';
}

private get document(): Document | undefined {
  return this.isBrowser ? window.document : undefined;
}
```

**所有公共方法都进行 SSR 检查**：

```typescript
getItem(key: string): string | null {
  if (!this.isBrowser) {
    return null; // SSR 环境下返回 null，不抛错
  }
  // ... 正常逻辑
}
```

### 3.2 Cookie 解析与编码

**问题**：`document.cookie` 返回的是分号分隔的字符串，需要正确解析和编码。

**解决方案**：

```typescript
// 读取时解码
getItem(key: string): string | null {
  const name = key + '=';
  const parts = (this.document!.cookie || '').split('; ');
  for (const p of parts) {
    if (p.startsWith(name)) {
      return decodeURIComponent(p.slice(name.length)); // URL 解码
    }
  }
  return null;
}

// 写入时编码
setItem(key: string, value: string): void {
  this.setCookie(key, encodeURIComponent(value), { /* options */ }); // URL 编码
}
```

### 3.3 Cookie 删除的实现

**问题**：浏览器没有直接的"删除 Cookie"API。

**解决方案**：将 `Max-Age` 设置为 `-1`，使 Cookie 立即过期：

```typescript
removeItem(key: string): void {
  if (!this.isBrowser) return;
  this.setCookie(key, '', { maxAge: -1, path: '/' });
}
```

### 3.4 安全性默认值

**问题**：开发者可能忘记设置安全选项，导致 CSRF/XSS 漏洞。

**解决方案**：在 [setItem()](javascript:void(0)) 中强制使用安全默认值：

```typescript
setItem(key: string, value: string): void {
  if (!this.isBrowser) return;
  this.setCookie(key, encodeURIComponent(value), {
    path: '/',           // 全站可访问
    sameSite: 'Lax',     // 防止 CSRF
    secure: true,        // 仅 HTTPS
  });
}
```

## 四、交互逻辑详解

### 4.1 Cookie 设置流程

```
用户调用 setItem(key, value)
    ↓
检查是否在浏览器环境 (isBrowser)
    ↓
是 → URL 编码 value
    ↓
构建 Cookie 字符串
    ├─ name=value
    ├─ Path=/
    ├─ SameSite=Lax
    └─ Secure
    ↓
写入 document.cookie
    ↓
浏览器自动管理 Cookie 生命周期
```

### 4.2 Cookie 读取流程

```
用户调用 getItem(key)
    ↓
检查是否在浏览器环境
    ↓
是 → 读取 document.cookie
    ↓
按 "; " 分割成数组
    ↓
遍历查找匹配的 key
    ↓
找到 → URL 解码并返回值
未找到 → 返回 null
```

### 4.3 带过期时间的 Cookie

```
用户调用 setItemWithExpiry(key, value, seconds)
    ↓
计算 maxAge = Math.max(0, Math.floor(seconds))
    ↓
调用 setCookie() 并传入 maxAge 选项
    ↓
浏览器根据 Max-Age 自动管理过期
    ↓
过期后 Cookie 自动从 document.cookie 中消失
```

## 五、使用示例

### 5.1 基础用法

```typescript
import { useCookieStorage } from '@artizan-abp/vue/core';

const storage = useCookieStorage();

// 设置 Cookie
storage.setItem('username', 'john_doe');

// 读取 Cookie
const username = storage.getItem('username');
console.log(username); // 'john_doe'

// 删除 Cookie
storage.removeItem('username');

// 清空所有 Cookie
storage.clear();
```

### 5.2 认证 Token 管理

```typescript
// 登录时保存 Token（2 小时过期）
const handleLogin = async (credentials: LoginDto) => {
  const response = await api.login(credentials);
  const storage = useCookieStorage();
  
  storage.setItemWithExpiry('auth_token', response.token, 7200);
  
  // 跳转到首页
  router.push('/dashboard');
};

// 请求拦截器中自动附加 Token
axios.interceptors.request.use((config) => {
  const storage = useCookieStorage();
  const token = storage.getItem('auth_token');
  
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  
  return config;
});

// 登出时清除 Token
const handleLogout = () => {
  const storage = useCookieStorage();
  storage.removeItem('auth_token');
  router.push('/login');
};
```

### 5.3 用户偏好设置

```typescript
<template>
  <div :class="theme">
    <button @click="toggleTheme">切换主题</button>
    <select v-model="language" @change="changeLanguage">
      <option value="zh-CN">中文</option>
      <option value="en">English</option>
    </select>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useCookieStorage } from '@artizan-abp/vue/core';

const storage = useCookieStorage();
const theme = ref<'light' | 'dark'>('light');
const language = ref('zh-CN');

onMounted(() => {
  // 从 Cookie 加载用户偏好
  const savedTheme = storage.getItem('theme') as 'light' | 'dark';
  const savedLang = storage.getItem('language');
  
  if (savedTheme) theme.value = savedTheme;
  if (savedLang) language.value = savedLang;
});

const toggleTheme = () => {
  theme.value = theme.value === 'light' ? 'dark' : 'light';
  storage.setItem('theme', theme.value);
};

const changeLanguage = () => {
  storage.setItem('language', language.value);
  // 触发 i18n 语言切换
  i18n.global.locale.value = language.value;
};
</script>
```

### 5.4 在 Pinia Store 中使用

```typescript
import { defineStore } from 'pinia';
import { useCookieStorage } from '@artizan-abp/vue/core';

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: null as string | null,
    user: null as UserDto | null,
  }),
  
  getters: {
    isAuthenticated: (state) => !!state.token,
  },
  
  actions: {
    async login(credentials: LoginDto) {
      const response = await api.login(credentials);
      
      this.token = response.token;
      this.user = response.user;
      
      // 持久化到 Cookie（7 天过期）
      const storage = useCookieStorage();
      storage.setItemWithExpiry('auth_token', response.token, 7 * 24 * 3600);
    },
    
    logout() {
      this.token = null;
      this.user = null;
      
      const storage = useCookieStorage();
      storage.removeItem('auth_token');
    },
    
    // 应用启动时从 Cookie 恢复会话
    async restoreSession() {
      const storage = useCookieStorage();
      const token = storage.getItem('auth_token');
      
      if (token) {
        try {
          const user = await api.getCurrentUser(token);
          this.token = token;
          this.user = user;
        } catch (error) {
          // Token 失效，清除 Cookie
          storage.removeItem('auth_token');
          this.logout();
        }
      }
    }
  }
});
```

### 5.5 跨标签页同步

```typescript
// useSharedState.ts - 跨标签页共享状态
import { ref, watch } from 'vue';
import { useCookieStorage } from '@artizan-abp/vue/core';

export function useSharedCounter() {
  const storage = useCookieStorage();
  const count = ref<number>(parseInt(storage.getItem('counter') || '0'));
  
  // 监听变化并同步到 Cookie
  watch(count, (newValue) => {
    storage.setItem('counter', newValue.toString());
  });
  
  // 定期从 Cookie 重新加载（检测其他标签页的修改）
  setInterval(() => {
    const latest = storage.getItem('counter');
    if (latest) {
      count.value = parseInt(latest);
    }
  }, 1000);
  
  const increment = () => count.value++;
  const decrement = () => count.value--;
  
  return { count, increment, decrement };
}
```

### 5.6 SSR 环境下的安全使用

```typescript
// App.vue
<script setup lang="ts">
import { onMounted } from 'vue';
import { useCookieStorage } from '@artizan-abp/vue/core';

const storage = useCookieStorage();

// 在客户端挂载后操作 Cookie
onMounted(() => {
  // 此时 window 已定义，可以安全操作
  const theme = storage.getItem('theme');
  console.log('当前主题:', theme);
});

// 在 setup 阶段调用也不会报错（只是不执行实际操作）
const initialTheme = storage.getItem('theme'); // SSR 时返回 null
</script>
```

## 六、最佳实践

### 6.1 推荐做法 vs 避免做法

```
typescript// ✅ 推荐：使用 setItemWithExpiry 设置过期时间
storage.setItemWithExpiry('session_id', 'abc123', 3600);

// ❌ 避免：永久有效的敏感数据
storage.setItem('session_id', 'abc123');

// ✅ 推荐：存储前进行 JSON 序列化
storage.setItem('preferences', JSON.stringify({ theme: 'dark' }));

// ❌ 避免：直接存储对象（会变成 "[object Object]"）
storage.setItem('preferences', { theme: 'dark' } as any);

// ✅ 推荐：读取时使用默认值
const theme = storage.getItem('theme') || 'light';

// ❌ 避免：假设 Cookie 一定存在
const theme = storage.getItem('theme')!; // 可能为 null

// ✅ 推荐：敏感数据设置较短的过期时间
storage.setItemWithExpiry('auth_token', token, 3600); // 1 小时

// ❌ 避免：Token 永久有效
storage.setItem('auth_token', token);
```

### 6.2 性能优化建议

1. **减少 Cookie 大小**：Cookie 会随每次请求发送，影响性能

   ```typescript
   // ✅ 只存储必要的标识
   storage.setItem('user_id', '12345');
   
   // ❌ 不要存储大量数据
   storage.setItem('user_profile', JSON.stringify(largeUserProfile));
   ```

2. **合理设置路径**：限制 Cookie 的作用范围

   ```typescript
   // 如果只需要在 /admin 路径下访问
   // 需要自定义 setCookie 调用
   ```

3. **批量操作优化**：

   ```typescript
   // ✅ 一次性设置多个相关配置
   const saveSettings = (settings: Record<string, string>) => {
     Object.entries(settings).forEach(([key, value]) => {
       storage.setItem(`setting_${key}`, value);
     });
   };
   ```

### 6.3 安全性最佳实践

1. **生产环境强制 HTTPS**：

   ```typescript
   // 代码中已默认设置 secure: true
   // 确保部署时使用 HTTPS
   ```

2. **防止 XSS 攻击**：

   ```typescript
   // ✅ 对用户输入进行转义
   const userInput = '<script>alert("xss")</script>';
   storage.setItem('comment', encodeURIComponent(userInput));
   ```

3. **合理的 SameSite 策略**：

   ```typescript
   // Lax: 大多数场景的平衡选择（默认）
   // Strict: 最高安全性，但可能影响用户体验
   // None: 仅在跨域场景使用，必须配合 Secure
   ```

## 七、常见问题解答

### Q1: Cookie 和 localStorage 有什么区别？应该用哪个？

**A:**

| 特性           | Cookie              | localStorage       |
| :------------- | :------------------ | :----------------- |
| **容量**       | ~4KB                | ~5MB               |
| **服务端访问** | ✅ 自动发送          | ❌ 需手动附加       |
| **过期时间**   | ✅ 内置支持          | ❌ 需自行实现       |
| **性能影响**   | 每次请求都发送      | 无额外开销         |
| **适用场景**   | 认证 Token、会话 ID | 用户偏好、缓存数据 |

**选择建议**：

- 需要服务端读取 → 用 Cookie
- 存储大量数据 → 用 localStorage
- 认证相关 → 用 Cookie
- 纯前端状态 → 用 localStorage

### Q2: 为什么删除 Cookie 后要设置 `path: '/'`？

**A:** Cookie 的作用域由 [path](javascript:void(0)) 决定。如果设置 Cookie 时指定了 `path: '/admin'`，那么删除时也必须指定相同的路径，否则无法删除：

```typescript
// 设置时
storage.setCookie('key', 'value', { path: '/admin' });

// 删除时必须匹配 path
storage.setCookie('key', '', { path: '/admin', maxAge: -1 });
```

我们的实现默认使用 `path: '/'`，所以删除时也使用相同的路径。

### Q3: 如何在 SSR 环境下读取 Cookie？

**A:** 在 Nuxt.js 等 SSR 框架中，可以通过以下方式：

```typescript
// Nuxt 3 示例
export default defineEventHandler((event) => {
  const cookies = parseCookies(event);
  const token = cookies.auth_token;
  
  // 在服务端使用 token
  return { authenticated: !!token };
});
```

在客户端 hydration 后，[useCookieStorage()](javascript:void(0)) 会自动切换到浏览器环境。

### Q4: Cookie 被 HttpOnly 标志保护怎么办？

**A:** HttpOnly Cookie 无法通过 JavaScript 访问，这是浏览器的安全机制。如果需要服务端设置的 Cookie：

```typescript
// 服务端设置 HttpOnly Cookie（以 Express 为例）
res.cookie('session_id', sessionId, {
  httpOnly: true,  // JavaScript 无法访问
  secure: true,
  sameSite: 'strict'
});

// 客户端只能通过 HTTP 请求间接使用
// 浏览器会自动在请求中携带该 Cookie
```

对于这种情况，建议使用非 HttpOnly Cookie 存储客户端可访问的数据。

### Q5: 如何调试 Cookie？

**A:**

1. **浏览器开发者工具**：

   - Chrome: DevTools → Application → Cookies
   - Firefox: DevTools → Storage → Cookies

2. **代码调试**：

   ```typescript
   const storage = useCookieStorage();
   
   // 查看所有 Cookie
   console.log('All cookies:', document.cookie);
   
   // 查看数量
   console.log('Cookie count:', storage.length);
   
   // 遍历所有 Cookie
   for (let i = 0; i < storage.length; i++) {
     const key = storage.key(i);
     console.log(`${key}: ${storage.getItem(key)}`);
   }
   ```

## 八、总结与展望

### 8.1 核心优势

1. **接口标准化**：完全兼容 `Storage` 接口，降低学习成本
2. **SSR 友好**：优雅的服务端渲染支持
3. **安全性优先**：默认的安全配置防止常见漏洞
4. **类型安全**：完整的 TypeScript 支持
5. **单例模式**：符合框架架构规范

### 8.2 后续优化方向

1. **加密支持**：添加可选的 Cookie 值加密功能

   ```typescript
   storage.setItemEncrypted('sensitive_data', value, encryptionKey);
   ```

2. **压缩支持**：对大体积数据进行压缩存储

   ```typescript
   storage.setItemCompressed('large_data', jsonData);
   ```

3. **事件通知**：提供 Cookie 变化的监听机制

   ```typescript
   storage.on('change', (key, newValue) => {
     console.log(`${key} changed to ${newValue}`);
   });
   ```

4. **批量操作 API**：优化多次读写的性能

   ```typescript
   storage.setItems({
     theme: 'dark',
     language: 'zh-CN',
     fontSize: '14px'
   });
   ```

### 8.3 与 Angular 版本的对比

| 特性           | Angular 版本        | Vue 版本              |
| :------------- | :------------------ | :-------------------- |
| **依赖注入**   | 使用 `inject()`     | 直接访问全局对象      |
| **SSR 请求头** | 支持 `REQUEST` 注入 | ❌ 暂未实现            |
| **实例管理**   | `@Injectable`       | 模块级单例            |
| **代码量**     | ~100 行             | ~350 行（含详细注释） |
| **文档完整性** | 基础注释            | 完整 TSDoc + 示例     |

Vue 版本在保持功能一致的前提下，提供了更详细的文档和更多使用示例，便于开发者快速上手。

------

**文档版本**: v1.0
**最后更新**: 2026-06-05
**维护者**: Artizan Team