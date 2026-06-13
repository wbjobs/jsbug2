/**
 * Token 过期检测工具
 *
 * 集中式检测函数，统一判断 WebSocket 消息 / 断开事件是否由 Token 过期引起。
 * 支持：
 *  - 中文错误文本关键词匹配
 *  - 英文错误文本关键词匹配
 *  - 数字错误码匹配（可扩展）
 *  - WebSocket 关闭码匹配
 */

/**
 * 中文过期关键词（直接在原始文本中匹配，不做大小写转换）
 */
const CN_KEYWORDS = [
  "过期",
  "失效",
  "重新登录",
  "认证失败",
  "鉴权失败",
  "无效的token",
  "token无效",
  "未授权",
  "身份验证",
];

/**
 * 英文过期关键词组合（全部转小写后匹配）
 * 每组中的关键词必须全部出现才算命中
 */
const EN_PATTERNS = [
  { keywords: ["token", "expired"] },
  { keywords: ["token", "invalid"] },
  { keywords: ["session", "expired"] },
  { keywords: ["auth", "failed"] },
  { keywords: ["unauthorized"] },
  { keywords: ["invalid", "credentials"] },
];

/**
 * 已知过期相关的数字错误码集合
 * 发现新的过期错误码时在此添加即可
 */
const TOKEN_EXPIRED_CODES = new Set([
  // 预留：发现具体错误码后填入
]);

/**
 * 已知过期相关的 WebSocket 关闭码
 * - 1008: Policy Violation（服务端策略拒绝，常见于鉴权失败）
 * - 4001: 应用自定义码，部分游戏服务端用于表示 token 失效
 * - 4003: 应用自定义码，部分服务端用于表示认证失败
 */
export const TOKEN_EXPIRED_CLOSE_CODES = new Set([1008, 4001, 4003]);

/**
 * 判断一条消息是否表示 Token 过期/失效
 *
 * @param {Object|null|undefined} message - ProtoMsg 实例或包含 error/code 字段的对象
 * @returns {boolean}
 */
export function isTokenExpiredError(message) {
  if (!message) return false;

  // 1. 检查 error 文本字段
  const rawError = message.error;
  if (rawError) {
    const lowerText = String(rawError).toLowerCase();

    // 关键词匹配（统一转小写，中文无大小写影响，含英文的关键词如"token"也能正确匹配）
    if (CN_KEYWORDS.some((kw) => lowerText.includes(kw))) {
      return true;
    }

    // 英文关键词组合匹配
    if (EN_PATTERNS.some((p) => p.keywords.every((kw) => lowerText.includes(kw)))) {
      return true;
    }
  }

  // 2. 检查数字错误码
  const code = typeof message.code === "number" ? message.code : ~~message.code;
  if (code !== 0 && TOKEN_EXPIRED_CODES.has(code)) {
    return true;
  }

  return false;
}

/**
 * 判断一个 WebSocket 关闭码是否表示 Token 过期
 *
 * @param {number} closeCode - WebSocket 关闭码
 * @returns {boolean}
 */
export function isTokenExpiredCloseCode(closeCode) {
  return TOKEN_EXPIRED_CLOSE_CODES.has(closeCode);
}
