// 실제 어드민 함수에 지도 투영 모형을 연결해 패널을 피하는 핀 위치를 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../admin/index.html', import.meta.url), 'utf8');
const source = html.slice(html.indexOf('function focusPlaceOnMap('), html.indexOf('/** 가게들 표시.'));
function focus(width, height, panel) {
  let center = { x: 0, y: 0 };
  const map = {
    setCenter: (p) => { center = p; },
    getProjection: () => ({
      containerPointFromCoords: (p) => ({ x: width / 2 + p.x - center.x, y: height / 2 + p.y - center.y }),
      coordsFromContainerPoint: (p) => ({ x: center.x + p.x - width / 2, y: center.y + p.y - height / 2 }),
    }),
  };
  const area = { left: 100, top: 150, right: 100 + width, bottom: 150 + height, width, height };
  const run = new Function('map', '$', 'document', 'kakao', `${source}; return focusPlaceOnMap;`)(
    map, () => ({ getBoundingClientRect: () => area }),
    { querySelector: () => ({ getBoundingClientRect: () => panel }) },
    { maps: { LatLng: class { constructor(lat, lng) { this.x = lng; this.y = lat; } }, Point: class { constructor(x, y) { this.x = x; this.y = y; } } } },
  );
  run({ lat: 37, lng: 127 });
  return map.getProjection().containerPointFromCoords({ x: 127, y: 37 });
}
test('데스크톱: 왼쪽 상세 패널 오른쪽의 보이는 지도 중앙에 핀 배치', () => {
  assert.deepEqual(focus(768, 540, { width: 380, left: 116, right: 496, top: 166, bottom: 674 }), { x: 582, y: 270 });
});
test('패널이 닫혔으면 지도 전체 중앙에 핀 배치', () => {
  assert.deepEqual(focus(768, 540, { width: 0 }), { x: 384, y: 270 });
});
test('좁은 화면: 패널 아래 남는 지도 중앙에 핀 배치', () => {
  assert.deepEqual(focus(366, 520, { width: 342, left: 112, right: 454, top: 162, bottom: 474 }), { x: 183, y: 422 });
});
test('지도 밖에 있는 패널은 포커스에 영향을 주지 않는다', () => {
  assert.deepEqual(focus(768, 540, { width: 380, left: 116, right: 496, top: 900, bottom: 1200 }), { x: 384, y: 270 });
});
