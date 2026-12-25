import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const rail = app.match(/<Animated\.FlatList\s+ref=\{homeCarouselRef\}[\s\S]*?\/>\s*:\s*null/);
assert.ok(rail, "Home Connect carousel is present");

test("the first Home Connect card starts at the section edge and keeps 12pt between cards", () => {
  assert.match(rail[0], /contentInsetAdjustmentBehavior="never"/);
  assert.match(rail[0], /automaticallyAdjustContentInsets=\{false\}/);
  assert.match(rail[0], /ItemSeparatorComponent=\{\(\) => <View style=\{\{ width: 12 \}\} \/>/);
  assert.doesNotMatch(rail[0], /ListHeaderComponent|contentInset=|paddingLeft|paddingStart/);
  assert.match(app, /const homeCarouselStyles = StyleSheet\.create\(\{\s*list: [^\n]+\s*content: \{ alignItems: "flex-start", paddingBottom: 4 \}/);
  assert.match(rail[0], /openPerson\(profile,"home"\)/);
});
test("UConnect View Profile has an accessible high-contrast 44pt action without changing navigation", () => {
  const theme = readFileSync(new URL("../src/theme.ts", import.meta.url), "utf8");
  const color = (name) => {
    const hex = theme.match(new RegExp("const " + name + ' = "(#[A-Fa-f0-9]{6})"'))?.[1];
    assert.ok(hex, name);
    return hex;
  };
  const luminance = (hex) => {
    const channels = hex.slice(1).match(/../g).map(value => parseInt(value, 16) / 255)
      .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
  assert.match(app, /viewProfile: \{[^}\n]*minHeight: 44[^}\n]*borderWidth: 1[^}\n]*borderColor: colors\.secondaryPressed[^}\n]*backgroundColor: colors\.blueSurface/);
  assert.match(app, /viewProfileText: \{ color: colors\.textPrimary, fontSize: 13, fontWeight: "800" \}/);
  assert.match(app, /onPress=\{onOpen\} style=\{homeCardStyles\.viewProfile\}/);
  assert.ok(contrast(color("textPrimary"), color("blueSurface")) >= 4.5);
  assert.ok(contrast(color("secondaryPressed"), color("blueSurface")) >= 3);
});
