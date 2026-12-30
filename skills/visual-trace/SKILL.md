---
name: visual-trace
description: Embed the HTTP streaming comparison, the Exa Ruby iterator lesson or a custom interactive diagram in BB assistant chat.
---

Put each directive on its own line outside code blocks. For the reader experience of streaming HTTP, use the interactive comparison below. A simulated response can finish, stop early or disconnect. Timings are illustrative.

`::visual-trace{lesson="http"}`

For the Ruby implementation and Rust comparison, use the iterator lesson.

`::visual-trace{lesson="exa"}`

For other processes, emit a closed Markdown fence with language `visual-trace` and a JSON object. Use plain text. The renderer never runs supplied scripts.

* Set `title` to a short heading (100 characters maximum).
* Set `nodes` to 2–6 labels (40 characters each) in flow order.
* Provide 1–64 `steps`. Each has `active` (zero-based node index), `values` (one string per node, up to 80 characters each), and `text` (what happens at this step, up to 360 characters).
* Every string must be nonblank. Keep the entire body within 32,768 UTF-16 code units. Invalid or interrupted blocks show the original source.

## Design a trace someone can check

1. Start with one question and one concrete input. Follow it through the supplied code, log or test. If the run is hypothetical, put “Simulation” in the title. Never imply that a diagram executes code.
2. Keep the same participants in the same order. Give each a distinct short name. Use the same identifier and units throughout. Preserve unchanged values from the previous step. Distinguish “unknown”, “waiting” and zero.
3. Give each step one event. Mark the participant doing the work as active. Explain the cause and the visible change in one sentence. Use short values that fit a narrow chat. Avoid color names, decorative symbols and repeated headings.
4. For a comparison, use the same input and checkpoints on both sides. Show the first difference and the final state. Trace failures and early exits separately if mixing branches would imply an impossible sequence.
5. Check the first change and the last state against the source. Verify one exceptional step if available. Count the values, check the active index, and make sure each step makes sense when revisited with Back. Omit sensitive data.

If a claim depends on unavailable evidence, state that limit alongside the trace. Link the source or test outside the fence when useful.
