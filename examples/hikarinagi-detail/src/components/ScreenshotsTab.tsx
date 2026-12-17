import {
  Button,
  Column,
  Empty,
  Grid,
  Image,
  Row,
  Skeleton,
  Text,
  useEffect,
  useState,
} from 'lunabox';
import type { Context } from 'lunabox';
import { isMediaSensitive } from '../format';
import type { DetailStore } from '../store';
import type { SlotRenderProps } from '../types';

export function createScreenshotsTab(ctx: Context, store: DetailStore) {
  return function ScreenshotsTab({ game, blurNsfw }: SlotRenderProps) {
    const state = store.useGameDetail(game);
    const detail = state.detail;
    const shouldBlurNsfw = Boolean(blurNsfw);
    const gameId = game?.id ? String(game.id) : '';

    const [revealNsfw, setRevealNsfw] = useState(false);
    const [revealedMap, setRevealedMap] = useState<Record<number, boolean>>({});

    useEffect(() => {
      setRevealNsfw(false);
      setRevealedMap({});
    }, [gameId]);

    if (state.status === 'loading' && !detail) {
      return (
        <Column k="ss-loading" gap="md" width="full">
          <Text text={ctx.i18n.t('shots.loading')} size="sm" tone="muted" />
          <Skeleton lines={5} height={18} />
        </Column>
      );
    }

    if (!detail) {
      return (
        <Column k="ss-unmatched" width="full" align="center" gap="sm">
          <Empty
            icon="image-off"
            title={state.status === 'error' ? ctx.i18n.t('shots.failed') : ctx.i18n.t('shots.unmatched')}
            description={
              state.error ||
              ctx.i18n.t('sync.noResult')
            }
          />
          <Button
            k="ss-retry"
            label={ctx.i18n.t('shots.rematch')}
            icon="refresh"
            variant="secondary"
            size="sm"
            onPress={() => store.loadGame(game, { force: true })}
          />
        </Column>
      );
    }

    const images = Array.isArray(detail.images) ? detail.images.filter((i) => i && i.url) : [];
    const sensitiveCount = images.filter(isMediaSensitive).length;

    return (
      <Column k={`ss-root-${gameId}`} gap={24} width="full">
        {/* 顶栏（无外框，清爽标题 + 操作） */}
        <Row justify="between" align="center" width="full">
          <Row gap="sm" align="center">
            <Text text={ctx.i18n.t('shots.title')} size="lg" weight="semibold" tone="strong" />
            <Text text={ctx.i18n.t('shots.count', { count: images.length })} size="xs" tone="muted" />
          </Row>
          <Row gap="xs" align="center">
            {shouldBlurNsfw && sensitiveCount > 0 ? (
              <Button
                k="ss-toggle-nsfw"
                label={revealNsfw ? ctx.i18n.t('shots.hide') : ctx.i18n.t('shots.show')}
                icon="eye-outline"
                variant="ghost"
                size="sm"
                onPress={() => setRevealNsfw((v) => !v)}
              />
            ) : null}
            <Button
              k="ss-refresh"
              label={state.refreshing ? ctx.i18n.t('shots.refreshing') : ctx.i18n.t('shots.refresh')}
              icon="refresh"
              variant="ghost"
              size="sm"
              loading={state.refreshing}
              onPress={() => store.loadGame(game, { force: true })}
            />
          </Row>
        </Row>

        {images.length === 0 ? (
          <Empty
            icon="image-off"
            title={ctx.i18n.t('shots.empty')}
            description={ctx.i18n.t('shots.emptyHint')}
          />
        ) : (
          <Grid k="ss-grid" cols={2} gap="md">
            {images.map((img, idx) => {
              const sensitive = isMediaSensitive(img);
              const blurred = shouldBlurNsfw && sensitive && !revealNsfw && !revealedMap[idx];
              const dimLabel =
                img.width && img.height ? `${img.width} × ${img.height}` : `#${idx + 1}`;
              return (
                <Column key={`ss-item-${idx}`} gap="xs">
                  <Image
                    k={`ss-img-${idx}`}
                    src={img.url}
                    height={216}
                    radius={10}
                    fit="cover"
                    blur={blurred}
                    previewable={!blurred}
                    onPress={
                      blurred
                        ? () => setRevealedMap((prev) => ({ ...prev, [idx]: true }))
                        : undefined
                    }
                  />
                  <Row justify="between" align="center" width="full">
                    <Text
                      text={blurred ? ctx.i18n.t('shots.reveal') : ctx.i18n.t('shots.image', { index: idx + 1 })}
                      size="xs"
                      tone={blurred ? 'warning' : 'faint'}
                    />
                    <Text text={dimLabel} size="xs" tone="faint" />
                  </Row>
                </Column>
              );
            })}
          </Grid>
        )}
      </Column>
    );
  };
}
