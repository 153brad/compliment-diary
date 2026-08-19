function isCompleteRow(row) {
  return !!(row.done_well_text && row.endured_text && row.word_to_me_text);
}

function isPartialRow(row) {
  return !!(row.done_well_text || row.endured_text || row.word_to_me_text);
}

export function statusForRow(row) {
  if (!row) return "none";
  if (isCompleteRow(row)) return "done";
  if (isPartialRow(row)) return "writing";
  return "none";
}
