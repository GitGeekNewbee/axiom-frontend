"use client";
import { MathJaxContext } from "better-react-mathjax";

const config = {
  loader: { load: ["input/tex", "output/chtml"] },
  tex: {
    inlineMath: [["$", "$"]],
    displayMath: [["$$", "$$"]],
    processEscapes: true
  }
};

export default function MathJaxWrapper({ children }: { children: React.ReactNode }) {
  return <MathJaxContext config={config} version={3}>{children}</MathJaxContext>;
}