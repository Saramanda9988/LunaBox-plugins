import { Button, Column, Grid, Image, Text, useEffect, useState } from 'lunabox';
import type { NmImage, SlotRenderProps } from '../types';
import { SOURCE_LABEL, isSensitive } from '../format';
import type { DetailStore } from '../store';
import { SectionTitle, StatusView } from './common';

/** 宿主 Grid 按整个主区宽度估列数，标签页只占左栏，所以固定列数（见 CharactersTab） */
const SHOT_COLS = 3;
const SHOT_H = 160;
const COVER_COLS = 4;
const COVER_H = 270;

/** 按来源分组，组内保留 API 的顺序；同一张图（按 url）只出现一次 */
function groupBySource(images: NmImage[]): Array<{ source: string; images: NmImage[] }> {
  const groups = new Map<string, NmImage[]>();
  const seen = new Set<string>();
  for (const img of images) {
    if (!img?.url || seen.has(img.url)) continue;
    seen.add(img.url);
    const src = img.source || 'other';
    if (!groups.has(src)) groups.set(src, []);
    groups.get(src)!.push(img);
  }
  return [...groups.entries()].map(([source, list]) => ({ source, images: list }));
}

function sourceName(source: string): string {
  if (source === 'other' || source === '') return '其他';
  if (source === 'ai_redraw') return '鲲 Galgame 重绘';
  return SOURCE_LABEL[source] || source;
}

export function createGalleryTab(store: DetailStore) {
  return function GalleryTab({ game, blurNsfw }: SlotRenderProps) {
    const state = store.useGameDetail(game);
    const work = state.detail;
    const gameId = game?.id ? String(game.id) : '';
    const blurSuggestive = Boolean(store.getConfig().blurSuggestive);

    const [revealAll, setRevealAll] = useState(false);
    const [revealed, setRevealed] = useState<Record<string, boolean>>({});
    useEffect(() => {
      setRevealAll(false);
      setRevealed({});
    }, [gameId]);

    if (!work) {
      return <StatusView k="gallery" state={state} store={store} game={game} what="画廊" />;
    }

    const shots = groupBySource(work.screenshots || []);
    // 主封面已经由宿主显示在页头，这里只列其余封面（包装正反面、DL 版封面等）
    const covers = (work.covers || []).filter((c) => c?.url && c.url !== work.cover?.url);
    const total = shots.reduce((n, g) => n + g.images.length, 0);
    const sensitiveCount = [...shots.flatMap((g) => g.images), ...covers].filter((i) =>
      isSensitive(i, blurSuggestive),
    ).length;
    const canReveal = Boolean(blurNsfw) && sensitiveCount > 0;

    const tile = (img: NmImage, key: string, height: number, fit: 'cover' | 'contain') => {
      const blurred = Boolean(blurNsfw) && isSensitive(img, blurSuggestive) && !revealAll && !revealed[img.url];
      return (
        <Column key={key} gap={4} width="full">
          <Image
            k={`${key}-img`}
            src={img.url}
            width="full"
            height={height}
            radius={12}
            fit={fit}
            blur={blurred}
            previewable={!blurred}
            hoverBorder={true}
            onPress={blurred ? () => setRevealed((prev) => ({ ...prev, [img.url]: true })) : undefined}
          />
          {blurred ? <Text text="敏感画面，点击查看" size="xs" tone="warning" /> : null}
        </Column>
      );
    };

    return (
      <Column k={`gallery-${gameId}`} gap={28} width="full">
        <SectionTitle
          k="gallery-title"
          title="画廊"
          extra={
            canReveal ? (
              <Button
                k="gallery-reveal"
                label={revealAll ? '重新模糊敏感图片' : `显示 ${sensitiveCount} 张敏感图片`}
                icon={revealAll ? 'eye-off' : 'eye-outline'}
                variant="ghost"
                size="sm"
                onPress={() => setRevealAll(!revealAll)}
              />
            ) : null
          }
        />

        {total === 0 && covers.length === 0 ? (
          <Text text="鲲 Galgame 暂未收录这部作品的截图。" size="sm" tone="muted" />
        ) : null}

        {shots.map((g) => (
          <Column key={`shots-${g.source}`} gap="sm" width="full">
            <Text text={`${sourceName(g.source)}（${g.images.length}）`} size="sm" weight="semibold" tone="muted" />
            <Grid cols={SHOT_COLS} gap="md">
              {g.images.map((img, i) => tile(img, `shot-${g.source}-${i}`, SHOT_H, 'cover'))}
            </Grid>
          </Column>
        ))}

        {covers.length > 0 ? (
          <Column k="covers-sec" gap="sm" width="full">
            <Text text={`封面（${covers.length}）`} size="sm" weight="semibold" tone="muted" />
            <Grid cols={COVER_COLS} gap="md">
              {covers.map((img, i) => tile(img, `cover-${i}`, COVER_H, 'cover'))}
            </Grid>
          </Column>
        ) : null}
      </Column>
    );
  };
}
