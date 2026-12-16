/**
 * 企業プロフィールの入力項目（画面・保存処理・Phase 3 の AI への受け渡しで共通）。
 * section は画面上のまとまり。
 */
export const PROFILE_SECTIONS = [
  {
    title: "基本情報",
    fields: [
      { key: "industry", label: "業種", kind: "input", max: 100, placeholder: "例：教育（オンライン個別指導）" },
      { key: "business_summary", label: "事業概要", kind: "textarea", max: 10000 },
    ],
  },
  {
    title: "創業背景",
    fields: [{ key: "founding_story", label: "創業の経緯・創業者の思い", kind: "textarea", max: 10000 }],
  },
  {
    title: "経営理念",
    fields: [
      { key: "mission", label: "ミッション（使命）", kind: "textarea", max: 10000 },
      { key: "vision", label: "ビジョン（目指す姿）", kind: "textarea", max: 10000 },
      { key: "values", label: "バリュー（大切にする価値観）", kind: "textarea", max: 10000 },
    ],
  },
  {
    title: "経営者の価値観",
    description: "AIはここに書かれた考え方を尊重して提案します。",
    fields: [
      { key: "decision_criteria", label: "判断基準", kind: "textarea", max: 10000 },
      { key: "priorities", label: "重視すること", kind: "textarea", max: 10000 },
      {
        key: "things_to_avoid",
        label: "避けたいこと",
        kind: "textarea",
        max: 10000,
        placeholder: "例：無理な売上拡大、社員に過度な負担をかけること",
      },
    ],
  },
  {
    title: "事業計画",
    fields: [
      { key: "business_plan", label: "事業内容・計画", kind: "textarea", max: 10000 },
      { key: "customers", label: "顧客（誰に提供するか）", kind: "textarea", max: 10000 },
      { key: "revenue_model", label: "収益モデル（どう稼ぐか）", kind: "textarea", max: 10000 },
    ],
  },
  {
    title: "市場情報",
    fields: [
      { key: "market_overview", label: "市場規模・業界動向", kind: "textarea", max: 10000 },
      { key: "competitors", label: "競合", kind: "textarea", max: 10000 },
    ],
  },
  {
    title: "組織・財務",
    fields: [
      { key: "organization_overview", label: "組織情報（人数・役割・体制）", kind: "textarea", max: 10000 },
      {
        key: "financial_overview",
        label: "財務の概要（売上・費用・資金状況など）",
        kind: "textarea",
        max: 10000,
        placeholder: "数値の月次管理は「経営分析」（Phase 4）で行います",
      },
    ],
  },
] as const satisfies readonly {
  title: string;
  description?: string;
  fields: readonly {
    key: string;
    label: string;
    kind: "input" | "textarea";
    max: number;
    placeholder?: string;
  }[];
}[];

export type ProfileFieldKey = (typeof PROFILE_SECTIONS)[number]["fields"][number]["key"];

export const GOAL_CATEGORY_LABEL = {
  revenue: "売上",
  profit: "利益",
  customers: "顧客数",
  organization: "組織",
  other: "その他",
} as const;

export const GOAL_HORIZON_LABEL = {
  "1y": "1年後",
  "3y": "3年後",
  "5y": "5年後",
  other: "その他",
} as const;

export const GOAL_STATUS_LABEL = {
  active: "進行中",
  achieved: "達成",
  cancelled: "中止",
} as const;

export type GoalCategory = keyof typeof GOAL_CATEGORY_LABEL;
export type GoalHorizon = keyof typeof GOAL_HORIZON_LABEL;
export type GoalStatus = keyof typeof GOAL_STATUS_LABEL;
