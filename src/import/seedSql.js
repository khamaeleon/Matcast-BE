// 조사한 후보 + 카카오 매칭 결과 + 사람이 내린 결정(overrides) → 가게 상태 확정 → upsert SQL (순수 함수)
import { docToPlace } from '../kakao/match.js';

/**
 * 우선순위: override > closedNote(폐업 메모) > 카카오 매칭.
 * 매칭 결과 active → active, needs_review → hidden(사람이 확인할 때까지 숨김), not_found → closed.
 * @returns {{ ...candidate, status: 'active'|'hidden'|'closed', place?: object, note: string|null }}
 */
export function resolveCandidate(candidate, match, override) {
  if (override?.action === 'reject') return { ...candidate, status: 'hidden', note: `제외: ${override.reason ?? ''}`.trim() };
  if (override?.action === 'manual') {
    const { address, lat, lng, phone = null, kakaoPlaceId = null } = override;
    return { ...candidate, status: 'active', place: { kakaoPlaceId, name: candidate.name, address, lat, lng, phone }, note: '수동 입력' };
  }
  if (override?.action === 'approve') {
    const doc = match.docs?.find((d) => d.id === override.kakaoPlaceId);
    if (!doc) return { ...candidate, status: 'hidden', note: `승인한 카카오 장소(${override.kakaoPlaceId})가 검색 결과에 없음` };
    return { ...candidate, status: 'active', place: docToPlace(doc), note: '확인 후 승인' };
  }
  if (candidate.closedNote) return { ...candidate, status: 'closed', place: match.place, note: candidate.closedNote };
  if (match.status === 'active') return { ...candidate, status: 'active', place: match.place, note: null };
  if (match.status === 'needs_review') return { ...candidate, status: 'hidden', note: `확인 필요: ${match.reason}` };
  return { ...candidate, status: 'closed', note: '카카오 검색 결과 없음' };
}

/** SQL 리터럴 */
function lit(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Array.isArray(v)) return `array[${v.map(lit).join(', ')}]::text[]`;
  return `'${String(v).replaceAll("'", "''")}'`;
}

/**
 * 여러 번 실행해도 안전한 upsert SQL.
 * 카카오 장소 id 가 있는 가게는 kakao_place_id 로 한 행(다른 프로그램에서 들어온 가게와 합쳐짐),
 * 없는 가게(확인 필요·검색 실패)는 (이름, 주소)로 같은 행을 찾는다. 가게 상태는 이번 결과로 덮는다.
 * 단, 어드민이 고친 가게(admin_edited)와 어드민이 넣은 출연(source = 'admin')은 건드리지 않는다.
 */
export function buildSeedSql(programId, episodes, resolved) {
  const out = [`-- 자동 생성: scripts/import/run.js ${programId} — 직접 고치지 말고 data/${programId}/ 를 고친 뒤 다시 만든다`, 'begin;'];

  for (const e of episodes) {
    out.push(`insert into episodes (program_id, episode_no, title, video_id, region, published_at, is_overseas)
values (${[programId, e.episodeNo, e.title, e.videoId, e.region, e.publishedAt ?? null, e.isOverseas ?? false].map(lit).join(', ')})
on conflict (program_id, episode_no) do update set title = excluded.title, video_id = excluded.video_id,
  region = excluded.region, published_at = excluded.published_at, is_overseas = excluded.is_overseas;`);
  }

  // 이 프로그램의 출연은 이번 결과로 통째로 다시 만든다 — reject·승인 변경·후보 삭제가 이전 출연으로 남지 않게.
  // (출연이 하나도 없는 가게는 /places 에서 자동으로 빠진다) 어드민이 넣은 출연(source = 'admin')은 지우지 않는다.
  out.push(`delete from appearances where source = 'import' and episode_id in (select id from episodes where program_id = ${lit(programId)});`);

  for (const r of resolved) {
    const p = r.place ?? {};
    const cols = [r.name, p.address ?? null, p.lat ?? null, p.lng ?? null, p.phone ?? null, r.status, r.note ?? null, p.category ?? null, p.kakaoUrl ?? null].map(lit);
    let placeRef;
    if (p.kakaoPlaceId) {
      out.push(`insert into places (name, address, lat, lng, phone, status, note, category, kakao_url, kakao_place_id)
values (${cols.join(', ')}, ${lit(p.kakaoPlaceId)})
on conflict (kakao_place_id) do update set name = excluded.name, address = excluded.address, lat = excluded.lat,
  lng = excluded.lng, phone = excluded.phone, status = excluded.status, note = excluded.note,
  category = excluded.category, kakao_url = excluded.kakao_url, updated_at = now()
where not places.admin_edited;`);
      placeRef = `(select id from places where kakao_place_id = ${lit(p.kakaoPlaceId)})`;
    } else {
      const where = `kakao_place_id is null and name = ${cols[0]} and address is not distinct from ${cols[1]}`;
      out.push(`insert into places (name, address, lat, lng, phone, status, note, category, kakao_url)
select ${cols.join(', ')} where not exists (select 1 from places where ${where});
update places set lat = ${cols[2]}, lng = ${cols[3]}, phone = ${cols[4]}, status = ${cols[5]}, note = ${cols[6]},
  category = ${cols[7]}, kakao_url = ${cols[8]}, updated_at = now()
 where ${where} and not admin_edited;`);
      placeRef = `(select id from places where ${where} order by id limit 1)`;
    }
    out.push(`insert into appearances (place_id, episode_id, rank, menu, sources)
values (${placeRef}, (select id from episodes where program_id = ${lit(programId)} and episode_no = ${lit(r.episodeNo)}),
  ${lit(r.rank ?? null)}, ${lit(r.menu ?? null)}, ${lit(r.sources ?? [])})
on conflict (place_id, episode_id) do update set rank = excluded.rank, menu = excluded.menu, sources = excluded.sources
where appearances.source = 'import';`);
  }

  out.push('commit;', '');
  return out.join('\n');
}
