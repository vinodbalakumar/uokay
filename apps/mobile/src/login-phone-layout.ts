/** The login card's measured width, including its two one-point borders. */
export function getLoginPhoneLayout(cardWidth: number, fontScale: number, cardPadding: number, gap: number) {
  const innerWidth = Math.max(0, Math.floor(cardWidth) - 2 * (cardPadding + 1));
  const minPhoneWidth = 120;
  const minCountryWidth = 104;
  const rowWidth = Math.max(innerWidth, minCountryWidth + gap + minPhoneWidth);
  const preferredCountry = innerWidth < 264 ? 108 : fontScale > 1.3 ? 115 : 112;
  const countryWidth = Math.min(preferredCountry, rowWidth - gap - minPhoneWidth);
  const phoneWidth = rowWidth - gap - countryWidth;
  return { rowWidth, countryWidth, phoneWidth, gap, horizontalScroll: rowWidth > innerWidth };
}
