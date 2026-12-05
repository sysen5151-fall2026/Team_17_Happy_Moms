# Verification scripts (VV&T)

Run from the repository root after `npm install`:

    node tests/verification/verify.js .        # T1/VA-01a, VA-05, D1/VA-02, E1 empty period, A1/VA-04
    python tests/verification/a2_klm_sim.py    # VA-03 check-in time simulation (needs numpy)

Both use fixed random seeds, so results are reproducible.

- `results_before_fix.json`: commit cff7855. VA-04 found 113 of 500 summaries with statements from before the last visit, and the empty-period check failed (NC-1).
- `results_after_fix.json`: with the NC-1 fix in `js/hm-summary.js`. 0 of 500, and the empty-period check passes.
- `a2_results.json`: VA-03 simulation output.
