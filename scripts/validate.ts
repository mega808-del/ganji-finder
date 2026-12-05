/**
 * 계산 엔진 검증 스크립트 (개발용).
 *
 * manseryeok(한국 만세력 라이브러리)을 정답지로 삼아 24절기 시각과 사주팔자를 대조하고,
 * 음력 변환(평달/윤달)과 역산 결과를 다시 검산한다.
 *
 * 실행: npm run validate
 */
import { calculateFourPillars, getSolarTermsOfYear } from 'manseryeok';
import {
  BRANCHES,
  HOUR_TRADITIONAL_RANGES,
  KST_CORRECTION_MINUTES,
  STEMS,
  ganjiIndex,
  hourBranchOf,
  isRealGanji,
  mod,
  tenGodName,
} from '../src/lib/ganji';
import { solarToLunar } from '../src/lib/lunar';
import {
  BRANCH_MAIN_STEM,
  HIDDEN_STEMS,
  buildManse,
  twelveStage,
  yearGanji,
} from '../src/lib/manse';
import { kstParts, pillarsAt, reverseSearch, hourPillarOptions, isMonthPillarPossible, monthPillarOptions } from '../src/lib/saju';
import { getYearTerms } from '../src/lib/solar-terms';

const KST = 9 * 3_600_000;

/* 1. 24절기 시각 대조 (1900~2030) */
let maxDiffMs = 0;
let worst = '';
let total = 0;
let count = 0;

for (let year = 1900; year <= 2030; year += 1) {
  const mine = getYearTerms(year);
  const reference = getSolarTermsOfYear(year);
  for (let index = 0; index < 24; index += 1) {
    const diff = Math.abs(mine[index] - new Date(reference[index].date).getTime());
    total += diff;
    count += 1;
    if (diff > maxDiffMs) {
      maxDiffMs = diff;
      worst = `${year} ${reference[index].name}`;
    }
  }
}
console.log(
  `[절기] 평균 오차 ${(total / count / 1000).toFixed(1)}초, 최대 ${(maxDiffMs / 1000).toFixed(1)}초 (${worst})`,
);
console.log(`[절기] 2024 입춘(KST): ${new Date(getYearTerms(2024)[2] + KST).toISOString().replace('Z', '')}`);

/* 2. 사주팔자 대조 (1900~2030 샘플) */
const mismatches: string[] = [];
let checked = 0;

function check(year: number, month: number, day: number, hour: number, minute: number) {
  const ms = Date.UTC(year, month - 1, day, hour, minute) - KST;
  const mine = pillarsAt(ms);
  const reference = calculateFourPillars({ year, month, day, hour, minute, dayBoundary: 'midnight' });

  // 시지는 동경 127.5도 기준(-30분 보정)으로 판정하므로,
  // 같은 날짜에서 보정된 시각으로 참조 시주를 구한다(일주는 자정 경계 그대로).
  const corrected = mod(hour * 60 + minute + KST_CORRECTION_MINUTES, 1440);
  const refHour = calculateFourPillars({
    year,
    month,
    day,
    hour: Math.floor(corrected / 60),
    minute: corrected % 60,
    dayBoundary: 'midnight',
  }).hour;

  const mineText = [mine.yearGanji, mine.monthGanji, mine.dayGanji, mine.hourGanji]
    .map((ganji) => `${STEMS[ganji % 10]}${BRANCHES[ganji % 12]}`)
    .join(' ');

  const refText = [reference.year, reference.month, reference.day, refHour]
    .map((pillar) => `${pillar.heavenlyStem}${pillar.earthlyBranch}`)
    .join(' ');

  checked += 1;
  if (mineText !== refText) {
    mismatches.push(`${year}-${month}-${day} ${hour}:${minute} mine=${mineText} ref=${refText}`);
  }
}

// 1900-01-01 ~ 2030-12-31, 17일 간격 + 시간대 순환
let cursor = Date.UTC(1900, 0, 1);
const end = Date.UTC(2030, 11, 31);
let index = 0;
while (cursor <= end) {
  const date = new Date(cursor);
  const hour = [0, 3, 7, 11, 14, 18, 22][index % 7];
  check(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), hour, (index * 13) % 60);
  cursor += 17 * 86_400_000;
  index += 1;
}

// 절입·세수 경계 집중 검증: 매년 주요 절입 전후 ±2일 (정오)
for (let year = 1900; year <= 2030; year += 1) {
  const terms = getYearTerms(year);
  for (const termIndex of [0, 2, 4, 8, 18, 20, 22]) {
    for (const offset of [-2, -1, 0, 1, 2]) {
      const parts = kstParts(terms[termIndex] + offset * 86_400_000);
      check(parts.year, parts.month, parts.day, 12, 0);
    }
  }
}
console.log(`[사주] ${checked}건 대조, 불일치 ${mismatches.length}건`);
for (const line of mismatches.slice(0, 10)) console.log(' ', line);

/* 2-1. 시지 경계 (-30분 보정) 대표 지점 확인 */
const hourBoundaries: [number, number, number][] = [
  [23, 29, 11],
  [23, 30, 0],
  [1, 29, 0],
  [1, 30, 1],
  [3, 29, 1],
  [7, 30, 4],
  [9, 29, 4],
  [9, 30, 5],
  [21, 29, 10],
  [21, 30, 11],
];
const boundaryErrors = hourBoundaries
  .filter(([hour, minute, expected]) => hourBranchOf(hour, minute) !== expected)
  .map(([hour, minute, expected]) =>
    `${hour}:${minute} 기대=${BRANCHES[expected]} 실제=${BRANCHES[hourBranchOf(hour, minute)]}`,
  );
console.log(`[시지] 경계 ${hourBoundaries.length}건 확인, 불일치 ${boundaryErrors.length}건`);
for (const line of boundaryErrors) console.log(' ', line);

/* 2-2. 십신 표기 — 만세력 예시(기유·무진·정축·갑진)와 대조 */
const godSample = [
  ganjiIndex(5, 9), // 기유
  ganjiIndex(4, 4), // 무진
  ganjiIndex(3, 1), // 정축
  ganjiIndex(0, 4), // 갑진
];
const godExpected = ['식신', '상관', '일간', '정인'];
const godActual = godSample.map((ganji, index) =>
  index === 2 ? '일간' : tenGodName(godSample[2] % 10, ganji % 10),
);
const godErrors = godExpected
  .map((expected, index) =>
    expected === godActual[index]
      ? null
      : `${index}번째 기대=${expected} 실제=${godActual[index]}`,
  )
  .filter((line): line is string => line !== null);
console.log(`[십신] ${godExpected.length}자리 확인, 불일치 ${godErrors.length}건`);
for (const line of godErrors) console.log(' ', line);

/* 2-3. 전통 12지지 구간 표기 — 23:00~01:00 부터 21:00~23:00 까지 고정값인지 대조 */
const expectedRanges = [
  '23:00~01:00',
  '01:00~03:00',
  '03:00~05:00',
  '05:00~07:00',
  '07:00~09:00',
  '09:00~11:00',
  '11:00~13:00',
  '13:00~15:00',
  '15:00~17:00',
  '17:00~19:00',
  '19:00~21:00',
  '21:00~23:00',
];
const rangeErrors = expectedRanges
  .map((expected, index) =>
    HOUR_TRADITIONAL_RANGES[index] === expected
      ? null
      : `${BRANCHES[index]}시 기대=${expected} 실제=${HOUR_TRADITIONAL_RANGES[index]}`,
  )
  .filter((line): line is string => line !== null);
console.log(`[구간] 전통 12지지 ${expectedRanges.length}건 확인, 불일치 ${rangeErrors.length}건`);
for (const line of rangeErrors) console.log(' ', line);

/* 2-4. 오서둔(시주)·오호둔(월주) 후보 목록 — 60갑자 전체에서 12개가 모두 실재하고 지지가 맞는지 */
const optionErrors: string[] = [];
for (let dayGanji = 0; dayGanji < 60; dayGanji += 1) {
  const hours = hourPillarOptions(dayGanji);
  if (hours.length !== 12 || new Set(hours).size !== 12) {
    optionErrors.push(`오서둔 ${STEMS[dayGanji % 10]}${BRANCHES[dayGanji % 12]} 시주 후보 ${hours.length}개`);
  }
  hours.forEach((hourGanji, branch) => {
    if (hourGanji < 0 || hourGanji % 12 !== branch) {
      optionErrors.push(`오서둔 ${STEMS[dayGanji % 10]}${BRANCHES[dayGanji % 12]} ${BRANCHES[branch]}시 = ${hourGanji}`);
    }
    if (!isRealGanji(hourGanji % 10, branch)) {
      optionErrors.push(`오서둔 실재하지 않는 간지 ${hourGanji}`);
    }
  });
}
for (let yearGanji = 0; yearGanji < 60; yearGanji += 1) {
  const months = monthPillarOptions(yearGanji);
  if (months.length !== 12 || new Set(months).size !== 12) {
    optionErrors.push(`오호둔 ${STEMS[yearGanji % 10]}${BRANCHES[yearGanji % 12]} 월주 후보 ${months.length}개`);
  }
  months.forEach((monthGanji, slot) => {
    if (!isMonthPillarPossible(yearGanji, monthGanji)) {
      optionErrors.push(`오호둔 ${STEMS[yearGanji % 10]}년 ${slot}번째 월주 ${monthGanji} 불일치`);
    }
  });
}
// 일간 경(庚)·시지 오(午) → 시주 임오(壬午): 화면에서 실제로 고를 수 있어야 하는 대표 조합
const gyeongJinDay = ganjiIndex(6, 4);
const imOHour = ganjiIndex(8, 6);
if (!hourPillarOptions(gyeongJinDay).includes(imOHour)) {
  optionErrors.push('경진일 시주 후보에 임오가 없음');
}
console.log(`[후보] 오서둔·오호둔 120조합 + 대표 조합 확인, 불일치 ${optionErrors.length}건`);
for (const line of optionErrors.slice(0, 10)) console.log(' ', line);

/* 3. 음력 변환 (평달 / 윤달) */
const plain = solarToLunar(1990, 5, 15);
const leap = solarToLunar(2023, 3, 25);
console.log(
  `[음력] 1990-05-15 → ${plain?.year}-${plain?.month}-${plain?.day} ${plain?.isLeapMonth ? '윤달' : '평달'}`,
);
console.log(
  `[음력] 2023-03-25 → ${leap?.year}-${leap?.month}-${leap?.day} ${leap?.isLeapMonth ? '윤달' : '평달'}`,
);
const lunarOk =
  plain?.year === 1990 &&
  plain.month === 4 &&
  plain.day === 21 &&
  !plain.isLeapMonth &&
  leap?.year === 2023 &&
  leap.month === 2 &&
  leap.day === 4 &&
  leap.isLeapMonth;

/* 4. 역산 결과 재검증: 찾아낸 날짜의 사주를 다시 계산해 조건과 비교 */
const query = {
  yearPillar: 6,
  monthPillar: 17,
  dayPillar: 16,
  hourPillar: null,
  startYear: 1900,
  endYear: 2030,
};
const hits = reverseSearch(query);
const bad = hits.filter((hit) => {
  const ms = Date.UTC(hit.solar.year, hit.solar.month - 1, hit.solar.day, 12) - KST;
  const pillars = pillarsAt(ms);
  return (
    pillars.yearGanji !== query.yearPillar ||
    pillars.monthGanji !== query.monthPillar ||
    pillars.dayGanji !== query.dayPillar
  );
});
console.log(`[역산] 庚午·辛巳·庚辰(시주 무관) → ${hits.length}건, 재검증 불일치 ${bad.length}건`);
console.log(
  `  예시: ${hits
    .slice(0, 3)
    .map((hit) => `${hit.solar.year}-${hit.solar.month}-${hit.solar.day}`)
    .join(', ')}`,
);

/* 4-1. 절입 당일·자시 걸침 — 그 시각의 사주로 역산하면 그 날짜를 찾아야 한다 */
const termErrors: string[] = [];
for (const [year, termIndex, deltaHours] of [
  [1990, 2, -2], // 입춘 2시간 전 (세수·월건이 바뀌기 전)
  [1990, 2, 2], // 입춘 2시간 후
  [2024, 16, -2], // 백로 2시간 전
  [2024, 16, 2], // 백로 2시간 후
] as [number, number, number][]) {
  const t = getYearTerms(year)[termIndex] + deltaHours * 3_600_000;
  const parts = kstParts(t);
  const p = pillarsAt(t);
  const found = reverseSearch({
    yearPillar: p.yearGanji,
    monthPillar: p.monthGanji,
    dayPillar: p.dayGanji,
    hourPillar: p.hourGanji,
    startYear: parts.year - 1,
    endYear: parts.year + 1,
  }).some(
    (hit) =>
      hit.solar.year === parts.year && hit.solar.month === parts.month && hit.solar.day === parts.day,
  );
  if (!found) {
    termErrors.push(
      `절입 경계 ${parts.year}-${parts.month}-${parts.day} ${parts.hour}시 ${STEMS[p.hourGanji % 10]}${BRANCHES[p.hourGanji % 12]} 역산 누락`,
    );
  }
}
// 시주를 알 때 결과 시각은 그 시지 구간 안에 있어야 한다
const sampleQuery = {
  yearPillar: ganjiIndex(6, 6), // 경오
  monthPillar: ganjiIndex(7, 5), // 신사
  dayPillar: ganjiIndex(6, 4), // 경진
  hourPillar: ganjiIndex(8, 6), // 임오
  startYear: 1900,
  endYear: 2090,
};
const hourHit = reverseSearch(sampleQuery);
if (hourHit.length === 0) termErrors.push('시주 포함 역산 결과 없음');
for (const hit of hourHit) {
  if (hit.timeLabel === null) {
    termErrors.push(`시주를 알았는데 판정 시각이 비어 있음 (${hit.solar.year})`);
    continue;
  }
  const [labelHour, labelMinute] = hit.timeLabel.split(':').map(Number);
  if (hourBranchOf(labelHour, labelMinute) !== hit.hourBranch) {
    termErrors.push(
      `판정 시각 ${hit.timeLabel} 이 ${BRANCHES[hit.hourBranch ?? 0]}시 구간이 아님`,
    );
  }
  const pillars = pillarsAt(
    Date.UTC(hit.solar.year, hit.solar.month - 1, hit.solar.day, labelHour, labelMinute) - KST,
  );
  if (
    pillars.yearGanji !== sampleQuery.yearPillar ||
    pillars.monthGanji !== sampleQuery.monthPillar ||
    pillars.dayGanji !== sampleQuery.dayPillar ||
    pillars.hourGanji !== sampleQuery.hourPillar
  ) {
    termErrors.push(`결과 카드 ${hit.solar.year}-${hit.solar.month}-${hit.solar.day} 재계산 불일치`);
  }
}
console.log(
  `[절입] 경계 4건 + 시지 구간 ${hourHit.length}건 확인, 불일치 ${termErrors.length}건`,
);
for (const line of termErrors.slice(0, 10)) console.log(' ', line);

/* 5. 만세력 확장 검증 — 지장간 · 12운성 · 십성 · 대운수 · 세운 · 시간 모름 */
const manseErrors: string[] = [];
function expect(ok: boolean, message: string) {
  if (!ok) manseErrors.push(message);
}

// 5-1. 지장간 — 지지 12개의 개수와 본기(마지막 글자)
const hiddenCounts = [2, 3, 3, 2, 3, 3, 3, 3, 3, 2, 3, 3];
const mainStems = [9, 5, 0, 1, 4, 2, 3, 5, 6, 7, 4, 8];
HIDDEN_STEMS.forEach((stems, branch) => {
  expect(
    stems.length === hiddenCounts[branch],
    `지장간 ${BRANCHES[branch]}: ${stems.length}개 (기대 ${hiddenCounts[branch]}개)`,
  );
  expect(
    stems[stems.length - 1] === mainStems[branch],
    `지장간 본기 ${BRANCHES[branch]}: ${STEMS[stems[stems.length - 1]]} (기대 ${STEMS[mainStems[branch]]})`,
  );
  expect(BRANCH_MAIN_STEM[branch] === mainStems[branch], `본기 지수 ${BRANCHES[branch]} 불일치`);
});

// 5-2. 12운성 — 장생 자리와 양간 순행·음간 역행
const stageSamples: [number, number, string][] = [
  [0, 11, '장생'],
  [0, 2, '건록'],
  [0, 6, '사'],
  [1, 6, '장생'],
  [1, 2, '제왕'],
  [2, 2, '장생'],
  [3, 9, '장생'],
  [4, 2, '장생'],
  [5, 9, '장생'],
  [6, 5, '장생'],
  [7, 0, '장생'],
  [8, 8, '장생'],
  [9, 3, '장생'],
];
for (const [stem, branch, expected] of stageSamples) {
  const actual = twelveStage(stem, branch);
  expect(actual === expected, `12운성 ${STEMS[stem]}·${BRANCHES[branch]} = ${actual} (기대 ${expected})`);
}

// 5-3. 십성 — 갑일간 기준 10천간
const sipExpected = ['비견', '겁재', '식신', '상관', '편재', '정재', '편관', '정관', '편인', '정인'];
sipExpected.forEach((expected, stem) => {
  const actual = tenGodName(0, stem);
  expect(actual === expected, `십성 갑일간·${STEMS[stem]} = ${actual} (기대 ${expected})`);
});

// 5-4. 역산 결과에서 대운·세운을 만든다 (더미 팔자 경오·신사·경진·임오)
const manseQuery = {
  yearPillar: ganjiIndex(6, 6),
  monthPillar: ganjiIndex(7, 5),
  dayPillar: ganjiIndex(6, 4),
  hourPillar: ganjiIndex(8, 6),
  startYear: 1900,
  endYear: 2090,
};
const manseHits = reverseSearch(manseQuery);
expect(manseHits.length > 0, '역산 결과 없음 — 대운·세운 검증 불가');

if (manseHits.length > 0) {
  const hit = manseHits[0];
  const nowYear = 2026;
  const manse = buildManse(hit, '여', nowYear);
  const dw = manse.daewoon;

  // 5-5. 4주 표 — 시·일·월·년 순서와 값
  expect(
    manse.columns.map((column) => column.label).join(',') === '시주,일주,월주,년주',
    `표 열 순서: ${manse.columns.map((column) => column.label).join(',')}`,
  );
  expect(manse.columns[0].ganji === hit.pillars.hour, '시주 열 간지 불일치');
  expect(manse.columns[1].ganji === hit.pillars.day, '일주 열 간지 불일치');
  expect(manse.columns[2].ganji === hit.pillars.month, '월주 열 간지 불일치');
  expect(manse.columns[3].ganji === hit.pillars.year, '년주 열 간지 불일치');
  expect(manse.columns[1].stemGod === '일간', '일주 천간 십성은 일간이어야 한다');

  const dayStem = hit.pillars.day % 10;
  for (const column of manse.columns) {
    if (column.ganji === null) continue;
    const branch = column.ganji % 12;
    expect(
      column.bong === twelveStage(dayStem, branch),
      `${column.label} 봉 12운성 불일치`,
    );
    expect(
      column.geo === twelveStage(column.ganji % 10, branch),
      `${column.label} 거 12운성 불일치`,
    );
    expect(
      column.branchGod === tenGodName(dayStem, BRANCH_MAIN_STEM[branch]),
      `${column.label} 지지 본기 십성 불일치`,
    );
    expect(
      column.hidden.length === HIDDEN_STEMS[branch].length,
      `${column.label} 지장간 개수 불일치`,
    );
  }

  // 5-6. 대운수 — 첫 대운 소수점 버림·최소 1.0, 시작 연도 = 출생연도 + 대운수 - 1
  const expectedLabel = Math.max(1, Math.floor(dw.startAgeExact * 10) / 10).toFixed(1);
  expect(dw.startAgeLabel === expectedLabel, `대운수 표기 ${dw.startAgeLabel} (기대 ${expectedLabel})`);
  expect(dw.startAge === Math.max(1, Math.round(dw.startAgeExact)), '대운수 반올림값 불일치');
  expect(dw.items.length === 10, `대운 개수 ${dw.items.length} (기대 10)`);
  expect(
    dw.items[0].startYear === hit.solar.year + dw.startAge - 1,
    `1대운 시작연도 ${dw.items[0].startYear}`,
  );
  expect(
    dw.items[9].endYear - dw.items[0].startYear === 99,
    `대운 전체 기간 ${dw.items[0].startYear}~${dw.items[9].endYear}`,
  );
  dw.items.forEach((item, index) => {
    expect(item.index === index + 1, `${item.index}대운 순번 불일치`);
    expect(item.ganji >= 0, `${item.index}대운 간지 생성 실패`);
    expect(
      item.index === 1
        ? item.startAgeLabel === dw.startAgeLabel
        : item.startAgeLabel === String(item.startAge),
      `${item.index}대운 나이 표기 ${item.startAgeLabel}`,
    );
    expect(item.endYear === item.startYear + 9, `${item.index}대운 10년 아님`);
    expect(item.years.length === 10, `${item.index}대운 세운 ${item.years.length}개`);
    item.years.forEach((year, offset) => {
      expect(year.year === item.startYear + offset, `세운 연도 ${year.year} 순서 불일치`);
      expect(year.ganji === yearGanji(year.year), `세운 간지 ${year.year}`);
      expect(year.age === year.year - hit.solar.year + 1, `세운 나이 ${year.year}`);
      expect(year.isCurrent === (year.year === nowYear), `세운 현재 표시 ${year.year}`);
    });
    expect(
      item.isCurrent === (nowYear >= item.startYear && nowYear <= item.endYear),
      `${item.index}대운 현재 표시가 연도 범위와 다르다`,
    );
  });
  const currentCount = dw.items.filter((item) => item.isCurrent).length;
  expect(currentCount <= 1, `현재 대운 ${currentCount}개`);

  // 5-7. 순행·역행 — 양년(경오) 남자 순행, 여자 역행
  expect(buildManse(hit, '남', nowYear).daewoon.forward, '양년 남자가 순행이 아니다');
  expect(!buildManse(hit, '여', nowYear).daewoon.forward, '양년 여자가 역행이 아니다');

  // 5-8. 시간 모름 — 시주 열은 비우고 어떤 값도 만들지 않는다
  const unknown = buildManse(
    {
      ...hit,
      hourBranch: null,
      hourGanji: null,
      pillars: { ...hit.pillars, hour: null },
    },
    '여',
    nowYear,
  );
  const hourColumn = unknown.columns[0];
  expect(hourColumn.ganji === null, '시간 모름 시주 간지가 비어 있지 않다');
  expect(
    hourColumn.stem === null &&
      hourColumn.branch === null &&
      hourColumn.stemGod === null &&
      hourColumn.branchGod === null &&
      hourColumn.bong === null &&
      hourColumn.geo === null &&
      hourColumn.hidden.length === 0,
    '시간 모름인데 시주 값이 계산되었다',
  );
  expect(unknown.daewoon.items.length === 10, '시간 모름일 때 대운 개수');

  // 5-9. 표 내용 출력 (눈으로 대조용)
  console.log(
    `[만세력] ${hit.solar.year}-${hit.solar.month}-${hit.solar.day} ${hit.hourBranch === null ? '시 모름' : `${BRANCHES[hit.hourBranch]}시`} · 대운수 ${dw.startAgeLabel}세 (${dw.diffDays}일 ÷ 3 = ${dw.startAgeExact.toFixed(2)}) ${dw.direction}`,
  );
  console.log(
    `  ${manse.columns
      .map((column) =>
        column.ganji === null
          ? `${column.label} —`
          : `${column.label} ${STEMS[column.ganji % 10]}${BRANCHES[column.ganji % 12]}(${column.stemGod}/${column.branchGod} 봉${column.bong} 거${column.geo} 지장간 ${column.hidden
              .map((hidden) => `${STEMS[hidden.stem]}${hidden.god}`)
              .join(' ')})`,
      )
      .join(' | ')}`,
  );
  console.log(
    `  대운 ${dw.items
      .slice(0, 4)
      .map((item) => `${item.startAgeLabel}세 ${STEMS[item.ganji % 10]}${BRANCHES[item.ganji % 12]} ${item.startYear}~${item.endYear}`)
      .join(' / ')}`,
  );
  const currentDaewoon = dw.items.find((item) => item.isCurrent);
  if (currentDaewoon) {
    console.log(
      `  현재 대운 ${currentDaewoon.index}대운 ${currentDaewoon.startAgeLabel}세 ${currentDaewoon.startYear}~${currentDaewoon.endYear} · ${nowYear}년 세운 ${STEMS[yearGanji(nowYear) % 10]}${BRANCHES[yearGanji(nowYear) % 12]}`,
    );
  }
}

console.log(`[만세력] 지장간·12운성·십성·대운·세운·시간모름 확인, 불일치 ${manseErrors.length}건`);
for (const line of manseErrors.slice(0, 20)) console.log(' ', line);

if (
  mismatches.length > 0 ||
  boundaryErrors.length > 0 ||
  godErrors.length > 0 ||
  rangeErrors.length > 0 ||
  optionErrors.length > 0 ||
  termErrors.length > 0 ||
  bad.length > 0 ||
  manseErrors.length > 0 ||
  !lunarOk ||
  maxDiffMs > 120_000
) {
  console.error('검증 실패');
  process.exit(1);
}
console.log('검증 통과');
