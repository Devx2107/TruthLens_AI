import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Link2, ShieldCheck, Sparkles } from 'lucide-react';
import type { AnalysisResult } from '../types';
import CredibilityMeter from './CredibilityMeter';
import LiveResearch from './LiveResearch';
import { downloadShareCard } from '../lib/share';

void React;

interface ResultCardProps {
  result: AnalysisResult;
  onCopyLink?: (result: AnalysisResult) => void;
}

function scoreTone(riskLevel: AnalysisResult['riskLevel']) {
  if (riskLevel === 'Low') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200';
  if (riskLevel === 'Medium') return 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200';
  return 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200';
}

function verdictTone(verdict: AnalysisResult['claims'][number]['verdict']) {
  if (verdict === 'Likely true') return 'text-emerald-700 dark:text-emerald-400';
  if (verdict === 'Mixed') return 'text-amber-700 dark:text-amber-400';
  return 'text-rose-700 dark:text-rose-400';
}

function riskIcon(riskLevel: AnalysisResult['riskLevel']) {
  if (riskLevel === 'Low') return <CheckCircle2 className="h-5 w-5 text-emerald-400" />;
  if (riskLevel === 'Medium') return <AlertTriangle className="h-5 w-5 text-amber-400" />;
  return <AlertCircle className="h-5 w-5 text-rose-400" />;
}

function safeEvidenceUrl(value: string) {
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined; } catch { return undefined; }
}

export default function ResultCard({ result, onCopyLink }: ResultCardProps) {
  const verificationText = Array.from((result.claims.find((claim) => claim.claim.trim())?.claim || (result.inputType === 'url' ? result.sourceTitle : result.input) || '').trim().replace(/\s+/g, ' ')).slice(0, 160).join('');
  return (
    <article className="glass-panel overflow-hidden rounded-[2rem] p-5 sm:p-6 shadow-[0_20px_80px_rgba(15,23,42,0.18)] animate-reveal-up">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${scoreTone(result.riskLevel)}`}>
              {riskIcon(result.riskLevel)}
              Estimated {result.riskLevel} risk
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-slate-950/5 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-white/5 dark:text-slate-300">
              <Sparkles className="h-3.5 w-3.5" />
              {result.engine === 'groq' ? 'Groq analysis' : result.engine === 'gemini' ? 'Gemini analysis' : 'Heuristic estimate'}
            </span>
            {result.fromCache && (
              <span className="inline-flex items-center gap-2 rounded-full border border-cyan-500/20 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-200">
                Cached
              </span>
            )}
          </div>

          <h3 className="break-words text-2xl font-black tracking-tight text-slate-950 dark:text-white">
            {result.sourceTitle || result.input}
          </h3>
          <p className="max-w-3xl text-sm leading-6 text-slate-600 dark:text-slate-300">
            {result.sourceDescription || result.summary}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadShareCard(result)}
            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-4 py-2 text-sm font-semibold text-slate-900 transition hover:-translate-y-0.5 hover:bg-white/15 dark:text-white"
          >
            <ShieldCheck className="h-4 w-4" />
            Download card
          </button>
          {onCopyLink && (
            <button
              type="button"
              onClick={() => onCopyLink(result)}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-4 py-2 text-sm font-semibold text-slate-900 transition hover:-translate-y-0.5 hover:bg-white/15 dark:text-white"
            >
              <Link2 className="h-4 w-4" />
              Share & copy link
            </button>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-6">
          <CredibilityMeter score={result.credibilityScore} confidence={result.confidence} riskLevel={result.riskLevel} />
          <p className="text-xs text-slate-600 dark:text-slate-300">Scores and claim verdicts are model estimates, not calibrated probabilities or verified fact checks. Check the cited evidence below.</p>

          <section className="rounded-3xl border border-cyan-500/20 bg-cyan-500/5 p-4">
            <h4 className="font-semibold text-slate-800 dark:text-slate-100">Evidence and fact checks</h4>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Sources can be wrong or lack context. Check the original material before drawing conclusions.</p>
            {!result.evidence && <p className="mt-3 text-sm">Live citations are excluded from history, shares and exports. Run a new scan to check published reviews.</p>}
            {result.evidence && <>
              {result.evidence.status === 'unavailable' && result.evidence.factCheckStatus === 'available' && <p className="mt-3 text-sm">No exact matching published review was available. This does not prove the claim true or false.</p>}
              <h5 className="mt-4 text-sm font-semibold">Related fact checks</h5>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Search by Google Fact Check Tools. Search matches may describe a different claim. Compare the wording, date and context.</p>
              {result.evidence.factCheckStatus === 'unavailable' ? <p className="mt-2 text-sm">Fact-check search was unavailable.</p> : result.evidence.factChecks?.length === 0 ? <p className="mt-2 text-sm">No matching fact checks found.</p> : Array.isArray(result.evidence.factChecks) && result.evidence.factChecks.map((check, i) => { const href = safeEvidenceUrl(check.url); return href && <div key={i} className="mt-3 text-sm"><p>{check.claim}</p><a href={href} target="_blank" rel="noopener noreferrer" className="break-all text-cyan-700 underline dark:text-cyan-300">{check.publisher} · {check.rating}{check.date ? ` · ${check.date}` : ''} ↗</a></div>; })}
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Evidence checked: {result.evidence.checkedAt}</p>
            </>}
          </section>

          {verificationText && (
            <section className="rounded-3xl border border-cyan-500/20 bg-cyan-500/5 p-4">
              <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Check this claim yourself</h4>
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">Compare independent reporting and look for the original evidence, date, and context. These searches are starting points, not verified sources.</p>
              <p className="mt-2 break-words text-xs text-slate-500 dark:text-slate-400">Search text sent to Google when you open a link: “{verificationText}”</p>
              <div className="mt-3 flex flex-wrap gap-3 text-sm font-semibold">
                <a className="text-cyan-700 underline dark:text-cyan-300" href={`https://www.google.com/search?q=${encodeURIComponent(verificationText)}`} target="_blank" rel="noopener noreferrer">Search the claim ↗</a>
                <a className="text-cyan-700 underline dark:text-cyan-300" href={`https://news.google.com/search?q=${encodeURIComponent(verificationText)}`} target="_blank" rel="noopener noreferrer">Find news coverage ↗</a>
              </div>
            </section>
          )}

          <section className="rounded-3xl border border-white/10 bg-slate-950/5 p-4 dark:bg-white/5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <Info className="h-4 w-4" />
              Summary
            </div>
            <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">{result.summary}</p>
          </section>

          <section className="rounded-3xl border border-white/10 bg-slate-950/5 p-4 dark:bg-white/5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <Sparkles className="h-4 w-4" />
              Manipulation techniques
            </div>
            <div className="flex flex-wrap gap-2">
              {result.manipulationTechniques.length > 0 ? (
                result.manipulationTechniques.map((technique, index) => (
                  <span
                    key={`${technique}-${index}`}
                    className="animate-pop-in rounded-full border border-white/10 bg-slate-950/5 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-white/5 dark:text-slate-200"
                    style={{ animationDelay: `${index * 90}ms` }}
                  >
                    {technique}
                  </span>
                ))
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">No obvious manipulation signals showed up in this scan.</p>
              )}
            </div>
          </section>
        </div>

        <div className="min-w-0 space-y-4">
          <section className="rounded-3xl border border-white/10 bg-slate-950/5 p-4 dark:bg-white/5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <ShieldCheck className="h-4 w-4" />
              Source details
            </div>
            <dl className="space-y-3 text-sm">
              <div className="flex items-start justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Input type</dt>
                <dd className="font-medium text-slate-700 dark:text-slate-200">{result.inputType === 'url' ? 'URL' : 'Text'}</dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Source</dt>
                <dd className="max-w-[14rem] truncate font-medium text-slate-700 dark:text-slate-200">
                  {result.sourceTitle || result.sourceUrl || (result.engine === 'heuristic' ? 'Local or offline text' : 'Pasted text')}
                </dd>
              </div>
              {result.sourceCredibility && (
                <div className="rounded-2xl border border-cyan-500/20 bg-cyan-500/10 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400">Publisher signal</dt>
                    <dd className="font-semibold text-cyan-700 dark:text-cyan-200">{result.sourceCredibility.label}</dd>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">
                    {result.sourceCredibility.domain} · {result.sourceCredibility.score}/100. {result.sourceCredibility.rationale}
                  </p>
                </div>
              )}
              <div className="flex items-start justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Scanned</dt>
                <dd className="font-medium text-slate-700 dark:text-slate-200">
                  {new Date(result.createdAt).toLocaleString()}
                </dd>
              </div>
            </dl>
          </section>

          {result.claims.length > 0 && (
            <section className="rounded-3xl border border-white/10 bg-slate-950/5 p-4 dark:bg-white/5">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                <Sparkles className="h-4 w-4" />
                Claim breakdown
              </div>
              <div className="space-y-3">
                {result.claims.map((claim, index) => (
                  <div
                    key={`${result.id}-${claim.claim}-${index}`}
                    className="animate-pop-in rounded-2xl border border-white/10 bg-white/40 p-3 dark:bg-slate-900/60"
                    style={{ animationDelay: `${index * 110}ms` }}
                  >
                    <p className="break-words text-sm font-semibold text-slate-800 dark:text-slate-100">{claim.claim}</p>
                    {(() => {
                      const assessments = result.evidence?.claimAssessments;
                      const assessment = Array.isArray(assessments) && assessments.find(item => item?.claimIndex === index);
                      if (!assessment || assessment.status !== 'reviewed' || !Array.isArray(assessment.reviews) || !assessment.reviews.length) {
                        return <>
                          <p className="mt-2 text-xs">{assessment && assessment.status === 'no_match' ? 'No exact matching review found.' :
                            assessment && assessment.status === 'not_searched' ? 'Outside the automatic review search limit.' : 'Published review unavailable.'}</p>
                          {result.researchAvailable ? <LiveResearch claim={claim.claim} /> :
                            <p className="mt-2 text-xs">Live research unavailable for this scan. This claim remains unverified.</p>}
                        </>;
                      }
                      return <div className="mt-3 text-xs"><p>Matching wording found. Check the original review for date and context:</p>{assessment.reviews.map((review, i) => { const href = safeEvidenceUrl(review.url); return href && <p key={i} className="mt-1"><a href={href} target="_blank" rel="noopener noreferrer" className="break-all text-cyan-700 underline dark:text-cyan-300">{review.publisher}: {review.rating}{review.date ? ` · ${review.date}` : ''} ↗</a></p>; })}</div>;
                    })()}
                    <details className="mt-3 text-xs">
                      <summary className="cursor-pointer">Original model estimate</summary>
                      <p className={`mt-2 font-semibold ${verdictTone(claim.verdict)}`}>{claim.verdict} · unverified</p>
                      <p className="mt-2 leading-5 text-slate-500 dark:text-slate-400">{claim.rationale}</p>
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-indigo-400 transition-all duration-700"
                          style={{ width: `${claim.score}%` }}
                        />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] uppercase tracking-[0.18em] text-slate-400">
                        <span>{claim.score}/100</span>
                        <span>{claim.confidence}% confidence</span>
                      </div>
                    </details>
                  </div>
                ))}
              </div>
            </section>
          )}

          {result.warnings.length > 0 && (
            <section className="rounded-3xl border border-amber-500/20 bg-amber-500/10 p-4 text-amber-950 dark:text-amber-50">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <AlertTriangle className="h-4 w-4" />
                Notes
              </div>
              <ul className="space-y-2 text-sm text-amber-900 dark:text-amber-50/90">
                {result.warnings.map((warning, index) => (
                  <li key={`${warning}-${index}`} className="flex gap-2">
                    <span className="mt-1 text-amber-300">•</span>
                    <span>{warning}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-3xl border border-white/10 bg-slate-950/5 p-4 dark:bg-white/5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <Info className="h-4 w-4" />
              Full explanation
            </div>
            <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">{result.explanation}</p>
          </section>
        </div>
      </div>
    </article>
  );
}
