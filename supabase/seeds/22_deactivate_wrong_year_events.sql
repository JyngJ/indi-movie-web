-- 연도를 잘못 잡은 이벤트 정리 — Supabase SQL 에디터에서 실행 (2026-12-02 작성, 미적용)
--
-- 제보 749b575c-3fae-45ae-ad35-2a4c8b2b88ba (데이터 수정): 더숲 아트시네마 「럭키 데이 인 파리」 12/3 19:00이 작년 글.
--   theater_events  d5066eec-bb7d-49ce-a922-8855ac23fb76  event_date 2026-12-03 19:00 (is_active=true)
--   event_candidates ev-4f2a7175-evtdeos                   approved 2026-07-12
--   원문 "12/3(수) 오후 7시" — 2025-12-03은 수요일, 2026-12-03은 목요일. 수집 당시(7월) "올해" 규칙으로 2026이 됐다.
--   showtimes에는 없다(이 건은 이벤트만).
--
-- 같은 원인(요일을 버리고 "올해, 30일 넘게 지났으면 내년"으로 연도 추론)으로 더숲·라이카 이벤트 후보 중
-- 원문 요일 ≠ 저장된 날짜의 실제 요일인 건이 2026-11-01 이후 날짜에만 52건(2026-12-02 조회: 2026년 11~12월 12건 · 2027년 40건). 대부분 승인돼 theater_events에 활성.
--   예: 「몽그렐스」 원문 (토) → 2026-06-13(토) 행사가 2027-06-13(일)로 저장
--
-- 정리 방식: 지우지 않는다. theater_events.is_active=false, event_candidates.status='rejected'.
-- 바꾸기 전 값은 _fix_20261202_wrong_year_events에 남긴다(되돌리기용).
-- 코드 수정(요일 대조)은 PR "fix(crawler): 연도 없는 M/D(요일) — 요일 대조로 작년 글 오수집 막기" — 배포 후 재수집해도 다시 생기지 않는다.
--
-- 되돌리기:
--   UPDATE theater_events e SET is_active = b.old_is_active FROM _fix_20261202_wrong_year_events b
--    WHERE b.kind = 'event' AND e.id::text = b.row_id;
--   UPDATE event_candidates c SET status = b.old_status FROM _fix_20261202_wrong_year_events b
--    WHERE b.kind = 'candidate' AND c.id = b.row_id;

BEGIN;

CREATE TABLE IF NOT EXISTS _fix_20261202_wrong_year_events (
  kind          TEXT NOT NULL,          -- 'event' | 'candidate'
  row_id        TEXT NOT NULL,
  old_is_active BOOLEAN,
  old_status    TEXT,
  event_date    DATE,
  title         TEXT,
  saved_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (kind, row_id)
);

-- ── 1단계: 제보 1건 ─────────────────────────────────────────────────────────
INSERT INTO _fix_20261202_wrong_year_events (kind, row_id, old_is_active, event_date, title)
SELECT 'event', id::text, is_active, event_date, title FROM theater_events
 WHERE id = 'd5066eec-bb7d-49ce-a922-8855ac23fb76'
ON CONFLICT DO NOTHING;
INSERT INTO _fix_20261202_wrong_year_events (kind, row_id, old_status, event_date, title)
SELECT 'candidate', id, status, event_date, title FROM event_candidates
 WHERE id = 'ev-4f2a7175-evtdeos'
ON CONFLICT DO NOTHING;

UPDATE theater_events SET is_active = false, updated_at = NOW()
 WHERE id = 'd5066eec-bb7d-49ce-a922-8855ac23fb76' AND event_date = '2026-12-03';
UPDATE event_candidates SET status = 'rejected', updated_at = NOW()
 WHERE id = 'ev-4f2a7175-evtdeos' AND event_date = '2026-12-03';

COMMIT;

-- ── 2단계 미리보기: 원문 요일과 실제 요일이 어긋난 이벤트 (읽기 전용) ─────────────
WITH c AS (
  SELECT c.id, c.source_id, c.status, c.event_date, c.event_time, c.movie_title, c.source_url,
         substring(c.raw_text FROM '\(([일월화수목금토])\)') AS wd_text,
         (ARRAY['일','월','화','수','목','금','토'])[EXTRACT(DOW FROM c.event_date)::int + 1] AS wd_real
    FROM event_candidates c
   WHERE c.source_id IN ('evt-deosup-events', 'evt-laika-cinema-events')
     AND c.status <> 'rejected'
     AND c.event_date >= CURRENT_DATE
     AND c.raw_text ~ '\(([일월화수목금토])\)'
)
SELECT c.*, e.id AS theater_event_id, e.is_active
  FROM c LEFT JOIN theater_events e
    ON e.source_url = c.source_url AND e.event_date = c.event_date AND e.event_time = c.event_time
 WHERE c.wd_text <> c.wd_real
 ORDER BY c.event_date;

-- ── 2단계: 위 미리보기를 확인한 뒤 주석을 풀어 실행 ─────────────────────────────
-- BEGIN;
-- CREATE TEMP TABLE _wrong ON COMMIT DROP AS
-- SELECT c.id AS cand_id, c.status, c.event_date, c.title, e.id AS event_id, e.is_active
--   FROM event_candidates c
--   LEFT JOIN theater_events e
--     ON e.source_url = c.source_url AND e.event_date = c.event_date AND e.event_time = c.event_time
--  WHERE c.source_id IN ('evt-deosup-events', 'evt-laika-cinema-events')
--    AND c.status <> 'rejected'
--    AND c.event_date >= CURRENT_DATE
--    AND substring(c.raw_text FROM '\(([일월화수목금토])\)')
--        <> (ARRAY['일','월','화','수','목','금','토'])[EXTRACT(DOW FROM c.event_date)::int + 1];
-- INSERT INTO _fix_20261202_wrong_year_events (kind, row_id, old_status, event_date, title)
-- SELECT DISTINCT 'candidate', cand_id, status, event_date, title FROM _wrong ON CONFLICT DO NOTHING;
-- INSERT INTO _fix_20261202_wrong_year_events (kind, row_id, old_is_active, event_date, title)
-- SELECT DISTINCT 'event', event_id::text, is_active, event_date, title FROM _wrong WHERE event_id IS NOT NULL ON CONFLICT DO NOTHING;
-- UPDATE theater_events SET is_active = false, updated_at = NOW() WHERE id IN (SELECT event_id FROM _wrong WHERE event_id IS NOT NULL);
-- UPDATE event_candidates SET status = 'rejected', updated_at = NOW() WHERE id IN (SELECT cand_id FROM _wrong);
-- SELECT kind, COUNT(*) FROM _fix_20261202_wrong_year_events GROUP BY kind;
-- COMMIT;
