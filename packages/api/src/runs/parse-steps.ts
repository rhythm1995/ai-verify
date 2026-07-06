/**
 * SPEC §6.3 / §6.5 — C7 step-level failure bundle for BE tests.
 *
 * The runner executes test code as a plain Python script (`python test.py`), so
 * there is no pytest step taxonomy. We instead localize the failure from the
 * Python traceback (`File "test.py", line N`) and lift the failing source line +
 * its neighbors out of the test source. This gives the diagnose agent (and the
 * human reading the bundle) a precise failure locus without a structured runner.
 */

export interface FailedStep {
  stepIndex: number;
  action: string;
  request?: string;
  response?: string;
}

export interface StepBundle {
  failedStep?: FailedStep;
  neighborSteps?: string[];
}

const TRACEBACK_LINE = /File "[^"]*test\.py", line (\d+)/;

export function parseStepBundle(rawOutput: string, testSource: string): StepBundle {
  const srcLines = testSource.split("\n");
  const tb = rawOutput.match(TRACEBACK_LINE);
  let lineNo = tb ? parseInt(tb[1] ?? "0", 10) : 0;

  // Fall back to the last assert line if no traceback location.
  if (!lineNo) {
    for (let i = srcLines.length - 1; i >= 0; i--) {
      if (/^\s*assert\b/.test(srcLines[i] ?? "")) {
        lineNo = i + 1;
        break;
      }
    }
  }
  if (!lineNo) return {};

  const idx = lineNo - 1;
  const action = (srcLines[idx] ?? "").trim();
  const neighbors: string[] = [];
  for (const delta of [-1, 1]) {
    const n = srcLines[idx + delta];
    if (n !== undefined && n.trim()) neighbors.push(n.trim());
  }

  // Best-effort request/response sniff from raw output.
  const request = sniff(rawOutput, /(GET|POST|PUT|DELETE)\s+\S+/) ?? undefined;
  const response = sniff(rawOutput, /status[_\s]*code[:\s]*\d+|HTTP\/\d[^\n]*/) ?? undefined;

  return { failedStep: { stepIndex: lineNo, action, request, response }, neighborSteps: neighbors };
}

function sniff(text: string, re: RegExp): string | null {
  const m = text.match(re);
  return m ? m[0] : null;
}
