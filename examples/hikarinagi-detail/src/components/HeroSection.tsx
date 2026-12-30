import {
  Box,
  Column,
  Icon,
  Image,
  NativeSlot,
  Row,
  Text,
  useEffect,
  useRef,
  useState,
} from 'lunabox';
import type { ColorValue, Context } from 'lunabox';
import {
  formatLangLabel,
  formatReleaseDate,
  getPrimaryAndSubTitle,
  isMediaSensitive,
  pickBestBanner,
  pickBestLogo,
  sortHeroImages,
} from '../format';
import type { DetailStore } from '../store';
import type { SlotRenderProps } from '../types';

const TOPBAR_HEIGHT = 28;
const DEFAULT_HERO_HEIGHT = 560;
const MIN_CONFIG_HERO_HEIGHT = 360;
const MAX_CONFIG_HERO_HEIGHT = 760;
const MIN_VIEWPORT_HERO_HEIGHT = 280;
/**
 * Hero 下方剩余空间不足此高度时，只够露出标签栏（约 72px）或极少正文；
 * 此时让 Hero 占满整个可视窗口（向下滚动再看标签页与正文），大窗口则恢复配置高度。
 * 默认 heroHeight=560 时阈值为 720px，避免 13/14 寸笔记本最大化窗口（约 830–870px）被误判为小窗口。
 */
const MIN_BELOW_HERO_SPACE = 160;
const COVER_WIDTH = 196;
const HERO_PAD_X = 32;

interface MainWindowMetrics {
  contentHeight: number;
  mainWidth: number;
}

function ad(light: string, dark: string): ColorValue {
  return { light, dark };
}

function readMainWindowMetrics(ctx: Context): MainWindowMetrics {
  const main = ctx.window?.main;
  if (!main || typeof main.getSize !== 'function') {
    return { contentHeight: 0, mainWidth: 0 };
  }
  const size = main.getSize();
  const h = Number(size?.contentHeight || size?.height || 0);
  const w = Number(size?.mainWidth || size?.contentWidth || size?.width || 0);
  return {
    contentHeight: Number.isFinite(h) && h > 0 ? h : 0,
    mainWidth: Number.isFinite(w) && w > 0 ? w : 0,
  };
}

function useMainWindowMetrics(ctx: Context): MainWindowMetrics {
  const [metrics, setMetrics] = useState<MainWindowMetrics>(() => readMainWindowMetrics(ctx));

  useEffect(() => {
    const apply = (next: MainWindowMetrics) => {
      if (next.contentHeight <= 0 && next.mainWidth <= 0) return;
      setMetrics((prev) =>
        prev.contentHeight === next.contentHeight && prev.mainWidth === next.mainWidth
          ? prev
          : {
              contentHeight: next.contentHeight > 0 ? next.contentHeight : prev.contentHeight,
              mainWidth: next.mainWidth > 0 ? next.mainWidth : prev.mainWidth,
            }
      );
    };

    apply(readMainWindowMetrics(ctx));
    const main = ctx.window?.main;
    if (!main || typeof main.onResize !== 'function') return undefined;
    return main.onResize((size) => {
      const h = Number(size?.contentHeight || size?.height || 0);
      const w = Number(size?.mainWidth || size?.contentWidth || size?.width || 0);
      apply({
        contentHeight: Number.isFinite(h) && h > 0 ? h : 0,
        mainWidth: Number.isFinite(w) && w > 0 ? w : 0,
      });
    });
  }, []);

  return metrics;
}

export function resolveHeroHeight(
  preferredHeight: number,
  windowContentHeight: number,
  safeTop: number
): { height: number; fullViewport: boolean } {
  const base =
    Number.isFinite(preferredHeight) && preferredHeight >= MIN_CONFIG_HERO_HEIGHT
      ? Math.min(MAX_CONFIG_HERO_HEIGHT, preferredHeight)
      : DEFAULT_HERO_HEIGHT;
  if (!Number.isFinite(windowContentHeight) || windowContentHeight <= 0) {
    return { height: base, fullViewport: false };
  }
  const clampedSafeTop = Math.min(TOPBAR_HEIGHT, Math.max(0, Number(safeTop) || 0));
  const viewportHeight = Math.round(windowContentHeight - (TOPBAR_HEIGHT - clampedSafeTop));
  if (viewportHeight <= 0) {
    return { height: base, fullViewport: false };
  }
  if (viewportHeight <= base + MIN_BELOW_HERO_SPACE) {
    return {
      height: Math.max(MIN_VIEWPORT_HERO_HEIGHT, viewportHeight),
      fullViewport: true,
    };
  }
  return { height: base, fullViewport: false };
}

export function createHeroSection(ctx: Context, store: DetailStore) {
  return function HeroSection({ game, blurNsfw, contentMaxWidth, safeTop }: SlotRenderProps) {
    const state = store.useGameDetail(game);
    const cfg = store.getConfig();
    const detail = state.detail;
    const shouldBlurNsfw = Boolean(blurNsfw);
    const { contentHeight, mainWidth } = useMainWindowMetrics(ctx);

    const gameId = game?.id ? String(game.id) : '';
    const keyPrefix = `hero-${gameId}`;
    const [selectedIdx, setSelectedIdx] = useState<number>(0);
    const [loadedLogo, setLoadedLogo] = useState<string>('');
    const prevBannerRef = useRef<string>('');

    // 切换游戏时重置选中的头图索引、Logo 加载态与过渡兜底图
    useEffect(() => {
      setSelectedIdx(0);
      setLoadedLogo('');
      prevBannerRef.current = '';
    }, [gameId]);

    const sortedImages = sortHeroImages(detail?.images, shouldBlurNsfw);
    const defaultBanner = pickBestBanner(detail, game, shouldBlurNsfw);

    const totalImages = sortedImages.length;
    const safeIdx =
      totalImages > 0 ? ((selectedIdx % totalImages) + totalImages) % totalImages : 0;
    const activeImg = totalImages > 0 ? sortedImages[safeIdx] : null;
    const activeBannerUrl = (activeImg ? activeImg.url : defaultBanner.url).trim();
    const activeBannerSensitive = activeImg ? isMediaSensitive(activeImg) : defaultBanner.sensitive;

    // 翻页或远程头图加载期间保留上一张背景图，首帧优先回退本地已缓存封面，避免闪黑
    const rawFallbackBanner =
      prevBannerRef.current && prevBannerRef.current !== activeBannerUrl
        ? prevBannerRef.current
        : game?.cover_url || game?.cover_source_url || '';
    const bannerSrc = activeBannerUrl || rawFallbackBanner;
    const fallbackBannerSrc = activeBannerUrl ? rawFallbackBanner : '';

    useEffect(() => {
      if (activeBannerUrl) {
        prevBannerRef.current = activeBannerUrl;
      }
    }, [activeBannerUrl]);

    const logo = detail ? pickBestLogo(detail.logos, ctx.i18n.getLanguage()) : null;
    const logoSrc = logo?.url ? String(logo.url).trim() : '';
    const hasLogo = Boolean(logoSrc && loadedLogo === logoSrc);
    const { title, subtitle } = getPrimaryAndSubTitle(detail, game);

    // 带图标的无框元信息行
    const meta: Array<{ icon: string; text: string }> = [];
    const dev = detail?.developer || game?.company || '';
    if (dev) {
      meta.push({ icon: 'palette', text: dev });
    }
    const relDate = detail ? formatReleaseDate(detail) : game?.release_date || '';
    if (relDate) {
      meta.push({ icon: 'calendar-month-outline', text: relDate });
    }
    const platforms = Array.isArray(detail?.platforms)
      ? detail!.platforms.map((p) => String(p || '').trim()).filter(Boolean)
      : [];
    if (platforms.length > 0) {
      meta.push({ icon: 'gamepad-variant-outline', text: platforms.slice(0, 3).join('、') });
    }
    const rawLangs: string[] = [];
    if (Array.isArray(detail?.languages) && detail!.languages.length > 0) {
      for (const l of detail!.languages) {
        const lbl = formatLangLabel(l);
        if (lbl && !rawLangs.includes(lbl)) rawLangs.push(lbl);
      }
    } else if (detail?.origin_lang) {
      const lbl = formatLangLabel(detail.origin_lang);
      if (lbl) rawLangs.push(lbl);
    }
    if (rawLangs.length > 0) {
      meta.push({ icon: 'earth', text: rawLangs.slice(0, 4).join('、') });
    } else if (detail?.adv_type) {
      meta.push({ icon: 'tag-outline', text: String(detail.adv_type) });
    }

    // 评分行（Hikarinagi 优先，无则回退本地评分）
    const hnScore = Number(detail?.rating?.score || 0);
    const localScore = Number(game?.rating || 0);
    const ratingScore = hnScore > 0 ? hnScore : localScore > 0 ? localScore : 0;
    const ratingTotal = hnScore > 0 ? Number(detail?.rating?.total || 0) : 0;
    const ratingPlayed = hnScore > 0 ? Number(detail?.rating?.played || 0) : 0;

    const { height: heroHeight, fullViewport } = resolveHeroHeight(
      Number(cfg.heroHeight),
      contentHeight,
      safeTop || 0
    );

    const safeTopInset = Number.isFinite(Number(safeTop)) && Number(safeTop) > 0 ? Number(safeTop) : 0;
    const padTop = 20 + safeTopInset;
    const padBottom = fullViewport ? 36 : 28;
    const innerMinH = Math.max(0, heroHeight - padTop - padBottom);

    const maxW = contentMaxWidth && contentMaxWidth > 0 ? contentMaxWidth : 1200;
    const effectiveContentW =
      mainWidth > 0 ? Math.min(Math.max(360, mainWidth - HERO_PAD_X * 2), maxW) : maxW;
    const toolbarMaxW = Math.max(320, effectiveContentW - COVER_WIDTH - 32);

    // 默认清晰展示高清原图，仅在用户开启模糊或 NSFW 保护命中敏感头图时虚化
    const shouldBlurHero =
      Boolean(cfg.blurHeroBanner) || (shouldBlurNsfw && activeBannerSensitive);
    const canPage = totalImages > 1;

    const subLineWithLogo =
      subtitle && subtitle !== title ? (title ? `${title}  ·  ${subtitle}` : subtitle) : title;

    const ratingStats: string[] = [];
    if (ratingTotal > 0) ratingStats.push(ctx.i18n.t('hero.ratings', { count: ratingTotal }));
    if (ratingPlayed > 0) ratingStats.push(ctx.i18n.t('hero.played', { count: ratingPlayed }));

    const stars = ratingScore / 2;

    return (
      <Box
        k={keyPrefix}
        width="full"
        minHeight={heroHeight}
        overflow="hidden"
        gradient={{
          angle: 135,
          stops: [
            { color: ad('chipBg', 'brand800'), at: 0 },
            { color: 'fadeBg', at: 1 },
          ],
        }}
      >
        {/* 底层全出血背景头图 */}
        {bannerSrc ? (
          <Image
            k={`${keyPrefix}-bg`}
            src={bannerSrc}
            fallbackSrc={fallbackBannerSrc}
            position="absolute"
            inset={0}
            zIndex={-3}
            pointerEvents="none"
            fit="cover"
            objectPosition={{ x: 0.5, y: 0.34 }}
            transparent={true}
            blur={shouldBlurHero ? 20 : 0}
          />
        ) : null}

        {/* 左侧文字可读性遮罩：保持画面中右侧人物通透 */}
        <Box
          k={`${keyPrefix}-scrim-h`}
          position="absolute"
          inset={0}
          zIndex={-2}
          pointerEvents="none"
          gradient={{
            angle: 90,
            stops: [
              { color: ad('fadeBg@0.82', 'scrim@0.68'), at: 0 },
              { color: ad('fadeBg@0.48', 'scrim@0.32'), at: 0.36 },
              { color: ad('fadeBg@0.08', 'scrim@0.06'), at: 0.66 },
              { color: ad('fadeBg@0', 'scrim@0'), at: 1 },
            ],
          }}
        />

        {/* 纵向融合遮罩：中上部保留原画明亮度，底部平滑过渡至页面底色 */}
        <Box
          k={`${keyPrefix}-scrim-v`}
          position="absolute"
          inset={0}
          zIndex={-1}
          pointerEvents="none"
          gradient={{
            angle: 180,
            stops: [
              { color: ad('fadeBg@0.22', 'black@0.22'), at: 0 },
              { color: ad('fadeBg@0', 'black@0'), at: 0.2 },
              { color: ad('fadeBg@0.04', 'black@0.04'), at: 0.48 },
              { color: ad('fadeBg@0.52', 'fadeBg@0.46'), at: 0.72 },
              { color: ad('fadeBg@0.90', 'fadeBg@0.90'), at: 0.92 },
              { color: 'fadeBg', at: 1 },
            ],
          }}
        />

        {/* 前景内容容器：撑满 heroHeight，顶部放返回胶囊，底部放标题/启动栏/封面 */}
        <Column
          k={`${keyPrefix}-fg`}
          width="full"
          minHeight={heroHeight}
          paddingTop={padTop}
          paddingRight={HERO_PAD_X}
          paddingBottom={padBottom}
          paddingLeft={HERO_PAD_X}
        >
          <Column
            k={`${keyPrefix}-inner`}
            width="full"
            maxWidth={maxW}
            centerX={true}
            minHeight={innerMinH}
            gap={24}
            justify="space-between"
          >
            {/* 左上角返回胶囊 */}
            <Box
              k={`${keyPrefix}-back-pill`}
              alignSelf="start"
              paddingTop={4}
              paddingRight={12}
              paddingBottom={4}
              paddingLeft={8}
              radius="full"
              background={ad('white@0.76', 'black@0.38')}
              border={true}
              borderColor={ad('black@0.08', 'white@0.16')}
              hover={{
                background: ad('white@0.90', 'black@0.54'),
                borderColor: ad('black@0.14', 'white@0.26'),
                duration: 150,
              }}
            >
              <NativeSlot name="back" />
            </Box>

            {/* 底部左右两栏：左主信息 + 启动栏，右封面 + 切图器 */}
            <Row width="full" gap={32} align="end">
              <Column grow={1} basis={0} minWidth={0} gap={10}>
                {logoSrc ? (
                  <Image
                    k={`${keyPrefix}-logo`}
                    src={logoSrc}
                    maxWidth={460}
                    maxHeight={132}
                    fit="contain"
                    transparent={true}
                    hideWhenEmpty={true}
                    onLoad={() => setLoadedLogo(logoSrc)}
                    onError={() => {
                      if (loadedLogo === logoSrc) setLoadedLogo('');
                    }}
                  />
                ) : null}

                {hasLogo ? (
                  subLineWithLogo ? (
                    <Text
                      text={subLineWithLogo}
                      size="base"
                      weight="medium"
                      color={ad('text', 'white@0.88')}
                      selectable={true}
                    />
                  ) : null
                ) : (
                  <>
                    {title ? (
                      <Text
                        text={title}
                        size={36}
                        lineHeight={44}
                        weight="bold"
                        color={ad('textStrong', 'white')}
                        selectable={true}
                      />
                    ) : null}
                    {subtitle && subtitle !== title ? (
                      <Text
                        text={subtitle}
                        size="sm"
                        weight="normal"
                        color={ad('textMuted', 'white@0.82')}
                        selectable={true}
                      />
                    ) : null}
                  </>
                )}

                {meta.length > 0 ? (
                  <Row wrap={true} gap={16} align="center">
                    {meta.map((item, idx) => (
                      <Row key={`${keyPrefix}-meta-${idx}`} gap={5} align="center">
                        <Icon
                          name={item.icon}
                          fallback=""
                          size={14}
                          color={ad('textMuted', 'white@0.74')}
                        />
                        <Text
                          text={item.text}
                          size="xs"
                          weight="normal"
                          color={ad('text', 'white@0.92')}
                          wrap={false}
                        />
                      </Row>
                    ))}
                  </Row>
                ) : null}

                {ratingScore > 0 ? (
                  <Row k={`${keyPrefix}-rating`} gap={12} align="center" marginY={2}>
                    <Text
                      text={ratingScore.toFixed(1)}
                      size={34}
                      lineHeight={38}
                      weight="bold"
                      color={ad('textStrong', 'white')}
                      wrap={false}
                    />
                    <Column gap={2}>
                      <Row gap={2} align="center">
                        {[1, 2, 3, 4, 5].map((i) => {
                          const iconName =
                            stars >= i - 0.25
                              ? 'star'
                              : stars >= i - 0.75
                                ? 'star-half-full'
                                : 'star-outline';
                          const color =
                            iconName === 'star-outline'
                              ? ad('textFaint', 'white@0.35')
                              : 'warning400';
                          return (
                            <Icon
                              key={`${keyPrefix}-star-${i}`}
                              name={iconName}
                              fallback="star-outline"
                              size={16}
                              color={color}
                            />
                          );
                        })}
                      </Row>
                      {ratingStats.length > 0 ? (
                        <Text
                          text={ratingStats.join('   ')}
                          size="xs"
                          weight="normal"
                          color={ad('textMuted', 'white@0.78')}
                          wrap={false}
                        />
                      ) : null}
                    </Column>
                  </Row>
                ) : null}

                <Box k={`${keyPrefix}-toolbar-inline`} width="full" marginTop={6}>
                  <NativeSlot name="toolbar" maxWidth={toolbarMaxW} />
                </Box>
              </Column>

              {/* 右侧封面与多图切换器 */}
              <Column k={`${keyPrefix}-right-col`} shrink={0} align="end" gap={12}>
                <Box
                  k={`${keyPrefix}-cover-frame`}
                  shrink={0}
                  radius={10}
                  overflow="hidden"
                  shadow={{
                    x: 0,
                    y: 14,
                    blur: 32,
                    spread: 0,
                    color: ad('black@0.18', 'black@0.48'),
                  }}
                  border={true}
                  borderColor={ad('black@0.06', 'white@0.18')}
                  hover={{ scale: 1.02, duration: 180 }}
                >
                  <NativeSlot name="cover" width={COVER_WIDTH} />
                </Box>

                {canPage ? (
                  <Row
                    k={`${keyPrefix}-pager`}
                    shrink={0}
                    align="center"
                    gap={2}
                    padding={3}
                    radius="full"
                    background={ad('white@0.76', 'black@0.44')}
                    border={true}
                    borderColor={ad('black@0.08', 'white@0.18')}
                  >
                    <Box
                      k={`${keyPrefix}-pager-prev`}
                      width={28}
                      height={28}
                      radius="full"
                      align="center"
                      justify="center"
                      hover={{ background: ad('black@0.08', 'white@0.20'), duration: 120 }}
                      label={ctx.i18n.t('hero.prevBanner')}
                      onPress={() => {
                        setSelectedIdx((prev) => (prev - 1 + totalImages) % totalImages);
                      }}
                    >
                      <Icon
                        name="chevron-left"
                        fallback=""
                        size={18}
                        color={ad('textStrong', 'white@0.92')}
                      />
                    </Box>
                    <Text
                      text={`${safeIdx + 1} / ${totalImages}`}
                      size="xs"
                      weight="medium"
                      color={ad('text', 'white@0.86')}
                      wrap={false}
                      marginX={6}
                    />
                    <Box
                      k={`${keyPrefix}-pager-next`}
                      width={28}
                      height={28}
                      radius="full"
                      align="center"
                      justify="center"
                      hover={{ background: ad('black@0.08', 'white@0.20'), duration: 120 }}
                      label={ctx.i18n.t('hero.nextBanner')}
                      onPress={() => {
                        setSelectedIdx((prev) => (prev + 1) % totalImages);
                      }}
                    >
                      <Icon
                        name="chevron-right"
                        fallback=""
                        size={18}
                        color={ad('textStrong', 'white@0.92')}
                      />
                    </Box>
                  </Row>
                ) : null}
              </Column>
            </Row>
          </Column>
        </Column>
      </Box>
    );
  };
}
