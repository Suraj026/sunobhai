// shortcut: matches known phrases across scripts, expand it when live locale tests expose gaps.
const concerned =
  /\b(?:pain(?:ful)?|hurt(?:s|ing)?|aching|ache|sore|dard|dukhta|dukhat|dukhav[ao]|vedana|vali|valikkuthu|valikkudhu)\b|दर्द|दुख(?:त|ता|ती|ना|ण)|वेदना|पीड़ा|દુખ|દર્દ|પીડા|வலி|வலிக்க|நோவு/u;
const urgent =
  /\b(?:chest (?:pain|pressure|tightness)|(?:cannot|can't|can not) breathe|struggling to breathe|severe breathlessness|faint(?:ed|ing)?)\b|(?:सीने|छाती) में (?:दर्द|दबाव)|साँ?स नहीं (?:आ|ले)|बेहोश|छातीत (?:दुख|वेदना|दाब)|श्वास घेता येत नाही|છાતીમાં (?:દુખ|દર્દ|દબાણ)|શ્વાસ નથી આવતો|மார்பில் (?:வலி|அழுத்தம்)|மூச்சு விட முடியவில்லை|மயக்கம்/u;
const negatives = [
  /^(?:(?:i (?:have|feel) )?no|i (?:don't|do not) (?:have|feel)(?: any)?) (?:(?:knee|chest|back|shoulder|arm|leg|joint) )?(?:pain|ache)(?: (?:in|around) (?:my |the )?(?:knee|chest|back|shoulder|arm|leg|joint))?(?: today| right now)?$/,
  /^(?:i (?:didn't|did not) faint|no fainting)$/,
  /^(?:my )?(?:knee|back|shoulder|arm|leg) (?:(?:does not|doesn't) hurt|(?:is not|isn't) hurting)(?: today| right now)?$/,
  /^(?:i am|i'm) not struggling to breathe$/,
  /^(?:[a-z]+ (?:mein|me) )?dard (?:nahi|nahin|nhi)(?: hai)?$/,
  /^(?:[a-z]+ (?:ma|maa) )?(?:dukhavo|dard) nathi$/,
  /^(?:(?:knee|back|gudghyat|pathit) )?(?:dukhat|vedana) nahit?$/,
  /^(?:[a-z]+ (?:la|il) )?(?:vali (?:illai|illa)|valikkavillai)$/,
  /^(?:[\p{L}\p{M}]+ में )?(?:दर्द|पीड़ा) (?:नहीं|नही)(?: है)?$/u,
  /^(?:(?:ઘૂંટણમાં|છાતીમાં|પીઠમાં) )?(?:દુખાવો|દર્દ|પીડા) નથી$/,
  /^(?:(?:गुडघ्यात|छातीत|पाठीत) )?(?:दुखत नाही|वेदना नाहीत?)$/,
  /^(?:(?:முழங்காலில்|மார்பில்|முதுகில்) )?(?:வலி இல்லை|வலிக்கவில்லை)$/,
];

export function detectPain(transcript: string) {
  const clauses = transcript
    .normalize("NFC")
    .replace(/[‘’]/g, "'")
    .toLowerCase()
    .split(/[,.!?;:।॥…\n]+|\s+(?:but|लेकिन|मगर|पण|પરંતુ|ஆனால்)\s+/u)
    .map((clause) => clause.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  const remaining = clauses.filter(
    (clause) => !negatives.some((phrase) => phrase.test(clause)),
  );
  if (remaining.some((clause) => urgent.test(clause))) return "urgent";
  if (remaining.some((clause) => concerned.test(clause))) return "pain";
  return remaining.length < clauses.length && remaining.length === 0
    ? "negated"
    : null;
}
