export function PlayerAvatar({ color, className = '', gaze = 'center' }: { color: string; className?: string; gaze?: 'center' | 'left' | 'right' }) {
  return <span className={`player-avatar ${className}`} data-gaze={gaze} style={{ '--avatar-color': color } as React.CSSProperties} aria-hidden="true">
    <span className="avatar-eyes"><i /><i /></span>
    <span className="avatar-smile" />
  </span>;
}
