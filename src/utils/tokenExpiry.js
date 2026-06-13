/**
 * Token 过期检测
 * 以服务器返回的数字错误码为准，文本描述仅作兜底。
 */

// 服务器返回的“需要重新登录 / 登录失效”错误码
// 200760: "您当前看到的界面已发生变化，请重新登录"
export const TOKEN_EXPIRED_CODES = new Set([200760]);

/**
 * 判断一条消息是否表示 Token 已过期 / 需要重新登录。
 * @param {{ code?: number, error?: string }} message ProtoMsg 或等价对象
 * @returns {boolean}
 */
export function isTokenExpiredMessage(message) {
  if (!message) return false;

  // 1) 以数字错误码为准（与语言无关，最可靠）
  const code = Number(message.code);
  if (Number.isFinite(code) && TOKEN_EXPIRED_CODES.has(code)) return true;

  // 2) 文本兜底：兼容中英文“token 过期 / 重新登录”等描述
  const text = String(message.error ?? "").toLowerCase();
  if (!text) return false;
  if (text.includes("token") && text.includes("expired")) return true;
  if (text.includes("重新登录")) return true;
  if (text.includes("登录") && (text.includes("过期") || text.includes("失效")))
    return true;

  return false;
}
