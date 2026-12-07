// 共享的聊天状态订阅 hook 与界面布局常量。
import { useEffect, useState } from 'lunabox';
import type { ChatSnapshot, ChatStore } from '../chat';

/** 一次最多渲染多少条消息 */
export const PAGE = 24;
/** 描述树最多 2000 个节点：按估算节点数给消息列表留出预算 */
export const NODE_BUDGET = 1400;
/** Markdown 单个字符串上限 64 KiB，留余量 */
export const MAX_TEXT = 60000;
/** 居中对话列宽（与 DeepSeek Harness --dsh-chat-content-width 748px 一致） */
export const CHAT_COL_WIDTH = 748;
/** 悬浮输入卡片宽（比对话列宽多 16px，与 DeepSeek Harness 一致） */
export const COMPOSER_WIDTH = 764;

export function useChat(store: ChatStore): ChatSnapshot {
  const [, setTick] = useState(0);
  useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
  return store.snapshot();
}
