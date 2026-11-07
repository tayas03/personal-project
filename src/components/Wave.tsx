// 청록 헤더 아래 물결 모양 경계
export default function Wave({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1440 60"
      preserveAspectRatio="none"
      className={`block h-10 w-full ${className}`}
      aria-hidden="true"
    >
      <path
        fill="var(--color-tide)"
        d="M0,0 L1440,0 L1440,24 C1200,60 960,0 720,24 C480,48 240,0 0,30 Z"
      />
    </svg>
  )
}
