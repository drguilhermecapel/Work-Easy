// Slips at the end of an e-mail address, the most common reason a code never arrives (DD237). It only suggests: the
// person decides. A list, not a distance between words: mail.com and ymail.com exist, one letter away from gmail.com.

const SLIPS: Readonly<Record<string, string>> = {
  'gmail.com': 'gmail gmial.com gmai.com gmal.com gmil.com gamil.com gnail.com gmaill.com gemail.com gmail.con gmail.co gmail.cm gmail.om gmail.com.br',
  'hotmail.com': 'hotmail hotmial.com hotmai.com hotmal.com hotmil.com hotamil.com homail.com hotmail.con hotmail.co hotmail.cm',
  'outlook.com': 'outlook outlok.com outloo.com outlock.com outook.com outlook.con outlook.co',
  'yahoo.com.br': 'yaho.com.br yahoo.con.br yahoo.com.b yahoo.br',
  'yahoo.com': 'yaho.com yahoo.con yahoo.co',
  'icloud.com': 'icloud iclod.com icoud.com iclould.com icloud.con icloud.co',
  'uol.com.br': 'uol uol.com uol.con.br uol.com.b',
  'bol.com.br': 'bol bol.con.br bol.com.b',
  'terra.com.br': 'terra terra.con.br terra.com.b',
};

/** The address with its ending corrected, or null when nothing in it looks wrong. */
export const suggestEmail = (email: string): string | null => {
  const [name, domain, more] = email.trim().toLowerCase().split('@');
  if (!name || !domain || more !== undefined || /\s/.test(name)) return null;
  const right = Object.keys(SLIPS).find(key => SLIPS[key].split(' ').includes(domain));
  return right ? `${name}@${right}` : null;
};
