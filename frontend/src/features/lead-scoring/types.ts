import type { Lead } from "@/types/leads";

export type LeadScoreBand = "hot" | "warm" | "cold";

export interface ScoreFactor {
  key: string;
  label: string;
  points: number;
  max_points: number;
  reason: string;
}

export interface ScoreBreakdown {
  model_version: string;
  total: number;
  band: LeadScoreBand;
  summary: string;
  factors: ScoreFactor[];
}

export interface LeadScoreRead {
  lead_id: string;
  score: number | null;
  score_band: LeadScoreBand | null;
  score_breakdown: ScoreBreakdown | null;
  scored_at: string | null;
}

export interface RankedLead {
  rank: number;
  score: number | null;
  score_band: LeadScoreBand | null;
  scored_at: string | null;
  lead: Lead;
}

export interface LeadRankingResponse {
  items: RankedLead[];
  total: number;
  recalculated?: number | null;
}
