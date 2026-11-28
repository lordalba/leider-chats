// Pure scroll helpers for the message list.

export function isNearBottom({ scrollTop, scrollHeight, clientHeight }, threshold = 120) {
  return scrollHeight - scrollTop - clientHeight <= threshold;
}

export function restoredScrollTop(prevScrollHeight, newScrollHeight, prevScrollTop) {
  return newScrollHeight - prevScrollHeight + prevScrollTop;
}
