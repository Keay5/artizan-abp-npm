## 当前架构

```text
npm/packs/
├── artizan-abp/          # 聚合包
│   └── vue/
│       └── core/         # @abp/vue.core (待实现)
├── artizan-storage/      # 存储工具包
│   └── src/index.ts
├── package.json          # 根 workspace 配置
└── package-lock.json
```

------



##  基于纯 npm workspaces 方案 

### 1. 根 package.json 添加构建脚本

```json
{
  "name": "@artizan/packages",
  "private": true,
  "workspaces": [
    "artizan-abp/*",
    "artizan-storage/*"
  ],
  "scripts": {
    "build": "npm run build --workspaces",
    "clean": "npm run clean --workspaces"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.0.0"
  }
}
```

说明：

- 添加构建工具 tsup：

  ```json
    "devDependencies": {
      "tsup": "^8.0.0",
      "typescript": "^5.0.0"
    }
  ```

  

- 添加工厂（便利）脚本：

  ```json
  "scripts": {
    "build:packages": "pnpm -r --filter './packages/*' build",
    "dev:packages": "pnpm -r --filter './packages/*' build --watch"
  }
  ```

  

### 2. 子包 package.json

#### @artizan/storage

```json
{
  "name": "@artizan/storage",
  "version": "0.0.1",
  "description": "Artizan Admin Vue 通用存储工具类，支持命名空间隔离、加密及多驱动策略",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "scripts": {
    "build": "tsup src/index.ts --dts",
    "clean": "rm -rf dist"
  },
  "keywords": ["artizan", "storage", "vue"],
  "author": "Artizan Team",
  "license": "ISC",
  "dependencies": {
    "crypto-js": "^4.2.0"
  },
  "devDependencies": {
    "@types/crypto-js": "^4.2.2"
  }
}
```



#### @artizan-abp/vue/core

**artizan-abp/vue/core/package.json** 同样格式：

```json
{
  "name": "@abp/vue.core",
  "version": "10.4.0",
  "description": "Artizan Abp Vue Core Package",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "scripts": {
    "build": "tsup src/index.ts --dts",
    "clean": "rm -rf dist"
  },
  "keywords": ["artizan", "abp", "vue"],
  "author": "Artizan Team",
  "license": "ISC"
}
```





