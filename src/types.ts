export type InputKind = 'text' | 'url';
export type AnalysisMode = 'single' | 'batch';
export type RiskLevel = 'Low' | 'Medium' | 'High';
export type AnalysisEngine = 'groq' | 'gemini' | 'heuristic';

export interface SourceCredibility {
  domain: string;
  score: number;
  label: 'Established publisher' | 'Limited signal' | 'Caution signal';
  rationale: string;
}

export interface ClaimAnalysis {
  claim: string;
  score: number;
  confidence: number;
  verdict: 'Likely true' | 'Mixed' | 'Likely false';
  rationale: string;
}

export interface FactCheckReview { claim: string; publisher: string; rating: string; url: string; date: string }
export interface ClaimAssessment { claimIndex: number; status: 'reviewed' | 'no_match' | 'unavailable' | 'not_searched'; reviews: FactCheckReview[] }

export interface AnalysisResult {
  researchAvailable?: boolean;
  evidence?: { status: 'available' | 'unavailable'; factChecks: FactCheckReview[]; claimAssessments?: ClaimAssessment[]; factCheckStatus: 'available' | 'unavailable'; checkedAt: string };
  id: string;
  input: string;
  inputType: InputKind;
  sourceUrl: string | null;
  sourceTitle: string | null;
  sourceDescription: string | null;
  sourceExcerpt: string;
  sourceCredibility?: SourceCredibility;
  credibilityScore: number;
  confidence: number;
  riskLevel: RiskLevel;
  manipulationTechniques: string[];
  claims: ClaimAnalysis[];
  summary: string;
  explanation: string;
  warnings: string[];
  engine: AnalysisEngine;
  createdAt: string;
  fromCache: boolean;
}

export interface BatchAnalysisResponse {
  mode: 'batch';
  results: AnalysisResult[];
  errors: { index: number; input: string; error: string; retryAfterSeconds?: number }[];
}

export interface AnalyzeItem {
  input: string;
  inputType: InputKind;
}

export interface AnalyzeRequest {
  action?: 'analyze' | 'publish';
  mode?: AnalysisMode;
  input?: string;
  inputType?: InputKind;
  items?: AnalyzeItem[];
  message?: string;
  url?: string;
  scan?: AnalysisResult;
}

export interface SessionSnapshot {
  id: string;
  email: string | null;
}

