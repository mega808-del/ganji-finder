/**
 * 사주팔자 역산 엔진.
 *
 * 기준
 *  - 시각: 한국 표준시(KST, UTC+9) 에 동경 127.5도 기준 -30분 보정
 *  - 세수(年柱): 입춘 절입 시각에 바뀐다
 *  - 월건(月柱): 12절(입춘·경칩·청명·입하·망종·소서·입추·백로·한로·입동·대설·소한)에 바뀐다
 *  - 일주(日柱): 자정(00:00)에 바뀐다 (야자시설)
 *  - 시주(時柱): 2시간 단위 12시지(-30분 보정), 자시는 23:30~01:29
 */
import {
  HOUR_CLOCK_RANGES,
  HOUR_REPRESENTATIVE_TIMES,
  firstMonthStem,
  ganjiIndex,
  hourBranchOf,
  hourPillarIndex,
  mod,
} from './ganji';
import { getYearTerms } from './solar-terms';
import { solarToLunar, type LunarDate } from './lunar';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
export const KST_OFFSET_MS = 9 * HOUR_MS;

export interface KstParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
}

/** epoch ms → KST 달력 정보 */
export function kstParts(timestamp: number): KstParts {
  const date = new Date(timestamp + KST_OFFSET_MS);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    weekday: date.getUTCDay(),
  };
}

/** 그레고리력 날짜 → 율리우스일 번호(정수) */
export function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

/** 1949-10-01 은 갑자일(甲子日) — 일주 순환의 기준점 */
const DAY_PILLAR_ANCHOR_JDN = gregorianToJdn(1949, 10, 1);

/** 월건이 바뀌는 12절의 절기 index (寅월부터 순서대로) */
const MONTH_SLOT_TERMS = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 0] as const;
/** 위 12절에 대응하는 월지: 인·묘·진·사·오·미·신·유·술·해·자·축 */
const MONTH_SLOT_BRANCHES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1] as const;

const monthStartCache = new Map<number, number[]>();

/**
 * 사주년(입춘~다음 입춘)의 월건 시작 시각 13개.
 * 0~11 은 각 월건의 시작, 12 는 다음 해 입춘(종료 경계).
 */
function monthStarts(sajuYear: number): number[] {
  const cached = monthStartCache.get(sajuYear);
  if (cached) return cached;

  const current = getYearTerms(sajuYear);
  const next = getYearTerms(sajuYear + 1);
  const starts = MONTH_SLOT_TERMS.map((termIndex, slot) =>
    slot === 11 ? next[0] : current[termIndex],
  );
  starts.push(next[2]); // 다음 해 입춘
  monthStartCache.set(sajuYear, starts);
  return starts;
}

/** 주어진 순간의 사주년(입춘 기준 연도) */
function sajuYearOf(timestamp: number, calendarYear: number): number {
  const lichun = getYearTerms(calendarYear)[2];
  return timestamp >= lichun ? calendarYear : calendarYear - 1;
}

export interface FourPillars {
  year: number;
  month: number;
  day: number;
  hour: number;
  /** 60갑자 index 0~59 */
  yearGanji: number;
  monthGanji: number;
  dayGanji: number;
  hourGanji: number;
  /** 0 = 인월 … 11 = 축월 */
  monthSlot: number;
  hourBranch: number;
}

/** 특정 순간(KST)의 사주팔자 */
export function pillarsAt(timestamp: number): FourPillars {
  const parts = kstParts(timestamp);

  const sajuYear = sajuYearOf(timestamp, parts.year);
  const yearGanji = mod(sajuYear - 4, 60);

  const starts = monthStarts(sajuYear);
  let monthSlot = 0;
  for (let slot = 11; slot >= 0; slot -= 1) {
    if (timestamp >= starts[slot]) {
      monthSlot = slot;
      break;
    }
  }

  const monthBranch = MONTH_SLOT_BRANCHES[monthSlot];
  const monthStem = mod(firstMonthStem(yearGanji % 10) + monthSlot, 10);
  const monthGanji = ganjiIndex(monthStem, monthBranch);

  const jdn = gregorianToJdn(parts.year, parts.month, parts.day);
  const dayGanji = mod(jdn - DAY_PILLAR_ANCHOR_JDN, 60);

  const hourBranch = hourBranchOf(parts.hour, parts.minute);
  const hourGanji = hourPillarIndex(dayGanji % 10, hourBranch);

  return {
    year: yearGanji,
    month: monthGanji,
    day: dayGanji,
    hour: hourGanji,
    yearGanji,
    monthGanji,
    dayGanji,
    hourGanji,
    monthSlot,
    hourBranch,
  };
}

export interface SearchQuery {
  yearPillar: number;
  monthPillar: number;
  dayPillar: number;
  /** null 이면 시주 '모름' */
  hourPillar: number | null;
  startYear: number;
  endYear: number;
}

export interface SearchHit {
  solar: { year: number; month: number; day: number; weekday: number };
  lunar: LunarDate | null;
  /** null 이면 시간 무관 */
  hourBranch: number | null;
  hourGanji: number | null;
  /** 사주를 판정한 시각 'HH:MM'(보정 전 시계) — 시지를 모르면 null */
  timeLabel: string | null;
  pillars: { year: number; month: number; day: number; hour: number | null };
}

/**
 * 년·월·일(·시) 간지가 모두 일치하는 양력 날짜를 [startYear, endYear] 에서 찾는다.
 *
 * 하루를 한 시각으로만 판정하면, 절입·입춘 당일에는 같은 날짜라도 시각에 따라
 * 월건·세수가 달라지므로 절입 직전(또는 직후) 출생의 날짜를 찾지 못한다.
 * 그래서 시지의 대표 시각에서 먼저 확인하고, 그 시지 안에서 월건이 바뀌는 날
 * (시지가 절입을 걸치는 날)에는 시지의 양 끝 시각도 함께 확인한다.
 * 시주를 모르면 하루의 이른 시각과 늦은 시각을 본다.
 */
export function reverseSearch(query: SearchQuery): SearchHit[] {
  const { yearPillar, monthPillar, dayPillar, hourPillar } = query;
  const hits: SearchHit[] = [];

  // KST 기준 시작일 00:00 ~ 종료일 00:00
  const startMs = Date.UTC(query.startYear, 0, 1) - KST_OFFSET_MS;
  const endMs = Date.UTC(query.endYear, 11, 31) - KST_OFFSET_MS;

  // 먼저 볼 시각: 시주를 알면 그 시지의 대표 시각, 모르면 정오
  const midMinutes = hourPillar === null ? 12 * 60 : hourSampleMinutes(hourPillar % 12);
  // 대표 시각이 맞지 않을 때 더 볼 시각: 시지의 양 끝 / 시간 모름이면 이른 시각과 늦은 시각
  const edgeMinutes =
    hourPillar === null ? [30, 23 * 60 + 30] : hourWindowEdges(hourPillar % 12);
  const hourBranch = hourPillar === null ? null : hourPillar % 12;

  for (let dayStart = startMs; dayStart <= endMs; dayStart += DAY_MS) {
    const mid = pillarsAt(dayStart + midMinutes * 60_000);
    // 일주는 자정에만 바뀌므로, 날짜가 아니면 더 볼 필요가 없다
    if (mid.dayGanji !== dayPillar) continue;

    for (const minutes of [midMinutes, ...edgeMinutes]) {
      const pillars = minutes === midMinutes ? mid : pillarsAt(dayStart + minutes * 60_000);

      if (pillars.yearGanji !== yearPillar) continue;
      if (pillars.monthGanji !== monthPillar) continue;
      if (pillars.dayGanji !== dayPillar) continue;
      if (hourPillar !== null && pillars.hourGanji !== hourPillar) continue;

      const parts = kstParts(dayStart);
      const dayStem = pillars.dayGanji % 10;

      hits.push({
        solar: {
          year: parts.year,
          month: parts.month,
          day: parts.day,
          weekday: parts.weekday,
        },
        lunar: solarToLunar(parts.year, parts.month, parts.day),
        hourBranch,
        hourGanji: hourBranch === null ? null : hourPillarIndex(dayStem, hourBranch),
        timeLabel: hourBranch === null ? null : minutesToLabel(minutes),
        pillars: {
          year: pillars.yearGanji,
          month: pillars.monthGanji,
          day: pillars.dayGanji,
          hour: hourBranch === null ? null : hourPillarIndex(dayStem, hourBranch),
        },
      });
      break; // 한 날짜는 한 번만
    }
  }

  return hits;
}

/** 시지 대표 시각(보정 전 시계)의 하루 중 경과 분 — 예: 진시 08:30 → 510 */
function hourSampleMinutes(branch: number): number {
  return timeToMinutes(HOUR_REPRESENTATIVE_TIMES[mod(branch, 12)]);
}

/**
 * 시지의 양 끝 시각(보정 전 시계, 하루 중 경과 분) — 절입이 시지 안에 걸친 날에만 쓰인다.
 * 자시(23:30~01:29)는 자정을 걸치므로 같은 날짜 안의 두 끝인 00:30 과 23:50 을 본다.
 */
function hourWindowEdges(branch: number): number[] {
  const index = mod(branch, 12);
  if (index === 0) return [30, 23 * 60 + 50];
  const [start, end] = HOUR_CLOCK_RANGES[index].split('~').map(timeToMinutes);
  return [start + 2, end - 2];
}

function timeToMinutes(time: string): number {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

function minutesToLabel(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/**
 * 선택한 년주로 성립 가능한 12개 월주 (오호둔) — 인월·묘월 … 축월 순서.
 * 참고 만세력의 월주 선택 목록과 같은 규칙이다.
 */
export function monthPillarOptions(yearPillar: number): number[] {
  return MONTH_SLOT_BRANCHES.map((branch, slot) =>
    ganjiIndex(mod(firstMonthStem(yearPillar % 10) + slot, 10), branch),
  );
}

/**
 * 선택한 일주로 성립 가능한 12개 시주 (오서둔) — 자시·축시 … 해시 순서.
 */
export function hourPillarOptions(dayPillar: number): number[] {
  return Array.from({ length: 12 }, (_, branch) => hourPillarIndex(dayPillar % 10, branch));
}

/**
 * 선택한 년주·월주가 오호둔(五虎遁) 규칙상 함께 성립할 수 있는지.
 * 성립하지 않으면 검색 범위 전체에서 결과가 0건이 된다.
 */
export function isMonthPillarPossible(yearPillar: number, monthPillar: number): boolean {
  const slot = MONTH_SLOT_BRANCHES.indexOf((monthPillar % 12) as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11);
  if (slot < 0) return false;
  const expectedStem = mod(firstMonthStem(yearPillar % 10) + slot, 10);
  return expectedStem === monthPillar % 10;
}

