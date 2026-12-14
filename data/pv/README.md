# data/pv — 태양광 「발전시간 검토」의 자료

태양광 사이드바 「영업지원 → 발전시간 검토」(`/solar/yield`)가 쓰는 자료다. 계산은 `lib/pv-yield/*` 이고, 서버가 이 폴더를
한 번 읽어 둔다(`lib/pv-yield/load`). 배포 묶음에는 `next.config.mjs` 의 `outputFileTracingIncludes` 가 `/api/solar/yield` 에 싣는다.

★실행 중에 바깥 API 를 부르지 않는다★ — 검토 한 번에 쓰는 자료는 이 폴더가 전부다. PVGIS 표는 아래 스크립트로 미리 짓고 커밋한다.

근거는 「태양광 부지검토 — 발전시간·입사각·3.6h 설계 기준」 v3.0(한백 신재생사업처, 2026-12-14) 6장이다. 회사 설계기준 값은 여기가
아니라 `lib/pv-yield/design.ts` 한 곳에 있다(기획서 7장 `PV_DESIGN`).

## 파일

| 파일 | 내용 | 쓰는 곳(기획서) |
|---|---|---|
| `region_hours_15deg.csv` | 전국 · 시도 · 경기 권역 2줄 · 시군구의 15° · 정남 · 설계 기준 발전시간(h_base) | 5.2 |
| `kpx_utilization_2021_2025.csv` | 전력거래소 태양광 이용률(2021~2025) | 5.16 매입 평가 |
| `sido_points.json` | PVGIS 표의 대표점 위경도 — 시도 17곳 중 경기를 남부 · 북부로 | 6.3 |
| `capacity_weights_2022.json` | 시도별 누적 설비(kW) — 전국 평균의 가중치 | 6.2 |
| `install_factor_post1m.csv` | 설치 보정 표(줄 그늘 · 양면 · 줄 간격 — 포스트 1m 기준) | 5.4 |
| `install_factor_leveled_sloped.csv` | 완경사 가대 설치 보정 표 | 5.4 |
| `install_factor_roof_pitch.csv` | 지붕 경사 5° · 18° 의 평행형 · 인삼밭형 설치 보정 표 | 5.4 |
| `post_height_factor.csv` | 포스트 높이 보정(1m 가 아닐 때) | 5.4 |
| `local_install_rules.csv` | 지자체 설치기준(평행 의무 · 높이 · 평지붕 경사 · 주거지 이격) | 5.11 |
| `ghi_nasa_power_grid.csv` | NASA POWER 수평면 일사량 1° 격자(2001~2025 평균) | 5.16 매입 평가 |
| `transposition_pvgis.csv` | 지역별 경사면 / 수평면 일사 비(t15 · t30) | 5.16 매입 평가 |
| `hourly_irradiance_band.csv` | 권역(N · C · S · J) 대표점의 월평균 하루 시간별 일사 · 기온 | 5.17 시간대별 발전량 |
| `clipping_band.csv` | 권역 × 경사 × DC/AC 비율의 잘리는 발전량 · 최대 출력 | 5.17 시간대별 발전량 |
| `pvgis_lut.json` | 경사(14) × 방위(24) 발전량 표 — 아래 스크립트가 짓는다 | 5.3 F(β, γ) · 5.7 월별 |

## PVGIS 표 다시 짓기

```
npx tsx scripts/build-pvgis-lut.ts
```

대표점 18곳 × (경사 0° 한 번 + 13 × 24) = 5,634번 PVGIS PVcalc 를 부른다(동시 5개 · 약 45분 · 인터넷 필요). 받은 것은
`.pvgis-lut-cache.jsonl`(커밋하지 않는다 — `.gitignore`)에 한 줄씩 적어 끊겨도 이어 받는다. 다 받으면 점검한다 — 모든 지역의 15|0 ·
경사 0° 가 방위와 무관 · ±방위 대칭 5% · 월 합 ≈ 연 1% · 기획서 검산값(대전 15|0 = 1333.5 · 대전 20|0 = 1366.0 · 경기북부 12|0 = 1303.1).
못 넘으면 쓰지 않는다(`--force` 면 그래도 쓴다 — 쓰지 말 것). 2026-12-14 에 지은 표는 세 검산값과 소수 첫째 자리까지 같다.

## 지자체 기준 보강(`local_install_rules.csv`)

한 줄이 한 지역이다 — `sido` · `sigungu`, `*` 는 전체(`*,*` 는 전국 행: 법 상한). 판정은 그 시군구 · 그 시도 · 전국 행을 다 모아 가장
엄한 값을 쓴다(높이 · 경사 · 허용 오차는 작은 값, 평행 의무는 한 줄이라도 있으면). 시군구 · 시도 행이 하나도 없으면 「조례 미등록」(확인 필요 — 막지 않는다).

- 칸: `roof_parallel_required`(1 = 경사지붕 평행 의무) · `roof_parallel_tol_deg` · `roof_max_gap_m`(모듈 하단 ~ 지붕면) ·
  `roof_parallel_exempt_if_hidden`(1 = 난간 · 파라펫에 가려 안 보이면 미적용) · `roof_max_height_m` · `flat_roof_max_height_m` ·
  `flat_roof_max_tilt_deg` · `ground_max_height_m` · `residential_setback_m` · `status` · `checked`(확인한 날) · `source` · `memo`.
  빈 칸은 「그 지역에 그 기준 없음」이다.
- `residential_setback_m` 은 정보 표시만이다 — 계산에 넣지 않는다. 지붕 태양광에는 적용하지 않고(재생에너지법 시행령), 조례 값이
  전국 행의 법 상한(200m)을 넘으면 화면이 「법 상한 초과」로 짚는다.
- `status` — `law` 법령 · `verified` 조례 확인 · `partial` 일부 확인 · `secondary` 2차 자료 · `proposed` 개정 추진 · `news` 언론 보도 ·
  `survey2020` 2020 조사. 뒤의 넷은 화면에 「근거 확인 필요」가 붙는다. 조례 원문을 자치법규정보시스템에서 확인했으면 `verified` 로 올린다.
- 고친 뒤에는 `npx vitest run test/solar/pv-yield` — 기획서 9장 기대값(A~S)이 그대로인지 본다.
