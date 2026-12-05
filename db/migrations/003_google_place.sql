-- Google Places 연결: 약관상 계속 저장해도 되는 장소 id 와, 못 찾았을 때 다시 찾지 않도록 확인한 시각
alter table places add column google_place_id text;
alter table places add column google_checked_at timestamptz;
