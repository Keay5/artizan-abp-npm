# 详细使用示例（超级完整）

## 1. 定义状态接口

```typescript
interface AppConfig {
  user: {
    name: string;
    profile: {
      language: string;
      theme: string;
    };
  };
  api: {
    baseUrl: string;
    timeout: number;
  };
  loading: boolean;
}
```

## 2. 定义初始状态

```typescript
const initialState: AppConfig = {
  user: {
    name: '',
    profile: {
      language: 'zh-Hans',
      theme: 'light',
    },
  },
  api: {
    baseUrl: '/api',
    timeout: 5000,
  },
  loading: false,
};
```

## 3. 创建 Store 实例

```typescript
const configStore = new InternalStore<AppConfig>(initialState);
```

## 4. 读取状态（只读）

```typescript
console.log(configStore.state.user.profile.language);
console.log(configStore.state.api.baseUrl);
```

## 5. 浅层更新（patch）

```typescript
configStore.patch({
  loading: true,
});
```

## 6. 深层更新（deepPatch）

```typescript
// 只更新深层嵌套属性
configStore.deepPatch({
  user: {
    profile: {
      language: 'en',
      theme: 'dark',
    },
  },
});
```

## 7. 全量覆盖状态

```typescript
configStore.set({
  user: {
    name: '李四',
    profile: {
      language: 'zh-Hans',
      theme: 'light',
    },
  },
  api: {
    baseUrl: '/new-api',
    timeout: 10000,
  },
  loading: false,
});
```

## 8. 重置为初始状态

```typescript
configStore.reset(initialState);
```

------

# ✅ 这个类的核心优势（你一定会用到）

1. **完全 Vue 原生**，无任何第三方依赖
2. **只读保护**，外部无法篡改状态
3. **支持浅层 / 深层更新**，适配所有业务场景
4. **类型安全**，配合 DeepPartial 完美提示
5. **可继承、可扩展**，适合做业务基类