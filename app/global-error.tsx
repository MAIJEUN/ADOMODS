"use client"

// Shown when a page can't be made at all (e.g. the mod sources are down before a page was ever cached), so
// without the layout, its styles or the language setting
export default function GlobalError() {
  return (
    <html lang="ko">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          padding: 16,
          textAlign: "center",
          background: "#0a0a0a",
          color: "#fafafa",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <title>오류 발생 - ADOMODS</title>
        <h1 style={{ fontSize: 24, margin: 0 }}>페이지를 불러오지 못했습니다</h1>
        <p style={{ margin: 0, color: "#a1a1a1" }}>
          잠시 후 다시 시도해주세요.
          <br />
          Couldn&apos;t load this page. Please try again in a moment.
        </p>
        <p style={{ margin: 0 }}>
          {/* Plain links: a full load, since nothing of the app is running here */}
          <a href="" style={{ color: "inherit", marginRight: 16 }}>
            다시 시도 / Retry
          </a>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" style={{ color: "inherit" }}>
            ADOMODS
          </a>
        </p>
      </body>
    </html>
  )
}
