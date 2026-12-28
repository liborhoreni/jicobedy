export function hasMenuData(r) {
  return ['soups', 'meals', 'weekly'].some(k => r?.menu?.[k]?.length > 0);
}

// Víme, na čem jsme? Menu, zavřeno, nebo aspoň stálá polední nabídka.
export function isSettled(r) {
  return hasMenuData(r) || !!r?.closure || r?.standingCount > 0;
}
