import React from 'react';
import {Animated, Text} from 'react-native';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import {Reveal} from './Reveal';

// The value a section hands to what is inside it.
function renderReveal(props: {visibleBottom: number; reduceMotion?: boolean; onMeasure?: (y: number) => void}) {
  let progress: Animated.Value | undefined;
  const view = render(
    <Reveal visibleBottom={props.visibleBottom} reduceMotion={props.reduceMotion ?? true} onMeasure={props.onMeasure}>
      {value => {
        progress = value;
        return <Text testID="inside">{'card'}</Text>;
      }}
    </Reveal>,
  );
  const read = () => (progress as unknown as {__getValue: () => number}).__getValue();
  const layout = (y: number) =>
    act(() => {
      fireEvent(screen.getByTestId('inside').parent!.parent!, 'layout', {nativeEvent: {layout: {x: 0, y, width: 390, height: 300}}});
    });
  return {view, read, layout};
}

describe('Reveal', () => {
  it('holds a section back until it has been laid out and has scrolled into view', () => {
    const onMeasure = jest.fn();
    const {view, read, layout} = renderReveal({visibleBottom: 844, onMeasure});
    expect(screen.getByText('card')).toBeTruthy();
    expect(read()).toBe(0);

    // Laid out below the fold: still waiting.
    layout(1200);
    expect(onMeasure).toHaveBeenCalledWith(1200);
    expect(read()).toBe(0);

    // Scrolled far enough: it plays (finished at once with Reduce Motion).
    view.rerender(
      <Reveal visibleBottom={1400} reduceMotion>
        {() => <Text testID="inside">{'card'}</Text>}
      </Reveal>,
    );
    expect(read()).toBe(1);
  });

  it('plays at once for a section that is on screen from the start', () => {
    const {read, layout} = renderReveal({visibleBottom: 844});
    layout(120);
    expect(read()).toBe(1);
  });
});
