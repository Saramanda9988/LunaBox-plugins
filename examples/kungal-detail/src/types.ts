import type { Game } from 'lunabox';

// NextMoe 开放 API v2（https://developer.nextmoe.dev/docs/v2）里本插件用到的字段。
// 约定：id 都是十进制字符串；客户端必须忽略未知字段、容忍开放词表里没见过的取值，所以这里的枚举都留了 string 兜底。

export type NmSexual = 'safe' | 'suggestive' | 'explicit' | (string & {});

export interface NmImage {
  url: string;
  width?: number | null;
  height?: number | null;
  sexual?: NmSexual | null;
  violence?: string | null;
  source?: string;
  caption?: string;
}

export type NmLocalized = Record<string, { value: string; is_machine?: boolean }>;

export interface NmTitle {
  lang: string;
  title: string;
  latin?: string | null;
  /** official / alias / … */
  title_kind?: string;
  is_machine?: boolean;
}

export interface NmIntro {
  lang: string;
  value: string;
  is_machine?: boolean;
  source?: string;
}

export interface NmClaim {
  site: string;
  site_work_id: string;
  state?: string;
}

/** 列表、关联里出现的作品（view=basic） */
export interface NmWorkBasic {
  id: string;
  medium?: string;
  display_name: string;
  latin?: string | null;
  localized?: NmLocalized;
  olang?: string;
  /** all_ages / r18 / … */
  content_rating?: string;
  release_date?: string | null;
  /** day / month / year */
  release_date_precision?: string | null;
  release_status?: string;
  cover?: NmImage | null;
  banner?: NmImage | null;
  claim?: NmClaim | null;
}

export interface NmCompany {
  id: string;
  display_name: string;
  localized?: NmLocalized;
  company_kind?: string;
  /** developer / publisher / circle / … */
  attribution_role?: string;
  work_count?: number;
  logo?: NmImage | null;
}

export interface NmRating {
  source: string;
  score: number | null;
  vote_count?: number | null;
  rank?: number | null;
}

export interface NmPlaytime {
  source: string;
  minutes: number | null;
  vote_count?: number | null;
}

export interface NmPopularity {
  source: string;
  metric: string;
  value: number;
}

export interface NmTag {
  id: string | null;
  display_name: string;
  source?: string;
  /** core / longtail / hidden / null */
  tier?: string | null;
  tag_kind?: string | null;
  spoiler?: string;
  is_sexual?: boolean;
  work_count?: number | null;
}

export interface NmCreditName {
  id: string;
  display_name: string;
  latin?: string | null;
  localized?: NmLocalized;
}

export interface NmCreditGroup {
  role_key: string;
  role_name: string;
  credits: NmCreditName[];
}

export interface NmCharacter {
  id: string;
  display_name: string;
  latin?: string | null;
  localized?: NmLocalized;
  /** main / secondary / appears / … */
  roster_role?: string;
  spoiler?: string;
  voices?: NmCreditName[];
  image?: NmImage | null;
  figure?: NmImage | null;
}

export interface NmRelation {
  relation_type: string;
  /** 服务端给出的中文短语，如「有续作」「被改编为」 */
  phrase?: string;
  work: NmWorkBasic;
}

export interface NmSeries {
  id: string;
  display_name: string;
  member_count?: number;
}

export interface NmEngine {
  id: string;
  display_name: string;
}

export interface NmLink {
  source: string;
  url: string;
}

export interface NmRelease {
  id: string;
  date?: string | null;
  platforms?: string[];
  languages?: string[];
  official?: boolean;
  min_age?: number | null;
}

export interface NmRef {
  source: string;
  external_id: string;
}

/** GET /v2/catalog/works/{id}?view=full&include=… 的响应 */
export interface NmWork extends NmWorkBasic {
  titles?: NmTitle[];
  refs?: NmRef[];
  relations?: NmRelation[];
  credits?: NmCreditGroup[];
  releases?: NmRelease[];
  popularity?: NmPopularity[];
  ratings?: NmRating[];
  tags?: NmTag[];
  playtimes?: NmPlaytime[];
  series?: NmSeries[];
  intros?: NmIntro[];
  covers?: NmImage[];
  screenshots?: NmImage[];
  characters?: NmCharacter[];
  companies?: NmCompany[];
  engines?: NmEngine[];
  links?: NmLink[];
}

export interface NmList<T> {
  items: T[];
  missing?: string[];
  next_cursor?: string;
}

// ---------- 攻略（GET /v2/catalog/walkthroughs & /v2/catalog/walkthroughs/{id}） ----------

export interface NmWalkthroughCharacter {
  key: string;
  name: string;
  character_id?: string | null;
  display_name?: string | null;
  localized?: NmLocalized;
}

export interface NmWalkthroughRelease {
  id?: string;
  display_name?: string;
  date?: string | null;
  platforms?: string[];
  languages?: string[];
}

export interface NmWalkthroughSection {
  key: string;
  title: string;
  localized?: NmLocalized;
  character_keys?: string[];
}

export interface NmWalkthroughLegend {
  text: string;
  localized?: NmLocalized;
}

export interface NmWalkthroughEntry {
  key: string;
  label: string;
  localized?: NmLocalized;
  unlocked_by_ending_key?: string | null;
}

export interface NmWalkthroughSave {
  key: string;
  label: string;
  localized?: NmLocalized;
}

export interface NmWalkthroughEnding {
  key: string;
  name: string;
  localized?: NmLocalized;
  /** heroine / true / normal / bad / … */
  ending_type?: string;
  /** heroine / common / … */
  route_type?: string;
  /** happy / true / normal / bad / … */
  outcome?: string;
  after?: boolean;
  other?: boolean;
  other_label?: string | null;
  character_keys?: string[];
}

export interface NmWalkthroughNodeRef {
  /** entry / save / ending / collect / open / … */
  node_type: string;
  key?: string | null;
}

export interface NmWalkthroughAlternative {
  text: string;
  localized?: NmLocalized;
}

export interface NmWalkthroughStep {
  /** heading / choice / action / save / note / … */
  step_type: string;
  text?: string | null;
  localized?: NmLocalized;
  alternatives?: NmWalkthroughAlternative[];
  remark?: string | null;
  remark_localized?: NmLocalized;
  achievement?: boolean;
  save_key?: string | null;
}

export interface NmWalkthroughSegment {
  key: string;
  section_key?: string | null;
  from_node: NmWalkthroughNodeRef;
  to_node: NmWalkthroughNodeRef;
  condition?: string | null;
  condition_localized?: NmLocalized;
  requires_ending_keys?: string[];
  steps?: NmWalkthroughStep[];
}

export interface NmWalkthroughChart {
  sections?: NmWalkthroughSection[];
  legend?: NmWalkthroughLegend[];
  entries?: NmWalkthroughEntry[];
  saves?: NmWalkthroughSave[];
  endings?: NmWalkthroughEnding[];
  segments?: NmWalkthroughSegment[];
}

export interface NmWalkthroughSummary {
  id: string;
  work_id: string;
  work_content_limit?: string;
  work_route_hints?: boolean;
  source?: string;
  source_url?: string | null;
  source_author?: string | null;
  source_updated_on?: string | null;
  lang?: string;
  release?: NmWalkthroughRelease | null;
  characters?: NmWalkthroughCharacter[];
  ending_count?: number;
  save_count?: number;
  segment_count?: number;
  updated_at?: string;
}

export interface NmWalkthrough extends NmWalkthroughSummary {
  chart?: NmWalkthroughChart;
}

export interface PluginConfig {
  cacheTtlHours?: number;
  autoSearch?: boolean;
  blurSuggestive?: boolean;
  spoiler?: 'none' | 'minor' | 'major';
  apiKey?: string;
}

export type DetailLoadStatus = 'idle' | 'loading' | 'ready' | 'unmatched' | 'error';

export interface DetailEntryState {
  status: DetailLoadStatus;
  workId: string;
  sourceSig: string;
  detail: NmWork | null;
  fetchedAt: number;
  refreshing: boolean;
  error: string;
}

export interface WalkthroughListState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  items: NmWalkthroughSummary[];
  fetchedAt: number;
  refreshing: boolean;
  error: string;
}

export interface WalkthroughDetailState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  detail: NmWalkthrough | null;
  fetchedAt: number;
  refreshing: boolean;
  error: string;
}

export interface SlotRenderProps {
  gameId: string;
  game: Game;
  blurNsfw?: boolean;
  contentMaxWidth?: number;
  /** 宿主隐藏顶栏时的顶部安全区 */
  safeTop?: number;
}
