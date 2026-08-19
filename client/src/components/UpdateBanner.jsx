export default function UpdateBanner({ onRefresh, aboveTabBar }) {
  return (
    <div
      style={{
        position: "absolute",
        left: 12,
        right: 12,
        // Clear the bottom tab bar when it's on screen, so the prompt never
        // sits on top of the app's navigation.
        bottom: `calc(${aboveTabBar ? 74 : 12}px + env(safe-area-inset-bottom))`,
        zIndex: 50,
        display: "flex",
        alignItems: "center",
        gap: 10,
        background: "var(--color-ink)",
        color: "white",
        borderRadius: 14,
        padding: "12px 14px",
        boxShadow: "0 4px 16px rgba(60,40,20,0.22)",
        animation: "popIn 0.25s ease",
      }}
    >
      <span style={{ flex: 1, fontSize: 13, lineHeight: 1.45 }}>새 버전이 있어요</span>
      <button
        onClick={onRefresh}
        style={{
          flexShrink: 0,
          border: "none",
          borderRadius: 10,
          padding: "8px 14px",
          background: "var(--color-primary)",
          color: "white",
          fontSize: 13,
          fontWeight: 700,
          cursor: "pointer",
        }}
      >
        새로고침
      </button>
    </div>
  );
}
