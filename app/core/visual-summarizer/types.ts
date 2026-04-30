export interface VisualSummaryFrame {
  timestamp: number;
  description: string;
  tags: string[];
}

export interface VisualSummary {
  mediaId: string;
  frames: VisualSummaryFrame[];
  overallDescription: string;
  dominantElements: string[];
}

export interface VisualSummarizerConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}
