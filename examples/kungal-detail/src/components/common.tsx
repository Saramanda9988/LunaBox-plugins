import { Box, Button, Column, Empty, Row, Skeleton, Text } from 'lunabox';
import type { Context, Game, VNode } from 'lunabox';
import type { DetailStore } from '../store';
import type { DetailEntryState } from '../types';

/** 区块标题：粗标题，右侧可放切换 / 操作 */
export function SectionTitle({ k, title, extra }: { k: string; title: string; extra?: VNode | null }) {
  return (
    <Row k={k} justify="between" align="center" width="full" gap="sm">
      <Text text={title} size="lg" weight="bold" tone="strong" />
      {extra || null}
    </Row>
  );
}

/**
 * KunChip：neutral 是中性 flat（bg-default/15），accent 是 flat 主色（bg-primary/15 + primary-text）。
 * 颜色全部取宿主令牌，没装 kungal-theme 时会跟随当前主题。
 */
export function Chip({
  k,
  text,
  count,
  tone = 'neutral',
  onPress,
}: {
  k: string;
  text: string;
  count?: string;
  tone?: 'neutral' | 'accent';
  onPress?: () => void;
}) {
  const accent = tone === 'accent';
  return (
    <Row
      k={k}
      gap={4}
      align="center"
      paddingX={8}
      paddingY={3}
      radius={8}
      background={accent ? 'accentSoft' : 'chipBg'}
      hoverBackground={onPress ? 'accentSoft' : undefined}
      label={text}
      onPress={onPress}
    >
      <Text text={text} size="xs" weight="medium" color={accent ? 'accentSoftText' : 'textMuted'} wrap={false} />
      {count ? <Text text={count} size="xs" tone="faint" wrap={false} /> : null}
    </Row>
  );
}

/** 强调色文字按钮（展开 / 收起） */
export function TextLink({ k, text, onPress }: { k: string; text: string; onPress: () => void }) {
  return (
    <Box k={k} alignSelf="start" label={text} onPress={onPress}>
      <Text text={text} size="sm" tone="accent" />
    </Box>
  );
}

/** KunTab variant="solid" 的分段切换：轨道是中性 flat，选中项是 content1 浮起 + 主色文字 */
export function Segmented<T extends string>({
  k,
  value,
  items,
  onChange,
}: {
  k: string;
  value: T;
  items: Array<{ key: T; label: string }>;
  onChange: (key: T) => void;
}) {
  return (
    <Row k={k} gap={2} padding={3} radius={12} background="chipBg" align="center">
      {items.map((it) => {
        const active = it.key === value;
        return (
          <Box
            key={`${k}-${it.key}`}
            paddingX={10}
            paddingY={4}
            radius={9}
            background={active ? 'cardBg' : 'transparent'}
            shadow={active ? 'sm' : undefined}
            label={it.label}
            onPress={() => onChange(it.key)}
          >
            <Text text={it.label} size="xs" weight={active ? 'semibold' : 'medium'} tone={active ? 'accent' : 'muted'} />
          </Box>
        );
      })}
    </Row>
  );
}

/** 没有详情数据时各标签页共用的状态视图：加载中 / 未匹配 / 出错 */
export function StatusView({
  ctx,
  k,
  state,
  store,
  game,
  what,
}: {
  ctx: Context;
  k: string;
  state: DetailEntryState;
  store: DetailStore;
  game: Game;
  what: string;
}) {
  if (state.status === 'loading' || state.status === 'idle') {
    return (
      <Column k={`${k}-loading`} gap="md" width="full">
        <Text text={ctx.i18n.t('sync.loading', { what })} size="sm" tone="muted" />
        <Skeleton lines={5} height={16} />
      </Column>
    );
  }
  const failed = state.status === 'error';
  return (
    <Column k={`${k}-empty`} width="full" align="center" gap="sm">
      <Empty
        icon={failed ? 'cloud-alert-outline' : 'link-variant-off'}
        title={failed ? ctx.i18n.t('sync.failed', { what }) : ctx.i18n.t('sync.noMatch')}
        description={
          failed
            ? state.error
            : ctx.i18n.t('sync.matchHint')
        }
      />
      <Row gap="sm" align="center">
        <Button
          k={`${k}-retry`}
          label={ctx.i18n.t('sync.retry')}
          icon="refresh"
          variant="secondary"
          size="sm"
          onPress={() => store.loadGame(game, { force: true })}
        />
      </Row>
    </Column>
  );
}
