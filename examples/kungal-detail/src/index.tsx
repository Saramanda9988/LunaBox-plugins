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
    title: '鲲 Galgame 详情页',
    description: '用鲲 Galgame（NextMoe 开放 API）的数据重做游戏详情页，接口数据缓存在插件自己的 SQLite 里。',
    icon: 'information-outline',
    fields: [
      {
        key: 'cacheTtlHours',
        type: 'number',
        label: '缓存有效期（小时）',
        description: '超过这个时长后打开详情页，会先显示缓存，再在后台静默更新。',
        default: 24,
        min: 1,
        max: 720,
        step: 1,
      },
      {
        key: 'autoSearch',
        type: 'boolean',
        label: '没有外部 id 时按名称匹配',
        description:
          '先用游戏已有的 VNDB / Bangumi / Steam / DLsite / 批评空间 id 精确反查；都没有时再按名称搜索，且要求标题完全一致。',
        default: true,
      },
      {
        key: 'spoiler',
        type: 'enum',
        label: '剧透',
        description: '标签与角色的剧透上限。',
        default: 'none',
        options: [
          { value: 'none', label: '不显示剧透' },
          { value: 'minor', label: '显示轻微剧透' },
          { value: 'major', label: '显示全部剧透' },
        ],
      },
      {
        key: 'blurSuggestive',
        type: 'boolean',
        label: '轻度擦边图也模糊',
        description: '开启 NSFW 模糊时，露骨图片总会模糊；开启这项后，标为「擦边」的截图、角色图和封面也一并模糊。',
        default: false,
      },
      {
        key: 'apiKey',
        type: 'secret',
        label: 'NextMoe 应用密钥（可选）',
        description:
          '留空时：已在 LunaBox 登录鲲 Galgame 则按账号计额度，否则匿名调用（每个 IP 每分钟 30 次、每天 1000 次）。密钥以 nmk_ 开头，可在 developer.nextmoe.dev 自助创建。',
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
    title: '介绍',
    icon: 'file-document-outline',
    order: -40,
    render: createIntroTab(ctx, store),
  });
  ctx.ui.slot('game.detail.tab', {
    id: 'characters',
    title: '角色',
    icon: 'account',
    order: -30,
    render: createCharactersTab(ctx, store),
  });
  ctx.ui.slot('game.detail.tab', {
    id: 'gallery',
    title: '画廊',
    icon: 'image-multiple-outline',
    order: -20,
    render: createGalleryTab(store),
  });
  ctx.ui.slot('game.detail.tab', {
    id: 'relations',
    title: '关联',
    icon: 'file-tree-outline',
    order: -10,
    render: createRelationsTab(ctx, store),
  });
  ctx.ui.slot('game.detail.tab', {
    id: 'walkthrough',
    title: '攻略',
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
