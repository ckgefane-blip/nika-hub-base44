# NIKA Hub 1.0.0-rc.112

- Fix: coding tool test showed no progress and no finish message. Cause: the status endpoint existed but the UI never polled it; each model can take up to 60 seconds sequentially, so a 10-model run can take several minutes with zero feedback.
- Live progress now shows under the buttons: x/10 done, passed/failed counts, progress bar, current model being tested, elapsed seconds, and per-model pass/fail results as they land. Polls every second, resumes if you leave and return, and shows a completion toast with the pass count.
- Status endpoint now reports current model, percent, elapsed time and pass/fail counts.
- Includes rc.111 update-check fix and rc.110 Auto/Manual fit + tool-test quota accounting. Billing OFF by default, $0 ceiling unchanged.
