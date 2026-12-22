// 悬浮圆角输入卡片与底部遥测指标栏（复刻 DeepSeek Harness InputBar）。
import { Box, Column, Icon, Progress, Row, Text, Textarea, Tooltip, useEffect, useState } from 'lunabox';
import type { Context } from 'lunabox';
import type { ChatSnapshot, ChatStore } from '../chat';
import { ApprovalCard } from './ApprovalCard';
import { ComposerMenu, MODELS_PER_PAGE, type Menu } from './ComposerMenu';
import { DS, formatTokens } from '../style';
import { COMPOSER_WIDTH } from './hooks';

/** 底部遥测指标栏（复刻 DeepSeek Harness：turns/steps · total tok · Cache hit % · context %） */
function StatusStrip({ ctx, snap, compact }: { ctx: Context; snap: ChatSnapshot; compact: boolean }) {
  const { stats } = snap;
  const cacheHitPct = stats.totalInput > 0 && stats.cacheRead > 0 ? Math.round((stats.cacheRead / stats.totalInput) * 100) : 0;
  const ctxPct =
    stats.lastContextTokens > 0 && stats.contextWindow > 0
      ? Math.min(100, Math.max(1, Math.round((stats.lastContextTokens / stats.contextWindow) * 100)))
      : 0;

  if (snap.compacting) {
    const { step, total } = snap.compacting;
    return (
      <Row width="full" justify="center" align="center" gap={8} paddingY={2}>
        <Box width={14} height={14}><Progress indeterminate /></Box>
        <Text text={total > 1 ? ctx.i18n.t('composer.batches', { step, total }) : ctx.i18n.t('composer.compacting')} size={12} color={DS.accentText} />
      </Row>
    );
  }

  if (stats.turns === 0) {
    return (
      <Row width="full" justify="center" align="center" gap={12} paddingY={2}>
        <Text text={ctx.i18n.t('composer.shortcut')} size={11} color={DS.inkCaption} />
      </Row>
    );
  }

  return (
    <Row width="full" justify="center" align="center" gap={compact ? 10 : 16} wrap={true} paddingY={2}>
      <Row gap={4} align="center">
        <Icon name="clock-outline" size={12} color={DS.inkCaption} />
        <Text text={ctx.i18n.t('composer.stats', { turns: stats.turns, steps: stats.steps })} size={11} color={DS.inkCaption} wrap={false} />
      </Row>
      {stats.totalTokens > 0 ? (
        <Row gap={4} align="center">
          <Icon name="layers-triple-outline" size={12} color={DS.inkCaption} />
          <Text
            text={
              cacheHitPct > 0
                ? ctx.i18n.t('composer.cache', { tokens: formatTokens(stats.totalTokens), rate: cacheHitPct })
                : ctx.i18n.t('composer.tokens', { tokens: formatTokens(stats.totalTokens) })
            }
            size={11}
            color={DS.inkCaption}
            wrap={false}
          />
        </Row>
      ) : null}
      {ctxPct > 0 ? (
        <Tooltip content={ctx.i18n.t('composer.hint', { tokens: stats.lastContextTokens, limit: stats.contextWindow })}>
          <Row gap={4} align="center">
            <Icon name="circle-outline" size={12} color={DS.inkCaption} />
            <Text text={ctx.i18n.t('composer.context', { percent: ctxPct, summary: snap.hasSummary ? ctx.i18n.t('composer.summary') : '' })} size={11}
              color={ctxPct >= 85 ? DS.warning : DS.inkCaption} wrap={false} />
          </Row>
        </Tooltip>
      ) : null}
    </Row>
  );
}

export function Composer({
  ctx,
  store,
  snap,
  compact,
  menu,
  setMenu,
}: {
  ctx: Context;
  store: ChatStore;
  snap: ChatSnapshot;
  compact: boolean;
  menu: Menu | null;
  setMenu: (menu: Menu | null) => void;
}) {
  // 输入内容由宿主保存：value 只在预填或发送后变化，打字时不回写，避免覆盖正在输入的文字；
  // 发送或预填时用新的 k 重建输入框，清掉宿主侧的输入状态。
  const [modelPage, setModelPage] = useState(0);
  const [text, setText] = useState(snap.draft);
  useEffect(() => setText(snap.draft), [snap.inputGen]);

  if (snap.approval) {
    return <ApprovalCard ctx={ctx} item={snap.approval} count={snap.approvalCount} store={store} compact={compact} />;
  }

  const send = (value?: string) => {
    const v = (value ?? text).trim();
    if (!v || snap.compacting) return;
    if (snap.running) {
      store.steer(v);
      return;
    }
    void store.send(v);
  };

  const canSend = !!text.trim() && !snap.running;
  const canSteer = !!text.trim() && snap.running && !snap.compacting;
  const { selected } = snap.settings;
  const modeLabel = snap.fullAccess ? ctx.i18n.t('access.full') : ctx.i18n.t('access.ask');
  const modeColor = snap.fullAccess ? DS.warning : DS.inkSecondary;
  const toggleMenu = (kind: Menu) => {
    if (snap.running) return;
    if (kind === 'model' && menu !== kind) {
      store.reloadSettings();
      const index = snap.settings.options.findIndex(o => o.key === selected?.key);
      setModelPage(Math.floor(Math.max(index, 0) / MODELS_PER_PAGE));
    }
    setMenu(menu === kind ? null : kind);
  };

  // 菜单展开期间，输入区和菜单都要位于关闭菜单的点击区域上方。
  return (
    <Box zIndex={menu ? 1 : undefined} width="full" paddingX={compact ? 0 : 24} paddingBottom={compact ? 0 : 16}>
      <Column
        width="full"
        maxWidth={compact ? undefined : COMPOSER_WIDTH}
        centerX={!compact}
        paddingTop={4}
        gap={6}
      >
        {snap.queuedSteers.length > 0 ? (
          <Column
            k="steer-queue"
            width="full"
            background={DS.detailCardBg}
            border={true}
            borderColor={DS.borderHairline}
            radius={12}
            paddingX={12}
            paddingY={8}
            gap={4}
          >
            <Row width="full" align="center" gap={6}>
              <Icon name="skip-next-circle" size={13} color={DS.accentText} />
              <Text
                text={ctx.i18n.t('composer.steerQueued', { count: snap.queuedSteers.length })}
                size={11}
                weight="medium"
                color={DS.accentText}
                wrap={false}
              />
            </Row>
            {snap.queuedSteers.map((item) => (
              <Row
                k={item.id}
                width="full"
                align="center"
                gap={6}
                paddingX={8}
                paddingY={4}
                radius={8}
                background={DS.composerBg}
                border={true}
                borderColor={DS.borderSubtle}
              >
                <Box grow={1} basis={0} minWidth={0}>
                  <Text text={item.text} size={12} color={DS.inkPrimary} maxLines={1} />
                </Box>
                <Tooltip content={ctx.i18n.t('composer.steerEdit')}>
                  <Box
                    k={`${item.id}-edit`}
                    width={22}
                    height={22}
                    radius={6}
                    align="center"
                    justify="center"
                    hoverBackground={DS.hoverBg}
                    label={ctx.i18n.t('composer.steerEdit')}
                    onPress={() => store.editQueuedSteer(item.id)}
                  >
                    <Icon name="pencil-outline" size={13} color={DS.inkSecondary} />
                  </Box>
                </Tooltip>
                <Tooltip content={ctx.i18n.t('composer.steerRemove')}>
                  <Box
                    k={`${item.id}-remove`}
                    width={22}
                    height={22}
                    radius={6}
                    align="center"
                    justify="center"
                    hoverBackground={DS.hoverBg}
                    label={ctx.i18n.t('composer.steerRemove')}
                    onPress={() => store.removeQueuedSteer(item.id)}
                  >
                    <Icon name="close" size={13} color={DS.inkSecondary} />
                  </Box>
                </Tooltip>
              </Row>
            ))}
          </Column>
        ) : null}

        <Column
          width="full"
          background={DS.composerBg}
          border={true}
          borderColor={DS.borderHairline}
          radius={18}
          clip={false}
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
              placeholder={
                snap.compacting
                  ? ctx.i18n.t('composer.wait')
                  : snap.running
                    ? ctx.i18n.t('composer.steerPlaceholder')
                    : ctx.i18n.t('composer.placeholder')
              }
              onChange={value => { setText(value); setMenu(null); }}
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
                label={ctx.i18n.t('chat.new')}
                onPress={() => { setMenu(null); store.newSession(); }}
              >
                <Icon name="plus" size={16} color={DS.inkSecondary} />
              </Box>
              <Row k="composer-mode" label={ctx.i18n.t('access.current', { mode: modeLabel })} align="center" gap={4}
                paddingX={compact ? 4 : 8} height={28} radius="full" disabled={snap.running}
                background={menu === 'mode' ? DS.pillBg : undefined} hoverBackground={DS.hoverBg}
                onPress={() => toggleMenu('mode')}>
                <Icon name={snap.fullAccess ? 'shield-key-outline' : 'shield-check'} size={14} color={modeColor} />
                <Text text={modeLabel} size={12} color={modeColor} wrap={false} />
                {!compact ? <Icon name="chevron-down" size={13} color={modeColor} /> : null}
              </Row>
            </Row>

            <Row gap={8} align="center" minWidth={0} shrink={1}>
              <Row k="composer-model" label={ctx.i18n.t('models.choose')} align="center" gap={6} paddingX={8}
                height={28} radius="full" minWidth={0} shrink={1} disabled={snap.running}
                background={menu === 'model' ? DS.pillBg : undefined} hoverBackground={DS.hoverBg}
                onPress={() => toggleMenu('model')}>
                <Box minWidth={0} shrink={1}>
                  <Text text={selected?.model ?? ctx.i18n.t('models.choose')} size={12} color={DS.inkSecondary} maxLines={1} />
                </Box>
                {selected && !compact ? (
                  <Box background={DS.accentSoft} radius={6} paddingX={6} paddingY={1} maxWidth={100} shrink={0}>
                    <Text text={selected.provider} size={10} weight="medium" color={DS.accentText} maxLines={1} />
                  </Box>
                ) : null}
                <Icon name="chevron-down" size={13} color={DS.inkCaption} />
              </Row>

              {snap.running ? (
                <Row gap={6} align="center" shrink={0}>
                  {canSteer ? (
                    <Tooltip content={ctx.i18n.t('composer.steerHint')}>
                      <Row
                        k="steer"
                        height={32}
                        paddingX={compact ? 8 : 10}
                        gap={4}
                        radius="full"
                        background={DS.accent}
                        hoverBackground={DS.accentHover}
                        align="center"
                        justify="center"
                        shrink={0}
                        label={ctx.i18n.t('composer.steer')}
                        onPress={() => send()}
                      >
                        <Icon name="arrow-up" size={15} color="white" />
                        {!compact ? <Text text={ctx.i18n.t('composer.steer')} size={12} weight="medium" color="white" wrap={false} /> : null}
                      </Row>
                    </Tooltip>
                  ) : null}
                  <Box
                    k="stop"
                    width={32}
                    height={32}
                    radius="full"
                    background={DS.error}
                    align="center"
                    justify="center"
                    shrink={0}
                    label={snap.compacting ? ctx.i18n.t('composer.stopCompact') : ctx.i18n.t('chat.stop')}
                    onPress={() => store.abort()}
                  >
                    <Icon name="stop" size={16} color="white" />
                  </Box>
                </Row>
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
                  label={ctx.i18n.t('composer.send')}
                  onPress={() => send()}
                >
                  <Icon name="arrow-up" size={17} color={canSend ? 'white' : DS.inkCaption} />
                </Box>
              )}
            </Row>
            {menu && !snap.running ? (
              <ComposerMenu menu={menu} ctx={ctx} store={store} snap={snap} compact={compact}
                modelPage={modelPage} setModelPage={setModelPage} close={() => setMenu(null)} />
            ) : null}
          </Row>
        </Column>
        <StatusStrip ctx={ctx} snap={snap} compact={compact} />
      </Column>
    </Box>
  );
}
