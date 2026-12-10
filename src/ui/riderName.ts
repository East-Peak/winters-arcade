/** Display-only aliases: recorded roster names and ids remain part of the golden contract. */
const DISPLAY_NAMES: ReadonlyMap<string, string> = new Map([['limpet', 'Wheelsucker']]);

export function riderName(rider: { readonly id: string; readonly name: string }): string {
  return DISPLAY_NAMES.get(rider.id) ?? rider.name;
}
