import { CameraIcon, StreakIcon, SunburstIcon, TrashIcon } from "./icons.jsx";

const FIELDS = [
  { key: "doneWell", label: "하나" },
  { key: "endured", label: "둘" },
  { key: "wordToMe", label: "셋" },
];

const RING_COLOR = {
  done: "var(--color-green)",
  writing: "var(--color-yellow)",
  none: "oklch(85% 0.01 70)",
};

export default function WriteScreen({
  diary,
  totalDays,
  todayLabel,
  loadState,
  onRetryLoad,
  dayRolledOver,
  showCelebration,
  partialSaveNotice,
  members,
  saving,
  saveDisabled,
  onFieldInput,
  onFieldDelete,
  onOpenCamera,
  onSaveDiary,
  onCloseCelebration,
}) {
  if (showCelebration) {
    return (
      <div
        style={{
          padding: "40px 30px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: 14,
          animation: "popIn 0.5s ease",
        }}
      >
        <SunburstIcon />
        <div className="font-gaegu" style={{ fontSize: 26, fontWeight: 700, color: "var(--color-ink)" }}>
          오늘도 애썼어요
        </div>
        <div style={{ fontSize: 14, color: "var(--color-muted)", lineHeight: 1.6 }}>
          세 가지 칭찬을 모두 적었어요.
          <br />
          지금까지 총 {totalDays}일 기록했어요 :)
        </div>
        <button
          onClick={onCloseCelebration}
          style={{ marginTop: 10, border: "none", borderRadius: 16, padding: "14px 44px", background: "var(--color-primary)", color: "white", fontSize: 15, fontWeight: 700, cursor: "pointer" }}
        >
          확인
        </button>
      </div>
    );
  }

  // Until today's entry has actually arrived, the boxes stay locked: typing
  // into an unloaded screen could be wiped or saved over what's stored.
  const locked = loadState !== "ready";

  return (
    <div style={{ padding: "14px 22px 90px", display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 14.5, color: "var(--color-muted-2)", fontWeight: 500 }}>{todayLabel}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 5, background: "var(--color-primary-soft)", padding: "6px 12px", borderRadius: 20 }}>
          <StreakIcon size={15} fill="filled" />
          <span style={{ fontSize: 13, fontWeight: 700, color: "var(--color-primary-text)" }}>총 {totalDays}일 기록</span>
        </div>
      </div>

      {loadState === "loading" && (
        <div role="status" style={noticeStyle}>
          <span style={spinnerStyle} />
          <span>
            오늘 기록을 불러오는 중이에요.
            <br />
            오랜만에 열면 1분쯤 걸릴 수 있어요.
          </span>
        </div>
      )}

      {loadState === "error" && (
        <div role="alert" style={{ ...noticeStyle, background: "oklch(96% 0.04 30)", color: "oklch(42% 0.12 30)" }}>
          <span style={{ flex: 1 }}>
            오늘 기록을 불러오지 못했어요.
            <br />
            적어둔 기록은 그대로 있으니 걱정 마세요.
          </span>
          <button
            onClick={onRetryLoad}
            style={{ flexShrink: 0, border: "none", borderRadius: 10, padding: "10px 14px", background: "var(--color-primary)", color: "white", fontSize: 13, fontWeight: 700, cursor: "pointer" }}
          >
            다시 시도
          </button>
        </div>
      )}

      {dayRolledOver && !locked && (
        <div role="status" style={noticeStyle}>
          <span>날짜가 바뀌었어요. 지금 쓰던 글은 위에 적힌 날짜의 기록으로 저장돼요.</span>
        </div>
      )}

      {FIELDS.map(({ key, label }) => (
        <div key={key} style={{ display: "flex", flexDirection: "column", gap: 8, opacity: locked ? 0.5 : 1 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: "var(--color-ink)" }}>{label}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {diary[key].text && (
                <button
                  onClick={() => onFieldDelete(key)}
                  aria-label={`${label} 삭제`}
                  style={{
                    border: "none",
                    background: "oklch(95.5% 0.02 75)",
                    width: 32,
                    height: 32,
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  <TrashIcon size={15} color="var(--color-muted-2)" />
                </button>
              )}
              <button
                onClick={() => onOpenCamera(key)}
                disabled={locked}
                aria-label={`${label} 사진으로 채우기`}
                style={{
                  border: "none",
                  background: "oklch(95.5% 0.02 75)",
                  width: 32,
                  height: 32,
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <CameraIcon size={16} color="var(--color-muted-2)" />
              </button>
            </div>
          </div>
          {diary[key].fromPhoto && (
            <div style={{ fontSize: 11, color: "var(--color-photo-badge)", display: "flex", alignItems: "center", gap: 4 }}>
              <PhotoBadgeSquare />
              노트 사진에서 작성
            </div>
          )}
          <textarea
            value={diary[key].text}
            onChange={(e) => onFieldInput(key, e)}
            disabled={locked}
            maxLength={2000}
            placeholder="사소해도 좋아요, 오늘 잘 한 일을 적어보세요."
            style={{
              minHeight: 92,
              border: diary[key].fromPhoto ? "1.5px solid oklch(78% 0.08 40)" : "1.5px solid var(--color-border)",
              borderRadius: 14,
              padding: "13px 14px",
              fontSize: 16,
              lineHeight: 1.6,
              color: "var(--color-ink)",
              resize: "none",
              outline: "none",
              background: diary[key].fromPhoto ? "oklch(97.5% 0.02 85)" : "white",
            }}
          />
        </div>
      ))}

      <button
        onClick={onSaveDiary}
        disabled={saveDisabled}
        style={{
          border: "none",
          borderRadius: 16,
          padding: 15,
          fontSize: 15,
          fontWeight: 700,
          color: "white",
          background: saveDisabled ? "oklch(85% 0.02 60)" : "var(--color-primary)",
          cursor: saveDisabled ? "default" : "pointer",
        }}
      >
        {saving ? "저장하는 중..." : dayRolledOver ? "저장하기" : "오늘의 칭찬 저장하기"}
      </button>

      {partialSaveNotice && (
        <div style={{ fontSize: 12.5, color: "var(--color-primary-text)", textAlign: "center", marginTop: -8 }}>
          저장했어요. 나머지도 채우면 완료로 기록돼요!
        </div>
      )}

      {members.length > 0 && (
      <div style={{ marginTop: 6, borderTop: "1px solid var(--color-border-soft)", paddingTop: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--color-muted-2)", marginBottom: 10 }}>친구들의 오늘 진행 현황</div>
        <div style={{ display: "flex", gap: 16, overflowX: "auto" }}>
          {members.map((f) => {
            const dash = Math.round((f.ringProgress ?? 0) * 113);
            return (
              <div key={f.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flexShrink: 0 }}>
                <div style={{ position: "relative", width: 50, height: 50 }}>
                  <svg viewBox="0 0 44 44" width="50" height="50" style={{ transform: "rotate(-90deg)" }}>
                    <circle cx="22" cy="22" r="18" fill="none" stroke="oklch(93% 0.015 70)" strokeWidth="4" />
                    <circle
                      cx="22"
                      cy="22"
                      r="18"
                      fill="none"
                      stroke={RING_COLOR[f.status]}
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={`${dash} 113`}
                    />
                  </svg>
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 13,
                      fontWeight: 700,
                      color: f.avatarColor,
                      background: f.avatarBg,
                      borderRadius: "50%",
                      width: 36,
                      height: 36,
                      margin: "auto",
                      top: 0,
                      bottom: 0,
                      left: 0,
                      right: 0,
                    }}
                  >
                    {f.initial}
                  </div>
                </div>
                <div style={{ fontSize: 11, color: "var(--color-muted-2)" }}>{f.name}</div>
              </div>
            );
          })}
        </div>
      </div>
      )}
    </div>
  );
}

const noticeStyle = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  background: "var(--color-yellow-bg)",
  color: "var(--color-ink-soft)",
  borderRadius: 14,
  padding: "13px 14px",
  fontSize: 13.5,
  lineHeight: 1.55,
};

const spinnerStyle = {
  flexShrink: 0,
  width: 18,
  height: 18,
  border: "3px solid oklch(90% 0.02 60)",
  borderTopColor: "var(--color-primary)",
  borderRadius: "50%",
  animation: "spin 0.8s linear infinite",
};

function PhotoBadgeSquare() {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12">
      <rect x="3" y="7" width="18" height="13" rx="2" fill="none" stroke="var(--color-photo-badge)" strokeWidth="2" />
    </svg>
  );
}
