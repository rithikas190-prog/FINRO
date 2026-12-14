export interface UserProfile {
  currency: string;
  declared_monthly_income: number | null;
  declared_opening_balance: number | null;
  declared_emergency_reserve: number | null;
  monthly_savings_target: number | null;
  salary_day_of_month: number | null;
  risk_tolerance: 'conservative' | 'moderate' | 'growth';
  notes: string | null;
}

export interface User {
  id: number;
  full_name: string;
  email: string;
  username: string;
  created_at: string;
  profile: UserProfile | null;
}

export interface TransactionItem {
  id: number;
  tx_date: string;
  tx_time: string | null;
  direction: 'income' | 'expense';
  description: string;
  merchant: string | null;
  amount_inr: number;
  category: string;
  category_confidence: number;
  categorization_method: string;
  user_corrected: boolean;
  source: string;
  is_anomaly: boolean;
  anomaly_reason: string | null;
  created_at: string;
}

export interface OverviewData {
  has_data: boolean;
  currency: string;
  total_income: number;
  total_expenses: number;
  net_cash_flow: number;
  transaction_balance_estimate: number;
  balance_label: string;
  declared_opening_balance?: number | null;
  average_daily_spending: number;
  monthly_savings_estimate: number;
  recurring_payment_estimate: number;
  transaction_count: number;
  income_count?: number;
  expense_count?: number;
  generic_description_pct?: number;
  date_range: {
    start: string | null;
    end: string | null;
    days_covered: number;
  };
  data_coverage_warnings: string[];
}

export interface HealthScoreData {
  score: number;
  category: string;
  positive_factors: string[];
  negative_factors: string[];
  confidence: number;
  data_coverage: string;
  recommended_improvements: string[];
  disclaimer: string;
}

export interface ChartsData {
  income_vs_expense_monthly: Array<{
    month: string;
    income: number;
    expense: number;
    net_cash_flow: number;
    cumulative_net: number;
    tx_count: number;
  }>;
  category_breakdown: Array<{
    category: string;
    amount: number;
    percentage: number;
  }>;
  daily_spending: Array<{
    date: string;
    income: number;
    expense: number;
    net: number;
  }>;
  weekday_pattern: Array<{
    day: string;
    total_spent: number;
    avg_transaction: number;
    count: number;
  }>;
  recurring_trend: Array<{
    month: string;
    recurring_spend: number;
    total_spend: number;
  }>;
  trajectory: Array<{
    date: string;
    observed_balance_est: number | null;
    predicted_balance_est: number | null;
    lower_band: number | null;
    upper_band: number | null;
    kind: 'observed' | 'forecast';
  }>;
}

export interface StressData {
  risk_score: number;
  risk_level: string;
  confidence: number;
  reserve_offset_applied?: number;
  factors: Array<{
    name: string;
    weight_pct: number;
    score: number;
    detail: string;
  }>;
  suggested_action: string;
  disclaimer: string;
}
