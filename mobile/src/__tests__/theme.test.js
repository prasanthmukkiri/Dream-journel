// Smoke test — proves the Jest setup runs and the design tokens are intact.
import { colors, spacing, fontSize } from '../utils/theme';

describe('theme tokens', () => {
  it('exposes a color palette with the keys screens rely on', () => {
    for (const key of ['background', 'text', 'accent', 'glow', 'card', 'border']) {
      expect(typeof colors[key]).toBe('string');
      expect(colors[key]).toMatch(/^(#|rgba)/);
    }
  });

  it('exposes a numeric spacing + font scale', () => {
    expect(spacing.md).toBeGreaterThan(0);
    expect(fontSize.lg).toBeGreaterThan(fontSize.sm);
  });
});
