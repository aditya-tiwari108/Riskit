import { ArrowRight, Check } from 'lucide-react';
import { tokens, type TokenId } from './game/tokens';
import { PlayerAvatar } from './PlayerAvatar';
import { ThemeChoices } from './ThemePicker';

type Props = {
  selected: TokenId; taken: ReadonlySet<TokenId>; busy: boolean;
  onSelect: (token: TokenId) => void; onConfirm: () => void; onCancel?: () => void;
};

export function TokenPicker({ selected, taken, busy, onSelect, onConfirm, onCancel }: Props) {
  return <section className="appearance-picker" aria-labelledby="appearance-title">
    <div className="appearance-controls">
      <h1 id="appearance-title">Choose your token</h1>
      <fieldset className="appearance-options" disabled={busy}>
        <legend className="sr-only">Token color</legend>
        {tokens.map((option) => <label key={option.id} title={taken.has(option.id) ? `${option.name} is taken` : option.name} style={{ '--piece': option.color } as React.CSSProperties}>
          <input type="radio" name="room-token" value={option.id} checked={selected === option.id} disabled={taken.has(option.id)} onChange={() => onSelect(option.id)} />
          <span className="appearance-swatch">
            {selected === option.id && <PlayerAvatar color={option.color} />}
            <span className="sr-only">{option.name}{taken.has(option.id) ? ', taken' : ''}</span>
          </span>
        </label>)}
      </fieldset>
      {!onCancel && <ThemeChoices />}
      <div className="appearance-actions">
        {onCancel && <button className="outline-button" disabled={busy} onClick={onCancel}>Cancel</button>}
        <button className="primary" disabled={busy} onClick={onConfirm}>{onCancel ? <Check size={17} aria-hidden="true" /> : <ArrowRight size={17} aria-hidden="true" />}{onCancel ? 'Save token' : 'Enter lobby'}</button>
      </div>
    </div>
  </section>;
}
