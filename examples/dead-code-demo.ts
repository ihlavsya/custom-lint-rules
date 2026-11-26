export function bookSlot(slot: number): number {
  return saveSlot(slot);
}

function saveSlot(slot: number): number {
  return slot + 1;
}

function cancelSlot(slot: number): number {
  return slot > 0 ? refundSlot(slot - 1) : slot;
}

function refundSlot(slot: number): number {
  return cancelSlot(slot);
}

function oldHelper(slot: number): number {
  return slot * 2;
}
