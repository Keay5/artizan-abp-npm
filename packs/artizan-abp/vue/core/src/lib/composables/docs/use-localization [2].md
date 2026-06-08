# Admin 模版同步到ABP

如果使用的前端Admin模版，该模版项目本身使用的是  `vue-i18n`， 并定义了Pinia：

```ts
export const useLocaleStore = defineStore('locale', () => {
  // 当前语言
  const locale = ref<LocaleType>(DEFAULT_LOCALE);
}                               
```

语言的类型：

```ts
export type LocaleType = 'zh-CN' | 'en-US';
```



这时，可以这样做Abp的本地化适配：

```ts
// ABP 标准语言类型
export type AbpLocaleType = 'zh-Hans' | 'en';

/**
 * 语言映射表
 * 严格类型约束：只能用 LocaleType 作为 key
 */
export const localeMap: Record<LocaleType, AbpLocaleType> = {
  'zh-CN': 'zh-Hans',
  'en-US': 'en',
};

export function toAbpLocale(locale: LocaleType): AbpLocaleType {
  return localeMap[locale];
}

// 监听 Admin 语言变化，ABP 同步切换语言
export function useAbpLocaleSync() {
  const localeStore = useLocaleStore();
  const { changeLanguage } = useLocalization();

  // 监听 Admin 语言
  watch(
    () => localeStore.locale,
    (newLocale) => {
      // 自动转换成 ABP 语言
      const abpLocale = toAbpLocale(newLocale as LocaleType);
      changeLanguage(abpLocale);
    },
    { immediate: true } // 初始化自动同步一次
  );
}
```

然后在 `main.ts` 中做如下调用：

```ts
import { i18n } from '@/locales' // vue-i18n 实例

app.use(i18n) // 使用 vue-i18n
useAbpLocaleSync() // 监听 Admin 语言变化，ABP 同步切换语言
```



# 语言切换全流程

```ts
浏览器加载应用
  ↓
main.ts
  ↓
init() 被调用
  ↓
app.use(i18n) // 使用 vue-i18n
  ↓
-------------------------------------------------------------
useAbpLocaleSync() // 监听 Admin 语言变化，ABP 同步切换语言
      import { useLocalization } from '@artizan-abp/vue.core';

      watch(
        () => localeStore.locale,
        (newLocale) => {
          // 自动转换成 ABP 语言
          const abpLocale = toAbpLocale(newLocale as LocaleType);
          changeLanguage(abpLocale);
        },
        { immediate: true } // 初始化自动同步一次
      );
  ↓
-------------------------------------------------------------
useLocalization()
      const changeLanguage = (lang: string): void => {
        sessionStateService.setLanguage(lang);
      };
  ↓
-------------------------------------------------------------
sessionStateService
  setLanguage(language: string): void {
    const currentLanguage = this.store.value.language;
    // 如果语言相同，无需更新
    if (language === currentLanguage) {
      return;
    }
    // 更新内部状态
    this.store.value = { ...this.store.value, language };
  }
  ↓
-------------------------------------------------------------
LocalizationService
  private listenToSetLanguage(): void {
    // 监听 sessionState.getLanguage()
    watch(
      () => this.sessionState.getLanguage(),
      async (newLang, oldLang) => {
        // 检查语言是否真的改变了
        const configCulture = this.configState.getDeep('localization.currentCulture.cultureName');
        if (configCulture === newLang) {
          return;
        }

        try {
          // 刷新本地化资源
          await this.configState.refreshLocalization(newLang);

          // 注册区域设置（如果提供了函数）
          if (this.registerLocaleFn) {
            await this.registerLocale(newLang);
          }

          // 更新最新语言
          this.latestLang = newLang;

          // languageChange$ 会自动触发（通过 watch）
        } catch (error) {
          console.error('[ABP Localization Service] Failed to switch language:', error);
        }
      }
    );

  ↓
-------------------------------------------------------------
ConfigStateService
  async refreshLocalization(lang: string): Promise<void> {
    this.loadingRef.value = true;

    try {
      // 获取切换的目标语言的本地化资源
      const localization = await this.localizationService.get({
        cultureName: lang,
        onlyDynamics: false,
      });

      const envLocalization = this.environmentService.environment?.localization;

      const currentLocalization = this.store.state.localization;
      
      // 更新为目标语言的本地化资源
      this.store.patch({
        localization: {
          ...currentLocalization,
          ...localization,
          defaultResourceName:
            currentLocalization?.defaultResourceName ??
            envLocalization?.defaultResourceName,
        } as ApplicationLocalizationConfigurationDto,
      });
    } finally {
      this.loadingRef.value = false;
    }
  }
  ↓
✅ 本地化资源更新
```

