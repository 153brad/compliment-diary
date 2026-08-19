import { BackIcon, SmileIcon } from "./icons.jsx";

function Section({ number, title, children }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="font-gaegu" style={{ fontSize: 19, fontWeight: 700, color: "var(--color-ink)" }}>
        {number ? `${number}. ` : ""}
        {title}
      </div>
      {children}
    </div>
  );
}

function P({ children }) {
  return <div style={{ fontSize: 13.5, color: "var(--color-ink-soft)", lineHeight: 1.65 }}>{children}</div>;
}

function Bullets({ items }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {items.map((item, i) => (
        <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
          <span
            style={{
              flexShrink: 0,
              width: 5,
              height: 5,
              borderRadius: "50%",
              background: "var(--color-primary)",
              marginTop: 7,
            }}
          />
          <span style={{ fontSize: 13.5, color: "var(--color-ink-soft)", lineHeight: 1.6 }}>{item}</span>
        </div>
      ))}
    </div>
  );
}

function Callout({ children }) {
  return (
    <div
      style={{
        background: "var(--color-primary-soft)",
        color: "var(--color-primary-text)",
        borderRadius: 12,
        padding: "11px 14px",
        fontSize: 12.5,
        lineHeight: 1.6,
      }}
    >
      {children}
    </div>
  );
}

function Shot({ src, alt }) {
  return (
    <img
      src={src}
      alt={alt}
      style={{
        width: "100%",
        maxWidth: 280,
        display: "block",
        margin: "2px auto 0",
        borderRadius: 20,
        border: "1.5px solid var(--color-border)",
        boxShadow: "0 4px 16px rgba(60,40,20,0.1)",
      }}
    />
  );
}

function Divider() {
  return <div style={{ borderTop: "1px solid var(--color-border-soft)" }} />;
}

export default function GuidePage({ onBack }) {
  return (
    <div className="app-scroll" style={{ flex: 1, overflowY: "auto" }}>
      <div style={{ padding: "8px 24px 40px", display: "flex", flexDirection: "column", gap: 26 }}>
        <button
          onClick={onBack}
          style={{ alignSelf: "flex-start", border: "none", background: "transparent", padding: 8, marginLeft: -8, cursor: "pointer" }}
        >
          <BackIcon />
        </button>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 10 }}>
          <SmileIcon size={72} />
          <div className="font-gaegu" style={{ fontWeight: 700, fontSize: 24, color: "var(--color-ink-soft)" }}>
            칭찬 일기 사용법
          </div>
          <P>
            하루에 딱 세 가지만 적으면 돼요.
            <br />
            <b>오늘 잘한 일 하나, 참은 것 하나, 나에게 해주고 싶은 말 하나.</b>
            <br />
            <br />
            혼자 써도 좋고, 친구들과 그룹을 만들어서 서로의 칭찬을 응원해줘도 좋아요.
            <br />
            지금부터 순서대로 따라 하면서 알려드릴게요 🙂
          </P>
        </div>

        <Divider />

        <Section number={1} title="처음 열면 나오는 화면">
          <P>앱에 처음 들어오면 이렇게 세 가지 선택지가 보여요.</P>
          <Shot src="/manual-images/01-onboarding.png" alt="온보딩 화면" />
          <Bullets
            items={[
              <><b>새 그룹 만들고 친구 초대하기</b> — 내가 그룹장이 되어서 친구들을 초대할 때</>,
              <><b>초대 코드로 참여하기</b> — 친구가 이미 만든 그룹에 코드로 들어갈 때</>,
              <><b>일단 혼자 써볼게요</b> — 그룹 없이 나 혼자 조용히 쓰고 싶을 때</>,
              <><b>코드로 복구하기</b> — 예전에 쓰던 기록이 있는데, 휴대폰을 바꿨거나 앱을 새로 설치했을 때 (자세한 건 8번 참고)</>,
            ]}
          />
          <P>어느 쪽을 눌러도 로그인·회원가입 같은 건 없어요. 이름만 적으면 바로 시작이에요.</P>
        </Section>

        <Divider />

        <Section number={2} title="그룹 만들기 (그룹장이라면)">
          <P>
            <b>"새 그룹 만들고 친구 초대하기"</b>를 누르면 이 화면이 나와요.
          </P>
          <Shot src="/manual-images/02-group-create-form.png" alt="그룹 만들기 화면" />
          <Bullets
            items={[
              <><b>그룹 이름</b>을 적어주세요 (예: "우리 칭찬 클럽")</>,
              <><b>내 이름</b>도 적어주세요</>,
              <><b>그룹 만들기</b> 버튼을 눌러주세요</>,
            ]}
          />
          <P>그러면 이렇게 초대 코드가 나와요.</P>
          <Shot src="/manual-images/02b-group-created.png" alt="그룹 생성 완료 화면" />
          <P>이 6자리 코드를 친구들에게 카톡이나 문자로 보내주시면 돼요. "시작하기"를 누르면 바로 앱 사용을 시작할 수 있어요.</P>
          <Callout>💡 코드는 나중에 프로필 화면에서도 다시 확인할 수 있으니, 지금 못 챙겨도 걱정 마세요.</Callout>
        </Section>

        <Divider />

        <Section number={3} title="초대 코드로 참여하기 (초대받은 친구라면)">
          <P>
            그룹장에게 코드를 받았다면, 온보딩 화면에서 <b>"초대 코드로 참여하기"</b>를 눌러주세요.
          </P>
          <Shot src="/manual-images/03-join-code-form.png" alt="초대 코드 입력 화면" />
          <Bullets
            items={[
              <>받은 <b>초대 코드</b>를 입력해주세요</>,
              <><b>내 이름</b>을 적어주세요</>,
              <><b>참여하기</b>를 누르면 끝!</>,
            ]}
          />
          <P>바로 그룹에 합류해서 친구들과 같은 화면을 보게 돼요.</P>
          <Callout>💡 나중에 다른 그룹에 추가로 들어가고 싶으면, 지금 그룹에서 나가지 않아도 돼요. 한 사람이 여러 그룹에 동시에 속할 수 있어요 (8번 참고).</Callout>
        </Section>

        <Divider />

        <Section number={4} title="오늘의 칭찬 쓰기">
          <P>앱에 들어오면 가장 먼저 보이는 작성 화면이에요. 여기서 매일의 칭찬을 적어요.</P>
          <Shot src="/manual-images/04-write-filled.png" alt="작성 화면 - 입력 상태" />
          <Bullets
            items={[
              <><b>하나</b> — 오늘 잘한 일</>,
              <><b>둘</b> — 오늘 참은 것</>,
              <><b>셋</b> — 나에게 해주고 싶은 한마디</>,
            ]}
          />
          <P style={{ fontWeight: 700 }}>팁</P>
          <Bullets
            items={[
              "세 개를 다 안 채워도 저장할 수 있어요. 1~2개만 적어도 괜찮아요 — 나중에 더 채우면 돼요.",
              "각 항목 위에 있는 🗑 아이콘을 누르면 그 항목만 지울 수 있고, 📷 아이콘을 누르면 손글씨로 쓴 노트를 사진으로 찍어서 자동으로 글자를 채워 넣을 수 있어요 (OCR 인식).",
              <>세 개를 전부 채우고 저장하면 축하 화면이 뜨고, 상단의 <b>"총 N일 기록"</b> 배지에 하루가 더해져요. 이건 연속 출석이 아니라 지금까지 칭찬을 적은 날의 총합이에요 — 하루 빠졌다고 처음부터 다시 시작하는 게 아니니 부담 갖지 않으셔도 돼요.</>,
              "그룹에 속해있다면 화면 아래에 친구들의 오늘 진행 상황도 살짝 보여요.",
            ]}
          />
        </Section>

        <Divider />

        <Section number={5} title="친구 현황 보기">
          <P>하단 탭의 현황을 누르면, 우리 그룹 친구들이 오늘 얼마나 썼는지 한눈에 볼 수 있어요.</P>
          <Shot src="/manual-images/05-friends.png" alt="친구 현황 화면" />
          <Bullets
            items={[
              "완료 / 작성 중 / 미시작 인원이 상단에 요약돼서 나와요",
              '각 친구 옆에 "총 N일"이 붙어있는데, 그 친구가 지금까지 칭찬 일기를 쓴 총 날짜 수예요',
            ]}
          />
          <P>친구가 아직 안 썼다고 재촉하지 말고, 그냥 조용히 응원해주세요 :)</P>
        </Section>

        <Divider />

        <Section number={6} title="친구 칭찬 피드 보기">
          <P>하단 탭의 피드에서는 친구들이 오늘(또는 다른 날) 적은 칭찬 내용을 직접 읽을 수 있어요.</P>
          <Shot src="/manual-images/06-feed.png" alt="피드 화면" />
          <Bullets
            items={[
              "상단의 ◀ 오늘 ▶ 화살표로 다른 날짜의 피드도 넘겨볼 수 있어요 (미래 날짜는 볼 수 없어요)",
              "세 항목을 다 채운 친구의 글에는 하트로 반응을 남길 수 있어요",
              '글이 길면 "더보기"를 눌러서 전체 내용을 볼 수 있어요',
              "아직 다 못 쓴 친구는 내용 없이 살짝 티만 나요 (완료 전까지는 안 보여요)",
            ]}
          />
        </Section>

        <Divider />

        <Section number={7} title="내 기록 보관함 보기">
          <P>하단 탭의 보관함에서는 내가 지금까지 쓴 모든 칭찬 일기를 달력으로 확인할 수 있어요.</P>
          <Shot src="/manual-images/07-archive.png" alt="보관함 화면" />
          <Bullets
            items={[
              "초록/노란 점이 있는 날짜가 내가 뭔가 적은 날이에요",
              "날짜를 누르면 그날 적었던 세 항목을 다시 볼 수 있어요",
              "상단의 ◀ ▶ 화살표로 지난 달, 지지난 달까지 전부 넘겨볼 수 있어요",
              '"수정" 버튼을 누르면 지난 기록도 고치거나 지울 수 있어요 — 오타를 고치거나, 그날 못 쓴 항목을 나중에 채워도 돼요',
            ]}
          />
        </Section>

        <Divider />

        <Section number={8} title="프로필 — 그룹 관리 & 계정 복구">
          <P>우측 상단의 동그란 프로필 아이콘을 누르면 이 화면이 나와요.</P>
          <Shot src="/manual-images/08-profile.png" alt="프로필 화면" />
          <Bullets
            items={[
              <><b>저녁마다 알림받기</b> — 켜두면 잊지 않고 쓸 수 있어요</>,
              <><b>내 계정 코드 보기</b> — 다른 휴대폰으로 바꾸거나 앱을 지웠다 다시 깔았을 때, 이 코드로 예전 기록을 그대로 불러올 수 있어요. 한 번 확인해서 어딘가에 꼭 저장해두시길 추천해요.</>,
              <><b>내 그룹 목록</b> — 지금 어떤 그룹들에 속해있는지 보여줘요. 그룹을 눌러서 다른 그룹으로 전환할 수 있어요</>,
              <><b>새 그룹 만들기 / 초대 코드로 참여</b> — 지금 그룹을 나가지 않고도 새로운 그룹에 더 들어갈 수 있어요</>,
              <><b>그룹 나가기</b> — 그룹에서만 나가는 거고, 내가 썼던 칭찬 일기는 절대 사라지지 않아요. 보관함에서 계속 볼 수 있어요</>,
            ]}
          />
        </Section>

        <Divider />

        <Section title="마지막 팁 — 홈 화면에 앱처럼 추가하기">
          <P>이 앱은 홈 화면에 추가하면 진짜 앱처럼 아이콘이 생기고 전체화면으로 실행돼요.</P>
          <Bullets
            items={[
              <><b>아이폰(Safari)</b>: 공유 버튼 → "홈 화면에 추가"</>,
              <><b>안드로이드(Chrome)</b>: 오른쪽 위 메뉴(⋮) → "홈 화면에 추가" 또는 "앱 설치"</>,
            ]}
          />
          <P>한 번 추가해두면 앱이 자동으로 최신 버전을 받아와요. 화면 아래에 "새 버전이 있어요" 알림이 뜨면 새로고침 버튼만 눌러주시면 돼요.</P>
        </Section>

        <div className="font-gaegu" style={{ textAlign: "center", fontSize: 16, fontWeight: 700, color: "var(--color-primary-text)", marginTop: 4 }}>
          그럼 오늘부터 나에게 칭찬 세 가지, 시작해볼까요? 🌤️
        </div>
      </div>
    </div>
  );
}
