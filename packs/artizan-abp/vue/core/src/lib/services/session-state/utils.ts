export const SSR_FLAG_KEY = 'SSR_FLAG';

let transferStateCache: Record<string, any> = {};

// 模拟 Angular TransferState
export const useTransferState = () => {
  const isBrowser = typeof window !== 'undefined';
  return {
    get<T>(key: string, defaultValue: T): T {
      if (isBrowser) {
        // 客户端从 window 读取服务端注入的状态
        return (window as any).__TRANSFER_STATE__?.[key] ?? defaultValue;
      }
      // 服务端从内存缓存
      return transferStateCache[key] ?? defaultValue;
    },
    set<T>(key: string, value: T): void {
      if (!isBrowser) {
        transferStateCache[key] = value;
      }
    },
  };
};