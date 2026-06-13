import { test } from "node:test";
import assert from "node:assert/strict";

import {
  isTokenExpiredMessage,
  TOKEN_EXPIRED_CODES,
} from "../src/utils/tokenExpiry.js";

// —— 应判定为过期（这些正是线上 bug：旧逻辑只匹配英文 "token"+"expired" 全部漏掉）——

test("detects expiry by numeric code 200760 (no error text)", () => {
  assert.equal(isTokenExpiredMessage({ code: 200760 }), true);
});

test("detects expiry by numeric code even with Chinese error text", () => {
  assert.equal(
    isTokenExpiredMessage({
      code: 200760,
      error: "您当前看到的界面已发生变化，请重新登录",
    }),
    true,
  );
});

test("detects expiry from Chinese '请重新登录' text without a known code", () => {
  assert.equal(
    isTokenExpiredMessage({ error: "您当前看到的界面已发生变化，请重新登录" }),
    true,
  );
});

test("detects expiry from Chinese '登录已过期' text", () => {
  assert.equal(
    isTokenExpiredMessage({ error: "登录已过期，请重新登录" }),
    true,
  );
});

test("still detects legacy English 'token expired' text (backward compat)", () => {
  assert.equal(isTokenExpiredMessage({ error: "Token has expired" }), true);
});

// —— 不应判定为过期（避免误把普通游戏错误当成过期而触发刷新）——

test("normal success frame (code 0) is not expiry", () => {
  assert.equal(isTokenExpiredMessage({ code: 0 }), false);
});

test("empty / missing message is not expiry", () => {
  assert.equal(isTokenExpiredMessage({}), false);
  assert.equal(isTokenExpiredMessage(null), false);
  assert.equal(isTokenExpiredMessage(undefined), false);
});

test("unrelated gameplay error code+text is not expiry", () => {
  assert.equal(
    isTokenExpiredMessage({ code: 700010, error: "任务未达成完成条件" }),
    false,
  );
});

test("rate-limit error is not expiry", () => {
  assert.equal(
    isTokenExpiredMessage({ code: 200400, error: "操作太快，请稍后再试" }),
    false,
  );
});

test("200760 is registered as an expiry code", () => {
  assert.equal(TOKEN_EXPIRED_CODES.has(200760), true);
});
