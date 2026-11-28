// Registers socket handlers and returns a function that removes exactly those
// handlers. The app socket is a long-lived singleton, so views must unbind on destroy.
export function listen(socket, handlers) {
  if (!socket) return () => {};
  const entries = Object.entries(handlers);
  entries.forEach(([event, fn]) => socket.on(event, fn));
  return () => entries.forEach(([event, fn]) => socket.off(event, fn));
}
