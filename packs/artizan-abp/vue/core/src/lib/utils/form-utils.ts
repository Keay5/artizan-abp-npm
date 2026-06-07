import { ABP } from '../models/common';
import { isNumber } from './number-utils';

/**
 * 将数字枚举（enum）转换为标准的 Option 键值对数组
 * 常用于下拉选择框、单选框等 UI 组件
 * 
 * @template T - 枚举类型
 * @param _enum - 枚举对象
 * @returns Option<T>[] - 转换后的选项数组
 * 
 * @example
 * enum TestEnum {
 *   One = 1,
 *   Two = 2
 * }
 * mapEnumToOptions(TestEnum)
 * 输出：[{ key: 'One', value: 1 }, { key: 'Two', value: 2 }]
 */
export function mapEnumToOptions<T extends Record<string, string | number>>(
  _enum: T
): ABP.Option<T>[] {
  const options: ABP.Option<T>[] = [];

  // 遍历枚举成员
  for (const member in _enum) {
    // 过滤掉数字枚举反向映射的 key（只保留字符串 key）
    // 例如：TestEnum[1] = 'One' 会被过滤
    if (isNaN(Number(member))) {
      options.push({
        key: member,
        value: _enum[member],
      });
    }
  }

  return options;
}
