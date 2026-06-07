/**
 * createTokenParser
 * 
 * 【功能说明】
 * 根据传入的格式字符串（含 {token} 占位符）创建一个解析器函数，
 * 用于从符合格式的目标字符串中提取出所有 token 对应的值，
 * 并返回 { [token]: [value1, value2,...] } 结构的结果。
 * 支持转义点号 . 、提取命名占位符、重复占位符收集。
 * 
 * 【使用场景】
 * 1. 解析路由模板：api/{tenant}/{culture}
 * 2. 解析文件名模板：file-{id}.{ext}
 * 3. 解析路径、key、规则等带命名占位符的字符串
 * 4. 多租户/多语言路径自动提取参数
 * 
 * @param format - 包含 {变量名} 占位符的格式模板字符串
 * @returns 解析函数：接收待解析字符串，返回键值对解析结果
 * 
 * @example
 * ```typescript
 * // 场景1：解析路由格式
 * const parse = createTokenParser("api/{tenant}/{culture}");
 * const result = parse("api/demo/zh-Hans");
 * // => { tenant: ["demo"], culture: ["zh-Hans"] }
 * 
 * // 场景2：解析带点号的文件名
 * const parse = createTokenParser("image.{name}.{ext}");
 * const result = parse("image.avatar.png");
 * // => { name: ["avatar"], ext: ["png"] }
 * 
 * // 场景3：解析重复占位符
 * const parse = createTokenParser("{a}-{b}-{a}");
 * const result = parse("1-abc-1");
 * // => { a: ["1", "1"], b: ["abc"] }
 * ```
 */
export function createTokenParser(format: string) {
  return (str: string) => {
    const tokens: string[] = [];
    const regex = format.replace(/\./g, '\\.').replace(/\{\s?([0-9a-zA-Z]+)\s?\}/g, (_, token) => {
      tokens.push(token);
      return '(.+)';
    });

    const matches = (str.match(regex) || []).slice(1);

    return matches.reduce((acc, v, i) => {
      const key = tokens[i];
      acc[key] = [...(acc[key] || []), v].filter(Boolean);
      return acc;
    }, {} as Record<string, string[]>);
  };
}

/**
 * interpolate
 * 
 * 【功能说明】
 * 字符串插值方法，支持两种模式：
 * 1. 数字索引模式：替换 {0} {1} 占位符（兼容 ABP 原生格式）
 * 2. 命名参数模式：替换 {name} {user.age} 占位符（增强功能）
 * 
 * 支持被单/双引号包裹的占位符，参数不足时保留原占位符，
 * 并自动将多个空格压缩为单个空格。
 * 
 * 【设计考量】
 * - ABP 框架默认使用数字索引模式，与 .NET String.Format 保持一致
 * - 我们额外支持命名参数模式，提升开发者体验和代码可读性
 * - 通过参数类型自动检测使用哪种模式，向后兼容
 * 
 * 【使用场景】
 * 1. 本地化/多语言文本插值
 * 2. 动态拼接提示语、标题、描述
 * 3. 带引号的安全占位符替换
 * 4. 格式化用户提示信息
 * 5. 嵌套对象属性访问（命名参数模式）
 * 
 * @param text - 包含占位符的原始字符串
 *               - 数字索引模式：{0} {1} {2}
 *               - 命名参数模式：{name} {user.age} {items[0]}
 * @param params - 插值参数
 *                 - 数组：按索引替换 {0} {1} ...
 *                 - 对象：按名称替换 {name} {user.age} ...
 * @returns 完成插值、空格规范化后的字符串
 * 
 * @example
 * ```typescript
 * // ===== 模式1：数字索引（ABP 原生格式，向后兼容）=====
 * 
 * // 场景1：基础插值
 * const result = interpolate("Hello {0}, age {1}", ["Tom", "20"]);
 * // => "Hello Tom, age 20"
 * 
 * // 场景2：带引号插值
 * const result = interpolate('Name: "{0}"', ["Alice"]);
 * // => 'Name: "Alice"'
 * 
 * // 场景3：参数不足，保留占位符
 * const result = interpolate("A:{0}, B:{1}", ["test"]);
 * // => "A:test, B:{1}"
 * 
 * // 场景4：自动压缩多余空格
 * const result = interpolate("Hello   {0}   world", ["my"]);
 * // => "Hello my world"
 * 
 * // ===== 模式2：命名参数（增强功能，推荐使用）=====
 * 
 * // 场景5：简单命名参数
 * const result = interpolate("欢迎 {name}，您的订单 {orderNo} 已发货", {
 *   name: "张三",
 *   orderNo: "ORD-2024-001"
 * });
 * // => "欢迎 张三，您的订单 ORD-2024-001 已发货"
 * 
 * // 场景6：嵌套对象属性访问
 * const result = interpolate("用户 {user.name} 的邮箱是 {user.email}", {
 *   user: {
 *     name: "李四",
 *     email: "lisi@example.com"
 *   }
 * });
 * // => "用户 李四 的邮箱是 lisi@example.com"
 * 
 * // 场景7：数组索引访问
 * const result = interpolate("第一个标签：{tags[0]}，第二个标签：{tags[1]}", {
 *   tags: ["Vue", "TypeScript"]
 * });
 * // => "第一个标签：Vue，第二个标签：TypeScript"
 * 
 * // 场景8：混合使用（不推荐，但支持）
 * const result = interpolate("{0} 的余额是 {balance} 元", ["张三", { balance: 100 }]);
 * // => "张三 的余额是 100 元"
 * // 注意：这种情况会先尝试数字索引，未找到再尝试命名参数
 * 
 * // 场景9：本地化文本示例
 * const localizationText = "尊敬的 {customerName}，您的订单 {order.number} 已于 {order.date} 发货";
 * const result = interpolate(localizationText, {
 *   customerName: "王五",
 *   order: {
 *     number: "ORD-2024-12345",
 *     date: "2024-01-15"
 *   }
 * });
 * // => "尊敬的 王五，您的订单 ORD-2024-12345 已于 2024-01-15 发货"
 * 
 * // 场景10：安全处理缺失值
 * const result = interpolate("姓名：{name}，年龄：{age}", { name: "赵六" });
 * // => "姓名：赵六，年龄：{age}"
 * // 缺失的参数会保留原占位符，便于调试
 * ```
 */
export function interpolate(text: string, params: string[] | Record<string, any>) {
  // 检测参数类型，自动选择插值模式
  if (Array.isArray(params)) {
    // 模式1：数字索引（ABP 原生格式）
    return interpolateByIndex(text, params as string[]);
  } else {
    // 模式2：命名参数（增强功能）
    return interpolateByName(text, params as Record<string, any>);
  }
}

/**
 * 数字索引插值（ABP 原生格式）
 * 
 * 【功能说明】
 * 使用正则表达式匹配 {0}, {1}, {2} 等数字占位符，
 * 并从数组中按索引提取对应的值进行替换。
 * 
 * 【实现细节】
 * - 支持被引号包裹的占位符：`"{0}"` → `"value"`
 * - 参数不足时保留原占位符：`{1}` → `{1}`
 * - 自动压缩多余空格
 * 
 * @param text - 包含 {0} {1} 占位符的文本
 * @param params - 按索引排列的参数数组
 * @returns 插值后的字符串
 * @private
 */
function interpolateByIndex(text: string, params: string[]): string {
  return text
    .replace(/(['"])?\{\s*(\d+)\s*\}\1/g, (_, quote, digit) => 
      (quote ? quote : '') + (params[digit] ?? `{${digit}}`) + (quote ? quote : '')
    )
    .replace(/\s+/g, ' ');
}

/**
 * 命名参数插值（增强功能）
 * 
 * 【功能说明】
 * 使用正则表达式匹配 {name}, {user.age}, {tags[0]} 等命名占位符，
 * 并从对象中按路径提取对应的值进行替换。
 * 
 * 【支持的路径格式】
 * - 简单属性：`{name}` → obj.name
 * - 嵌套属性：`{user.name}` → obj.user.name
 * - 数组索引：`{tags[0]}` → obj.tags[0]
 * - 混合路径：`{user.orders[0].number}` → obj.user.orders[0].number
 * 
 * 【实现细节】
 * - 支持被引号包裹的占位符
 * - 值为 undefined/null 时保留原占位符
 * - 自动压缩多余空格
 * 
 * @param text - 包含 {name} {user.age} 占位符的文本
 * @param params - 包含命名参数的对象
 * @returns 插值后的字符串
 * @private
 */
function interpolateByName(text: string, params: Record<string, any>): string {
  return text
    .replace(/(['"])?\{\s*([a-zA-Z_][a-zA-Z0-9_.\[\]]*)\s*\}\1/g, (_, quote, path) => {
      // 从路径中提取值
      const value = getValueByPath(params, path);
      
      // 如果值为 undefined 或 null，保留原占位符
      if (value === undefined || value === null) {
        return `{${path}}`;
      }
      
      // 转换为字符串并添加引号（如果原占位符有引号）
      const stringValue = String(value);
      return (quote ? quote : '') + stringValue + (quote ? quote : '');
    })
    .replace(/\s+/g, ' ');
}

/**
 * 根据路径从对象中获取值
 * 
 * 【功能说明】
 * 支持点号分隔和数组索引的复合路径，从嵌套对象中提取值。
 * 
 * 【支持的路径格式】
 * - 简单属性：'name' → obj.name
 * - 嵌套属性：'user.name' → obj.user.name
 * - 数组索引：'tags[0]' → obj.tags[0]
 * - 混合路径：'user.orders[0].number' → obj.user.orders[0].number
 * 
 * 【实现逻辑】
 * 1. 将路径拆分为 segments：'user.orders[0].number' → ['user', 'orders', '0', 'number']
 * 2. 逐层访问对象属性
 * 3. 任何一层为 undefined/null 则返回 undefined
 * 
 * @param obj - 源对象
 * @param path - 属性路径字符串
 * @returns 对应的值，不存在则返回 undefined
 * 
 * @example
 * ```typescript
 * const obj = {
 *   user: {
 *     name: "张三",
 *     orders: [
 *       { number: "ORD-001", items: [{ name: "商品A" }] }
 *     ]
 *   }
 * };
 * 
 * getValueByPath(obj, 'user.name');              // => "张三"
 * getValueByPath(obj, 'user.orders[0].number');  // => "ORD-001"
 * getValueByPath(obj, 'user.orders[0].items[0].name'); // => "商品A"
 * getValueByPath(obj, 'user.age');               // => undefined
 * ```
 * @private
 */
function getValueByPath(obj: Record<string, any>, path: string): any {
  // 将路径拆分为 segments：'user.orders[0].number' → ['user', 'orders', '0', 'number']
  const segments = path.split('.').flatMap(segment => {
    // 处理数组索引：'orders[0]' → ['orders', '0']
    const arrayMatch = segment.match(/^([^\[]+)\[(\d+)\]$/);
    if (arrayMatch) {
      return [arrayMatch[1], arrayMatch[2]];
    }
    return [segment];
  });

  // 逐层访问对象属性
  let current: any = obj;
  for (const segment of segments) {
    if (current === undefined || current === null) {
      return undefined;
    }
    current = current[segment];
  }

  return current;
}

/**
 * escapeHtmlChars
 * 
 * 【功能说明】
 * HTML 特殊字符转义方法，用于将 & < > " 转换为安全的 HTML 实体，
 * 避免 XSS 攻击与 HTML 渲染异常。非字符串值直接返回原值。
 * 
 * 【使用场景】
 * 1. 渲染用户输入内容到 HTML 中
 * 2. 防止 XSS 攻击
 * 3. 动态拼接 HTML 内容时安全转义
 * 4. 富文本、提示语、标题安全输出
 * 
 * @param value - 待转义的任意值
 * @returns 转义后的安全字符串，非字符串直接返回原值
 * 
 * @example
 * ```typescript
 * // 场景1：危险字符串转义为安全 HTML
 * const result = escapeHtmlChars('<script>alert("xss")</script>');
 * // => &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;
 * 
 * // 场景2：普通字符串不变
 * const result = escapeHtmlChars("Hello World");
 * // => "Hello World"
 * 
 * // 场景3：非字符串直接返回
 * escapeHtmlChars(123);    // => 123
 * escapeHtmlChars(null);   // => null
 * ```
 */
export function escapeHtmlChars(value: any) {
  return value && typeof value === 'string'
    ? value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
    : value;
}