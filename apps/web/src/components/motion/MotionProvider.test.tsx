import { render, screen, waitFor } from '@testing-library/react';
import { m } from 'motion/react';
import { describe, expect, it } from 'vitest';
import { MotionProvider } from './MotionProvider';

describe('MotionProvider', () => {
  it('loads the animation engine lazily and runs m.* animations to the end', async () => {
    render(
      <MotionProvider>
        <m.div data-testid="box" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          Hello
        </m.div>
      </MotionProvider>,
    );

    const box = screen.getByTestId('box');
    expect(box).toHaveTextContent('Hello');
    // Once the features chunk is in, the animation runs (instantly in tests).
    await waitFor(() => expect(box).toHaveStyle({ opacity: '1' }));
  });
});
