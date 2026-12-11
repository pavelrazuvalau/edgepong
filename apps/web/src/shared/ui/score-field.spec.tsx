import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ScoreField } from './score-field';

function Harness({
  initial = null,
  max = 99,
  onComplete,
}: {
  initial?: number | null;
  max?: number;
  onComplete?: () => void;
}) {
  const [value, setValue] = useState<number | null>(initial);
  return (
    <ScoreField
      label="Ana score"
      value={value}
      onChange={setValue}
      max={max}
      {...(onComplete ? { onComplete } : {})}
    />
  );
}

const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Ana score' });
const type = (raw: string) => fireEvent.change(field(), { target: { value: raw } });

describe('ScoreField', () => {
  it('is a numeric-keyboard textbox named by its label', () => {
    render(<Harness />);
    expect(field()).toHaveAttribute('inputmode', 'numeric');
  });

  it('shows the value and empty for null', () => {
    const { rerender } = render(
      <ScoreField label="Ana score" value={7} onChange={vi.fn()} max={99} />,
    );
    expect(field()).toHaveValue('7');
    rerender(<ScoreField label="Ana score" value={null} onChange={vi.fn()} max={99} />);
    expect(field()).toHaveValue('');
  });

  it('a single digit does not complete ("1" may become "11")', () => {
    const onComplete = vi.fn();
    render(<Harness onComplete={onComplete} />);
    type('1');
    expect(field()).toHaveValue('1');
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('completes after two digits', () => {
    const onComplete = vi.fn();
    render(<Harness onComplete={onComplete} />);
    type('1');
    type('11');
    expect(field()).toHaveValue('11');
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('completes on blur with a value after a single digit', () => {
    const onComplete = vi.fn();
    render(<Harness onComplete={onComplete} />);
    type('7');
    expect(onComplete).not.toHaveBeenCalled();
    fireEvent.blur(field());
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('does not complete again on the blur that follows a two-digit completion', () => {
    const onComplete = vi.fn();
    render(<Harness onComplete={onComplete} />);
    type('21');
    fireEvent.blur(field());
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('does not complete on blur when empty', () => {
    const onComplete = vi.fn();
    render(<Harness onComplete={onComplete} />);
    fireEvent.blur(field());
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('accepts 0 and max', () => {
    render(<Harness />);
    type('0');
    expect(field()).toHaveValue('0');
    type('99');
    expect(field()).toHaveValue('99');
  });

  it('rejects non-digits', () => {
    render(<Harness initial={5} />);
    type('5a');
    type('-1');
    type('1.5');
    type(' ');
    expect(field()).toHaveValue('5');
  });

  it('rejects three digits and values above max', () => {
    const onComplete = vi.fn();
    render(<Harness initial={5} max={30} onComplete={onComplete} />);
    type('100');
    expect(field()).toHaveValue('5');
    type('31');
    expect(field()).toHaveValue('5');
    expect(onComplete).not.toHaveBeenCalled();
    type('30');
    expect(field()).toHaveValue('30');
  });

  it('clearing gives null', () => {
    const onChange = vi.fn();
    render(<ScoreField label="Ana score" value={11} onChange={onChange} max={99} />);
    type('');
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('works without onComplete', () => {
    render(<Harness />);
    type('11');
    fireEvent.blur(field());
    expect(field()).toHaveValue('11');
  });

  it('can hide its label visually and keep it as the accessible name', () => {
    render(<ScoreField label="Ana score" value={null} onChange={vi.fn()} max={99} labelHidden />);
    expect(screen.getByText('Ana score')).toHaveClass('sr-only');
    expect(field()).toBeInTheDocument();
  });

  it('marks itself invalid and points to the message that explains it', () => {
    render(
      <>
        <ScoreField label="Ana score" value={10} onChange={vi.fn()} max={99} errorId="why" />
        <p id="why">Game 1 is not possible</p>
      </>,
    );
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(field()).toHaveAccessibleDescription('Game 1 is not possible');
  });
});
