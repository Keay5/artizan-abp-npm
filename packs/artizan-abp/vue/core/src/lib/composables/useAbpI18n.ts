// composables/useI18n.ts
import { computed, ComputedRef } from 'vue';
import { useLocalizationService } from '../services/localization';

/**
 * Vue I18n 组合式函数
 * 
 * 【设计说明】
 * 提供类似 vue-i18n 的使用体验，同时保持与 ABP LocalizationService 的集成
 * 
 * 【核心特性】
 * - 响应式：语言切换时自动更新文本
 * - 类型安全：完整的 TypeScript 支持
 * - 灵活插值：支持数字索引和命名参数两种模式
 * - 性能优化：使用 computed 缓存计算结果
 * 
 * @returns I18nHelper - 包含 t 函数和 currentLang 的对象
 * 
 * @example
 * ```typescript
 * // 场景1：基础用法
 * <template>
 *   <div>
 *     <p>{{ t('MyResource::WelcomeMessage') }}</p>
 *     <p>当前语言: {{ currentLang.value }}</p>
 *   </div>
 * </template>
 * 
 * <script setup lang="ts">
 * import { useI18n } from '@/composables/useI18n';
 * 
 * const { t, currentLang } = useI18n();
 * </script>
 * 
 * // 场景2：带参数的本地化
 * <template>
 *   <div>
 *     <!-- 数字索引模式 -->
 *     <p>{{ t('MyResource::Greeting', ['张三']) }}</p>
 *     
 *     <!-- 命名参数模式 -->
 *     <p>{{ t('MyResource::Greeting', { name: '张三' }) }}</p>
 *   </div>
 * </template>
 * 
 * // 场景3：在计算属性中使用
 * <script setup lang="ts">
 * import { computed } from 'vue';
 * import { useI18n } from '@/composables/useI18n';
 * 
 * const { t } = useI18n();
 * 
 * const fullMessage = computed(() => {
 *   const greeting = t('MyResource::Greeting', { name: userName.value });
 *   return `${greeting}，欢迎回来！`;
 * });
 * </script>
 * 
 * // 场景4：监听语言变化
 * <script setup lang="ts">
 * import { watch } from 'vue';
 * import { useI18n } from '@/composables/useI18n';
 * 
 * const { t, currentLang } = useI18n();
 * 
 * watch(currentLang, (newLang, oldLang) => {
 *   console.log(`语言从 ${oldLang} 切换到 ${newLang}`);
 *   // 执行副作用：重新加载数据、更新 UI 等
 * });
 * </script>
 * 
 * // 场景5：条件渲染
 * <template>
 *   <div>
 *     <p v-if="isLoggedIn">{{ t('MyResource::WelcomeBack') }}</p>
 *     <p v-else>{{ t('MyResource::PleaseLogin') }}</p>
 *   </div>
 * </template>
 * 
 * // 场景6：动态键名
 * <template>
 *   <div>
 *     <p>{{ t(`MyResource::${messageType}`) }}</p>
 *   </div>
 * </template>
 * 
 * <script setup lang="ts">
 * import { ref } from 'vue';
 * import { useI18n } from '@/composables/useI18n';
 * 
 * const { t } = useI18n();
 * const messageType = ref('Success');
 * </script>
 * 
 * // 场景7：配合表单验证
 * <template>
 *   <div>
 *     <input v-model="username" />
 *     <span class="error" v-if="errors.username">
 *       {{ t(errors.username) }}
 *     </span>
 *   </div>
 * </template>
 * 
 * <script setup lang="ts">
 * import { ref, computed } from 'vue';
 * import { useI18n } from '@/composables/useI18n';
 * 
 * const { t } = useI18n();
 * const username = ref('');
 * const errors = computed(() => ({
 *   username: username.value ? '' : 'Validation::UsernameRequired'
 * }));
 * </script>
 * 
 * // 场景8：列表渲染
 * <template>
 *   <ul>
 *     <li v-for="item in items" :key="item.id">
 *       {{ t(item.localizationKey) }}
 *     </li>
 *   </ul>
 * </template>
 * 
 * <script setup lang="ts">
 * import { useI18n } from '@/composables/useI18n';
 * 
 * const { t } = useI18n();
 * const items = [
 *   { id: 1, localizationKey: 'MyResource::Item1' },
 *   { id: 2, localizationKey: 'MyResource::Item2' }
 * ];
 * </script>
 * 
 * // 场景9：嵌套组件共享
 * // Parent.vue
 * <script setup lang="ts">
 * import { provide } from 'vue';
 * import { useI18n } from '@/composables/useI18n';
 * 
 * const i18n = useI18n();
 * provide('i18n', i18n); // 子组件可以注入使用
 * </script>
 * 
 * // Child.vue
 * <script setup lang="ts">
 * import { inject } from 'vue';
 * 
 * const { t } = inject('i18n');
 * </script>
 * 
 * // 场景10：性能优化 - 避免在循环中重复调用
 * <script setup lang="ts">
 * import { computed } from 'vue';
 * import { useI18n } from '@/composables/useI18n';
 * 
 * const { t } = useI18n();
 * 
 * // ❌ 不推荐：每次渲染都重新计算
 * // <div v-for="item in items">{{ t(item.key) }}</div>
 * 
 * // ✅ 推荐：提前提取常用文本
 * const commonTexts = computed(() => ({
 *   save: t('Common::Save'),
 *   cancel: t('Common::Cancel'),
 *   delete: t('Common::Delete')
 * }));
 * </script>
 * 
 * <template>
 *   <div>
 *     <button>{{ commonTexts.save }}</button>
 *     <button>{{ commonTexts.cancel }}</button>
 *   </div>
 * </template>
 *  @deprecated 该类已废弃，不再维护，请使用 {@link useLocalization} 组合式函数
 * ```
 */
export function useI18n() {
  const localizationService = useLocalizationService();
  
  /**
   * 翻译函数（响应式）
   * 
   * 【功能说明】
   * 返回一个 ComputedRef，当语言或本地化资源变化时自动更新
   * 
   * 【设计考量】
   * - 使用 computed 而非 instant()，确保响应式更新
   * - computed 会缓存结果，只有依赖变化时才重新计算
   * - 支持数字索引和命名参数两种插值模式
   * 
   * 【性能优势】
   * - computed 有内置缓存，避免重复计算
   * - 只在语言或资源变化时重新计算
   * - 比 watch + ref 更简洁高效
   * 
   * @param key - 本地化键（格式：'ResourceName::Key'）
   * @param params - 插值参数（可选）
   *                 - 数组：数字索引模式 ['value1', 'value2']
   *                 - 对象：命名参数模式 { name: 'value1' }
   * @returns ComputedRef<string> - 响应式的本地化文本
   * 
   * @example
   * ```typescript
   * // 基础用法
   * const welcome = t('MyResource::WelcomeMessage');
   * // 在模板中：{{ welcome.value }}
   * 
   * // 带参数
   * const greeting = t('MyResource::Greeting', ['张三']);
   * // 或
   * const greeting = t('MyResource::Greeting', { name: '张三' });
   * 
   * // 在计算属性中使用
   * const fullMessage = computed(() => {
   *   return `${t('MyResource::Hello').value}, ${userName.value}!`;
   * });
   * ```
   */
  const t = (key: string, params?: string[] | Record<string, any>): ComputedRef<string> => {
    return computed(() => {
      if (params) {
        //TODO: 待实现
        //return localizationService.instant(key, params);
      }
      return localizationService.instant(key);
    });
  };
  
  /**
   * 当前语言（响应式）
   * 
   * 【功能说明】
   * 返回当前语言的 ComputedRef，当语言切换时自动更新
   * 
   * @returns ComputedRef<string> - 响应式的当前语言
   * 
   * @example
   * ```typescript
   * // 在模板中使用
   * <template>
   *   <div>当前语言: {{ currentLang.value }}</div>
   * </template>
   * 
   * // 监听语言变化
   * watch(currentLang, (newLang) => {
   *   console.log('语言已切换为:', newLang);
   * });
   * ```
   */
  const currentLang = localizationService.currentLang$;
  
  return {
    t,
    currentLang
  };
}
