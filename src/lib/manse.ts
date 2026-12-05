/**
 * 만세력 표 확장 자료 — 지장간 · 12운성(봉/거) · 대운 · 세운.
 *
 * 배열과 기준은 원광만세력과 같다.
 *  - 지장간: 여기 → 중기 → 본기 순 (마지막 글자가 본기)
 *  - 12운성: 봉법 = 일간 기준, 거법 = 그 주 천간 기준
 *  - 대운: 12절(월건을 바꾸는 절) 절입일과 출생일의 '날짜 수' 차이 ÷ 3 = 대운수,
 *          첫 대운은 소수점 첫째 자리까지 버림(최소 1.0세), 2대운부터 반올림 정수 + 10년 단위,
 *          시작 연도 = 출생 연도 + (대운수 - 1) (한국 나이, 출생연도 = 1세), 각 대운 10년
 *  - 세운: 대운 10년에 1:1로 붙이며 간지는 입춘 기준(서기 Y년 = (Y-4)의 60갑자)
 */
import {
  HOUR_REPRESENTATIVE_TIMES,
  ganjiIndex,
  mod,
  tenGodName,
  type Gender,
} from './ganji';
import { KST_OFFSET_MS, kstParts, type SearchHit } from './saju';
import { getYearTerms } from './solar-terms';

const DAY_MS = 86_400_000;

/** 지지별 지장간 — 여기 → 중기 → 본기 (원광만세력 표기 순서) */
export const HIDDEN_STEMS: readonly (readonly number[])[] = [
  [8, 9], // 子 壬 癸
  [9, 7, 5], // 丑 癸 辛 己
  [4, 2, 0], // 寅 戊 丙 甲
  [0, 1], // 卯 甲 乙
  [1, 9, 4], // 辰 乙 癸 戊
  [4, 6, 2], // 巳 戊 庚 丙
  [2, 5, 3], // 午 丙 己 丁
  [3, 1, 5], // 未 丁 乙 己
  [4, 8, 6], // 申 戊 壬 庚
  [6, 7], // 酉 庚 辛
  [7, 3, 4], // 戌 辛 丁 戊
  [4, 0, 8], // 亥 戊 甲 壬
];

/** 지지 본기(정기) 천간 index — 지장간의 마지막 글자 */
export const BRANCH_MAIN_STEM: readonly number[] = HIDDEN_STEMS.map(
  (stems) => stems[stems.length - 1],
);

/** 12운성 이름 — 장생부터 양(養)까지 */
export const TWELVE_STAGES = [
  '장생',
  '목욕',
  '관대',
  '건록',
  '제왕',
  '쇠',
  '병',
  '사',
  '묘',
  '절',
  '태',
  '양',
] as const;

/** 천간별 장생 지지 (갑해·을오·병인·정유·무인·기유·경사·신자·임신·계묘) */
const STAGE_START_BRANCH = [11, 6, 2, 9, 2, 9, 5, 0, 8, 3] as const;

/** 천간(stem)이 지지(branch)에서 갖는 12운성 — 양간 순행, 음간 역행 */
export function twelveStage(stem: number, branch: number): string {
  const start = STAGE_START_BRANCH[mod(stem, 10)];
  const isYang = mod(stem, 10) % 2 === 0;
  const offset = isYang
    ? mod(branch - start, 12)
    : mod(start - branch, 12);
  return TWELVE_STAGES[offset];
}

export interface HiddenStemCell {
  stem: number;
  god: string;
}

export interface ManseColumn {
  key: 'hour' | 'day' | 'month' | 'year';
  label: string;
  /** 시주를 모르면 null — 이때 어떤 값도 계산하지 않는다 */
  ganji: number | null;
  stem: number | null;
  branch: number | null;
  /** 천간 십성 (일주는 '일간') */
  stemGod: string | null;
  /** 지지 본기 십성 */
  branchGod: string | null;
  /** 12운성 봉법 — 일간 기준 */
  bong: string | null;
  /** 12운성 거법 — 그 주 천간 기준 */
  geo: string | null;
  hidden: HiddenStemCell[];
  isDay: boolean;
}

export interface SeunItem {
  year: number;
  /** 한국 나이 (출생연도 = 1세) */
  age: number;
  ganji: number;
  sip: string;
  wun: string;
  isCurrent: boolean;
}

export interface DaewoonItem {
  index: number;
  ganji: number;
  /** 1대운은 소수점 표기(예: 7.3), 2대운부터 정수 */
  startAgeLabel: string;
  startAge: number;
  endAge: number;
  startYear: number;
  endYear: number;
  sip: string;
  wun: string;
  isCurrent: boolean;
  years: SeunItem[];
}

export interface DaewoonResult {
  forward: boolean;
  direction: string;
  startAgeLabel: string;
  startAge: number;
  startAgeDecimal: number;
  startAgeExact: number;
  diffDays: number;
  items: DaewoonItem[];
  /** 현재 대운 index (없으면 -1) */
  currentIndex: number;
}

export interface ManseResult {
  columns: ManseColumn[];
  daewoon: DaewoonResult;
}

/** 12절 index (소한 0 … 대설 22) — 월건이 바뀌는 절 */
const MONTH_TERM_INDEXES = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22] as const;

/**
 * 출생 순간에서 가장 가까운 절입(순행이면 다음, 역행이면 이전)을 찾는다.
 * 반환값은 UTC epoch ms.
 */
export function adjacentTermInstant(birthMs: number, forward: boolean): number | null {
  const year = kstParts(birthMs).year;
  const candidates: number[] = [];
  const years = forward ? [year, year + 1] : [year - 1, year];
  for (const y of years) {
    const terms = getYearTerms(y);
    for (const termIndex of MONTH_TERM_INDEXES) candidates.push(terms[termIndex]);
  }
  let best: number | null = null;
  for (const instant of candidates) {
    if (forward ? instant > birthMs : instant <= birthMs) {
      if (best === null || (forward ? instant < best : instant > best)) best = instant;
    }
  }
  return best;
}

export interface DaewoonStart {
  diffDays: number;
  startAgeExact: number;
  /** 첫 대운 표기값 — 소수점 첫째 자리 버림, 최소 1.0 */
  startAgeDecimal: number;
  /** 시작 연도 계산용 정수 대운수 — 반올림, 최소 1 */
  startAge: number;
  termInstant: number | null;
}

/** 대운수 — 절입일과 출생일의 달력 날짜 수 차이 ÷ 3 */
export function daewoonStartAge(birthMs: number, forward: boolean): DaewoonStart {
  const term = adjacentTermInstant(birthMs, forward);
  if (term === null) {
    return { diffDays: 0, startAgeExact: 1, startAgeDecimal: 1, startAge: 1, termInstant: null };
  }
  const birth = kstParts(birthMs);
  const termParts = kstParts(term);
  const diffDays =
    Math.abs(
      Date.UTC(termParts.year, termParts.month - 1, termParts.day) -
        Date.UTC(birth.year, birth.month - 1, birth.day),
    ) / DAY_MS;
  const startAgeExact = diffDays / 3;
  const startAgeDecimal = Math.max(1, Math.floor(startAgeExact * 10) / 10);
  const startAge = Math.max(1, Math.round(startAgeExact));
  return { diffDays, startAgeExact, startAgeDecimal, startAge, termInstant: term };
}

/** 서기 연도의 세운 간지 — 입춘 이후 기준 ((Y-4)의 60갑자) */
export function yearGanji(year: number): number {
  return mod(year - 4, 60);
}

/**
 * 역산 결과 한 건의 만세력 자료 — 4주 표(시·일·월·년) + 10대운(100년) + 대운별 세운.
 */
export function buildManse(
  hit: SearchHit,
  gender: Gender,
  nowYear: number = new Date().getFullYear(),
): ManseResult {
  const { pillars } = hit;
  const dayStem = mod(pillars.day, 10);

  const order: { key: ManseColumn['key']; label: string; ganji: number | null }[] = [
    { key: 'hour', label: '시주', ganji: pillars.hour },
    { key: 'day', label: '일주', ganji: pillars.day },
    { key: 'month', label: '월주', ganji: pillars.month },
    { key: 'year', label: '년주', ganji: pillars.year },
  ];

  const columns: ManseColumn[] = order.map(({ key, label, ganji }) => {
    if (ganji === null) {
      return {
        key,
        label,
        ganji: null,
        stem: null,
        branch: null,
        stemGod: null,
        branchGod: null,
        bong: null,
        geo: null,
        hidden: [],
        isDay: key === 'day',
      };
    }
    const stem = mod(ganji, 10);
    const branch = mod(ganji, 12);
    return {
      key,
      label,
      ganji,
      stem,
      branch,
      stemGod: key === 'day' ? '일간' : tenGodName(dayStem, stem),
      branchGod: tenGodName(dayStem, BRANCH_MAIN_STEM[branch]),
      bong: twelveStage(dayStem, branch),
      geo: twelveStage(stem, branch),
      hidden: HIDDEN_STEMS[branch].map((hiddenStem) => ({
        stem: hiddenStem,
        god: tenGodName(dayStem, hiddenStem),
      })),
      isDay: key === 'day',
    };
  });

  // 대운 기산 — 시주를 모르면 그날 정오를 출생 시각으로 본다
  const birthHour = hit.hourBranch === null ? '12:00' : HOUR_REPRESENTATIVE_TIMES[hit.hourBranch];
  const [hour, minute] = birthHour.split(':').map(Number);
  const birthMs =
    Date.UTC(hit.solar.year, hit.solar.month - 1, hit.solar.day, hour, minute) - KST_OFFSET_MS;

  const yearStem = mod(pillars.year, 10);
  const isYangYear = yearStem % 2 === 0;
  const forward = (isYangYear && gender === '남') || (!isYangYear && gender === '여');
  const start = daewoonStartAge(birthMs, forward);

  const monthStem = mod(pillars.month, 10);
  const monthBranch = mod(pillars.month, 12);
  const birthYear = hit.solar.year;

  const items: DaewoonItem[] = [];
  for (let i = 0; i < 10; i += 1) {
    const step = i + 1;
    const stem = mod(monthStem + (forward ? step : -step), 10);
    const branch = mod(monthBranch + (forward ? step : -step), 12);
    const ganji = ganjiIndex(stem, branch);
    const startAge = start.startAge + i * 10;
    const startYear = birthYear + startAge - 1;
    const endYear = startYear + 9;

    const years: SeunItem[] = [];
    for (let j = 0; j < 10; j += 1) {
      const year = startYear + j;
      const gi = yearGanji(year);
      years.push({
        year,
        age: year - birthYear + 1,
        ganji: gi,
        sip: tenGodName(dayStem, mod(gi, 10)),
        wun: twelveStage(dayStem, mod(gi, 12)),
        isCurrent: year === nowYear,
      });
    }

    items.push({
      index: i + 1,
      ganji,
      startAgeLabel: i === 0 ? start.startAgeDecimal.toFixed(1) : String(startAge),
      startAge,
      endAge: startAge + 9,
      startYear,
      endYear,
      sip: tenGodName(dayStem, stem),
      wun: twelveStage(dayStem, branch),
      isCurrent: nowYear >= startYear && nowYear <= endYear,
      years,
    });
  }

  return {
    columns,
    daewoon: {
      forward,
      direction: forward ? '순행' : '역행',
      startAgeLabel: start.startAgeDecimal.toFixed(1),
      startAge: start.startAge,
      startAgeDecimal: start.startAgeDecimal,
      startAgeExact: start.startAgeExact,
      diffDays: start.diffDays,
      items,
      currentIndex: items.findIndex((item) => item.isCurrent),
    },
  };
}

/** 화면 표기용 — '봉 건록' / '거 관대' 한 줄 문자열 (검증 스크립트에서도 쓴다) */
export function wunLine(prefix: '봉' | '거', stage: string | null): string {
  return stage === null ? '—' : `${prefix} ${stage}`;
}
