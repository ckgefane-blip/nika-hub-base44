# NIKA Hub 1.0.0-rc.101

- Fix (owner): new free / waiting-approval notifications now open the exact Discovery approval list. Cause: boot payload folded notification kind to info/warn and dropped model_id, so clicking went to Models. Now kind + model/provider travel through boot and refresh; both waiting kinds show **Approve in Discovery**; modal refetches pending proposals from the Hub, highlights the notified model at the top (scrolled into view, "From your notification"), and every row has its own **Approve / Add** button. If the model is no longer pending, the modal says so truthfully.
