export interface ClientData {
  name: string;
  rev: number;
  ebitda: number;
  dscr: number;
  sector: string;
  riskFlag: 'Red' | 'Amber' | 'Green';
  riskReason: string;
}

// --- Underwriter Orchestrator Types ---

export interface AdversarialCritique {
  weak_point: string;
  suggested_strengthening: string;
}

export interface EntityConflict {
  files: string[];
  mismatch_detail: string;
  // UI-only fields — set when underwriter resolves the conflict
  resolved?: boolean;
  source_of_truth?: string;
}

export interface SS123Metadata {
  grounding_confidence: number; // 0.0–1.0 → displayed as 0–100% in UI
  reasoning_steps: string[];
}

export interface AnalystDisposition {
  action: 'accepted' | 'overridden' | 'pending';
  rationale?: string;
  analyst_id: string;
  timestamp: string;
}

// Static Model Tiering block for PRA SS1/23 Audit Sidecar
export const MODEL_TIER_METADATA = {
  tier: 'Tier 1 — High Risk Decision Support',
  lastValidation: '2026-01-15',
  intendedUse:
    'For internal LBG credit analyst use only. All AI outputs must be reviewed and approved by a qualified underwriter before any credit decision is made. Not for distribution.',
  regulatoryRef: 'PRA SS1/23 §4.2 — Model Risk Management',
  retentionPolicy: 'Zero-Retention Active — no client data persisted beyond session.',
};

export const SAMPLE_CLIENTS: ClientData[] = [
  {
    name: "UK Logistics Ltd",
    rev: 145,
    ebitda: 11,
    dscr: 1.1,
    sector: "Transport",
    riskFlag: "Red",
    riskReason: "DSCR below policy threshold"
  },
  {
    name: "GreenBuild Solutions",
    rev: 92,
    ebitda: 22,
    dscr: 2.5,
    sector: "Infrastructure",
    riskFlag: "Amber",
    riskReason: "ESG/Climate Review needed"
  },
  {
    name: "TechScale UK",
    rev: 55,
    ebitda: 30,
    dscr: 3.2,
    sector: "TMT",
    riskFlag: "Green",
    riskReason: "Within sector appetite"
  }
];

export const STRATEGIC_METRICS = [
  { label: "Cycle Time Compression", value: "↓ 35%", target: "40%", icon: "Zap" },
  { label: "Analyst Throughput", value: "+40%", target: "50%", icon: "TrendingUp" },
  { label: "Rework Loops (Returns)", value: "↓ 25%", target: "30%", icon: "RefreshCw" },
  { label: "SS1/23 Documentation", value: "100%", target: "100%", icon: "ShieldCheck" }
];

export const POLICY_LIBRARY = [
  { id: "POL-001", title: "Mid-Market Lending Thresholds", content: "Minimum DSCR of 1.25x required for all new facilities in Transport sector." },
  { id: "POL-002", title: "ESG Risk Assessment", content: "Infrastructure projects must undergo a Stage 2 Climate Resilience audit." },
  { id: "POL-003", title: "TMT Sector Appetite", content: "High growth TMT firms eligible for leverage up to 3.5x EBITDA." }
];
