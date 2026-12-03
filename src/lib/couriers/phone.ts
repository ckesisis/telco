/** Greek national phone for carrier APIs: no spaces, no +30/0030/30 prefix. */
export function normalizeCourierPhone(phone: string) {
  let digits = phone.replace(/\s+/g, "");
  if (digits.startsWith("+30")) digits = digits.slice(3);
  else if (digits.startsWith("0030")) digits = digits.slice(4);
  else if (digits.startsWith("30") && digits.length > 10) digits = digits.slice(2);
  return digits.replace(/\D/g, "");
}