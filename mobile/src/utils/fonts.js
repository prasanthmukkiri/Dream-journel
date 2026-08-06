// ─────────────────────────────────────────────────────────────────────────
//  Global body font — the mobile equivalent of the web `body { font-family:
//  Manrope }`. React Native has no cascading default font, so we patch the host
//  Text / TextInput render to inject Manrope as the BASE family.
//
//  Two things make this safe:
//   1. If a component already sets its own fontFamily (e.g. a Fraunces heading),
//      we leave it completely alone — the explicit family always wins.
//   2. Manrope ships as one file per weight under distinct family names, so a
//      bare `fontWeight: '700'` can't bolden a single-weight family on Android.
//      We read the requested weight and pick the matching Manrope face, so the
//      type hierarchy that screens already express via fontWeight is preserved.
// ─────────────────────────────────────────────────────────────────────────
import React from 'react';
import { Text, TextInput, StyleSheet } from 'react-native';
import { fonts } from './theme';

const WEIGHT_TO_MANROPE = {
  '100': 'Manrope_200ExtraLight', '200': 'Manrope_200ExtraLight',
  '300': 'Manrope_300Light',
  '400': 'Manrope_400Regular', normal: 'Manrope_400Regular',
  '500': 'Manrope_500Medium',
  '600': 'Manrope_600SemiBold',
  '700': 'Manrope_700Bold', bold: 'Manrope_700Bold',
  '800': 'Manrope_800ExtraBold', '900': 'Manrope_800ExtraBold',
};

function patch(Component) {
  if (!Component || Component.__halluneFontPatched) return;
  const original = Component.render;
  if (typeof original !== 'function') return;
  Component.__halluneFontPatched = true;
  Component.render = function render(...args) {
    const el = original.apply(this, args);
    const flat = StyleSheet.flatten(el.props.style) || {};
    if (flat.fontFamily) return el; // explicit family (Fraunces, monospace…) untouched
    const family = WEIGHT_TO_MANROPE[String(flat.fontWeight ?? '400')] || fonts.body;
    // Base family goes first so the component's own style still wins on everything else.
    return React.cloneElement(el, { style: [{ fontFamily: family }, el.props.style] });
  };
}

let installed = false;
export function installGlobalFont() {
  if (installed) return;
  installed = true;
  patch(Text);
  patch(TextInput);
}
