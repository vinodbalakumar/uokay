import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { breakpoints, colors, gradients, inputs, modals, navigation, radius, sizes, spacing, typography } from "../src/theme.ts";

test("theme exposes the approved UOkay pink, blue, and light surfaces", () => {
  assert.equal(colors.primary, "#EC008C");
  assert.equal(colors.primaryButton, "#C60076");
  assert.equal(colors.primaryPressed, "#AD0068");
  assert.equal(colors.primaryDisabled, "#E895C0");
  assert.equal(colors.secondary, "#1683FF");
  assert.equal(colors.secondaryPressed, "#0065D6");
  assert.equal(colors.accent, "#A855F7");
  assert.equal(colors.background, "#FFFCFA");
  assert.equal(colors.surface, "#FFFFFF");
  assert.equal(colors.textPrimary, "#111B35");
  assert.equal(colors.textSecondary, "#64748B");
  assert.equal(colors.textMuted, "#64748B");
  assert.equal(colors.splashBackground, "#080B20");
  assert.equal(colors.pinkSurface, "#FCE5F1");
  assert.equal(colors.blueSurface, "#E6F0FF");
  assert.equal(colors.lavenderSurface, "#F1EBFC");
  assert.equal(colors.border, "#EEEAF3");
  assert.equal(colors.inputBorder, "#E2E8F0");
  assert.equal(colors.inputFocused, "#EC008C");
  assert.equal(colors.errorSurface, "#FEF2F2");
  assert.equal(colors.errorBorder, "#FECACA");
  assert.equal(colors.successSurface, "#F0FDF4");
  assert.deepEqual(colors.brandGradient, ["#EC008C", "#A855F7", "#1683FF"]);
});

test("audio and video use the system's pink and blue accents", () => {
  assert.equal(colors.primary, "#EC008C");
  assert.equal(colors.primaryButton, "#C60076");
  assert.equal(colors.secondary, "#1683FF");
  assert.equal(colors.pinkSurface, "#FCE5F1");
  assert.equal(colors.blueSurface, "#E6F0FF");
  assert.deepEqual(gradients.audio, [colors.primaryButton, colors.primary]);
  assert.deepEqual(gradients.video, [colors.secondary, colors.secondaryPressed]);
});

test("mobile screens and components keep literal colors in the shared theme", () => {
  const sourceFiles = [];
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (/\.(tsx|ts)$/.test(entry.name) && entry.name !== "theme.ts") sourceFiles.push(path);
    }
  };
  visit("src");
  sourceFiles.push("App.tsx");
  for (const path of sourceFiles) {
    const source = readFileSync(path, "utf8");
    assert.doesNotMatch(source, /#[0-9A-Fa-f]{3,8}|rgba?\(/, `${path} should use colors from src/theme.ts`);
  }
});

test("interactive surfaces retain readable contrast", () => {
  const luminance = (hex) => {
    const channels = hex.slice(1).match(/../g).map((part) => parseInt(part, 16) / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const contrast = (a, b) => {
    const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (values[0] + 0.05) / (values[1] + 0.05);
  };
  for (const accent of [colors.primaryPressed, colors.secondaryPressed]) assert.ok(contrast(accent, colors.white) >= 4.5);
  assert.ok(contrast(colors.textPrimary, colors.blueSurface) >= 4.5);
});

test("theme exports shared layout and typography scales", () => {
  assert.equal(typography.button.fontSize, 17);
  assert.equal(typography.sectionLabel.letterSpacing, 1);
  assert.equal(typography.fieldLabel.fontSize, 15);
  assert.equal(typography.inputText.fontSize, 16);
  assert.equal(typography.caption.fontSize, 12);
  assert.ok(typography.size.body > typography.size.small);
  assert.ok(spacing.xlarge > spacing.large);
  assert.ok(radius.pill > radius.card);
  assert.ok(sizes.button.minHeight >= 44);
  assert.ok(inputs.minHeight >= 48);
  assert.ok(modals.borderRadius > radius.card - 1);
  assert.equal(navigation.selectedBackground, colors.primary);
  assert.equal(breakpoints.tablet, 768);
});
