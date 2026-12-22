/** 1111, 1234, 4321 and the like: the first PINs anyone would try. */
export function isEasyPin(pin: string): boolean {
  const steps = new Set(Array.from(pin).slice(1).map((c, i) => Number(c) - Number(pin[i])));
  if (steps.size === 1 && [0, 1, -1].includes(Array.from(steps)[0])) return true;
  return ["1212", "2580", "0852", "1122", "2000", "6969", "7890", "1004", "123123", "112233"].includes(pin);
}
