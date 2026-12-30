# Visual Trace for BB

[Watch an HTTP answer arrive](http.html) or [step through Exa Ruby’s iterator](iterator.html). Both lessons run offline and inside BB chat.

## Install

In a terminal with BB 0.52 or later, run

```sh
bb plugin install git:https://github.com/vicentereig/bb-plugin-visual-trace.git@v0.2.0
```

## Use it in BB

Ask the assistant to show the HTTP lesson with the Visual Trace skill. Its directive is `::visual-trace{lesson="http"}`.

The simulation opens 2.4 seconds into one response. Select **Continue** to watch the answer grow or **Disconnect** to see how much the app keeps. Drag the slider to 3.05 seconds to interrupt a partially received event. Expand **See the HTTP response** to inspect the decoded body. The eight fragments and six-second duration are illustrative. Both views consume the same server-sent events. One appends each complete event to the answer, and the other waits until the whole response arrives. Keeping partial text is a UI choice. This demonstration makes no live request and makes no claim that stopping a reader cancels server-side work.

Ask the assistant to show the Exa lesson with the Visual Trace skill. The assistant emits `::visual-trace{lesson="exa"}` on its own line. BB leaves directives in user messages and code blocks as plain text.

Choose **Early break** and press **Play**. When the reader stops at B, the source still has C. The wrapper runs its cleanup callback before the outer reader calls close. Press **Close** again and compare the two counters. **Back** undoes a manual call before reversing a read. Selecting a scenario or resetting starts fresh. Expand **Follow the Ruby source** to see the lines executing at each step. The Rust comparison has its own next button.

The second renderer accepts closed `visual-trace` JSON fences in assistant messages. Use the [authoring contract](skills/visual-trace/SKILL.md) to create diagrams for other processes. Invalid input falls back to BB's code view. The player renders supplied text as text. Only the packaged lesson runs script, in a sandbox without same-origin access. No server, API key, external assets or workspace file access is needed at runtime. State lasts while the diagram is mounted.

## Where the pattern came from

[Hao Wang’s talk at Artificial Ruby NYC, April 9, 2025, at 12:43](https://www.youtube.com/watch?v=Z7MI6pX0eV0&t=763s) explains how Stainless chained Ruby enumerators for streaming cleanup. [The transcript](https://www.rubyevents.org/talks/anatomy-of-a-good-open-ai-sdk) and [Exa’s architecture notes](https://github.com/vicentereig/exa-ruby/blob/3cf76d32cf8fde2ea2dc0fee92b661bb54549649/docs/architecture.md#L34-L40) connect the implementations.

* [Rust FusedIterator](https://doc.rust-lang.org/std/iter/trait.FusedIterator.html) promises that every next call after the first None returns None.
* [Stainless’s OpenAI Ruby SDK](https://github.com/openai/openai-ruby/blob/9526a54f33d002eff8d0de35bfcadef864860a08/lib/openai/internal/util.rb#L618-L672) guards traversal and propagates cleanup through chain_fused.
* [Exa’s original version](https://github.com/vicentereig/exa-ruby/blob/d086ef04e82067ec26c7998010586e0782dd66d2/lib/exa/internal/util.rb#L103-L123) used rewind. [A later change](https://github.com/vicentereig/exa-ruby/commit/a5c41e4113ac6349c594544dcb791f6d0f0bbe7c) introduced explicit close. [The current wrapper](https://github.com/vicentereig/exa-ruby/blob/3cf76d32cf8fde2ea2dc0fee92b661bb54549649/lib/exa/internal/util.rb#L103-L130) guards the callback. [Stream#each_line](https://github.com/vicentereig/exa-ruby/blob/3cf76d32cf8fde2ea2dc0fee92b661bb54549649/lib/exa/internal/transport/stream.rb#L21-L31) closes in its own ensure.

The simulation uses an array of three newline-terminated chunks and a supplied callback. A source may split lines across chunks. The counter measures the wrapper callback only. Transport code can perform separate cleanup, and a live HTTP response may be impossible to replay.

## Build and verify

Use BB with SDK 0.6.255, Node 22.22.2+ on 22.x, 24.15+ on 24.x, or 26+, Ruby 3.3 with Minitest, and Google Chrome.

```sh
npm ci
npm test
npm run browser
bb plugin install .
```

The test suite checks the committed bundle before rebuilding. Run `npm run build` after editing http.html or iterator.html to regenerate lesson.json, type-check the frontend and compile both BB entries. Keep lesson.json with the source for direct BB builds. Reload an installed local copy with `bb plugin reload visual-trace` after checking `bb plugin source visual-trace` for the installed path.

The Ruby tests run unmodified [MIT-licensed Exa files](test/exa/LICENSE) from revision 3cf76d32cf8fde2ea2dc0fee92b661bb54549649. The inputs are local and deterministic. The SDK tests verify both chat renderers. The browser test mounts the compiled plugin with React and a minimal BB registration host at 320, 360, 710 and 1100 pixels. Set SHOTS to an existing directory to save screenshots.
