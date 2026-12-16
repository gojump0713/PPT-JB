// 발표 설정 — 이 파일만 고치면 영상·뉴스 클립·모드를 바꿀 수 있습니다.
window.DECK_CONFIG = {
  autoStep: true,      // 장 안의 연출을 클릭 없이 자동 실행
  autoStepMs: 1000,    // 연출 간격(ms)
  autoNews: true,      // 뉴스가 있는 장에 들어오면 클립을 먼저 자동 재생

  // 모드별로 건너뛸 장 번호. 기본(30분)은 예비 장 19·20번을 건너뜀
  modes: {
    '30': [19, 20],
    '20': [7, 17, 19, 20],
    'full': []
  },
  defaultMode: '30',
  // 장별 배경영상: assets/video/SC-xx_bg.mp4 (없으면 그라데이션 배경으로 자동 대체)
  bgVideo: n => (n === 21 ? null : `assets/video/SC-${String(n === 22 ? 0 : n).padStart(2, '0')}_bg.mp4`),
  bgPoster: n => `assets/poster/SC-${String(n === 22 ? 0 : n).padStart(2, '0')}_bg.jpg`,
  // 장별 배경 색조(영상이 없을 때 그라데이션 색)
  hue: [220, 215, 205, 355, 350, 230, 210, 200, 225, 190, 240, 260, 200, 210, 195, 160, 220, 230, 250, 270, 185, 220, 220],
  // 장별 오버레이 농도: light / normal / heavy
  dim: { 0: 'light', 22: 'light', 6: 'heavy', 9: 'heavy', 15: 'heavy', 16: 'heavy' },
  // 뉴스 클립: slide=장 번호, start·end=재생 구간(초). 자막은 같은 이름의 .vtt
  news: [
    { id: 'N1', yt: 'sI0YNLcM8oo', noSub: true,  slide: 1, start: 0,  end: 29, credit: 'JBC전남방송 「전남광주통합특별시 교육청이 힘차게 출범합니다」' },
    { id: 'N13', yt: 'uvodkPGKwhE', slide: 3, start: 0,  end: 30, credit: 'KBS 2026.10.6 「교육용 구글 계정 7만 4천 개 비밀번호 무더기 무단 변경」' },
    { id: 'N12', yt: '4sZjtWad6kg', slide: 4, start: 0,  end: 30, credit: 'KBS 2025.6.13 「40만 학생 정보 못 지킨 전북대·이대…과징금 9억여 원」' },
    { id: 'N6', yt: 'AoYJtLyStl8',  slide: 5, start: 0,  end: 30, credit: 'KBS 2026.11.26 「일주일 업무 하루 만에…AI가 바꾼 행정」' }
  ],
  newsPath: id => `assets/news/${id}.mp4`,
  subtitlePath: id => `assets/news/${id}.vtt`
};
