export function connection(resumeQuote, jobQuote, relationship = "direct") {
  return {
    resumeDomain: resumeQuote, jobDomain: jobQuote, relationship,
    reason: "The candidate has relevant experience for the duty.",
    evidence: [{ resumeQuote, jobQuote }],
  };
}
