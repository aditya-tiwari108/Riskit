export function PlayerAvatar({ color, className = '', gaze = 'center', bankrupt }: { color: string; className?: string; gaze?: 'center' | 'left' | 'right'; bankrupt?: boolean }) {
  return <span className={`player-avatar ${className}`} data-gaze={gaze} data-bankrupt={bankrupt || undefined} style={{ '--avatar-color': color } as React.CSSProperties} aria-hidden="true">
    <span className="avatar-eyes"><i /><i /></span>
    <span className="avatar-smile" />
  </span>;
}
