export function PlayerAvatar({ color, className = '', gaze = 'center', bankrupt }: { color: string; className?: string; gaze?: 'center' | 'left' | 'right'; bankrupt?: boolean }) {
  return <span className={`player-avatar ${className}`} data-gaze={gaze} data-bankrupt={bankrupt || undefined} style={{ '--avatar-color': color } as React.CSSProperties} aria-hidden="true">
    <span className="avatar-eyes"><i /><i /></span>
    {bankrupt ? (
      <svg className="avatar-mouth" viewBox="0 0 44 36" fill="none" stroke="#341e32" strokeWidth="3" strokeLinecap="round">
        <path d="M17 6 36 3l4 16c3 15-15 19-19 6Z" fill="#ff7187" strokeLinejoin="round" />
        <path d="m26 6 2 9" stroke="#c63158" strokeWidth="2.5" />
        <path d="M3 9Q17 4 41 3" strokeWidth="5" />
      </svg>
    ) : <span className="avatar-smile" />}
  </span>;
}
