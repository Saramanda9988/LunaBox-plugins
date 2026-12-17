import type { Context } from 'lunabox';
import { createHikarinagiApi } from './api';
import { createDetailAside } from './components/DetailAside';
import { createHeroSection } from './components/HeroSection';
import { createOverviewTab } from './components/OverviewTab';
import { createScreenshotsTab } from './components/ScreenshotsTab';
import { createCacheDB } from './db';
import { createDetailStore } from './store';

export function apply(ctx: Context) {
  ctx.config.define({
    title: ctx.i18n.t('settings.title'),
    icon: 'image-search-outline',
    fields: [
      {
        key: 'cacheTtlHours',
        type: 'number',
        label: ctx.i18n.t('settings.cache'),
        description: ctx.i18n.t('settings.cacheHint'),
        default: 24,
        min: 1,
        max: 720,
        step: 1,
      },
      {
        key: 'autoSearch',
        type: 'boolean',
        label: ctx.i18n.t('settings.search'),
        description:
          ctx.i18n.t('settings.searchHint'),
        default: true,
      },
      {
        key: 'heroHeight',
        type: 'number',
        label: ctx.i18n.t('settings.height'),
        description: ctx.i18n.t('settings.heightHint'),
        default: 560,
        min: 360,
        max: 760,
        step: 10,
      },
      {
        key: 'blurHeroBanner',
        type: 'boolean',
        label: ctx.i18n.t('settings.blur'),
        description: ctx.i18n.t('settings.blurHint'),
        default: false,
      },
    ],
  });

  const db = createCacheDB(ctx);
  const api = createHikarinagiApi(ctx);
  const store = createDetailStore(ctx, db, api);

  // 1. 顶部全出血 Hero 头图（保留原生返回、封面与启动栏，并隐藏「游玩进度」Tab）
  ctx.ui.slot('game.detail.hero', {
    id: 'hikarinagi-hero',
    hideTabs: ['progress'],
    render: createHeroSection(ctx, store),
  });

  // 2. 独立「概览」Tab（order < 0，排在最前并作为默认展示页，承载简介与标签）
  ctx.ui.slot('game.detail.tab', {
    id: 'overview',
    title: ctx.i18n.t('overview.title'),
    icon: 'file-document-outline',
    order: -10,
    render: createOverviewTab(ctx, store),
  });

  // 3. 「游戏截图」Tab（排在「游戏统计」之后）
  ctx.ui.slot('game.detail.tab', {
    id: 'screenshots',
    title: ctx.i18n.t('shots.title'),
    icon: 'image-multiple-outline',
    order: 1,
    render: createScreenshotsTab(ctx, store),
  });

  // 4. 右侧无框「游戏详情信息区」
  ctx.ui.slot('game.detail.aside', {
    id: 'detail-info',
    render: createDetailAside(ctx, store),
  });
}
