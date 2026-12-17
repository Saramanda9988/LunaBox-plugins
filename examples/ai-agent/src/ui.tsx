// DeepSeek Harness 风格对话工作台入口：侧边栏整页（左侧会话栏 + 对话视图）与右侧抽屉共用 ChatView。
import { Box, Column, Row } from 'lunabox';
import type { Context } from 'lunabox';
import type { ChatStore } from './chat';
import { ChatView } from './components/ChatView';
import { SessionList } from './components/SessionList';
import { DS } from './style';

export { ChatView } from './components/ChatView';

export function createChatPage(ctx: Context, store: ChatStore) {
  return function ChatPage(props?: { safeTop?: number }) {
    const safeTop = typeof props?.safeTop === 'number' && props.safeTop > 0 ? props.safeTop : 0;
    return (
      <Row gap={0} height="full" width="full" align="stretch">
        <SessionList ctx={ctx} store={store} safeTop={safeTop} />
        <Box width={1} background={DS.borderHairline} />
        <Column grow={1} basis={0} minWidth={0} height="full">
          <ChatView ctx={ctx} store={store} safeTop={safeTop} />
        </Column>
      </Row>
    );
  };
}

export function createChatDrawer(ctx: Context, store: ChatStore) {
  return function ChatDrawer() {
    return <ChatView ctx={ctx} store={store} compact={true} />;
  };
}
