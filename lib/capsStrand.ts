export type SharedLeaderboardWindow = "weekly" | "term" | "year";

export const LEADERBOARD_WINDOW_LABELS: Record<SharedLeaderboardWindow, string> =
  {
    weekly: "Weekly",
    term: "Term",
    year: "Year / Overall",
  };

export const LEADERBOARD_WINDOW_HELPER_COPY: Record<
  SharedLeaderboardWindow,
  string
> = {
  weekly:
    "Ranked by XP earned this week — rewards steady daily effort, even on tough new topics.",
  term: "Ranked by Mastered Nodes this term (XP breaks ties) — tracks who is keeping pace with the CAPS ATP.",
  year: "Ranked by total Mastered Nodes for the year (XP breaks ties) — rewards genuine curriculum mastery over grinding easy sums.",
};

const NODE_PREFIX_STRAND_FALLBACKS: [string, string][] = [
  ["gr9_num_", "Numbers, Operations and Relationships"],
  ["gr9_int_", "Numbers, Operations and Relationships"],
  ["gr9_rat_", "Numbers, Operations and Relationships"],
  ["gr9_fin_", "Numbers, Operations and Relationships"],
  ["gr9_exp_", "Numbers, Operations and Relationships"],
  ["gr9_pat_", "Patterns, Functions and Algebra"],
  ["gr9_fnc_", "Patterns, Functions and Algebra"],
  ["gr9_alg_", "Patterns, Functions and Algebra"],
  ["gr9_equ_", "Patterns, Functions and Algebra"],
  ["gr9_ssg_", "Space and Shape (Geometry)"],
  ["gr9_geo_", "Space and Shape (Geometry)"],
  ["gr9_mea_", "Measurement"],
  ["gr9_dat_", "Data Handling"],
];

/**
 * Formats any raw CAPS strand or macro_strand identifier for display.
 * Guarantees Grade 9 UI always uses "Patterns, Functions and Algebra"
 * and never exposes "Calculus" or raw enum keys.
 */
export function formatCapsStrandLabel(
  raw?: string | null,
  nodeId?: string | null,
  grade: number = 9
): string {
  const cleaned = raw?.trim() ?? "";

  if (cleaned) {
    const low = cleaned.toLowerCase();
    if (
      grade <= 9 &&
      (low === "functions_patterns_calculus" ||
        low.includes("calculus") ||
        low === "functions, patterns and calculus" ||
        low === "functions, patterns & calculus" ||
        low === "functions patterns calculus")
    ) {
      return "Patterns, Functions and Algebra";
    }
    if (low === "numbers_algebra" || low === "numbers algebra") {
      if (nodeId) {
        const prefixMatch = NODE_PREFIX_STRAND_FALLBACKS.find(([prefix]) =>
          nodeId.startsWith(prefix)
        );
        if (prefixMatch) return prefixMatch[1];
      }
      return "Numbers, Operations and Relationships";
    }
    if (
      low === "euclidean_geometry_measurement" ||
      low === "space_and_shape" ||
      low === "space_shape_geometry"
    ) {
      return "Space and Shape (Geometry)";
    }
    if (low === "patterns_functions_algebra") {
      return "Patterns, Functions and Algebra";
    }
    if (low === "numbers_operations_relationships") {
      return "Numbers, Operations and Relationships";
    }
    if (low === "data_statistics_probability" || low === "data_handling") {
      return "Data Handling";
    }
    if (cleaned === cleaned.toUpperCase() || cleaned.includes("_")) {
      return cleaned
        .toLowerCase()
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .replace(/\bAnd\b/g, "and")
        .replace(/\bOf\b/g, "of");
    }
    return cleaned;
  }

  if (nodeId) {
    const prefixMatch = NODE_PREFIX_STRAND_FALLBACKS.find(([prefix]) =>
      nodeId.startsWith(prefix)
    );
    if (prefixMatch) return prefixMatch[1];
  }

  return "";
}
