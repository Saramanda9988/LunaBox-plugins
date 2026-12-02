import { Column, Divider, NativeSlot, Row, Box, Text, useEffect, useState } from 'lunabox';
import type { Context } from 'lunabox';
import { INTRO_LANG_LABEL, SOURCE_LABEL, langOrder, nameOf } from '../format';
import type { DetailStore } from '../store';
import type { NmCreditName, NmIntro, SlotRenderProps } from '../types';
import { SectionTitle, Segmented, StatusView, TextLink } from './common';

/** 简介超过这么多字时折叠 */
const INTRO_PREVIEW = 320;
/** 制作人员默认显示的分组数 */
const CREDIT_PREVIEW = 6;

/** VNDB 简介带 BBCode 链接与转义换行，这里还原成纯文本 */
function cleanIntro(raw: string): string {
  return raw
    .replace(/\[url=[^\]]*\]([\s\S]*?)\[\/url\]/gi, '$1')
    .replace(/\[\/?(?:b|i|u|s|spoiler|quote|raw|code)\]/gi, '')
    .replace(/\\\n/g, '\n')
    .replace(/^\s+|\s+$/g, '');
}

/** 按应用语言排序后的简介，同一语言只留一条（人工优先） */
function orderedIntros(intros: NmIntro[] | undefined, order: string[]): NmIntro[] {
  const byLang = new Map<string, NmIntro>();
  for (const it of intros || []) {
    if (!it?.value?.trim()) continue;
    const prev = byLang.get(it.lang);
    if (!prev || (prev.is_machine && !it.is_machine)) byLang.set(it.lang, it);
  }
  const rank = (l: string) => {
    const i = order.indexOf(l);
    return i < 0 ? order.length : i;
  };
  return [...byLang.values()].sort((a, b) => rank(a.lang) - rank(b.lang));
}

/** 声优按「每个角色一条」署名，同一个人会重复出现，按署名 id 去重 */
function uniqueNames(credits: NmCreditName[], order: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of credits) {
    const key = c.id || c.display_name;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(nameOf(c, order));
  }
  return out;
}

export function createIntroTab(ctx: Context, store: DetailStore) {
  return function IntroTab({ game }: SlotRenderProps) {
    const state = store.useGameDetail(game);
    const work = state.detail;
    const gameId = game?.id ? String(game.id) : '';
    const order = langOrder(ctx.i18n.getLanguage());

    const [lang, setLang] = useState('');
    const [introOpen, setIntroOpen] = useState(false);
    const [creditsOpen, setCreditsOpen] = useState(false);
    useEffect(() => {
      setLang('');
      setIntroOpen(false);
      setCreditsOpen(false);
    }, [gameId]);

    if (!work) {
      return (
        <Column k={`intro-${gameId}`} gap={24} width="full">
          <StatusView k="intro" state={state} store={store} game={game} what="简介" />
          <Divider subtle={true} />
          <NativeSlot k="intro-native-summary" name="summary" />
        </Column>
      );
    }

    const intros = orderedIntros(work.intros, order);
    const active = intros.find((i) => i.lang === lang) || intros[0];
    const text = active ? cleanIntro(active.value) : '';
    const chars = Array.from(text);
    const collapsible = chars.length > INTRO_PREVIEW;
    const shown = collapsible && !introOpen ? `${chars.slice(0, INTRO_PREVIEW).join('').trimEnd()}…` : text;
    const introSource = active
      ? [
          active.source ? `来源：${SOURCE_LABEL[active.source] || (active.source === 'curated' ? '鲲 Galgame 编辑' : active.source)}` : '',
          active.is_machine ? '机器翻译' : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : '';

    const credits = (work.credits || []).filter((g) => g.credits?.length);
    const shownCredits = creditsOpen ? credits : credits.slice(0, CREDIT_PREVIEW);

    return (
      <Column k={`intro-${gameId}`} gap={28} width="full">
        {/* 游戏介绍：多语言切换 + 折叠 */}
        <Column k="intro-sec" gap="md" width="full">
          <SectionTitle
            k="intro-title"
            title="游戏介绍"
            extra={
              intros.length > 1 ? (
                <Segmented
                  k="intro-lang"
                  value={active?.lang || ''}
                  items={intros.map((i) => ({ key: i.lang, label: INTRO_LANG_LABEL[i.lang] || i.lang }))}
                  onChange={(v) => {
                    setLang(v);
                    setIntroOpen(false);
                  }}
                />
              ) : null
            }
          />
          {text ? (
            <Column gap="sm" width="full">
              {introSource ? <Text text={introSource} size="xs" tone="faint" /> : null}
              <Text text={shown} size="sm" tone="default" selectable={true} />
              {collapsible ? (
                <TextLink k="intro-toggle" text={introOpen ? '收起' : '展开全文'} onPress={() => setIntroOpen(!introOpen)} />
              ) : null}
            </Column>
          ) : (
            <NativeSlot k="intro-native-summary" name="summary" />
          )}
        </Column>

        {/* 制作人员：一组一行，左侧职务、右侧署名（单个 Text 换行，避免上百个节点） */}
        {credits.length > 0 ? (
          <Column k="credits-sec" gap="md" width="full">
            <SectionTitle k="credits-title" title="制作人员" />
            <Column gap={10} width="full">
              {shownCredits.map((g) => (
                <Row key={`credit-${g.role_key}`} gap="md" align="start" width="full">
                  <Box width={72} shrink={0}>
                    <Text text={g.role_name || g.role_key} size="sm" tone="muted" />
                  </Box>
                  <Column grow={1} basis={0} minWidth={0}>
                    <Text
                      text={uniqueNames(g.credits, order).join('　')}
                      size="sm"
                      tone="default"
                      selectable={true}
                    />
                  </Column>
                </Row>
              ))}
            </Column>
            {credits.length > CREDIT_PREVIEW ? (
              <TextLink
                k="credits-toggle"
                text={creditsOpen ? '收起' : `展开全部 ${credits.length} 组职务`}
                onPress={() => setCreditsOpen(!creditsOpen)}
              />
            ) : null}
          </Column>
        ) : null}

        <Divider subtle={true} />

        {/* 本地标签：保留宿主原生的可编辑标签 */}
        <Column k="local-tags-sec" gap="md" width="full">
          <SectionTitle k="local-tags-title" title="我的标签" />
          <NativeSlot k="intro-native-tags" name="tags" />
        </Column>
      </Column>
    );
  };
}
