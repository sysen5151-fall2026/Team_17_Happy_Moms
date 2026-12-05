"""A2 - Modeling and simulation of daily check-in completion time (VR-01 / VR-03).

Model: Keystroke-Level Model (Card, Moran & Newell, 1980) of the as-built check-in flow
(js/hm-checkin.js FLOW, 7 steps). The minimum ("routine day") path is:
  open page -> orient (M)
  mood (M+P, auto-advance) -> energy (M+P, auto) -> sleep hours (M+P) + sleep quality (M+P) + Next (P)
  -> nausea (M+P, auto) -> water (M+P) + movement (M+P) + Next (P)
  -> symptoms "none" (M+P on Next) -> note skipped (M+P on Save) -> confirmation
  = 10 mental operators (M), 11 taps (P), 3 auto-advance delays of 0.18 s, plus system time.

Success criterion, fixed before execution:
  Under baseline KLM operator values, the simulated 90th-percentile completion time is <= 15 s
  (StR1.1 / System 2.1.1). Median is also reported against MOE-1.1 (target 10 s).

Baseline parameters (assumptions, varied in the sensitivity sweep):
  M  = 1.35 s median  (KLM mental preparation)
  P  = 0.60 s median  (touch tap on full-width buttons; KLM mouse P = 1.1 s is the pessimistic case)
  system = 0.59 s     (T1 measured median, page load to confirmation with zero think time)
  Each operator is lognormal, CV 0.35; each simulated user also has a speed factor, lognormal CV 0.20.
"""
import numpy as np, json, sys

N = 10_000
rng = np.random.default_rng(5151)
N_M, N_P = 10, 11
SYSTEM = 0.587  # s, T1 median


def lognorm(median, cv, size):
    sigma = np.sqrt(np.log(1 + cv ** 2))
    return median * np.exp(rng.normal(0, sigma, size))


def simulate(m_med, p_med, n=N):
    user = lognorm(1.0, 0.20, n)
    m = lognorm(m_med, 0.35, (n, N_M)).sum(axis=1)
    p = lognorm(p_med, 0.35, (n, N_P)).sum(axis=1)
    return user * (m + p) + SYSTEM


base = simulate(1.35, 0.60)
out = {
    "N": N,
    "baseline": {
        "median_s": round(float(np.median(base)), 1),
        "p90_s": round(float(np.percentile(base, 90)), 1),
        "share_le_15s": round(float((base <= 15).mean()), 3),
    },
}
sweep = {}
for m_med in [0.5, 0.6, 0.8, 1.0, 1.2, 1.35]:
    for p_med in [0.4, 0.6, 0.8, 1.1]:
        s = simulate(m_med, p_med)
        sweep[f"M={m_med},P={p_med}"] = {"p90": round(float(np.percentile(s, 90)), 1),
                                        "median": round(float(np.median(s)), 1),
                                        "share_le_15": round(float((s <= 15).mean()), 3)}
out["sweep"] = sweep
# Break-even mental time at P = 0.6 s: largest M for which P90 <= 15 s
ms = np.arange(0.5, 1.36, 0.01)
ok = [float(mm) for mm in ms if np.percentile(simulate(mm, 0.60, 4000), 90) <= 15]
out["break_even_M_at_P0.6"] = round(max(ok), 2) if ok else None
# Alternative design: steps 6 and 7 default-skipped for a routine day (8 M, 9 P)
N_M, N_P = 8, 9
alt = simulate(1.35, 0.60)
out["alt_skip_optional_steps"] = {"median_s": round(float(np.median(alt)), 1),
                                  "p90_s": round(float(np.percentile(alt, 90)), 1)}
print(json.dumps(out, indent=2))
