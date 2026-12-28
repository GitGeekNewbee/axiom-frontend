import {
  DEFAULT_CARTESIAN_PLOT_AREA,
  DEFAULT_CARTESIAN_VIEWBOX,
  type CartesianDiagramSpec,
} from "@/lib/cartesianSpec";
import type { PracticeSubmitResponse } from "@/components/LessonPlayer";
import type { SketchPromptPayload } from "@/lib/practiceApi";
import type { SketchAnchorValueMap } from "@/components/sketch/SketchGateCard";

export interface OptionBSketchFixture {
  id: string;
  stageLabel: string;
  title: string;
  subtitle: string;
  subVariant: string;
  promptLatex: string;
  sketchPrompt: SketchPromptPayload;
  initialValues: SketchAnchorValueMap;
  submitResult: PracticeSubmitResponse | null;
  misconceptionBadge?: string;
}

const GRADIENT_INTERCEPT_VISUAL_SPEC: CartesianDiagramSpec = {
  version: "1.0",
  kind: "cartesian",
  viewBox: { ...DEFAULT_CARTESIAN_VIEWBOX },
  plotArea: { ...DEFAULT_CARTESIAN_PLOT_AREA },
  domain: { xMin: -5, xMax: 5, yMin: -5, yMax: 5, xStep: 1, yStep: 1 },
  axes: {
    xLabel: "x",
    yLabel: "y",
    originLabel: "0",
    arrows: true,
    showGrid: true,
    showMinorGrid: false,
    showTickLabels: true,
    tickLabelHalo: true,
    xTickStep: 1,
    yTickStep: 1,
  },
  lines: [
    {
      id: "line-option-b-grad",
      slope: 0.5,
      yIntercept: -2,
      points: [
        { x: -5, y: -4.5 },
        { x: 5, y: 0.5 },
      ],
      label: "y = 1/2x - 2",
      labelPosition: { x: 256, y: 120 },
      labelHalo: true,
      style: "solid",
      colorRole: "primary",
      arrows: true,
      highlightId: "line",
    },
  ],
  points: [
    {
      id: "pt-y-int",
      x: 0,
      y: -2,
      label: "(0 ; -2)",
      showCoords: true,
      marker: "filled",
      colorRole: "primary",
      labelX: 146,
      labelY: 224,
      labelHalo: true,
      highlightId: "y-intercept",
    },
    {
      id: "pt-step",
      x: 2,
      y: -1,
      label: "(2 ; -1)",
      showCoords: true,
      marker: "filled",
      colorRole: "secondary",
      labelX: 258,
      labelY: 196,
      labelHalo: true,
      highlightId: "stepped-point",
    },
  ],
  annotations: [
    {
      type: "gradient_triangle",
      id: "gt-option-b",
      fromPoint: { x: 0, y: -2 },
      toPoint: { x: 2, y: -1 },
      corner: "horizontal_first",
      runLabel: "+2",
      riseLabel: "+1",
      runLabelPosition: { x: 209, y: 221 },
      riseLabelPosition: { x: 252, y: 195 },
      labelHalo: true,
      showRightAngle: true,
      colorRole: "accent",
      highlightId: "gradient",
    },
  ],
  altText:
    "Model Cartesian graph of y = 1/2x - 2 showing y-intercept (0 ; -2), stepped point (2 ; -1), and a rise/run gradient triangle.",
  caption: "Model sketch of y = 1/2x - 2 through (0 ; -2) and (2 ; -1)",
};

const DUAL_INTERCEPT_VISUAL_SPEC: CartesianDiagramSpec = {
  version: "1.0",
  kind: "cartesian",
  viewBox: { ...DEFAULT_CARTESIAN_VIEWBOX },
  plotArea: { ...DEFAULT_CARTESIAN_PLOT_AREA },
  domain: { xMin: -2, xMax: 4, yMin: -3, yMax: 5, xStep: 1, yStep: 1 },
  axes: {
    xLabel: "x",
    yLabel: "y",
    originLabel: "0",
    arrows: true,
    showGrid: true,
    showMinorGrid: true,
    showTickLabels: true,
    tickLabelHalo: true,
    xTickStep: 1,
    yTickStep: 1,
  },
  lines: [
    {
      id: "line-option-b-dual",
      slope: -2,
      yIntercept: 3,
      points: [
        { x: -1, y: 5 },
        { x: 3, y: -3 },
      ],
      label: "y = -2x + 3",
      labelPosition: { x: 260, y: 58 },
      labelHalo: true,
      style: "solid",
      colorRole: "primary",
      arrows: true,
      highlightId: "line-dual",
    },
  ],
  points: [
    {
      id: "pt-dual-y",
      x: 0,
      y: 3,
      label: "(0 ; 3)",
      showCoords: true,
      marker: "filled",
      colorRole: "primary",
      labelX: 170,
      labelY: 88,
      labelHalo: true,
      highlightId: "y-intercept",
    },
    {
      id: "pt-dual-x",
      x: 1.5,
      y: 0,
      label: "(1,5 ; 0)",
      showCoords: true,
      marker: "filled",
      colorRole: "secondary",
      labelX: 246,
      labelY: 170,
      labelHalo: true,
      highlightId: "x-intercept",
    },
  ],
  annotations: [],
  altText:
    "Model Cartesian graph of y = -2x + 3 with y-intercept (0 ; 3) and x-intercept (1,5 ; 0).",
  caption: "Model sketch of y = -2x + 3 using the dual-intercept method",
};

const GRADIENT_INTERCEPT_PROMPT: SketchPromptPayload = {
  anchor_mode: "pair",
  grid_hint: {
    x_min: -5,
    x_max: 5,
    y_min: -5,
    y_max: 5,
    step: 1,
  },
  anchors: [
    {
      anchor_id: "y_intercept",
      label_sa_latex: "$y$-intercept $(0 ; c)$",
      x_fixed: "0",
      y_fixed: null,
    },
    {
      anchor_id: "stepped_point",
      label_sa_latex: "Second point using gradient $m = \\dfrac{1}{2}$",
      x_fixed: null,
      y_fixed: null,
    },
  ],
};

const DUAL_INTERCEPT_PROMPT: SketchPromptPayload = {
  anchor_mode: "pair",
  grid_hint: {
    x_min: -2,
    x_max: 4,
    y_min: -3,
    y_max: 5,
    step: 1,
  },
  anchors: [
    {
      anchor_id: "y_intercept",
      label_sa_latex: "$y$-intercept (set $x = 0$)",
      x_fixed: "0",
      y_fixed: null,
    },
    {
      anchor_id: "x_intercept",
      label_sa_latex: "$x$-intercept (set $y = 0$)",
      x_fixed: null,
      y_fixed: "0",
    },
  ],
};

export function buildOptionBSketchFixtures(): OptionBSketchFixture[] {
  return [
    {
      id: "option-b-working",
      stageLabel: "Stage 1 · Working",
      title: "Paper-First Key Points Entry",
      subtitle:
        "Spoiler-free pre-submit view with fixed x = 0 box, decimal-comma support, and mobile minus helper.",
      subVariant: "sketch_gradient_intercept",
      promptLatex:
        "Sketch the straight line $y = \\dfrac{1}{2}x - 2$ on your grid page using the gradient-intercept method.",
      sketchPrompt: GRADIENT_INTERCEPT_PROMPT,
      initialValues: {
        y_intercept: { x: "0", y: "" },
        stepped_point: { x: "", y: "" },
      },
      submitResult: null,
    },
    {
      id: "option-b-retry-swap",
      stageLabel: "Stage 2a · Attempt 1 Retry",
      title: "1-Slip Retry With Coordinate Swap Hint",
      subtitle:
        "Correct y-intercept stays locked with a green tick; only the swapped second point is flagged. Graph remains hidden.",
      subVariant: "sketch_gradient_intercept",
      misconceptionBadge: "COORDINATE_SWAP",
      promptLatex:
        "Sketch the straight line $y = \\dfrac{1}{2}x - 2$ on your grid page using the gradient-intercept method.",
      sketchPrompt: GRADIENT_INTERCEPT_PROMPT,
      initialValues: {
        y_intercept: { x: "0", y: "-2" },
        stepped_point: { x: "-1", y: "2" },
      },
      submitResult: {
        event_id: "fixture-attempt-1-swap",
        evaluation_status: "INCORRECT",
        is_correct: false,
        fsm_state: "S1_SOCRATIC_RETRY",
        feedback_sa_latex: "",
        xp_delta: 0,
        total_xp: 120,
        retry_fork_active: true,
        slip_retry_available: true,
        used_slip_retry: false,
        slip_retry_banner: null,
        awaiting_self_check: false,
        reveal_sketch: false,
        solution_visual_spec: null,
        self_check_items: [],
        anchor_results: [
          {
            anchor_id: "y_intercept",
            is_correct: true,
            misconception_code: null,
            hint_sa_latex: null,
          },
          {
            anchor_id: "stepped_point",
            is_correct: false,
            misconception_code: "COORDINATE_SWAP",
            hint_sa_latex:
              "Check the order $(x ; y)$ — it looks like $x$ and $y$ were swapped. From $(0 ; -2)$, move $2$ units right and $1$ unit up.",
          },
        ],
        sub_variant: "sketch_gradient_intercept",
        next_problem: null,
      },
    },
    {
      id: "option-b-self-check",
      stageLabel: "Stage 3 · Anchor Gate Pass",
      title: "Revealed Model Graph & 3-Point Self-Check",
      subtitle:
        "All 3 checkboxes must be ticked before enabling the match confirmation; mismatch button is always enabled.",
      subVariant: "sketch_gradient_intercept",
      promptLatex:
        "Sketch the straight line $y = \\dfrac{1}{2}x - 2$ on your grid page using the gradient-intercept method.",
      sketchPrompt: GRADIENT_INTERCEPT_PROMPT,
      initialValues: {
        y_intercept: { x: "0", y: "-2" },
        stepped_point: { x: "2", y: "-1" },
      },
      submitResult: {
        event_id: "fixture-anchor-pass",
        evaluation_status: "CORRECT",
        is_correct: true,
        fsm_state: "COMPLETED",
        feedback_sa_latex: "",
        xp_delta: 20,
        total_xp: 140,
        counted_for_mastery: true,
        retry_fork_active: false,
        slip_retry_available: false,
        used_slip_retry: false,
        slip_retry_banner: null,
        awaiting_self_check: true,
        reveal_sketch: true,
        solution_visual_spec: GRADIENT_INTERCEPT_VISUAL_SPEC,
        self_check_items: [
          {
            check_id: "axes_scale",
            label_sa_latex:
              "Both axes are labelled $x$ and $y$ with arrowheads and a uniform scale from $-5$ to $5$.",
            category: "axes",
          },
          {
            check_id: "points_plotted",
            label_sa_latex:
              "Both key points $(0 ; -2)$ and $(2 ; -1)$ are plotted accurately on your grid.",
            category: "points",
          },
          {
            check_id: "line_orientation",
            label_sa_latex:
              "A straight line with arrowheads on both ends passes through both points and slopes upward to the right.",
            category: "line",
          },
        ],
        anchor_results: [
          {
            anchor_id: "y_intercept",
            is_correct: true,
            misconception_code: null,
            hint_sa_latex: null,
          },
          {
            anchor_id: "stepped_point",
            is_correct: true,
            misconception_code: null,
            hint_sa_latex: null,
          },
        ],
        sub_variant: "sketch_gradient_intercept",
        next_problem: null,
      },
    },
    {
      id: "option-b-retries-exhausted",
      stageLabel: "Stage 2b · Retries Exhausted",
      title: "Model Sketch, Worked Steps & Twin Practice",
      subtitle:
        "After the slip retry fails, reveals the model diagram (with SA decimal comma), worked steps, and Try a similar problem.",
      subVariant: "sketch_dual_intercept",
      promptLatex:
        "Sketch the straight line $y = -2x + 3$ on your grid page using the dual-intercept method.",
      sketchPrompt: DUAL_INTERCEPT_PROMPT,
      initialValues: {
        y_intercept: { x: "0", y: "3" },
        x_intercept: { x: "-1,5", y: "0" },
      },
      submitResult: {
        event_id: "fixture-retries-exhausted",
        evaluation_status: "INCORRECT",
        is_correct: false,
        fsm_state: "COMPLETED",
        feedback_sa_latex: "",
        xp_delta: 0,
        total_xp: 140,
        retry_fork_active: false,
        slip_retry_available: false,
        used_slip_retry: true,
        slip_retry_banner: null,
        awaiting_self_check: false,
        reveal_sketch: true,
        solution_visual_spec: DUAL_INTERCEPT_VISUAL_SPEC,
        self_check_items: [],
        anchor_results: [
          {
            anchor_id: "y_intercept",
            is_correct: true,
            misconception_code: null,
            hint_sa_latex: null,
          },
          {
            anchor_id: "x_intercept",
            is_correct: false,
            misconception_code: "SIGN_ERROR",
            hint_sa_latex:
              "When solving $0 = -2x + 3$, move $-2x$ to the left to get $2x = 3$, so $x = 1,5$.",
          },
        ],
        solution_steps_sa_latex: [
          "Find the $y$-intercept by setting $x = 0$: $y = -2(0) + 3 = 3$, giving $(0 ; 3)$.",
          "Find the $x$-intercept by setting $y = 0$: $0 = -2x + 3 \\Rightarrow 2x = 3 \\Rightarrow x = 1,5$, giving $(1,5 ; 0)$.",
          "Plot $(0 ; 3)$ and $(1,5 ; 0)$ on your Cartesian plane and draw a ruler-straight line with arrowheads through both points.",
        ],
        sub_variant: "sketch_dual_intercept",
        next_problem: null,
      },
    },
  ];
}
