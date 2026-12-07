/** Short, sortable, collision-resistant id: time + randomness. */
export function newId(): string {
  const time = Date.now().toString(36);
  const rand = crypto.getRandomValues(new Uint32Array(2));
  return `${time}${rand[0].toString(36)}${rand[1].toString(36)}`.slice(0, 20);
}
