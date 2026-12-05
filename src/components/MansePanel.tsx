import { useMemo, useState } from 'react';
import {
  BRANCHES_HANJA,
  STEMS_HANJA,
  branchElement,
  mod,
  stemElement,
  type Gender,
} from '../lib/ganji';
import { buildManse, wunLine, type DaewoonItem } from '../lib/manse';
import type { SearchHit } from '../lib/saju';

/**
 * 역산 결과 아래에 붙는 만세력 패널.
 * 원광만세력과 같은 배열(시주·일주·월주·년주)로 천간·지지·십성·지장간·12운성(봉/거)을 보여주고,
 * 그 아래에 10대운과 대운별 10년 세운을 붙인다.
 */
export function MansePanel({
  hit,
  gender,
  defaultOpen = false,
}: {
  hit: SearchHit;
  gender: Gender;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [picked, setPicked] = useState<number | null>(null);

  const manse = useMemo(
    () => (open ? buildManse(hit, gender) : null),
    [open, hit, gender],
  );

  const currentIndex = manse ? manse.daewoon.currentIndex : -1;
  const selectedIndex = manse
    ? picked ?? (currentIndex >= 0 ? currentIndex : 0)
    : 0;
  const selectedDaewoon: DaewoonItem | null = manse ? manse.daewoon.items[selectedIndex] : null;

  return (
    <div className="mw-root">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className={`mw-toggle ${open ? 'is-open' : ''}`}
      >
        <span className="mw-toggle__mark" aria-hidden="true">
          {hit.hourBranch === null ? '三柱' : '四柱'}
        </span>
        <span className="mw-toggle__label">
          만세력 · 대운 · 세운
          <span className="mw-toggle__sub">지장간 · 십성 · 12운성</span>
        </span>
        <span className="mw-toggle__hint">{open ? '접기' : '보기'}</span>
        <svg viewBox="0 0 24 24" className="mw-toggle__chev" aria-hidden="true">
          <path
            d="M6 9l6 6 6-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {manse && (
        <div className="mw-body">
          <table className="mw-table">
            <colgroup>
              <col className="mw-col-label" />
              <col />
              <col />
              <col />
              <col />
            </colgroup>
            <thead>
              <tr>
                <th className="mw-th-label" scope="col">
                  <span className="sr-only">구분</span>
                </th>
                {manse.columns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    className={`mw-th ${column.isDay ? 'is-day' : ''}`}
                  >
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th className="mw-rl" scope="row">
                  천간
                </th>
                {manse.columns.map((column) => (
                  <td
                    key={column.key}
                    className={`mw-td ${column.isDay ? 'is-day' : ''}`}
                  >
                    {column.stem === null ? (
                      <span className="mw-none">—</span>
                    ) : (
                      <span className="mw-pack">
                        <span className={`mw-char ow-${stemElement(column.stem)}`}>
                          {STEMS_HANJA[column.stem]}
                        </span>
                        <span className="mw-sub mw-god">{column.stemGod}</span>
                      </span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <th className="mw-rl" scope="row">
                  지지
                </th>
                {manse.columns.map((column) => (
                  <td
                    key={column.key}
                    className={`mw-td ${column.isDay ? 'is-day' : ''}`}
                  >
                    {column.branch === null ? (
                      <span className="mw-none">—</span>
                    ) : (
                      <span className="mw-pack">
                        <span className={`mw-char ow-${branchElement(column.branch)}`}>
                          {BRANCHES_HANJA[column.branch]}
                        </span>
                        <span className="mw-sub mw-jisip">{column.branchGod}</span>
                        <span className="mw-wun">
                          <span className="mw-wun-line">{wunLine('봉', column.bong)}</span>
                          <span className="mw-wun-line">{wunLine('거', column.geo)}</span>
                        </span>
                      </span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <th className="mw-rl" scope="row">
                  지장간
                </th>
                {manse.columns.map((column) => (
                  <td
                    key={column.key}
                    className={`mw-td ${column.isDay ? 'is-day' : ''}`}
                  >
                    {column.hidden.length === 0 ? (
                      <span className="mw-none">—</span>
                    ) : (
                      <span className="mw-hid-col">
                        {column.hidden.map((hidden) => (
                          <span key={hidden.stem} className="mw-hidden">
                            <span
                              className={`mw-char mw-char--sm ow-${stemElement(hidden.stem)}`}
                            >
                              {STEMS_HANJA[hidden.stem]}
                            </span>
                            <em>{hidden.god}</em>
                          </span>
                        ))}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>

          <div className="mw-legend">
            {(
              [
                ['mok', '목'],
                ['hwa', '화'],
                ['to', '토'],
                ['geum', '금'],
                ['su', '수'],
              ] as const
            ).map(([key, label]) => (
              <span key={key} className="mw-legend__item">
                <span className={`mw-legend__dot ow-${key}`} aria-hidden="true" />
                {label}
              </span>
            ))}
            <span className="mw-legend__note">봉=일간 기준 · 거=그 주 천간 기준</span>
          </div>

          <div className="mw-block">
            <div className="mw-head">
              <h4 className="mw-head__title">대운</h4>
              <span className="mw-head__meta">
                대운수 {manse.daewoon.startAgeLabel}세 · {manse.daewoon.direction} ·{' '}
                {manse.daewoon.items[0].startYear}~{manse.daewoon.items[9].endYear}
              </span>
            </div>
            <div className="mw-dw-row no-scrollbar">
              {manse.daewoon.items.map((item, index) => (
                <button
                  key={item.index}
                  type="button"
                  onClick={() => setPicked(index)}
                  aria-pressed={index === selectedIndex}
                  className={`mw-dw ${index === selectedIndex ? 'is-sel' : ''} ${
                    item.isCurrent ? 'is-now' : ''
                  }`}
                >
                  <span className="mw-dw__age">
                    {item.startAgeLabel}세
                    {item.isCurrent && <em>현재</em>}
                  </span>
                  <span className="mw-dw__ganji">
                    <span className={`mw-char mw-char--sm ow-${stemElement(mod(item.ganji, 10))}`}>
                      {STEMS_HANJA[mod(item.ganji, 10)]}
                    </span>
                    <span
                      className={`mw-char mw-char--sm ow-${branchElement(mod(item.ganji, 12))}`}
                    >
                      {BRANCHES_HANJA[mod(item.ganji, 12)]}
                    </span>
                  </span>
                  <span className="mw-dw__sip">{item.sip}</span>
                  <span className="mw-dw__range">
                    {item.startYear}~{item.endYear}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {selectedDaewoon && (
            <div className="mw-block">
              <div className="mw-head">
                <h4 className="mw-head__title">세운</h4>
                <span className="mw-head__meta">
                  {selectedDaewoon.index}대운 {selectedDaewoon.startAgeLabel}~{selectedDaewoon.endAge}
                  세 · {selectedDaewoon.startYear}~{selectedDaewoon.endYear}
                </span>
              </div>
              <div className="mw-sy-grid">
                {selectedDaewoon.years.map((year) => (
                  <div key={year.year} className={`mw-sy ${year.isCurrent ? 'is-now' : ''}`}>
                    <span className="mw-sy__year">
                      {year.year}
                      <em>{year.age}세</em>
                    </span>
                    <span className="mw-sy__ganji">
                      <span
                        className={`mw-char mw-char--sm ow-${stemElement(mod(year.ganji, 10))}`}
                      >
                        {STEMS_HANJA[mod(year.ganji, 10)]}
                      </span>
                      <span
                        className={`mw-char mw-char--sm ow-${branchElement(mod(year.ganji, 12))}`}
                      >
                        {BRANCHES_HANJA[mod(year.ganji, 12)]}
                      </span>
                    </span>
                    <span className="mw-sy__sip">{year.sip}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {hit.hourBranch === null && (
            <p className="mw-note">태어난 시간을 몰라 시주는 계산하지 않았습니다.</p>
          )}
          <p className="mw-note">
            대운수 {manse.daewoon.startAgeLabel}세 = 절입일까지 {manse.daewoon.diffDays}일 ÷ 3
            (첫 대운 소수점 버림, 2대운부터 10년 단위)
          </p>
        </div>
      )}
    </div>
  );
}
