/**
 * Cookie 配置选项接口
 *
 * 【功能说明】
 * 定义 Cookie 的各项配置参数，用于精确控制 Cookie 的行为
 *
 * @property path - Cookie 的路径，默认为 '/'
 * @property domain - Cookie 的域名，可选
 * @property secure - 是否仅通过 HTTPS 传输，推荐设置为 true
 * @property sameSite - SameSite 策略，防止 CSRF 攻击，推荐 'Lax'
 * @property expires - Cookie 的过期时间（Date 对象）
 * @property maxAge - Cookie 的最大存活时间（秒），优先级高于 expires
 */
export interface CookieOptions {
  path?: string;
  domain?: string;
  secure?: boolean;
  sameSite?: 'Lax' | 'Strict' | 'None';
  expires?: Date;
  maxAge?: number;
}