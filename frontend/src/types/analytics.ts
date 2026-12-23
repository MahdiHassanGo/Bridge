export type AnalyticsPeriod = "7d" | "30d" | "90d" | "365d" | "all";

export interface AnalyticsKPIs {
  total_leads: number;
  new_leads: number;
  contacted_leads: number;
  qualified_leads: number;
  unqualified_leads: number;
  converted_leads: number;
  hot_leads: number;
  active_contacts: number;
  conversion_rate: number;
  pipeline_budget_bdt: string;
}

export interface StatusBreakdown {
  status: string;
  count: number;
}

export interface ScoreBandBreakdown {
  band: string;
  count: number;
}

export interface SourcePerformance {
  source_id: number | null;
  source_label: string;
  total_leads: number;
  converted_leads: number;
  conversion_rate: number;
  budget_bdt: string;
}

export interface RepPerformance {
  user_id: string;
  full_name: string;
  team_name: string | null;
  total_leads: number;
  qualified_leads: number;
  converted_leads: number;
  conversion_rate: number;
  budget_bdt: string;
}

export interface TeamPerformance {
  team_id: string | null;
  team_name: string;
  total_leads: number;
  converted_leads: number;
  conversion_rate: number;
  budget_bdt: string;
}

export interface DailyTrendPoint {
  day: string;
  leads_created: number;
  leads_converted: number;
}

export interface AnalyticsDashboardResponse {
  period: AnalyticsPeriod;
  generated_at: string;
  pipeline_ready: boolean;
  kpis: AnalyticsKPIs;
  by_status: StatusBreakdown[];
  by_score_band: ScoreBandBreakdown[];
  by_source: SourcePerformance[];
  by_rep: RepPerformance[];
  by_team: TeamPerformance[];
  trend: DailyTrendPoint[];
}

export interface AnalyticsFilters {
  period: AnalyticsPeriod;
  source_id: string;
}
