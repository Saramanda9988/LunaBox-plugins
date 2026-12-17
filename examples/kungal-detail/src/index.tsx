import type { Context } from 'lunabox';
import { createNextMoeApi } from './api';
import { createCharactersTab } from './components/CharactersTab';
import { createDetailAside } from './components/DetailAside';
import { createGalleryTab } from './components/GalleryTab';
import { createHeaderCard } from './components/HeaderCard';
import { createIntroTab } from './components/IntroTab';
import { createRelationsTab } from './components/RelationsTab';
import { createWalkthroughTab } from './components/WalkthroughTab';
import { createCacheDB } from './db';
import { createDetailStore } from './store';

export function apply(ctx: Context) {
  ctx.config.define({
    title: ctx.i18n.t('settings.title'),
    icon: 'information-outline',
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
        key: 'spoiler',
        type: 'enum',
        label: ctx.i18n.t('settings.spoilers'),
        description: ctx.i18n.t('settings.spoilersHint'),
        default: 'none',
        options: [
          { value: 'none', label: ctx.i18n.t('settings.none') },
          { value: 'minor', label: ctx.i18n.t('settings.minor') },
          { value: 'major', label: ctx.i18n.t('settings.major') },
        ],
      },
      {
        key: 'blurSuggestive',
        type: 'boolean',
        label: ctx.i18n.t('settings.blur'),
        description: ctx.i18n.t('settings.blurHint'),
        default: false,
      },
      {
        key: 'apiKey',
        type: 'secret',
        label: ctx.i18n.t('settings.key'),
        description:
          ctx.i18n.t('settings.keyHint'),
        default: '',
      },
    ],
  });

  const db = createCacheDB(ctx);
  const api = createNextMoeApi(ctx);
  const store = createDetailStore(ctx, db, api);

  // 1. 页头：鲲 Galgame 风格的信息卡片（保留宿主返回按钮、封面与启动栏）
  ctx.ui.slot('game.detail.hero', {
    id: 'kungal-header',
    // 游玩进度与页头的评分 / 时长信息重复，和 hikarinagi-detail 一样隐藏
    hideTabs: ['progress'],
    render: createHeaderCard(ctx, store),
  });

  // 2. 标签页：order < 0 排在宿主标签前面，最小的「介绍」作为默认页
  ctx.ui.slot('game.detail.tab', {
    id: 'intro',
    title: ctx.i18n.t('tabs.intro'),
    icon: 'file-document-outline',
    order: -40,
    render: createIntroTab(ctx, store),
  });
  ctx.ui.slot('game.detail.tab', {
    id: 'characters',
    title: ctx.i18n.t('tabs.characters'),
    icon: 'account',
    order: -30,
    render: createCharactersTab(ctx, store),
  });
  ctx.ui.slot('game.detail.tab', {
    id: 'gallery',
    title: ctx.i18n.t('tabs.gallery'),
    icon: 'image-multiple-outline',
    order: -20,
    render: createGalleryTab(ctx, store),
  });
  ctx.ui.slot('game.detail.tab', {
    id: 'relations',
    title: ctx.i18n.t('tabs.relations'),
    icon: 'file-tree-outline',
    order: -10,
    render: createRelationsTab(ctx, store),
  });
  ctx.ui.slot('game.detail.tab', {
    id: 'walkthrough',
    title: ctx.i18n.t('tabs.guide'),
    icon: 'format-list-numbered',
    order: -5,
    render: createWalkthroughTab(ctx, store),
  });

  // 3. 右侧信息栏：标签、制作方、系列、引擎、发售日、年龄限制、外链
  ctx.ui.slot('game.detail.aside', {
    id: 'kungal-info',
    render: createDetailAside(ctx, store),
  });
}
