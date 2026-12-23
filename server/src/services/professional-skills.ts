 // Match concrete professional tasks even when the model omits a requirement.
 // Each expression matches both the posting and positive resume evidence.
const concepts: [string, RegExp, RegExp?][] = [
  ["Tally", /\btally(?:\s*prime|\.erp\s*9)?\b/i],
  ["Excel", /\b(?:microsoft |ms )?excel\b(?!\s+(?:in|at)\b)/i],
  ["Financial reporting", /\bfinancial report(?:ing|s)?\b/i, /\bfinancial statements\b/i],
  ["Bank reconciliation", /\b(?:bank reconciliations?|reconcil(?:e[ds]?|ing) bank (?:statements?|accounts?))\b/i],
  ["Petty cash", /\bpetty cash(?: book| management| system)?\b/i],
  ["Cash handling", /\bcash handling\b/i, /\bpetty cash management\b/i],
  ["Bookkeeping", /\bbook\s*keeping\b/i],
  ["Ledger posting", /\b(?:ledger posting|post(?:ing|ed)? (?:to (?:the )?)?ledger)\b/i, /\bgeneral ledger\b.{0,60}\bjournal entries\b/i],
  ["Voucher entry", /\b(?:voucher entr(?:y|ies)|(?:enter|input|record|post)(?:ed|ing)? vouchers?)\b/i],
  ["Cash vouchers", /\bcash vouchers?\b/i],
  ["Sales entries", /\bsales(?:,\s*purchase)? entr(?:y|ies)\b/i, /\b(?:recorded|posted|entered) sales invoices\b/i],
  ["Purchase entries", /\bpurchase entr(?:y|ies)\b/i, /\b(?:recorded|posted|entered) purchase invoices\b/i],
  ["Day book maintenance", /\bday\s*book\b/i],
  ["GST returns", /\bgst returns?\b/i, /\b(?:gstr[- ]?[13]b?|gst filing)\b/i],
  ["TDS", /\btds\b/i],
  ["Contract review", /\b(?:contract review|review(?:ed|ing)? (?:commercial )?(?:contracts?|agreements?))\b/i],
  ["Contract drafting", /\b(?:contract drafting|draft(?:ed|ing)? (?:commercial )?(?:contracts?|agreements?))\b/i],
  ["Legal research", /\b(?:legal research|research(?:ed|ing)? case law|case law research)\b/i],
  ["Litigation", /\blitigation\b/i],
  ["Due diligence", /\bdue diligence\b/i],
  ["Legal drafting", /\blegal drafting\b/i, /\bdrafted (?:contracts|petitions|pleadings|legal notices)\b/i],
  ["Regulatory compliance", /\bregulatory compliance\b/i],
];

export function cleanPosting(text: string) {
  // Job boards sometimes copy adjacent tags without delimiters. Only split
  // known labels in a skills section, preserving names like TallyPrime.
  const start = text.search(/\bkey skills\b/i);
  if (start < 0) return text;
  return text.slice(0, start) + text.slice(start).replace(
    /(?<=[a-zA-Z])(?=Bank Reconciliation|Petty Cash|Purchase Entr|Voucher Entr|Sales Entr|Maintain Day Book|Ledger Posting|Book Keeping|Cash Voucher|Cash Handling|General Accounting|TDS|Taxation|Hindi|English|Punjabi|Contract Review|Legal Research|Contract Drafting|Litigation|Due Diligence)/g,
    "\n");
}

export function professionalSkills(posting: string, evidence: string) {
  const found = new Map<string, { skill: string; jobQuote: string; priority: "required" | "preferred" | "role"; matched: boolean }>();
  let priority: "required" | "preferred" | "role" = "role";
  let skip = false;
  for (const part of posting.split(/\r?\n|(?<=[.!?;])\s+/)) {
    const line = part.replace(/[*#]/g, "").trim();
    if (/^(?:perks|benefits|about us|education|what we offer)\b/i.test(line)) skip = true;
    if (/^(?:key skills|requirements|responsibilities|required|preferred|qualifications|must.have|nice.to.have)\b/i.test(line)) {
      skip = false;
      priority = /^(preferred|nice.to.have)/i.test(line) ? "preferred" : /^(required|requirements|must)/i.test(line) ? "required" : "role";
    }
    if (skip || /\b(?:no|not|without|either|or|training provided)\b/i.test(line)) continue;
    for (const [skill, pattern, equivalent] of concepts) {
      const quote = pattern.exec(line)?.[0];
      if (!quote) continue;
      const rank = /\b(?:optional|preferred|bonus)\b/i.test(line) ? "preferred" : /\b(?:required|must)\b/i.test(line) ? "required" : priority;
      const previous = found.get(skill);
      if (previous && (previous.priority === "required" || rank === "preferred")) continue;
      const label = quote.toLowerCase() === skill.toLowerCase() ? quote : skill;
      found.set(skill, { skill: label, jobQuote: quote, priority: rank, matched: pattern.test(evidence) || !!equivalent?.test(evidence) });
    }
  }
  return found;
}

export function professionalLabel(label: string) {
  if (/\b(?:or|and)\b/i.test(label)) return;
  return concepts.find(([skill, pattern]) => skill.toLowerCase() === label.toLowerCase() || pattern.exec(label)?.[0] === label)?.[0];
}
