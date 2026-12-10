# 1~2일 스윙 종목 스캐너 (KIS API + Netlify)

## 배포 (5분)
1. 한국투자증권 KIS Developers에서 앱키/시크릿 발급 (실전투자용)
2. 이 폴더를 GitHub에 올리고 Netlify에서 Import
3. Netlify > Site settings > Environment variables 에 3개 등록
   - KIS_APPKEY
   - KIS_APPSECRET
   - APP_PASSWORD  (사이트 접속 비밀번호, 본인만 아는 값)
4. 재배포 후 사이트에서 비밀번호 입력 → "지금 스캔"

## 주의
- 키는 서버 함수에만 있습니다. index.html에 절대 넣지 마세요.
- 장 마감 후(15:40~) 실행하세요. 장중 실행하면 오늘 봉이 미완성입니다.
- 이 코드는 KIS API 문서 기준으로 작성했으나 실제 키로 테스트하지 못했습니다.
  오류 시 화면에 나오는 메시지(tr_id / msg1)를 그대로 알려주세요.
- 성장성(재무)은 자동화하지 않았습니다. 후보 종목의 실적/공시는 직접 확인하세요.
