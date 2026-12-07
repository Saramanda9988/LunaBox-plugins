// 悬浮圆角输入卡片与底部遥测指标栏（复刻 DeepSeek Harness InputBar）。
import { Box, Column, Icon, Row, Text, Textarea, useEffect, useState } from 'lunabox';
import type { Context } from 'lunabox';
import type { ChatSnapshot, ChatStore } from '../chat';
import { modelLabel } from '../model';
import { DS, formatTokens } from '../style';
import { COMPOSER_WIDTH } from './hooks';

/** 底部遥测指标栏（复刻 DeepSeek Harness：turns/steps · total tok · Cache hit % · context %） */
function StatusStrip({ snap, compact }: { snap: ChatSnapshot; compact: boolean }) {
  const { stats } = snap;
  const cacheHitPct = stats.totalInput > 0 && stats.cacheRead > 0 ? Math.round((stats.cacheRead / stats.totalInput) * 100) : 0;
  const ctxPct =
    stats.lastContextTokens > 0 && stats.contextWindow > 0
      ? Math.min(100, Math.max(1, Math.round((stats.lastContextTokens / stats.contextWindow) * 100)))
      : 0;

  if (stats.turns === 0) {
    return (
      <Row width="full" justify="center" align="center" gap={12} paddingY={2}>
        <Text text="Ctrl / ⌘ + Enter 发送" size={11} color={DS.inkCaption} />
      </Row>
    );
  }

  return (
    <Row width="full" justify="center" align="center" gap={compact ? 10 : 16} wrap={true} paddingY={2}>
      <Row gap={4} align="center">
        <Icon name="clock-outline" size={12} color={DS.inkCaption} />
        <Text text={`${stats.turns} 轮 ${stats.steps} 步`} size={11} color={DS.inkCaption} wrap={false} />
      </Row>
      {stats.totalTokens > 0 ? (
        <Row gap={4} align="center">
          <Icon name="layers-triple-outline" size={12} color={DS.inkCaption} />
          <Text
            text={
              cacheHitPct > 0
                ? `${formatTokens(stats.totalTokens)} tok · 缓存命中 ${cacheHitPct}%`
                : `${formatTokens(stats.totalTokens)} tok`
            }
            size={11}
            color={DS.inkCaption}
            wrap={false}
          />
        </Row>
      ) : null}
      {ctxPct > 0 ? (
        <Row gap={4} align="center">
          <Icon name="circle-outline" size={12} color={DS.inkCaption} />
          <Text text={`${ctxPct}%`} size={11} color={DS.inkCaption} wrap={false} />
        </Row>
      ) : null}
    </Row>
  );
}

export function Composer({
  ctx,
  store,
  snap,
  compact,
}: {
  ctx: Context;
  store: ChatStore;
  snap: ChatSnapshot;
  compact: boolean;
}) {
  // 输入内容由宿主保存：value 只在预填或发送后变化，打字时不回写，避免覆盖正在输入的文字；
  // 发送或预填时用新的 k 重建输入框，清掉宿主侧的输入状态。
  const [text, setText] = useState(snap.draft);
  useEffect(() => setText(snap.draft), [snap.inputGen]);

  const send = (value?: string) => {
    const v = (value ?? text).trim();
    if (!v || snap.running) return;
    void store.send(v);
  };

  const canSend = !!text.trim() && !snap.running;
  const protoTag = snap.settings.protocol === 'anthropic' ? 'Anthropic' : 'OpenAI';
  const modeLabel = snap.settings.confirmWrites ? '确认模式' : '自动写入';

  return (
    <Box width="full" paddingX={compact ? 0 : 24} paddingBottom={compact ? 0 : 16}>
      <Column
        width="full"
        maxWidth={compact ? undefined : COMPOSER_WIDTH}
        centerX={!compact}
        paddingTop={4}
        gap={6}
      >
        <Column
          width="full"
          background={DS.composerBg}
          border={true}
          borderColor={DS.borderHairline}
          radius={18}
          paddingX={14}
          paddingTop={10}
          paddingBottom={8}
          gap={8}
        >
          <Box width="full">
            <Textarea
              k={`composer-${snap.inputGen}`}
              value={snap.draft}
              rows={2}
              autoResize={true}
              borderless={true}
              placeholder={snap.running ? 'AI 正在回复…' : '给 AI 发消息，Ctrl / ⌘ + Enter 发送'}
              onChange={setText}
              onSubmit={(v) => send(v)}
            />
          </Box>
          <Row width="full" justify="between" align="center" gap={8}>
            <Row gap={6} align="center" shrink={0}>
              <Box
                k="composer-new"
                width={28}
                height={28}
                radius="full"
                background={DS.pillBg}
                hoverBackground={DS.pillHoverBg}
                align="center"
                justify="center"
                disabled={snap.running}
                label="新对话"
                onPress={() => store.newSession()}
              >
                <Icon name="plus" size={16} color={DS.inkSecondary} />
              </Box>
              {!compact ? (
                <Row
                  k="composer-mode"
                  gap={5}
                  align="center"
                  paddingX={8}
                  paddingY={4}
                  radius={8}
                  hoverBackground={DS.hoverBg}
                  label="修改权限设置"
                  onPress={() => ctx.ui.navigate('/plugins/example-ai-agent')}
                >
                  <Icon
                    name={snap.settings.confirmWrites ? 'shield-check' : 'cog-outline'}
                    size={14}
                    color={DS.inkTertiary}
                  />
                  <Text text={modeLabel} size={12} color={DS.inkSecondary} wrap={false} />
                  <Icon name="chevron-down" size={13} color={DS.inkCaption} />
                </Row>
              ) : null}
            </Row>

            <Row gap={8} align="center" minWidth={0}>
              <Row
                k="composer-model"
                gap={6}
                align="center"
                paddingX={8}
                paddingY={4}
                radius={8}
                hoverBackground={DS.hoverBg}
                minWidth={0}
                label="配置模型与接口"
                onPress={() => ctx.ui.navigate('/plugins/example-ai-agent')}
              >
                <Text text={modelLabel(snap.settings)} size={12} color={DS.inkSecondary} maxLines={1} />
                <Box background={DS.accentSoft} radius={6} paddingX={6} paddingY={1} shrink={0}>
                  <Text text={protoTag} size={10} weight="medium" color={DS.accentText} wrap={false} />
                </Box>
                {!compact ? <Icon name="chevron-down" size={13} color={DS.inkCaption} /> : null}
              </Row>

              {snap.running ? (
                <Box
                  k="stop"
                  width={32}
                  height={32}
                  radius="full"
                  background={DS.error}
                  align="center"
                  justify="center"
                  shrink={0}
                  label="停止回复"
                  onPress={() => store.abort()}
                >
                  <Icon name="stop" size={16} color="white" />
                </Box>
              ) : (
                <Box
                  k="send"
                  width={32}
                  height={32}
                  radius="full"
                  background={canSend ? DS.accent : DS.pillBg}
                  hoverBackground={canSend ? DS.accentHover : undefined}
                  align="center"
                  justify="center"
                  shrink={0}
                  disabled={!canSend}
                  label="发送消息"
                  onPress={() => send()}
                >
                  <Icon name="arrow-up" size={17} color={canSend ? 'white' : DS.inkCaption} />
                </Box>
              )}
            </Row>
          </Row>
        </Column>
        <StatusStrip snap={snap} compact={compact} />
      </Column>
    </Box>
  );
}
