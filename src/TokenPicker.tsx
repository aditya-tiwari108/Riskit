import { ArrowRight, Check } from 'lucide-react';
import { tokens, type TokenId } from './game/tokens';

type Props = {
  selected: TokenId; taken: ReadonlySet<TokenId>; busy: boolean; initial: string;
  onSelect: (token: TokenId) => void; onConfirm: () => void; onCancel?: () => void;
};

export function TokenPicker({ selected, taken, busy, initial, onSelect, onConfirm, onCancel }: Props) {
  const token = tokens.find((item) => item.id === selected)!;
  return <section className="appearance-picker" aria-labelledby="appearance-title">
    <div className="appearance-preview" style={{ '--piece': token.color } as React.CSSProperties} aria-hidden="true">
      <span className="appearance-piece"><span>{initial}</span></span>
    </div>
    <div className="appearance-controls">
      <h1 id="appearance-title">Choose your token</h1>
      <fieldset className="appearance-options" disabled={busy}>
        <legend className="sr-only">Token color</legend>
        {tokens.map((option) => <label key={option.id} title={taken.has(option.id) ? `${option.name} is taken` : option.name} style={{ '--piece': option.color } as React.CSSProperties}>
          <input type="radio" name="room-token" value={option.id} checked={selected === option.id} disabled={taken.has(option.id)} onChange={() => onSelect(option.id)} />
          <span className="appearance-swatch"><Check size={16} aria-hidden="true" /><span className="sr-only">{option.name}{taken.has(option.id) ? ', taken' : ''}</span></span>
        </label>)}
      </fieldset>
      <p className="appearance-caption">{token.name}</p>
      <div className="appearance-actions">
        {onCancel && <button className="outline-button" disabled={busy} onClick={onCancel}>Cancel</button>}
        <button className="primary" disabled={busy} onClick={onConfirm}>{onCancel ? 'Save token' : 'Enter lobby'} <ArrowRight size={17} aria-hidden="true" /></button>
      </div>
    </div>
  </section>;
}
