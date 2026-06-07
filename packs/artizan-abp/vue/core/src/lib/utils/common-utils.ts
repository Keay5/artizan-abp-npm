/**
 * 空函数 - 用于占位、默认回调等场景
 * @returns 一个什么都不做的空函数
 * @example
 * const callback = noop();
 * callback(); // 无任何执行效果
 */
export function noop() {
  const fn = function () {};
  return fn;
}

/**
 * 判断值是否为 undefined 或空字符串 ''
 * @param value - 待判断的值
 * @returns 是 undefined / 空字符串 → true，否则 false
 * @example
 * isUndefinedOrEmptyString(undefined); // true
 * isUndefinedOrEmptyString('');       // true
 * isUndefinedOrEmptyString(' ');      // false
 * isUndefinedOrEmptyString(0);        // false
 */
export function isUndefinedOrEmptyString(value: unknown): boolean {
  return value === undefined || value === '';
}

/**
 * 判断值是否为 null 或 undefined
 * @param obj - 待判断的值
 * @returns 是 null / undefined → true，否则 false
 * @example
 * isNullOrUndefined(null);      // true
 * isNullOrUndefined(undefined); // true
 * isNullOrUndefined('');        // false
 * isNullOrUndefined(0);         // false
 */
export function isNullOrUndefined<T>(obj: T | null | undefined): obj is null | undefined {
  return obj === null || obj === undefined;
}

/**
 * 判断值是否为 null、undefined 或空字符串 ''
 * @param obj - 待判断的值
 * @returns 满足任一条件 → true，否则 false
 * @example
 * isNullOrEmpty(null);      // true
 * isNullOrEmpty(undefined); // true
 * isNullOrEmpty('');        // true
 * isNullOrEmpty(' ');       // false
 */
export function isNullOrEmpty<T>(obj: T | null | undefined): boolean {
  return obj === null || obj === undefined || obj === '';
}

/**
 * 判断值是否存在（非 null、非 undefined）
 * 常用于类型守卫，缩小类型为非空
 * @param obj - 待判断的值
 * @returns 存在 → true，否则 false
 * @example
 * exists(null);      // false
 * exists(undefined); // false
 * exists('');        // true
 * exists(0);         // true
 */
export function exists<T>(obj: T | null | undefined): obj is T {
  return !isNullOrUndefined(obj);
}

/**
 * 严谨判断是否为**纯对象类型**（排除数组、null、Date、RegExp 等）
 * @param obj - 待判断的值
 * @returns 是纯对象 → true，否则 false
 * @example
 * isObject({});           // true
 * isObject([]);           // false
 * isObject(null);         // false
 * isObject(new Date());   // false
 */
export function isObject<T = unknown>(obj: T): boolean {
  return typeof obj === 'object' && obj !== null && !Array.isArray(obj);
}

/**
 * 判断是否为数组
 * @param obj - 待判断的值
 * @returns 是数组 → true，否则 false
 * @example
 * isArray([]);    // true
 * isArray({});    // false
 * isArray('123'); // false
 */
export function isArray<T>(obj: T): boolean {
  return Array.isArray(obj);
}

/**
 * 判断是否为**对象且不是数组**
 * @param obj - 待判断的值
 * @returns 满足条件 → true，否则 false
 * @example
 * isObjectAndNotArray({});  // true
 * isObjectAndNotArray([]);  // false
 */
export function isObjectAndNotArray<T>(obj: T): boolean {
  return isObject(obj) && !isArray(obj);
}

/**
 * 判断是否为 DOM Node 节点
 * @param obj - 待判断的值
 * @returns 是 Node → true，否则 false
 * @example
 * isNode(document.body); // true
 * isNode({});            // false
 */
export function isNode<T>(obj: T): boolean {
  return obj instanceof Node;
}

/**
 * 判断是否为**对象、非数组、非 DOM 节点**
 * 常用于过滤普通数据对象
 * @param obj - 待判断的值
 * @returns 满足条件 → true，否则 false
 * @example
 * isObjectAndNotArrayNotNode({}); // true
 * isObjectAndNotArrayNotNode([]); // false
 */
export function isObjectAndNotArrayNotNode<T>(obj: T): boolean {
  return isObjectAndNotArray(obj) && !isNode(obj);
}

/**
 * 安全判断对象是否**自身拥有某个属性**（不包含原型链）
 * 类型守卫：确认 key 是对象的有效键
 * @param object - 目标对象
 * @param key - 属性名
 * @returns 自身包含该属性 → true，否则 false
 * @example
 * const obj = { a: 1 };
 * checkHasProp(obj, 'a'); // true
 * checkHasProp(obj, 'b'); // false
 */
export function checkHasProp<T extends object>(
  object: T,
  key: string | number | symbol
): key is keyof T {
  return Object.prototype.hasOwnProperty.call(object, key);
}