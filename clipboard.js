'use strict';

globalThis.copyEcholyField = async function copyEcholyField(input) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(input.value);
      return true;
    } catch {
      // Try the selection-based copy when the browser denies clipboard access.
    }
  }

  input.focus({ preventScroll: true });
  input.select();
  input.setSelectionRange(0, input.value.length);
  try {
    return document.execCommand?.('copy') === true;
  } catch {
    return false;
  }
};
